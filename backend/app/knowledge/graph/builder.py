from pathlib import Path
from typing import Any, Optional
import re

from app.core.logging import get_logger
from app.knowledge.graph.interface import GraphStore, GraphNode, GraphEdge, NodeLabel, RelationshipType
from app.parsers.database_schema import DatabaseSchemaExtractor
from app.parsers.api_routes import ApiRouteExtractor
from app.parsers.config_extractor import ConfigExtractor

logger = get_logger("knowledge.graph.builder")


class GraphBuilder:
    """Builds and incrementally updates the repository intelligence graph."""

    def __init__(self, store: GraphStore):
        self.store = store
        self.schema_extractor = DatabaseSchemaExtractor()
        self.route_extractor = ApiRouteExtractor()
        self.config_extractor = ConfigExtractor()

    @staticmethod
    def file_node_id(repository_id: str, file_path: str) -> str:
        canonical_path = file_path.replace("\\", "/").lstrip("/")
        return f"{repository_id}:{canonical_path}"

    @staticmethod
    def module_node_id(repository_id: str, module_path: str) -> str:
        return f"{repository_id}:module:{module_path}"

    @staticmethod
    def repo_node_id(repository_id: str) -> str:
        return repository_id

    @staticmethod
    def route_node_id(repository_id: str, method: str, path: str) -> str:
        clean_path = path.replace("/", "_").replace("{", "").replace("}", "")
        return f"{repository_id}:route:{method}:{clean_path}"

    @staticmethod
    def table_node_id(repository_id: str, table_name: str) -> str:
        return f"{repository_id}:table:{table_name}"

    @staticmethod
    def config_node_id(repository_id: str, key_name: str) -> str:
        return f"{repository_id}:config:{key_name}"

    async def build_graph_for_repository(
        self,
        repository_id: str,
        repo_name: str,
        files: list[Any],
        symbols: list[Any],
        file_contents: Optional[dict[str, str]] = None,
    ) -> dict[str, int]:
        """Constructs full multi-tier knowledge graph for a repository."""
        logger.info(
            f"Building comprehensive intelligence graph for repository {repository_id} "
            f"({len(files)} files, {len(symbols)} symbols)"
        )

        nodes: list[GraphNode] = []
        edges: list[GraphEdge] = []

        # 1. Repository Node
        repo_id = self.repo_node_id(repository_id)
        nodes.append(
            GraphNode(
                id=repo_id,
                label=NodeLabel.REPOSITORY.value,
                properties={"name": repo_name, "repository_id": repository_id},
                provenance="observed",
                confidence=1.0,
            )
        )

        # 2. File and Module Nodes
        modules_seen: set[str] = set()
        file_map: dict[str, Any] = {}
        file_id_map: dict[str, str] = {}  # canonical_path -> file_node_id
        test_files: list[tuple[str, str]] = []  # (file_node_id, file_path)
        source_files: list[tuple[str, str]] = []  # (file_node_id, file_path)
        config_files: list[tuple[str, str]] = []

        for f in files:
            canonical_path = f.path.replace("\\", "/").lstrip("/")
            fid = self.file_node_id(repository_id, canonical_path)
            file_map[canonical_path] = f
            file_id_map[canonical_path] = fid

            is_test = getattr(f, "file_type", "") == "test" or "test" in Path(canonical_path).stem.lower()
            is_config = getattr(f, "file_type", "") == "config" or canonical_path.endswith((".env", ".env.example", ".toml", ".yaml", ".yml", ".json", ".ini"))

            if is_test:
                flabel = NodeLabel.TEST.value
                test_files.append((fid, canonical_path))
            elif is_config:
                flabel = NodeLabel.CONFIG_FILE.value
                config_files.append((fid, canonical_path))
            else:
                flabel = NodeLabel.FILE.value
                source_files.append((fid, canonical_path))

            nodes.append(
                GraphNode(
                    id=fid,
                    label=flabel,
                    properties={
                        "path": canonical_path,
                        "language": getattr(f, "language", None) or "unknown",
                        "file_type": getattr(f, "file_type", "source"),
                        "size_bytes": getattr(f, "size_bytes", 0),
                        "line_count": getattr(f, "line_count", 0),
                        "repository_id": repository_id,
                    },
                    provenance="observed",
                    confidence=1.0,
                )
            )

            # Repo CONTAINS File
            edges.append(
                GraphEdge(
                    source_id=repo_id,
                    target_id=fid,
                    relationship=RelationshipType.CONTAINS.value,
                    properties={"repository_id": repository_id},
                    provenance="observed",
                )
            )

            # Modules (parent directory hierarchy)
            parent_parts = Path(canonical_path).parent.parts
            if parent_parts and parent_parts[0] != ".":
                curr = []
                for p in parent_parts:
                    curr.append(p)
                    mod_path = "/".join(curr)
                    mid = self.module_node_id(repository_id, mod_path)
                    if mod_path not in modules_seen:
                        modules_seen.add(mod_path)
                        nodes.append(
                            GraphNode(
                                id=mid,
                                label=NodeLabel.MODULE.value,
                                properties={"name": mod_path, "repository_id": repository_id},
                                provenance="observed",
                                confidence=1.0,
                            )
                        )
                        edges.append(
                            GraphEdge(
                                source_id=repo_id,
                                target_id=mid,
                                relationship=RelationshipType.CONTAINS.value,
                                properties={"repository_id": repository_id},
                                provenance="observed",
                            )
                        )
                # Link deepest module to file
                deepest_mod_id = self.module_node_id(repository_id, "/".join(parent_parts))
                edges.append(
                    GraphEdge(
                        source_id=deepest_mod_id,
                        target_id=fid,
                        relationship=RelationshipType.CONTAINS.value,
                        properties={"repository_id": repository_id},
                        provenance="observed",
                    )
                )

        # 3. Symbol Nodes
        symbols_by_file: dict[str, list[Any]] = {}
        symbols_by_id: dict[str, Any] = {}
        symbols_by_name: dict[str, list[str]] = {}

        for s in symbols:
            sid = s.stable_id or f"{repository_id}:{getattr(s, 'file_id', '')}:{s.name}"
            symbols_by_id[sid] = s
            symbols_by_file.setdefault(getattr(s, "file_id", ""), []).append(s)
            symbols_by_name.setdefault(s.name, []).append(sid)

            stype = getattr(s, "symbol_type", "function")
            is_test_sym = s.name.startswith("test_") or "Test" in s.name

            if is_test_sym and stype in ("function", "method", "class"):
                slabel = NodeLabel.TEST.value
            elif stype == "class":
                slabel = NodeLabel.CLASS.value
            elif stype == "interface":
                slabel = NodeLabel.INTERFACE.value
            elif stype == "method":
                slabel = NodeLabel.FUNCTION.value
            else:
                slabel = NodeLabel.FUNCTION.value

            nodes.append(
                GraphNode(
                    id=sid,
                    label=slabel,
                    properties={
                        "name": s.name,
                        "qualified_name": s.qualified_name,
                        "symbol_type": stype,
                        "language": s.language,
                        "start_line": s.start_line,
                        "end_line": s.end_line,
                        "signature": s.signature,
                        "docstring": s.docstring,
                        "repository_id": repository_id,
                    },
                    provenance="observed",
                    confidence=1.0,
                )
            )

        db_file_id_to_path: dict[str, str] = {}
        for f in files:
            if hasattr(f, "id"):
                db_file_id_to_path[f.id] = f.path.replace("\\", "/").lstrip("/")

        # 4. Symbol Edges (DEFINES, CONTAINS)
        for s in symbols:
            sid = s.stable_id
            f_path = db_file_id_to_path.get(getattr(s, "file_id", ""))
            if not f_path:
                continue
            fid = self.file_node_id(repository_id, f_path)

            parent_name = getattr(s, "parent_symbol_name", None)
            if parent_name and getattr(s, "symbol_type", "") == "method":
                parent_sid = None
                for candidate in symbols_by_file.get(getattr(s, "file_id", ""), []):
                    if candidate.name == parent_name and getattr(candidate, "symbol_type", "") == "class":
                        parent_sid = candidate.stable_id
                        break
                if parent_sid:
                    edges.append(
                        GraphEdge(
                            source_id=parent_sid,
                            target_id=sid,
                            relationship=RelationshipType.DEFINES.value,
                            properties={"repository_id": repository_id},
                            provenance="observed",
                        )
                    )
            else:
                edges.append(
                    GraphEdge(
                        source_id=fid,
                        target_id=sid,
                        relationship=RelationshipType.DEFINES.value,
                        properties={"repository_id": repository_id},
                        provenance="observed",
                    )
                )

        # 5. IMPORTS Edges (between files)
        path_lut: dict[str, str] = {}
        for cpath, fid in file_id_map.items():
            path_lut[cpath] = fid
            stem = Path(cpath).stem
            path_lut[stem] = fid
            dotted = cpath.replace("/", ".").replace(".py", "").replace(".js", "").replace(".ts", "")
            path_lut[dotted] = fid

        for s in symbols:
            if getattr(s, "symbol_type", "") == "import":
                f_path = db_file_id_to_path.get(getattr(s, "file_id", ""))
                if not f_path:
                    continue
                source_fid = self.file_node_id(repository_id, f_path)
                imp_target = s.name

                target_fid = None
                if imp_target in path_lut:
                    target_fid = path_lut[imp_target]

                if target_fid and target_fid != source_fid:
                    edges.append(
                        GraphEdge(
                            source_id=source_fid,
                            target_id=target_fid,
                            relationship=RelationshipType.IMPORTS.value,
                            properties={"import_name": imp_target, "repository_id": repository_id},
                            provenance="observed",
                            confidence=0.95,
                        )
                    )

        if file_contents:
            from app.knowledge.graph.import_resolution import resolve_python_imports
            for importer, dependency in resolve_python_imports(file_contents):
                edges.append(GraphEdge(source_id=self.file_node_id(repository_id, importer), target_id=self.file_node_id(repository_id, dependency), relationship="IMPORTS", provenance="observed", confidence=1.0))

        # 6. TESTS Edges (test file -> source file by convention)
        for tf_id, tf_path in test_files:
            tf_stem = Path(tf_path).stem.lower().replace("test_", "").replace("_test", "").replace("test", "")
            if not tf_stem:
                continue
            for sf_id, sf_path in source_files:
                sf_stem = Path(sf_path).stem.lower()
                if sf_stem == tf_stem or sf_stem in tf_stem or tf_stem in sf_stem:
                    edges.append(
                        GraphEdge(
                            source_id=tf_id,
                            target_id=sf_id,
                            relationship=RelationshipType.TESTS.value,
                            properties={"repository_id": repository_id},
                            provenance="inferred",
                            confidence=0.85,
                        )
                    )
                    break

        # 7. CALLS Edges (function -> function)
        if file_contents:
            for s in symbols:
                if getattr(s, "symbol_type", "") in ("function", "method"):
                    f_path = db_file_id_to_path.get(getattr(s, "file_id", ""))
                    if not f_path or f_path not in file_contents:
                        continue
                    code = file_contents[f_path]
                    lines = code.splitlines()
                    s_lines = lines[s.start_line - 1 : s.end_line]
                    body = "\n".join(s_lines)

                    for other_name, other_ids in symbols_by_name.items():
                        if other_name == s.name:
                            continue
                        if len(other_name) >= 3 and re.search(rf"\b{re.escape(other_name)}\s*\(", body):
                            for other_sid in other_ids:
                                edges.append(
                                    GraphEdge(
                                        source_id=s.stable_id,
                                        target_id=other_sid,
                                        relationship=RelationshipType.CALLS.value,
                                        properties={"repository_id": repository_id},
                                        provenance="inferred",
                                        confidence=0.8,
                                    )
                                )

        # 8. API ROUTE NODES & EXPOSES_ROUTE EDGES
        if file_contents:
            route_catalog = self.route_extractor.analyze_repository(file_contents)
            for ep in route_catalog.endpoints:
                route_id = self.route_node_id(repository_id, ep.method, ep.path)
                nodes.append(
                    GraphNode(
                        id=route_id,
                        label=NodeLabel.API_ROUTE.value,
                        properties={
                            "method": ep.method,
                            "path": ep.path,
                            "handler": ep.handler_name,
                            "file_path": ep.file_path,
                            "tags": ep.tags,
                            "repository_id": repository_id,
                        },
                        provenance="observed",
                        confidence=1.0,
                    )
                )

                # File EXPOSES_ROUTE Route
                fid = self.file_node_id(repository_id, ep.file_path)
                edges.append(
                    GraphEdge(
                        source_id=fid,
                        target_id=route_id,
                        relationship=RelationshipType.EXPOSES_ROUTE.value,
                        properties={"method": ep.method, "path": ep.path, "repository_id": repository_id},
                        provenance="observed",
                    )
                )

        # 9. DATABASE ENTITY / TABLE NODES & READS_FROM / WRITES_TO EDGES
        if file_contents:
            schema_catalog = self.schema_extractor.analyze_repository(file_contents)
            for entity in schema_catalog.entities:
                table_id = self.table_node_id(repository_id, entity.table_name)
                nodes.append(
                    GraphNode(
                        id=table_id,
                        label=NodeLabel.DATABASE_ENTITY.value,
                        properties={
                            "table_name": entity.table_name,
                            "class_name": entity.class_name,
                            "file_path": entity.file_path,
                            "columns_count": len(entity.columns),
                            "repository_id": repository_id,
                        },
                        provenance="observed",
                        confidence=1.0,
                    )
                )

                # File DEFINES Table
                fid = self.file_node_id(repository_id, entity.file_path)
                edges.append(
                    GraphEdge(
                        source_id=fid,
                        target_id=table_id,
                        relationship=RelationshipType.DEFINES.value,
                        properties={"repository_id": repository_id},
                        provenance="observed",
                    )
                )

        # Add all nodes and edges in batches
        await self.store.add_nodes_batch(nodes)
        await self.store.add_edges_batch(edges)

        return {
            "nodes_added": len(nodes),
            "edges_added": len(edges),
        }

    async def update_file(
        self,
        repository_id: str,
        file: Any,
        symbols: list[Any],
        file_content: Optional[str] = None,
    ) -> None:
        """Incrementally update nodes and edges for a single modified/added file."""
        canonical_path = file.path.replace("\\", "/").lstrip("/")
        fid = self.file_node_id(repository_id, canonical_path)

        await self.store.delete_node(fid)
        for s in symbols:
            if s.stable_id:
                await self.store.delete_node(s.stable_id)

        contents = {canonical_path: file_content} if file_content else None
        await self.build_graph_for_repository(
            repository_id=repository_id,
            repo_name=getattr(file, "repo_name", "Repository"),
            files=[file],
            symbols=symbols,
            file_contents=contents,
        )

    async def remove_file(self, repository_id: str, file_path: str) -> None:
        """Removes a deleted file and its associated nodes from the graph."""
        canonical_path = file_path.replace("\\", "/").lstrip("/")
        fid = self.file_node_id(repository_id, canonical_path)
        await self.store.delete_node(fid)
        await self.store.delete_nodes_by_property("Function", "file_path", canonical_path)
        await self.store.delete_nodes_by_property("Class", "file_path", canonical_path)
        await self.store.delete_nodes_by_property("Test", "file_path", canonical_path)
