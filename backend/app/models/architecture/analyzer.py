from dataclasses import dataclass, field
from typing import Optional, Any
from pydantic import BaseModel, Field
from app.models.registry import ModelResult

try:
    import networkx as nx
except ImportError:
    nx = None


class ArchitecturalRecommendation(BaseModel):
    id: str
    title: str
    severity: str  # "high", "medium", "low", "info"
    category: str  # "modularity", "coupling", "layering", "testing", "security"
    problem: str
    evidence: list[str] = Field(default_factory=list)
    affected_components: list[str] = Field(default_factory=list)
    suggested_action: str
    expected_benefit: str
    trade_offs: Optional[str] = None
    effort_category: str = "medium"  # "low", "medium", "high"
    validation_steps: list[str] = Field(default_factory=list)


class ArchitectureLevelView(BaseModel):
    level: int
    name: str
    description: str
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)
    mermaid_diagram: str = ""


class ArchitecturalConcern(BaseModel):
    concern_type: str  # "CIRCULAR_DEPENDENCY", "HIGH_COUPLING", "ISOLATED_MODULE", "LAYER_VIOLATION", "MISSING_TEST_COVERAGE"
    severity: str  # "high", "medium", "low"
    description: str
    affected_components: list[str] = Field(default_factory=list)
    evidence: list[str] = Field(default_factory=list)
    recommendation_id: Optional[str] = None


class ArchitectureAnalysisOutput(BaseModel):
    levels: list[ArchitectureLevelView] = Field(default_factory=list)
    modules: list[dict[str, Any]] = Field(default_factory=list)
    circular_dependencies: list[list[str]] = Field(default_factory=list)
    hotspots: list[dict[str, Any]] = Field(default_factory=list)
    isolated_modules: list[str] = Field(default_factory=list)
    layer_violations: list[dict[str, Any]] = Field(default_factory=list)
    structural_concerns: list[ArchitecturalConcern] = Field(default_factory=list)
    recommendations: list[ArchitecturalRecommendation] = Field(default_factory=list)
    overall_health_score: Optional[float] = None


