from pydantic import BaseModel, Field
from typing import Any, Optional, Generic, TypeVar
from datetime import datetime, timezone
from enum import Enum
import uuid

T = TypeVar("T")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class StatusEnum(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"
    BLOCKED = "blocked"
    DEGRADED = "degraded"


class ServiceStatus(str, Enum):
    AVAILABLE = "available"
    UNAVAILABLE = "unavailable"
    DEGRADED = "degraded"
    NOT_CONFIGURED = "not_configured"


class HealthResponse(BaseModel):
    status: str = "healthy"
    version: str
    environment: str
    timestamp: datetime = Field(default_factory=utcnow)
    services: dict[str, ServiceStatus] = {}


class CapabilityStatus(str, Enum):
    AVAILABLE = "available"
    EXPERIMENTAL = "experimental"
    HEURISTIC = "heuristic"
    TRAINED = "trained"
    UNAVAILABLE = "unavailable"
    BLOCKED = "blocked"


class ModelCapability(BaseModel):
    name: str
    status: CapabilityStatus
    availability: ServiceStatus = ServiceStatus.UNAVAILABLE
    method: Optional[str] = None
    readiness_detail: Optional[str] = None
    version: Optional[str] = None
    description: str = ""
    limitations: list[str] = []
    engine_type: str = "analysis_engine"
    supported_languages: list[str] = []
    data_requirements: list[str] = []
    evaluation_metrics: dict[str, float] = {}
    last_execution: Optional[datetime] = None


class CapabilitiesResponse(BaseModel):
    models: list[ModelCapability] = []
    agents: list[str] = []
    services: dict[str, ServiceStatus] = {}
    supported_languages: list[str] = []
    llm_configuration: Optional[dict[str, str]] = None


class LLMExplanation(BaseModel):
    status: str
    provider: Optional[str] = None
    model: Optional[str] = None
    text: Optional[str] = None


class ErrorResponse(BaseModel):
    error: str
    message: str
    details: dict[str, Any] = {}
    timestamp: datetime = Field(default_factory=utcnow)


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int = 1
    page_size: int = 20
    has_more: bool = False


class JobResponse(BaseModel):
    job_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    status: StatusEnum = StatusEnum.PENDING
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: Optional[datetime] = None
    result: Optional[dict[str, Any]] = None
    error: Optional[str] = None
    progress: Optional[float] = None
