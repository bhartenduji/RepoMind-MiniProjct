import uuid
from datetime import datetime, timezone
from sqlalchemy import String, Text, Integer, Float, DateTime, JSON, Enum as SAEnum, ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .engine import Base
from app.schemas.repository import RepositorySource, RepositoryStatus
from app.schemas.common import StatusEnum
from app.core.repository_tokens import EncryptedRepositoryToken


def utcnow():
    return datetime.now(timezone.utc)


def new_uuid():
    return str(uuid.uuid4())


class RepositoryModel(Base):
    __tablename__ = "repositories"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    source: Mapped[str] = mapped_column(String(20), nullable=False)
    path: Mapped[str | None] = mapped_column(Text, nullable=True)
    url: Mapped[str | None] = mapped_column(Text, nullable=True)
    branch: Mapped[str | None] = mapped_column(String(255), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default=RepositoryStatus.REGISTERED.value)
    last_indexed_commit: Mapped[str | None] = mapped_column(String(40), nullable=True)
    file_count: Mapped[int] = mapped_column(Integer, default=0)
    symbol_count: Mapped[int] = mapped_column(Integer, default=0)
    language_distribution: Mapped[dict | None] = mapped_column(JSON, default=dict)
    index_errors: Mapped[list | None] = mapped_column(JSON, default=list)
    access_token: Mapped[str | None] = mapped_column(EncryptedRepositoryToken(), nullable=True)
    owner_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("auth_users.id"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, onupdate=utcnow)
    
    # Relationships
    files: Mapped[list["FileModel"]] = relationship(back_populates="repository", cascade="all, delete-orphan")
    jobs: Mapped[list["JobModel"]] = relationship(back_populates="repository", cascade="all, delete-orphan")


class FileModel(Base):
    __tablename__ = "files"
    __table_args__ = (
        Index("ix_files_repo_path", "repository_id", "path", unique=True),
    )
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    repository_id: Mapped[str] = mapped_column(String(36), ForeignKey("repositories.id"), nullable=False)
    path: Mapped[str] = mapped_column(Text, nullable=False)
    language: Mapped[str | None] = mapped_column(String(50), nullable=True)
    file_type: Mapped[str] = mapped_column(String(20), default="unknown")  # source, test, doc, config, generated, binary, unknown
    content_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    encoding: Mapped[str | None] = mapped_column(String(20), nullable=True)
    line_count: Mapped[int] = mapped_column(Integer, default=0)
    indexed_at_commit: Mapped[str | None] = mapped_column(String(40), nullable=True)
    parse_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, onupdate=utcnow)
    
    repository: Mapped["RepositoryModel"] = relationship(back_populates="files")
    symbols: Mapped[list["SymbolModel"]] = relationship(back_populates="file", cascade="all, delete-orphan")


class SymbolModel(Base):
    __tablename__ = "symbols"
    __table_args__ = (
        Index("ix_symbols_file_name", "file_id", "name"),
        Index("ix_symbols_repo_type", "repository_id", "symbol_type"),
    )
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    repository_id: Mapped[str] = mapped_column(String(36), ForeignKey("repositories.id"), nullable=False)
    file_id: Mapped[str] = mapped_column(String(36), ForeignKey("files.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    qualified_name: Mapped[str] = mapped_column(Text, nullable=False)  # e.g. module.Class.method
    symbol_type: Mapped[str] = mapped_column(String(30), nullable=False)  # function, class, method, interface, variable
    language: Mapped[str] = mapped_column(String(50), nullable=False)
    start_line: Mapped[int] = mapped_column(Integer, nullable=False)
    end_line: Mapped[int] = mapped_column(Integer, nullable=False)
    signature: Mapped[str | None] = mapped_column(Text, nullable=True)
    docstring: Mapped[str | None] = mapped_column(Text, nullable=True)
    parent_symbol_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("symbols.id"), nullable=True)
    stable_id: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)  # repo:file:lang:type:name
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    
    file: Mapped["FileModel"] = relationship(back_populates="symbols")


class JobModel(Base):
    __tablename__ = "jobs"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    repository_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("repositories.id"), nullable=True)
    job_type: Mapped[str] = mapped_column(String(50), nullable=False)  # indexing, analysis, workflow, verification
    status: Mapped[str] = mapped_column(String(20), default=StatusEnum.PENDING.value)
    progress: Mapped[float | None] = mapped_column(Float, nullable=True)
    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, onupdate=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    
    repository: Mapped["RepositoryModel | None"] = relationship(back_populates="jobs")


class AnalysisModel(Base):
    __tablename__ = "analyses"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    repository_id: Mapped[str] = mapped_column(String(36), ForeignKey("repositories.id"), nullable=False)
    analysis_type: Mapped[str] = mapped_column(String(50), nullable=False)
    request: Mapped[dict] = mapped_column(JSON, nullable=False)
    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default=StatusEnum.PENDING.value)
    model_version: Mapped[str | None] = mapped_column(String(100), nullable=True)
    evidence: Mapped[list | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class WorkflowModel(Base):
    __tablename__ = "workflows"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    repository_id: Mapped[str] = mapped_column(String(36), ForeignKey("repositories.id"), nullable=False)
    request: Mapped[str] = mapped_column(Text, nullable=False)
    plan: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default=StatusEnum.PENDING.value)
    agent_outputs: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    proposed_changes: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    verification_results: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    approval_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    report: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    steps_executed: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, onupdate=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

class WorkspaceResult(Base):
    """Durable API results that must survive backend restarts."""
    __tablename__ = "workspace_results"
    __table_args__ = (Index("ix_workspace_results_type_repo", "record_type", "repository_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    record_type: Mapped[str] = mapped_column(String(40), nullable=False)
    repository_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, onupdate=utcnow)
