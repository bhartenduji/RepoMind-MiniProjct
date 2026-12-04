from typing import Optional
import asyncio
from copy import deepcopy

from app.core.config import Settings, get_settings
from app.core.logging import get_logger
from app.knowledge.graph.interface import GraphStore, GraphNode, GraphEdge
from app.knowledge.graph.neo4j_store import Neo4jGraphStore
from app.knowledge.graph.networkx_store import NetworkXGraphStore

logger = get_logger("knowledge.graph.factory")


class TemporaryGraphStore(NetworkXGraphStore):
    """Keep serving the local snapshot until a configured Neo4j server starts."""

    def __init__(self, snapshot_path):
        super().__init__(snapshot_path)
        self._handoff = asyncio.Lock()
        self._pending = []
        self._primary = None

    async def _write(self, method, *args):
        async with self._handoff:
            if self._primary is not None:
                return await getattr(self._primary, method)(*args)
            result = await getattr(super(), method)(*args)
            self._pending.append((method, deepcopy(args)))
            return result

    async def add_node(self, node: GraphNode):
        await self._write("add_node", node)

    async def add_edge(self, edge: GraphEdge):
        await self._write("add_edge", edge)

    async def add_nodes_batch(self, nodes: list[GraphNode]):
        await self._write("add_nodes_batch", nodes)

    async def add_edges_batch(self, edges: list[GraphEdge]):
        await self._write("add_edges_batch", edges)

    async def delete_node(self, node_id: str):
        await self._write("delete_node", node_id)

    async def delete_nodes_by_property(self, label, key, value):
        return await self._write("delete_nodes_by_property", label, key, value)

    async def reconnect(self, primary: GraphStore):
        async with self._handoff:
            for method, args in self._pending:
                await getattr(primary, method)(*args)
            self._primary = primary
            self._pending.clear()


async def connect_neo4j(settings: Settings) -> Neo4jGraphStore:
    store = Neo4jGraphStore(settings.neo4j_uri, settings.neo4j_user or "", settings.neo4j_password or "")
    await store.initialize()
    return store


async def create_graph_store(settings: Optional[Settings] = None) -> GraphStore:
    """Factory creating a GraphStore, falling back to NetworkX if Neo4j is unavailable or not configured."""
    if settings is None:
        settings = get_settings()

    if settings.neo4j_uri:
        try:
            store = await connect_neo4j(settings)
            logger.info("Initialized Neo4j graph store")
            return store
        except Exception as e:
            logger.warning(f"Neo4j unavailable ({e}), falling back to NetworkX")

    snapshot_path = settings.artifacts_dir / "graph_snapshot.json"
    store = TemporaryGraphStore(snapshot_path) if settings.neo4j_uri else NetworkXGraphStore(snapshot_path)
    await store.initialize()
    return store
