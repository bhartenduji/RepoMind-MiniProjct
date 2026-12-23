from pydantic_settings import BaseSettings
from pydantic import Field
from pathlib import Path
from typing import Optional
import enum


class Environment(str, enum.Enum):
    DEVELOPMENT = "development"
    STAGING = "staging"
    PRODUCTION = "production"


class Settings(BaseSettings):
    app_name: str = "RepoMind"
    app_version: str = "0.1.0"
    environment: Environment = Environment.DEVELOPMENT
    debug: bool = True
    
    # API
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    api_prefix: str = "/api/v1"
    
    # Database
    database_url: str = "sqlite+aiosqlite:///./repomind.db"
    
    # Neo4j
    neo4j_uri: Optional[str] = None
    neo4j_user: Optional[str] = None
    neo4j_password: Optional[str] = None
    
    # Vector Store
    faiss_index_path: str = "./artifacts/faiss_index"
    embedding_model: str = "all-MiniLM-L6-v2"
    
    # Patch Intelligence
    patch_model_checkpoint: Optional[str] = "./artifacts/patch_model/patch_classifier.pt"
    patch_model_tokenizer: Optional[str] = "./artifacts/patch_model/vocab.json"
    patch_model_scaler: Optional[str] = None
    
    # LLM
    llm_provider: Optional[str] = None
    llm_api_key: Optional[str] = None
    llm_model_name: Optional[str] = None

    # Optional single-workspace authentication
    auth_required: bool = False
    auth_origin: str = "http://localhost:5173"
    auth_secret: Optional[str] = None
    repository_token_secret: Optional[str] = None
    repository_token_previous_secret: Optional[str] = None
    auth_allowed_emails: str = ""
    auth_open_registration: bool = False
    auth_github_public: bool = False
    auth_bootstrap_admin_id: str = ""
    demo_repository_enabled: bool = False
    google_client_id: Optional[str] = None
    google_client_secret: Optional[str] = None
    github_client_id: Optional[str] = None
    github_client_secret: Optional[str] = None
    smtp_host: Optional[str] = None
    smtp_port: int = 587
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_from: Optional[str] = None
    
    # GitHub
    github_token: Optional[str] = None
    
    # Sandbox
    docker_sandbox_enabled: bool = True
    sandbox_runner_socket: Optional[str] = None
    sandbox_health_socket: Optional[str] = None
    local_sandbox_fallback: bool = False
    sandbox_timeout_seconds: int = 60
    sandbox_memory_limit: str = "512m"
    sandbox_cpu_limit: float = 1.0
    
    # Logging
    log_level: str = "INFO"
    
    # Workflow
    workflow_max_steps: int = 50
    workflow_timeout_seconds: int = 300
    agent_max_iterations: int = 10
    
    # Paths
    artifacts_dir: Path = Path("./artifacts")
    datasets_dir: Path = Path("./datasets")
    repos_dir: Path = Path("./repos")
    
    model_config = {"env_file": ".env", "env_file_encoding": "utf-8", "extra": "ignore"}


def get_settings() -> Settings:
    return Settings()
