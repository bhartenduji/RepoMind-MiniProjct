from abc import ABC, abstractmethod
from typing import Any, Optional
from dataclasses import dataclass, field
from enum import Enum


class NodeLabel(str, Enum):
    REPOSITORY = "Repository"
    FILE = "File"
    MODULE = "Module"
    CLASS = "Class"
    INTERFACE = "Interface"
    FUNCTION = "Function"
    TEST = "Test"
    API_ROUTE = "APIRoute"
    DATABASE_ENTITY = "DatabaseEntity"
    TABLE = "Table"
    CONFIG_FILE = "ConfigFile"
    COMMIT = "Commit"
    CONTRIBUTOR = "Contributor"


class RelationshipType(str, Enum):
    CONTAINS = "CONTAINS"
    DEFINES = "DEFINES"
    IMPORTS = "IMPORTS"
    CALLS = "CALLS"
    INHERITS = "INHERITS"
    IMPLEMENTS = "IMPLEMENTS"
    EXPOSES_ROUTE = "EXPOSES_ROUTE"
    READS_FROM = "READS_FROM"
    WRITES_TO = "WRITES_TO"
    REFERENCES_CONFIG = "REFERENCES_CONFIG"
    TESTS = "TESTS"
    MODIFIES = "MODIFIES"
    AUTHORED = "AUTHORED"
    DEPENDS_ON = "DEPENDS_ON"
    RELATED_TO = "RELATED_TO"


@dataclass
class GraphNode:
    id: str
    label: str  # Repository, File, Module, Class, Function, Test, APIRoute, DatabaseEntity, etc.
    properties: dict[str, Any] = field(default_factory=dict)
    provenance: str = "observed"  # "observed", "calculated", "inferred", "model_generated"
    confidence: float = 1.0


@dataclass
class GraphEdge:
    source_id: str
    target_id: str
    relationship: str  # CONTAINS, DEFINES, IMPORTS, CALLS, EXPOSES_ROUTE, READS_FROM, etc.
    properties: dict[str, Any] = field(default_factory=dict)
    provenance: str = "observed"
    confidence: float = 1.0


@dataclass
class GraphQueryResult:
    nodes: list[GraphNode] = field(default_factory=list)
    edges: list[GraphEdge] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


class GraphStore(ABC):
    @abstractmethod
    async def initialize(self) -> None: ...

    @abstractmethod
    async def add_node(self, node: GraphNode) -> None: ...

    @abstractmethod
    async def add_edge(self, edge: GraphEdge) -> None: ...

    @abstractmethod
    async def add_nodes_batch(self, nodes: list[GraphNode]) -> None: ...

    @abstractmethod
    async def add_edges_batch(self, edges: list[GraphEdge]) -> None: ...

    @abstractmethod
    async def get_node(self, node_id: str) -> GraphNode | None: ...

    @abstractmethod
    async def get_neighbors(
        self, node_id: str, relationship: str | None = None, direction: str = "both"
    ) -> GraphQueryResult: ...

    @abstractmethod
    async def query_subgraph(self, root_id: str, max_depth: int = 2) -> GraphQueryResult: ...

    @abstractmethod
    async def find_paths(
        self, source_id: str, target_id: str, max_depth: int = 5
    ) -> list[list[str]]: ...

    @abstractmethod
    async def delete_node(self, node_id: str) -> None: ...

    @abstractmethod
    async def delete_nodes_by_property(self, label: str, key: str, value: Any) -> int: ...

    @abstractmethod
    async def get_statistics(self) -> dict[str, Any]: ...

    @abstractmethod
    async def close(self) -> None: ...
