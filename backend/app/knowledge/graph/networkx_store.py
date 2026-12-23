import asyncio
import json
from pathlib import Path
from typing import Any
import networkx as nx

from app.core.logging import get_logger
from app.knowledge.graph.interface import GraphStore, GraphNode, GraphEdge, GraphQueryResult

logger = get_logger("knowledge.graph.networkx")


class NetworkXGraphStore(GraphStore):
    """In-memory GraphStore backed by NetworkX MultiDiGraph (development fallback)."""

    def __init__(self, snapshot_path: str | Path | None = None):
        self._graph = nx.MultiDiGraph()
        self._lock = asyncio.Lock()
        self._snapshot_path = Path(snapshot_path) if snapshot_path else Path("./artifacts/graph_snapshot.json")
        self._initialized = False

    @property
    def graph(self) -> nx.MultiDiGraph:
        return self._graph

    async def initialize(self) -> None:
        async with self._lock:
            logger.warning(
                "Using in-memory NetworkX graph store (development fallback). "
                "Data will not persist across restarts unless explicitly saved."
            )
            if self._snapshot_path.exists():
                try:
                    await self._load_from_disk()
                    logger.info(f"Loaded graph snapshot from {self._snapshot_path}")
                except Exception as e:
                    logger.warning(f"Failed to load snapshot from {self._snapshot_path}: {e}")
            self._initialized = True

    async def add_node(self, node: GraphNode) -> None:
        async with self._lock:
            self._add_node_unlocked(node)

    def _add_node_unlocked(self, node: GraphNode) -> None:
        self._graph.add_node(
            node.id,
            label=node.label,
            properties=dict(node.properties),
        )

    async def add_edge(self, edge: GraphEdge) -> None:
        async with self._lock:
            self._add_edge_unlocked(edge)

    def _add_edge_unlocked(self, edge: GraphEdge) -> None:
        if not self._graph.has_node(edge.source_id):
            self._graph.add_node(edge.source_id, label="Unknown", properties={})
        if not self._graph.has_node(edge.target_id):
            self._graph.add_node(edge.target_id, label="Unknown", properties={})

        self._graph.add_edge(
            edge.source_id,
            edge.target_id,
            key=f"{edge.relationship}_{len(self._graph.get_edge_data(edge.source_id, edge.target_id) or {})}",
            relationship=edge.relationship,
            properties=dict(edge.properties),
        )

    async def add_nodes_batch(self, nodes: list[GraphNode]) -> None:
        async with self._lock:
            for node in nodes:
                self._add_node_unlocked(node)

    async def add_edges_batch(self, edges: list[GraphEdge]) -> None:
        async with self._lock:
            for edge in edges:
                self._add_edge_unlocked(edge)

    async def get_node(self, node_id: str) -> GraphNode | None:
        async with self._lock:
            if not self._graph.has_node(node_id):
                return None
            data = self._graph.nodes[node_id]
            return GraphNode(
                id=node_id,
                label=data.get("label", ""),
                properties=dict(data.get("properties", {})),
            )

    async def get_neighbors(
        self, node_id: str, relationship: str | None = None, direction: str = "both"
    ) -> GraphQueryResult:
        async with self._lock:
            if not self._graph.has_node(node_id):
                return GraphQueryResult()

            neighbor_ids: set[str] = set()
            edges: list[GraphEdge] = []

            # Outgoing edges (node_id -> target)
            if direction in ("out", "both"):
                for _, target, key, data in self._graph.out_edges(node_id, keys=True, data=True):
                    rel = data.get("relationship", "")
                    if relationship is None or rel == relationship:
                        neighbor_ids.add(target)
                        edges.append(
                            GraphEdge(
                                source_id=node_id,
                                target_id=target,
                                relationship=rel,
                                properties=dict(data.get("properties", {})),
                            )
                        )

            # Incoming edges (source -> node_id)
            if direction in ("in", "both"):
                for source, _, key, data in self._graph.in_edges(node_id, keys=True, data=True):
                    rel = data.get("relationship", "")
                    if relationship is None or rel == relationship:
                        neighbor_ids.add(source)
                        edges.append(
                            GraphEdge(
                                source_id=source,
                                target_id=node_id,
                                relationship=rel,
                                properties=dict(data.get("properties", {})),
                            )
                        )

            nodes: list[GraphNode] = []
            for nid in neighbor_ids:
                ndata = self._graph.nodes[nid]
                nodes.append(
                    GraphNode(
                        id=nid,
                        label=ndata.get("label", ""),
                        properties=dict(ndata.get("properties", {})),
                    )
                )

            return GraphQueryResult(
                nodes=nodes,
                edges=edges,
                metadata={"root_id": node_id, "direction": direction, "relationship": relationship},
            )

    async def query_subgraph(self, root_id: str, max_depth: int = 2) -> GraphQueryResult:
        async with self._lock:
            if not self._graph.has_node(root_id):
                return GraphQueryResult()

            root_data = self._graph.nodes[root_id]
            root_repository_id = (
                root_id if root_data.get("label") == "Repository"
                else root_data.get("properties", {}).get("repository_id")
            )

            def same_repository(node_id: str) -> bool:
                if not root_repository_id:
                    return True
                if node_id == root_id:
                    return True
                return self._graph.nodes[node_id].get("properties", {}).get("repository_id") == root_repository_id

            visited: set[str] = {root_id}
            current_layer: set[str] = {root_id}

            for _ in range(max_depth):
                next_layer: set[str] = set()
                for nid in current_layer:
                    # Explore in both directions
                    succ = set(self._graph.successors(nid))
                    pred = set(self._graph.predecessors(nid))
                    for neighbor in (succ | pred):
                        if neighbor not in visited and same_repository(neighbor):
                            visited.add(neighbor)
                            next_layer.add(neighbor)
                current_layer = next_layer
                if not current_layer:
                    break

            # Collect all nodes
            nodes: list[GraphNode] = []
            for nid in visited:
                ndata = self._graph.nodes[nid]
                nodes.append(
                    GraphNode(
                        id=nid,
                        label=ndata.get("label", ""),
                        properties=dict(ndata.get("properties", {})),
                    )
                )

            # Collect all edges between any pair of visited nodes
            edges: list[GraphEdge] = []
            for u in visited:
                for _, v, key, data in self._graph.out_edges(u, keys=True, data=True):
                    if v in visited:
                        edges.append(
                            GraphEdge(
                                source_id=u,
                                target_id=v,
                                relationship=data.get("relationship", ""),
                                properties=dict(data.get("properties", {})),
                            )
                        )

            return GraphQueryResult(
                nodes=nodes,
                edges=edges,
                metadata={"root_id": root_id, "max_depth": max_depth, "node_count": len(nodes)},
            )

    async def find_paths(
        self, source_id: str, target_id: str, max_depth: int = 5
    ) -> list[list[str]]:
        async with self._lock:
            if not self._graph.has_node(source_id) or not self._graph.has_node(target_id):
                return []
            try:
                paths = list(nx.all_simple_paths(self._graph, source=source_id, target=target_id, cutoff=max_depth))
                return paths
            except Exception:
                return []

    async def delete_node(self, node_id: str) -> None:
        async with self._lock:
            if self._graph.has_node(node_id):
                self._graph.remove_node(node_id)

    async def delete_nodes_by_property(self, label: str, key: str, value: Any) -> int:
        async with self._lock:
            to_remove: list[str] = []
            for nid, data in self._graph.nodes(data=True):
                nlabel = data.get("label", "")
                if label and nlabel != label:
                    continue
                props = data.get("properties", {})
                if props.get(key) == value or data.get(key) == value or (key == "id" and nid == value):
                    to_remove.append(nid)

            for nid in to_remove:
                self._graph.remove_node(nid)

            return len(to_remove)

    async def get_statistics(self) -> dict[str, Any]:
        async with self._lock:
            nodes_by_label: dict[str, int] = {}
            for _, data in self._graph.nodes(data=True):
                lbl = data.get("label", "Unknown")
                nodes_by_label[lbl] = nodes_by_label.get(lbl, 0) + 1

            edges_by_relationship: dict[str, int] = {}
            for _, _, data in self._graph.edges(data=True):
                rel = data.get("relationship", "Unknown")
                edges_by_relationship[rel] = edges_by_relationship.get(rel, 0) + 1

            return {
                "total_nodes": self._graph.number_of_nodes(),
                "total_edges": self._graph.number_of_edges(),
                "nodes_by_label": nodes_by_label,
                "edges_by_relationship": edges_by_relationship,
                "backend": "networkx",
            }

    async def save_snapshot(self, path: str | Path | None = None) -> None:
        async with self._lock:
            target_path = Path(path) if path else self._snapshot_path
            target_path.parent.mkdir(parents=True, exist_ok=True)
            data = {
                "nodes": [
                    {
                        "id": nid,
                        "label": d.get("label", ""),
                        "properties": d.get("properties", {}),
                    }
                    for nid, d in self._graph.nodes(data=True)
                ],
                "edges": [
                    {
                        "source_id": u,
                        "target_id": v,
                        "relationship": d.get("relationship", ""),
                        "properties": d.get("properties", {}),
                    }
                    for u, v, d in self._graph.edges(data=True)
                ],
            }
            with open(target_path, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2, default=str)
            logger.info(f"Saved NetworkX graph snapshot with {len(data['nodes'])} nodes to {target_path}")

    async def _load_from_disk(self) -> None:
        if not self._snapshot_path.exists():
            return
        with open(self._snapshot_path, "r", encoding="utf-8") as f:
            data = json.load(f)

        self._graph.clear()
        for n in data.get("nodes", []):
            self._add_node_unlocked(GraphNode(id=n["id"], label=n["label"], properties=n.get("properties", {})))
        for e in data.get("edges", []):
            self._add_edge_unlocked(
                GraphEdge(
                    source_id=e["source_id"],
                    target_id=e["target_id"],
                    relationship=e["relationship"],
                    properties=e.get("properties", {}),
                )
            )

    async def close(self) -> None:
        logger.debug("NetworkXGraphStore closed")
