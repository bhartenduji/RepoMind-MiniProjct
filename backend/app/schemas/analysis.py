from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
from app.schemas.common import LLMExplanation


class AskRequest(BaseModel):
    repository_id: str
    question: str
    retrieval_mode: str = "hybrid"  # "hybrid", "vector_only", "graph_only"
    top_k: int = Field(default=10, ge=1, le=50)
    use_llm: bool = False


class EvidenceItem(BaseModel):
    file_path: str
    symbol: Optional[str] = None
    start_line: Optional[int] = None
    end_line: Optional[int] = None
    content: str
    relevance_score: float
    retrieval_method: str


class AnalysisResponse(BaseModel):
    id: str
    repository_id: str
    question: str
    answer: Optional[str] = None  # LLM-generated answer (None if no LLM available)
    evidence: list[EvidenceItem]
    retrieval_mode: str
    degraded: bool = False
    degradation_reason: Optional[str] = None
    model_used: Optional[str] = None
    llm_explanation: Optional[LLMExplanation] = None
    created_at: datetime
