from pydantic import BaseModel, Field, field_validator
from typing import Optional
from datetime import datetime
from enum import Enum
import uuid
import re
from urllib.parse import urlsplit


class RepositorySource(str, Enum):
    LOCAL = "local"
    GIT_URL = "git_url"
    GITHUB = "github"


class RepositoryStatus(str, Enum):
    REGISTERED = "registered"
    INDEXING = "indexing"
    INDEXED = "indexed"
    INDEX_FAILED = "index_failed"
    STALE = "stale"
    REMOVED = "removed"


class RepositoryCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    source: RepositorySource
    path: Optional[str] = None
    url: Optional[str] = None
    branch: Optional[str] = None
    description: Optional[str] = None
    access_token: Optional[str] = None
    
    @field_validator("path")
    @classmethod
    def validate_path(cls, v: Optional[str]) -> Optional[str]:
        if v:
            # Prevent path traversal
            if ".." in v:
                raise ValueError("Path traversal not allowed")
        return v
    
    @field_validator("url")
    @classmethod
    def validate_url(cls, v: Optional[str]) -> Optional[str]:
        if not v:
            return v
        if re.match(r'^(?:https?://|git@[^:/\s]+:.+|ssh://)', v, re.IGNORECASE) is None:
            raise ValueError("Invalid git URL format")
        if v.lower().startswith("ssh://"):
            try:
                parsed = urlsplit(v)
                parsed.port
            except ValueError as exc:
                raise ValueError("Invalid SSH git URL format") from exc
            if not parsed.hostname or not parsed.path.strip("/") or parsed.password is not None:
                raise ValueError("SSH git URLs require a host and repository path and cannot contain a password")
        return v


class RepositoryUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    branch: Optional[str] = None
    access_token: Optional[str] = None
    url: Optional[str] = None
    path: Optional[str] = None


class RepositoryIndexRequest(BaseModel):
    access_token: Optional[str] = None
    branch: Optional[str] = None


class RepositoryResponse(BaseModel):
    id: str
    name: str
    source: RepositorySource
    path: Optional[str] = None
    url: Optional[str] = None
    branch: Optional[str] = None
    description: Optional[str] = None
    status: RepositoryStatus = RepositoryStatus.REGISTERED
    last_indexed_commit: Optional[str] = None
    file_count: int = 0
    symbol_count: int = 0
    language_distribution: dict[str, int] = {}
    created_at: datetime
    updated_at: Optional[datetime] = None
    index_errors: list[str] = []
    has_access_token: bool = False
    is_demo: bool = False


class RepositoryListResponse(BaseModel):
    repositories: list[RepositoryResponse]
    total: int


class RepositoryFileItem(BaseModel):
    id: str
    path: str
    language: Optional[str] = None
    file_type: str = "unknown"
    size_bytes: int = 0
    line_count: int = 0
    symbol_count: int = 0
    parse_error: Optional[str] = None
    indexed_at_commit: Optional[str] = None
    created_at: datetime


class RepositoryFilesResponse(BaseModel):
    repository_id: str
    files: list[RepositoryFileItem]
    total: int


class RepositorySummary(BaseModel):
    id: str
    name: str
    file_count: int = 0
    symbol_count: int = 0
    language_distribution: dict[str, int] = {}
    module_count: int = 0
    test_file_count: int = 0
    parse_errors: int = 0
    last_indexed_commit: Optional[str] = None
    dependency_hotspots: list[str] = []
    index_status: RepositoryStatus = RepositoryStatus.REGISTERED
    index_job_id: Optional[str] = None
    indexed_at: Optional[datetime] = None
    metric_version: str = "repository_summary_v1"
    metric_definitions: dict[str, dict[str, Optional[str]]] = Field(default_factory=dict)


class ArchitectureNode(BaseModel):
    id: str
    label: str
    properties: dict = {}


class ArchitectureEdge(BaseModel):
    source_id: str
    target_id: str
    relationship: str
    properties: dict = {}


class ArchitectureStatistics(BaseModel):
    total_nodes: int = 0
    total_edges: int = 0
    node_counts_by_type: dict[str, int] = {}
    edge_counts_by_type: dict[str, int] = {}


class RepositoryArchitectureResponse(BaseModel):
    repository_id: str
    graph_state: str = "ready"
    indexed_commit: Optional[str] = None
    index_status: str = "registered"
    index_job_id: Optional[str] = None
    indexed_at: Optional[datetime] = None
    metric_version: str = "repository_architecture_v1"
    metric_definitions: dict[str, dict[str, Optional[str]]] = Field(default_factory=dict)
    graph_depth_limit: int = 5
    nodes: list[ArchitectureNode] = []
    edges: list[ArchitectureEdge] = []
    statistics: ArchitectureStatistics = ArchitectureStatistics()

