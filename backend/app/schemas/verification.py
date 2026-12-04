from typing import Any, Optional
from pydantic import BaseModel, Field


class VerificationRunRequest(BaseModel):
    repository_id: str = Field(..., description="Target repository ID")
    command: str = Field(default="pytest -v", description="Test verification command")
    test_files: Optional[dict[str, str]] = Field(default=None, description="Optional virtual or candidate test files to inject")
    max_repair_attempts: int = Field(default=2, ge=1, le=5)


class VerificationRunResponse(BaseModel):
    run_id: str
    repository_id: str
    passed: bool
    status: str  # "PASSED", "FAILED", "BLOCKED", "ERROR"
    attempts_count: int
    test_summary: dict[str, Any] = {}
    iterations: list[dict[str, Any]] = []
    output_log: str = ""
    error_message: Optional[str] = None
