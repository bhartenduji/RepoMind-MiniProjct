import re
from typing import Any

from app.core.logging import get_logger
from app.core.errors import ServiceUnavailableError
from app.knowledge.graph.interface import GraphStore, GraphNode, GraphEdge, GraphQueryResult

logger = get_logger("knowledge.graph.neo4j")


class Neo4jGraphStore(GraphStore):
    """Production GraphStore implementation backed by Neo4j async driver."""

    def __init__(self, uri: str, user: str = "", password: str = ""):
        self.uri = uri
        self.user = user
        self.password = password
        self._driver = None

    def _sanitize_identifier(self, identifier: str, default: str = "Node") -> str:
        cleaned = re.sub(r"[^A-Za-z0-9_]", "", identifier)
        return cleaned if cleaned else default

    async def initialize(self) -> None:
        try:
            from neo4j import AsyncGraphDatabase
        except ImportError as e:
            raise ServiceUnavailableError("neo4j Python package is not installed") from e

        try:
            auth = (self.user, self.password) if self.user and self.password else None
            self._driver = AsyncGraphDatabase.driver(
                self.uri, auth=auth, connection_timeout=3, connection_acquisition_timeout=5
            )
            await self._driver.verify_connectivity()
            logger.info(f"Connected to Neo4j at {self.uri}")

            # Create index/constraint on node id
            async with self._driver.session() as session:
                result = await session.run(
                    "CREATE CONSTRAINT node_id_unique IF NOT EXISTS FOR (n:Node) REQUIRE n.id IS UNIQUE"
                )
                await result.consume()
                result = await session.run(
                    "CREATE INDEX node_repository_id IF NOT EXISTS FOR (n:Node) ON (n.repository_id)"
                )
                await result.consume()
        except Exception as e:
            logger.error(f"Failed to connect to Neo4j: {e}")
            if self._driver:
                await self._driver.close()
                self._driver = None
            raise ServiceUnavailableError(f"Neo4j is unavailable at {self.uri}: {e}") from e

    async def _get_session(self):
        if not self._driver:
            raise ServiceUnavailableError("Neo4j driver is not initialized")
        return self._driver.session()

    async def check_connectivity(self) -> None:
        async with await self._get_session() as session:
            result = await session.run("RETURN 1")
            await result.consume()

    async def add_node(self, node: GraphNode) -> None:
        label = self._sanitize_identifier(node.label, default="Node")
        query = f"""
        MERGE (n:Node {{id: $id}})
        SET n:{label}, n += $properties
        """
        async with await self._get_session() as session:
            result = await session.run(query, id=node.id, properties=node.properties)
            await result.consume()

    async def add_edge(self, edge: GraphEdge) -> None:
        rel = self._sanitize_identifier(edge.relationship, default="RELATED")
        query = f"""
        MERGE (s:Node {{id: $source_id}})
        MERGE (t:Node {{id: $target_id}})
        MERGE (s)-[r:{rel}]->(t)
        SET r += $properties
        """
        async with await self._get_session() as session:
            result = await session.run(
                query,
                source_id=edge.source_id,
                target_id=edge.target_id,
                properties=edge.properties,
            )
            await result.consume()

    async def add_nodes_batch(self, nodes: list[GraphNode]) -> None:
        if not nodes:
            return
        # Group by label to execute efficient parameterized Cypher
        by_label: dict[str, list[dict[str, Any]]] = {}
        for n in nodes:
            lbl = self._sanitize_identifier(n.label, default="Node")
            by_label.setdefault(lbl, []).append({"id": n.id, "properties": n.properties})

        async with await self._get_session() as session:
            for lbl, items in by_label.items():
                query = f"""
                UNWIND $batch AS item
                MERGE (n:Node {{id: item.id}})
                SET n:{lbl}, n += item.properties
                """
                result = await session.run(query, batch=items)
                await result.consume()

    async def add_edges_batch(self, edges: list[GraphEdge]) -> None:
        if not edges:
            return
        by_rel: dict[str, list[dict[str, Any]]] = {}
        for e in edges:
            rel = self._sanitize_identifier(e.relationship, default="RELATED")
            by_rel.setdefault(rel, []).append(
                {
                    "source_id": e.source_id,
                    "target_id": e.target_id,
                    "properties": e.properties,
                }
            )

        async with await self._get_session() as session:
            for rel, items in by_rel.items():
                query = f"""
                UNWIND $batch AS item
                MERGE (s:Node {{id: item.source_id}})
                MERGE (t:Node {{id: item.target_id}})
                MERGE (s)-[r:{rel}]->(t)
                SET r += item.properties
                """
                result = await session.run(query, batch=items)
                await result.consume()

    async def get_node(self, node_id: str) -> GraphNode | None:
        query = """
        MATCH (n:Node {id: $id})
        RETURN n.id AS id, labels(n) AS labels, properties(n) AS properties
        """
        async with await self._get_session() as session:
            result = await session.run(query, id=node_id)
            record = await result.single()
            if not record:
                return None
            labels = [lbl for lbl in record["labels"] if lbl != "Node"]
            label = labels[0] if labels else "Node"
            props = dict(record["properties"])
            props.pop("id", None)
            return GraphNode(id=record["id"], label=label, properties=props)

    async def get_neighbors(
        self, node_id: str, relationship: str | None = None, direction: str = "both"
    ) -> GraphQueryResult:
        rel_clause = f":{self._sanitize_identifier(relationship)}" if relationship else ""
        if direction == "out":
            pattern = f"(root)-[r{rel_clause}]->(neighbor)"
        elif direction == "in":
            pattern = f"(root)<-[r{rel_clause}]-(neighbor)"
        else:
            pattern = f"(root)-[r{rel_clause}]-(neighbor)"

        query = f"""
        MATCH (root:Node {{id: $node_id}})
        MATCH {pattern}
        RETURN
            neighbor.id AS neighbor_id,
            labels(neighbor) AS neighbor_labels,
            properties(neighbor) AS neighbor_props,
            type(r) AS rel_type,
            properties(r) AS rel_props,
            startNode(r).id AS source_id,
            endNode(r).id AS target_id
        """
        nodes_dict: dict[str, GraphNode] = {}
        edges: list[GraphEdge] = []

        async with await self._get_session() as session:
            result = await session.run(query, node_id=node_id)
            records = await result.data()
            for rec in records:
                nid = rec["neighbor_id"]
                if nid not in nodes_dict:
                    labels = [lbl for lbl in rec["neighbor_labels"] if lbl != "Node"]
                    lbl = labels[0] if labels else "Node"
                    nprops = dict(rec["neighbor_props"])
                    nprops.pop("id", None)
                    nodes_dict[nid] = GraphNode(id=nid, label=lbl, properties=nprops)

                edges.append(
                    GraphEdge(
                        source_id=rec["source_id"],
                        target_id=rec["target_id"],
                        relationship=rec["rel_type"],
                        properties=rec["rel_props"],
                    )
                )

        return GraphQueryResult(
            nodes=list(nodes_dict.values()),
            edges=edges,
            metadata={"root_id": node_id, "direction": direction, "relationship": relationship},
        )

    async def query_subgraph(self, root_id: str, max_depth: int = 2) -> GraphQueryResult:
        async def read_subgraph(tx) -> GraphQueryResult:
            root = await tx.run("MATCH (n:Node {id: $id}) RETURN labels(n) AS labels", id=root_id)
            root_record = await root.single()
            if not root_record:
                return GraphQueryResult()

            is_repository = "Repository" in root_record["labels"]
            if is_repository:
                # The repository_id index gives the complete repository graph without
                # repeatedly traversing dense dependency and symbol connections.
                node_result = await tx.run(
                    """MATCH (n:Node {repository_id: $repository_id})
                    RETURN n.id AS id, labels(n) AS labels, properties(n) AS properties""",
                    repository_id=root_id,
                )
            else:
                visited = {root_id}
                frontier = {root_id}
                for _ in range(max_depth):
                    result = await tx.run(
                        """UNWIND $frontier AS id
                        MATCH (:Node {id: id})--(neighbor:Node)
                        RETURN DISTINCT neighbor.id AS id""",
                        frontier=list(frontier),
                    )
                    frontier = {record["id"] async for record in result} - visited
                    if not frontier:
                        break
                    visited.update(frontier)
                ids = list(visited)
                node_result = await tx.run(
                    """UNWIND $ids AS id
                    MATCH (n:Node {id: id})
                    RETURN n.id AS id, labels(n) AS labels, properties(n) AS properties""",
                    ids=ids,
                )
            nodes = []
            async for record in node_result:
                properties = record["properties"]
                properties.pop("id", None)
                label = next((name for name in record["labels"] if name != "Node"), "Node")
                nodes.append(GraphNode(id=record["id"], label=label, properties=properties))

            if is_repository:
                edge_result = await tx.run(
                    """MATCH (source:Node {repository_id: $repository_id})-[r]->(target:Node {repository_id: $repository_id})
                    RETURN source.id AS source, target.id AS target,
                           type(r) AS relationship, properties(r) AS properties""",
                    repository_id=root_id,
                )
            else:
                edge_result = await tx.run(
                    """UNWIND $ids AS id
                    MATCH (source:Node {id: id})-[r]->(target:Node)
                    WHERE target.id IN $ids
                    RETURN source.id AS source, target.id AS target,
                           type(r) AS relationship, properties(r) AS properties""",
                    ids=ids,
                )
            edges = [
                GraphEdge(
                    source_id=record["source"], target_id=record["target"],
                    relationship=record["relationship"], properties=record["properties"],
                )
                async for record in edge_result
            ]
            return GraphQueryResult(
                nodes=nodes,
                edges=edges,
                metadata={"root_id": root_id, "max_depth": max_depth, "node_count": len(nodes)},
            )

        async with await self._get_session() as session:
            return await session.execute_read(read_subgraph)

    async def find_paths(
        self, source_id: str, target_id: str, max_depth: int = 5
    ) -> list[list[str]]:
        query = f"""
        MATCH p = (s:Node {{id: $source_id}})-[*1..{int(max_depth)}]->(t:Node {{id: $target_id}})
        RETURN [node in nodes(p) | node.id] AS path
        """
        paths: list[list[str]] = []
        async with await self._get_session() as session:
            result = await session.run(query, source_id=source_id, target_id=target_id)
            records = await result.data()
            for rec in records:
                paths.append(rec["path"])
        return paths

    async def delete_node(self, node_id: str) -> None:
        query = "MATCH (n:Node {id: $id}) DETACH DELETE n"
        async with await self._get_session() as session:
            result = await session.run(query, id=node_id)
            await result.consume()

    async def delete_nodes_by_property(self, label: str, key: str, value: Any) -> int:
        lbl_clause = f":{self._sanitize_identifier(label)}" if label and label != "Node" else ""
        sanitized_key = self._sanitize_identifier(key, default="prop")
        query = f"""
        MATCH (n:Node{lbl_clause})
        WHERE n.{sanitized_key} = $value
        DETACH DELETE n
        RETURN count(*) AS cnt
        """
        async with await self._get_session() as session:
            result = await session.run(query, value=value)
            rec = await result.single()
            return rec["cnt"] if rec else 0

    async def get_statistics(self) -> dict[str, Any]:
        async with await self._get_session() as session:
            n_res = await session.run("MATCH (n:Node) RETURN count(n) AS count")
            total_nodes = (await n_res.single())["count"]

            e_res = await session.run("MATCH (:Node)-[r]->(:Node) RETURN count(r) AS count")
            total_edges = (await e_res.single())["count"]

            labels_res = await session.run(
                "MATCH (n:Node) UNWIND labels(n) AS lbl "
                "WITH lbl WHERE lbl <> 'Node' RETURN lbl, count(*) AS count"
            )
            nodes_by_label = {r["lbl"]: r["count"] for r in await labels_res.data()}

            rels_res = await session.run(
                "MATCH (:Node)-[r]->(:Node) RETURN type(r) AS rel, count(*) AS count"
            )
            edges_by_rel = {r["rel"]: r["count"] for r in await rels_res.data()}

            return {
                "total_nodes": total_nodes,
                "total_edges": total_edges,
                "nodes_by_label": nodes_by_label,
                "edges_by_relationship": edges_by_rel,
                "backend": "neo4j",
            }

    async def close(self) -> None:
        if self._driver:
            await self._driver.close()
            self._driver = None
            logger.info("Neo4j driver closed")