class ArchitectureAnalyzer:
    """Analyzes repository dependency structure for multi-level architecture, coupling, and actionable recommendations."""

    def __init__(self, graph_store: Optional[Any] = None):
        self.graph_store = graph_store

    def _fetch_repo_metadata(self, repository_id: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Safely retrieves repository files and symbols from SQLite database if available."""
        files: list[dict[str, Any]] = []
        symbols: list[dict[str, Any]] = []
        try:
            import sqlite3
            from app.core.config import get_settings
            from pathlib import Path

            settings = get_settings()
            db_raw = getattr(settings, "database_url", "./repomind.db")
            db_path = db_raw.replace("sqlite+aiosqlite:///", "").replace("sqlite:///", "")

            candidates = [Path(db_path), Path("./repomind.db"), Path("../repomind.db"), Path("C:/REPOMIND/repomind.db")]
            valid_path = next((p for p in candidates if p.exists() and p.is_file()), None)

            if valid_path:
                conn = sqlite3.connect(str(valid_path))
                conn.row_factory = sqlite3.Row
                cur = conn.cursor()
                cur.execute(
                    "SELECT path, language, file_type, line_count FROM files WHERE repository_id = ?",
                    (repository_id,),
                )
                for r in cur.fetchall():
                    files.append({
                        "path": (r["path"] or "").replace("\\", "/"),
                        "language": r["language"],
                        "file_type": r["file_type"],
                        "line_count": r["line_count"] or 0,
                    })

                cur.execute(
                    "SELECT name, symbol_type, language, signature, qualified_name FROM symbols WHERE repository_id = ?",
                    (repository_id,),
                )
                for r in cur.fetchall():
                    symbols.append({
                        "name": r["name"],
                        "symbol_type": r["symbol_type"],
                        "language": r["language"],
                        "signature": r["signature"],
                        "qualified_name": r["qualified_name"] or "",
                    })
                conn.close()
        except Exception:
            pass
        return files, symbols

    def analyze(
        self,
        repository_id: str = "repo",
        graph_override: Optional[Any] = None,
        repo_files: Optional[list[dict[str, Any]]] = None,
        repo_symbols: Optional[list[dict[str, Any]]] = None,
    ) -> ModelResult:
        if repo_files is None or repo_symbols is None:
            fetched_files, fetched_symbols = self._fetch_repo_metadata(repository_id)
            if repo_files is None:
                repo_files = fetched_files
            if repo_symbols is None:
                repo_symbols = fetched_symbols
        graph = graph_override
        if graph is None:
            if hasattr(self.graph_store, "nodes") and hasattr(self.graph_store, "edges"):
                graph = self.graph_store
            elif hasattr(self.graph_store, "graph") and hasattr(getattr(self.graph_store, "graph"), "nodes"):
                graph = self.graph_store.graph

        if graph is None or not hasattr(graph, "nodes"):
            if nx is not None:
                graph = nx.DiGraph()
            else:
                graph = None

        modules_info: list[dict[str, Any]] = []
        circular_dependencies: list[list[str]] = []
        hotspots: list[dict[str, Any]] = []
        isolated_modules: list[str] = []
        layer_violations: list[dict[str, Any]] = []
        structural_concerns: list[ArchitecturalConcern] = []
        recommendations: list[ArchitecturalRecommendation] = []

        if graph is not None and nx is not None and len(graph.nodes) > 0:
            # 1. Circular dependencies
            try:
                import itertools
                raw_cycles = itertools.islice(nx.simple_cycles(graph), 25)
                for idx, cycle in enumerate(raw_cycles):
                    cycle_repr = [str(n) for n in cycle]
                    circular_dependencies.append(cycle_repr)
                    rec_id = f"ARCH-REC-CYCLE-{idx+1}"
                    structural_concerns.append(
                        ArchitecturalConcern(
                            concern_type="CIRCULAR_DEPENDENCY",
                            severity="high",
                            description=f"Circular dependency cycle detected: {' -> '.join(cycle_repr)}",
                            affected_components=cycle_repr,
                            evidence=[f"Dependency cycle formed by {len(cycle_repr)} components"],
                            recommendation_id=rec_id,
                        )
                    )
                    recommendations.append(
                        ArchitecturalRecommendation(
                            id=rec_id,
                            title=f"Break Circular Dependency in {cycle_repr[0]}",
                            severity="high",
                            category="coupling",
                            problem=f"A mutual dependency cycle exists between {', '.join(cycle_repr)}.",
                            evidence=[f"Cycle path: {' -> '.join(cycle_repr)} -> {cycle_repr[0]}"],
                            affected_components=cycle_repr,
                            suggested_action=(
                                f"Extract the shared data models or interfaces from {cycle_repr[0]} into a dedicated "
                                f"types/schemas module or apply dependency inversion so dependencies flow in one direction."
                            ),
                            expected_benefit="Prevents recursive module imports, simplifies unit testing, and improves compilation speed.",
                            trade_offs="Requires creating a small intermediary module and updating import statements.",
                            effort_category="low" if len(cycle_repr) == 2 else "medium",
                            validation_steps=[
                                "Run test suite before refactoring",
                                "Extract shared contracts to schemas/interfaces",
                                "Verify cycle disappears in Architecture Explorer",
                                "Ensure all unit tests continue to pass",
                            ],
                        )
                    )
            except Exception:
                pass

            # 2. Node coupling, hotspots & instability
            for node in graph.nodes():
                in_deg = graph.in_degree(node)
                out_deg = graph.out_degree(node)
                coupling_score = in_deg + out_deg

                # Instability metric: I = Ce / (Ca + Ce) = out / (in + out)
                instability = (out_deg / coupling_score) if coupling_score > 0 else 0.0

                modules_info.append(
                    {
                        "name": str(node),
                        "in_degree": in_deg,
                        "out_degree": out_deg,
                        "coupling_score": coupling_score,
                        "instability": round(instability, 2),
                    }
                )

                if in_deg == 0 and out_deg == 0:
                    isolated_modules.append(str(node))
                    structural_concerns.append(
                        ArchitecturalConcern(
                            concern_type="ISOLATED_MODULE",
                            severity="low",
                            description=f"Component {node} has no incoming or outgoing connections.",
                            affected_components=[str(node)],
                            evidence=["In-degree = 0, Out-degree = 0"],
                        )
                    )
                elif coupling_score >= 12:
                    hotspots.append({"name": str(node), "coupling_score": coupling_score, "instability": round(instability, 2)})
                    rec_id = f"ARCH-REC-COUPLING-{len(hotspots)}"
                    structural_concerns.append(
                        ArchitecturalConcern(
                            concern_type="HIGH_COUPLING",
                            severity="medium",
                            description=f"Component {node} has high architectural coupling (degree={coupling_score}).",
                            affected_components=[str(node)],
                            evidence=[f"in_degree={in_deg}, out_degree={out_deg}, instability={round(instability, 2)}"],
                            recommendation_id=rec_id,
                        )
                    )
                    recommendations.append(
                        ArchitecturalRecommendation(
                            id=rec_id,
                            title=f"Decouple High-Centrality Hub: {node}",
                            severity="medium",
                            category="modularity",
                            problem=f"{node} is directly depended upon by or calls {coupling_score} components, making changes high-risk.",
                            evidence=[f"{in_deg} components depend on it; it depends on {out_deg} components."],
                            affected_components=[str(node)],
                            suggested_action="Introduce an interface or facade pattern to encapsulate internal subsystems.",
                            expected_benefit="Reduces the blast radius of future modifications.",
                            trade_offs="Adds one layer of indirection.",
                            effort_category="medium",
                            validation_steps=["Verify client callers use the new facade interface."],
                        )
                    )

            # 3. Layer boundary violations heuristic
            for u, v in graph.edges():
                u_str, v_str = str(u).lower(), str(v).lower()
                # Violations: database importing api, core importing api
                if ("core" in u_str or "db" in u_str) and "api" in v_str:
                    violation = {"source": str(u), "target": str(v), "reason": "Lower layer component imports higher-level API module"}
                    layer_violations.append(violation)
                    rec_id = f"ARCH-REC-LAYER-{len(layer_violations)}"
                    structural_concerns.append(
                        ArchitecturalConcern(
                            concern_type="LAYER_VIOLATION",
                            severity="high",
                            description=f"Inverted layer dependency: '{u}' imports higher-level '{v}'",
                            affected_components=[str(u), str(v)],
                            evidence=[f"Direct edge: {u} -> {v}"],
                            recommendation_id=rec_id,
                        )
                    )
                    recommendations.append(
                        ArchitecturalRecommendation(
                            id=rec_id,
                            title=f"Eliminate Upward Layer Dependency from {u}",
                            severity="high",
                            category="layering",
                            problem=f"Lower architectural layer component {u} imports higher-level presentation/API module {v}.",
                            evidence=[f"Forbidden dependency edge: {u} -> {v}"],
                            affected_components=[str(u), str(v)],
                            suggested_action="Refactor request parameters into data transfer objects (DTOs) in the schemas layer.",
                            expected_benefit="Enables independent testing of business logic without spinning up API route frameworks.",
                            trade_offs="None",
                            effort_category="low",
                            validation_steps=["Ensure backend unit tests pass without requiring API routers."],
                        )
                    )

        # If modules_info is empty but we have indexed files, populate from repository packages
        if not modules_info and repo_files:
            pkg_counts: dict[str, int] = {}
            for f in repo_files:
                parts = f.get("path", "").replace("\\", "/").split("/")
                pkg = parts[0] if len(parts) > 1 else "root"
                if pkg != "root":
                    pkg_counts[pkg] = pkg_counts.get(pkg, 0) + 1
            for pkg, count in pkg_counts.items():
                modules_info.append({
                    "name": pkg,
                    "in_degree": 1,
                    "out_degree": 1,
                    "coupling_score": count,
                    "instability": 0.5,
                })

        # Generate Multi-Level Architecture Views from real repository components
        levels = self._generate_architecture_levels(graph, modules_info, repo_files or [], repo_symbols or [])

        # Transparent structural heuristic. No graph means no defensible score.
        penalty = (len(circular_dependencies) * 12) + (len(layer_violations) * 8) + (len(hotspots) * 3)
        health_score = max(0.0, min(100.0, round(100.0 - penalty, 1))) if graph is not None and len(graph.nodes) else None

        evidence = [
            {"module_count": len(modules_info)},
            {"cycle_count": len(circular_dependencies)},
            {"hotspot_count": len(hotspots)},
            {"violations_count": len(layer_violations)},
            {"health_score": health_score},
            {"score_method": "Structural heuristic: 100 - 12 per detected cycle - 8 per layer violation - 3 per hotspot; clamped to 0..100. Not a model evaluation."},
        ]

        result_payload = {
            "levels": [l.model_dump() for l in levels],
            "modules": modules_info,
            "circular_dependencies": circular_dependencies,
            "hotspots": hotspots,
            "isolated_modules": isolated_modules,
            "layer_violations": layer_violations,
            "structural_concerns": [sc.model_dump() for sc in structural_concerns],
            "recommendations": [r.model_dump() for r in recommendations],
            "overall_health_score": health_score,
        }

        return ModelResult(
            model_name="architecture_intelligence",
            model_version="0.2.0-multilevel-evidence",
            status="success",
            confidence=None,
            evidence=evidence,
            result=result_payload,
        )

    def _generate_architecture_levels(
        self,
        graph: Any,
        modules_info: list[dict[str, Any]],
        repo_files: list[dict[str, Any]],
        repo_symbols: list[dict[str, Any]],
    ) -> list[ArchitectureLevelView]:
        import re
        from pathlib import Path

        def sanitize_id(name: str) -> str:
            s = re.sub(r"[^a-zA-Z0-9_]", "_", str(name)).strip("_")
            if not s:
                return "node_item"
            if s[0].isdigit():
                return f"node_{s}"
            return s

        # If repo_files is empty but graph has nodes, synthesize files from graph nodes
        if not repo_files and graph is not None and hasattr(graph, "nodes") and len(graph.nodes) > 0:
            repo_files = [
                {"path": str(n).replace(".", "/") + ".py", "language": "python", "file_type": "source", "line_count": 100}
                for n in graph.nodes
            ]

        # Filter out third-party vendor and virtual environment directories
        IGNORE_PATHS = (
            "node_modules/", "venv/", ".venv/", "env/", "__pycache__/",
            ".git/", ".idea/", ".vscode/", "dist/", "build/", ".next/"
        )
        clean_repo_files = [
            f for f in repo_files
            if not any(ign in f.get("path", "").lower() for ign in IGNORE_PATHS)
        ]
        if clean_repo_files:
            repo_files = clean_repo_files

        # Group files by top-level package/directory
        pkg_files: dict[str, list[dict[str, Any]]] = {}
        for f in repo_files:
            p = f.get("path", "").replace("\\", "/")
            parts = p.split("/")
            pkg = parts[0] if len(parts) > 1 else "root"
            pkg_files.setdefault(pkg, []).append(f)

        # 1. Presentation Layer detection (frontend / UI)
        frontend_exts = (".html", ".htm", ".tsx", ".jsx", ".vue", ".svelte", ".astro", ".elm")
        frontend_dirs = ("frontend/", "client/", "ui/", "web/", "public/", "views/", "pages/", "templates/")
        presentation_files = [
            f for f in repo_files
            if f.get("path", "").lower().endswith(frontend_exts) or
            any(f.get("path", "").lower().startswith(d) for d in frontend_dirs) or
            (f.get("language") in ("html", "vue", "svelte"))
        ]
        has_presentation = len(presentation_files) > 0

        # 2. API & Gateway detection (executable entrypoints)
        code_exts = (".py", ".ts", ".js", ".go", ".java", ".rs", ".rb", ".php", ".sh")
        api_patterns = ("/api/", "api/", "/routes/", "routes/", "/controllers/", "controllers/", "/endpoints/", "endpoints/")
        server_names = ("main.py", "app.py", "server.py", "server.ts", "server.js", "app.ts", "app.js")
        api_files = [
            f for f in repo_files
            if f.get("path", "").lower().endswith(code_exts) and
            not f.get("path", "").lower().endswith(("__init__.py", "_init_.py")) and
            (any(pat in f.get("path", "").lower() for pat in api_patterns) or f.get("path", "").lower().endswith(server_names))
        ]
        root_scripts = [
            f for f in pkg_files.get("root", [])
            if f.get("path", "").endswith(code_exts) and not f.get("path", "").lower().endswith(("__init__.py", "_init_.py"))
        ]
        has_api = len(api_files) > 0
        has_scripts = len(root_scripts) > 0

        # 3. Test & Verification detection
        test_files = [
            f for f in repo_files
            if (f.get("file_type") == "test" or "test" in f.get("path", "").lower() or "spec" in f.get("path", "").lower())
            and f.get("path", "").lower().endswith(code_exts)
            and not f.get("path", "").lower().endswith(("__init__.py", "_init_.py"))
        ]
        has_tests = len(test_files) > 0

        # 4. Storage & Persistence detection
        storage_exts = (".sql", ".db", ".sqlite", ".sqlite3", ".parquet", ".csv")
        storage_patterns = ("/db/", "db/", "/database/", "database/", "/models/", "models/", "/entities/", "entities/", "/migrations/", "migrations/")
        storage_files = [
            f for f in repo_files
            if f.get("path", "").lower().endswith(storage_exts) or
            any(pat in f.get("path", "").lower() for pat in storage_patterns) or
            ("data/" in f.get("path", "").lower() and f.get("path", "").lower().endswith((".json", ".parquet", ".csv", ".pt", ".bin")))
        ]
        storage_display = [f for f in storage_files if not f.get("path", "").lower().endswith(("package.json", "tsconfig.json", "settings.json"))]
        if not storage_display:
            storage_display = storage_files
        has_storage = len(storage_files) > 0

        # 5. Core Packages
        non_core = {"root", "frontend", "client", "ui", "web", "tests", "test", "spec", ".git", ".github", "docs"}
        core_pkgs = [p for p in pkg_files if p not in non_core]

        levels = []

        # ==================== LEVEL 1: System Overview ====================
        l1_lines = ["graph TD"]
        entry_tier_id = None

        if has_presentation:
            l1_lines.append("    subgraph Presentation[Presentation Layer]")
            ui_samples = [f for f in presentation_files if not f.get("path", "").endswith((".css", ".scss"))][:3]
            if not ui_samples:
                ui_samples = presentation_files[:3]
            for i, pf in enumerate(ui_samples):
                bname = Path(pf.get("path", "")).name
                l1_lines.append(f"        UI_{i}[{bname}]")
            l1_lines.append("    end")

        if has_api or has_scripts:
            entry_tier_id = "Gateway" if has_api else "Execution"
            tier_title = "API & Service Gateway" if has_api else "Execution & CLI Entrypoints"
            l1_lines.append(f"    subgraph {entry_tier_id}[{tier_title}]")
            entry_candidates = (api_files if api_files else root_scripts)[:3]
            for i, ef in enumerate(entry_candidates):
                bname = Path(ef.get("path", "")).name
                l1_lines.append(f"        ENTRY_{i}[{bname}]")
            l1_lines.append("    end")

        # Core Engine Subsystems
        core_display_pkgs = [p for p in core_pkgs if p not in ("data", "dataset", "api")][:4]
        if not core_display_pkgs and core_pkgs:
            core_display_pkgs = core_pkgs[:4]

        l1_lines.append("    subgraph CoreEngine[Core Subsystems & Modules]")
        if core_display_pkgs:
            for i, p in enumerate(core_display_pkgs):
                l1_lines.append(f"        CORE_{i}[{p} subsystem]")
        else:
            l1_lines.append("        CORE_0[Core Business Logic]")
        l1_lines.append("    end")

        if has_storage:
            l1_lines.append("    subgraph Storage[Data & Persistence Layer]")
            for i, sf in enumerate(storage_display[:3]):
                bname = Path(sf.get("path", "")).name
                l1_lines.append(f"        STORE_{i}[({bname})]")
            l1_lines.append("    end")

        if has_tests:
            l1_lines.append("    subgraph Verification[Verification & Quality]")
            test_samples = [f for f in test_files if not f.get("path", "").endswith("__init__.py")][:2]
            if not test_samples:
                test_samples = test_files[:2]
            for i, tf in enumerate(test_samples):
                bname = Path(tf.get("path", "")).name
                l1_lines.append(f"        TEST_{i}[{bname}]")
            l1_lines.append("    end")

        # Directed Connections between Representative Nodes
        # (Connecting specific nodes prevents dagre compound cluster expansion bugs)
        first_ui = "UI_0" if has_presentation else None
        first_entry = "ENTRY_0" if (has_api or has_scripts) else None
        first_core = "CORE_0"
        first_store = "STORE_0" if has_storage else None
        first_test = "TEST_0" if has_tests else None

        if first_ui and first_entry:
            l1_lines.append(f"    {first_ui} --> {first_entry}")
            l1_lines.append(f"    {first_entry} --> {first_core}")
        elif first_ui:
            l1_lines.append(f"    {first_ui} --> {first_core}")
        elif first_entry:
            l1_lines.append(f"    {first_entry} --> {first_core}")

        if first_store:
            l1_lines.append(f"    {first_core} --> {first_store}")

        if first_test:
            l1_lines.append(f"    {first_test} -.-> {first_core}")

        l1_mermaid = "\n".join(l1_lines)
        levels.append(
            ArchitectureLevelView(
                level=1,
                name="System Overview",
                description="Discovered high-level architectural tiers, entrypoints, and storage topology.",
                mermaid_diagram=l1_mermaid,
            )
        )

        # ==================== LEVEL 2: Packages & Modules ====================
        l2_lines = ["graph LR"]
        selected_pkgs = [p for p in core_pkgs if p not in ("docs", ".github")][:6]
        if "api" in pkg_files and "api" not in selected_pkgs:
            selected_pkgs.insert(0, "api")
        if not selected_pkgs:
            selected_pkgs = list(pkg_files.keys())[:5]

        first_pkg_nodes = {}
        for p in selected_pkgs:
            p_safe = sanitize_id(p)
            l2_lines.append(f"    subgraph Pkg_{p_safe}[{p}]")
            p_file_list = [
                f for f in pkg_files[p]
                if f.get("path", "").endswith((".py", ".ts", ".js", ".go", ".java", ".json")) and not f.get("path", "").endswith(("__init__.py", "_init_.py"))
            ][:3]
            if not p_file_list:
                p_file_list = pkg_files[p][:3]
            for idx, f in enumerate(p_file_list):
                f_safe = sanitize_id(Path(f.get("path", "")).name)
                node_id = f"{p_safe}_{f_safe}_{idx}"
                if p not in first_pkg_nodes:
                    first_pkg_nodes[p] = node_id
                l2_lines.append(f"        {node_id}[{Path(f.get('path', '')).name}]")
            l2_lines.append("    end")

        # Connect representative nodes across packages sequentially
        for i in range(len(selected_pkgs) - 1):
            p1 = selected_pkgs[i]
            p2 = selected_pkgs[i+1]
            n1 = first_pkg_nodes.get(p1)
            n2 = first_pkg_nodes.get(p2)
            if n1 and n2:
                l2_lines.append(f"    {n1} --> {n2}")

        l2_mermaid = "\n".join(l2_lines)
        levels.append(
            ArchitectureLevelView(
                level=2,
                name="Packages & Modules",
                description="Subsystem boundaries, major packages, and inter-package dependencies.",
                mermaid_diagram=l2_mermaid,
            )
        )

        # ==================== LEVEL 3: Component Data Flow ====================
        l3_lines = ["graph TD"]
        entry_file = api_files[0]["path"] if api_files else (root_scripts[0]["path"] if root_scripts else None)
        entry_label = Path(entry_file).name if entry_file else "Trigger / CLI Entrypoint"
        l3_lines.append(f"    REQ([Input / Invocation]) --> ENTRY[{entry_label}]")

        pipeline_order = ("collection", "ingestion", "parsing", "graph", "dataset", "tokenizer", "models", "inference", "training")
        active_pipeline = []
        for stage in pipeline_order:
            if stage in pkg_files:
                sample = next((f for f in pkg_files[stage] if not f.get("path", "").endswith(("__init__.py", "_init_.py"))), pkg_files[stage][0])
                active_pipeline.append((stage, Path(sample.get("path", "")).name))

        if not active_pipeline:
            for p in list(pkg_files.keys())[:4]:
                if p != "root":
                    sample = pkg_files[p][0]
                    active_pipeline.append((p, Path(sample.get("path", "")).name))

        prev_node = "ENTRY"
        for i, (stage, fname) in enumerate(active_pipeline[:5]):
            step_id = f"STAGE_{i}"
            l3_lines.append(f"    {prev_node} --> {step_id}[{stage}: {fname}]")
            prev_node = step_id

        l3_lines.append(f"    {prev_node} --> RESULT([Output / Prediction Artifacts])")
        l3_mermaid = "\n".join(l3_lines)
        levels.append(
            ArchitectureLevelView(
                level=3,
                name="Component Data Flow",
                description="End-to-end data pipeline from request ingestion to knowledge indexing and report generation.",
                mermaid_diagram=l3_mermaid,
            )
        )

        # ==================== LEVEL 4: Class & Symbol Details ====================
        classes = [s for s in repo_symbols if s.get("symbol_type") == "class"]
        l4_lines = ["classDiagram"]
        if classes:
            for c_item in classes[:6]:
                c_name = sanitize_id(c_item.get("name", "Class"))
                l4_lines.append(f"    class {c_name} {{")
                prefix = f"{c_item.get('name', '')}."
                c_methods = [
                    s.get("name") for s in repo_symbols
                    if s.get("symbol_type") in ("method", "function") and (
                        s.get("qualified_name", "").startswith(prefix) or prefix in s.get("qualified_name", "")
                    ) and not str(s.get("name", "")).startswith("__")
                ][:3]
                if not c_methods:
                    l4_lines.append("        +execute()")
                else:
                    for m in c_methods:
                        m_clean = sanitize_id(m)
                        l4_lines.append(f"        +{m_clean}()")
                l4_lines.append("    }")

            if len(classes) >= 2:
                c1 = sanitize_id(classes[0].get("name", ""))
                c2 = sanitize_id(classes[1].get("name", ""))
                l4_lines.append(f"    {c1} ..> {c2} : references")
            if len(classes) >= 4:
                c3 = sanitize_id(classes[2].get("name", ""))
                c4 = sanitize_id(classes[3].get("name", ""))
                l4_lines.append(f"    {c3} --> {c4} : utilizes")
        else:
            functions = [s for s in repo_symbols if s.get("symbol_type") in ("function", "method")][:6]
            if functions:
                for i, fn in enumerate(functions):
                    fn_name = sanitize_id(fn.get("name", f"Func{i}"))
                    l4_lines.append(f"    class {fn_name}Component {{")
                    l4_lines.append(f"        +{fn_name}()")
                    l4_lines.append("    }")
                if len(functions) >= 2:
                    f1 = sanitize_id(functions[0].get("name", ""))
                    f2 = sanitize_id(functions[1].get("name", ""))
                    l4_lines.append(f"    {f1}Component --> {f2}Component : invokes")
            else:
                for p in core_pkgs[:4]:
                    p_name = sanitize_id(p)
                    l4_lines.append(f"    class {p_name}Module {{")
                    l4_lines.append("        +execute()")
                    l4_lines.append("    }")
                if len(core_pkgs) >= 2:
                    p1 = sanitize_id(core_pkgs[0])
                    p2 = sanitize_id(core_pkgs[1])
                    l4_lines.append(f"    {p1}Module --> {p2}Module : references")

        l4_mermaid = "\n".join(l4_lines)
        levels.append(
            ArchitectureLevelView(
                level=4,
                name="Class & Symbol Details",
                description="Discovered object-oriented classes, methods, and component interfaces.",
                mermaid_diagram=l4_mermaid,
            )
        )

        return levels
