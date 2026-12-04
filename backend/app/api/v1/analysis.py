import uuid
import re
from asyncio import to_thread
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.core.errors import NotFoundError, to_http_exception
from app.db.engine import get_session
from app.db.models import RepositoryModel, AnalysisModel
from app.schemas.analysis import AskRequest, AnalysisResponse, EvidenceItem
from app.schemas.common import StatusEnum
from app.knowledge.service import get_knowledge_service
from app.models.registry import get_model_registry
from app.models.llm import explain

router = APIRouter(prefix="/analysis", tags=["analysis"])
logger = get_logger("api.analysis")


def utcnow():
    return datetime.now(timezone.utc)


def read_indexed_python_span(root_path: str, path: str, start: int, end: int) -> str:
    root = Path(root_path).resolve()
    file = (root / path).resolve()
    if not file.is_relative_to(root) or file.suffix != ".py" or not 1 <= start <= end:
        return ""
    try:
        if not file.is_file() or file.stat().st_size > 1_000_000:
            return ""
        lines = file.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return ""
    return "\n".join(lines[start - 1:end])


@router.post("/ask", response_model=AnalysisResponse)
async def ask_question(
    request: AskRequest,
    session: AsyncSession = Depends(get_session),
) -> AnalysisResponse:
    """Answers questions regarding a repository using Hybrid Vector & Knowledge Graph retrieval."""
    # 1. Verify repository exists
    repo = await session.get(RepositoryModel, request.repository_id)
    if not repo:
        raise to_http_exception(NotFoundError(f"Repository not found: {request.repository_id}"), 404)

    knowledge_svc = get_knowledge_service()
    vstore = await knowledge_svc.get_vector_store()
    has_records = any(r.repository_id == request.repository_id for r in vstore.records.values())
    if not has_records:
        from app.knowledge.index_builder import IndexBuilder
        builder = IndexBuilder(knowledge_svc)
        try:
            await builder.build_for_repository(request.repository_id, session=session)
        except Exception as e:
            logger.warning(f"Could not build index on demand for {request.repository_id}: {e}")

    retriever = await knowledge_svc.get_retriever()

    # 2. Retrieve evidence
    result = await retriever.retrieve(
        query=request.question,
        repository_id=request.repository_id,
        mode=request.retrieval_mode,
        top_k=request.top_k,
    )

    evidence_items = [
        EvidenceItem(
            file_path=ev.file_path,
            symbol=ev.symbol,
            start_line=ev.start_line,
            end_line=ev.end_line,
            content=ev.content,
            relevance_score=ev.relevance_score,
            retrieval_method=ev.retrieval_method,
        )
        for ev in result.evidence
    ]

    # Summarize the closest indexed Python symbol using source from the checkout.
    answer = None
    if evidence_items:
        top_syms = [e.symbol for e in evidence_items if e.symbol]
        top_files = list(dict.fromkeys([e.file_path for e in evidence_items if e.file_path]))
        answer = (
            f"Found {len(evidence_items)} relevant code item(s) across files: {', '.join(top_files[:3])}. "
            f"Key symbols identified: {', '.join(top_syms[:3]) if top_syms else 'general file content'}."
        )
        if repo.path:
            terms = set(re.findall(r"\w+", request.question.lower()))
            source_matches = [
                item for item in evidence_items
                if item.symbol and item.file_path.endswith(".py")
                and item.start_line is not None and item.end_line is not None
            ]
            source_matches.sort(key=lambda item: item.symbol.lower() not in terms)
            for match in source_matches[:5]:
                code = await to_thread(
                    read_indexed_python_span, repo.path, match.file_path, match.start_line, match.end_line
                )
                if code:
                    registry = await to_thread(get_model_registry)
                    analysis = await registry.invoke("code_intelligence", code_snippet=code)
                    facts = analysis.result.get("static_analysis_facts", {})
                    if facts.get("symbol_name") == match.symbol:
                        answer = f"{answer}\n\n{match.file_path}:{match.start_line} — {analysis.result['summary']}"
                        break
    else:
        answer = "No matching code or architectural symbols were found for this query in the repository index."

    analysis_id = str(uuid.uuid4())
    model_name = (await knowledge_svc.get_embedding_service()).get_model_name()
    llm_explanation = None
    if evidence_items:
        llm_explanation = await explain(
            request.use_llm,
            "Answer the code question using only the provided excerpts. Cite paths and line ranges from the evidence.",
            {"question": request.question, "local_summary": answer,
             "evidence": [item.model_dump(include={"file_path", "symbol", "start_line", "end_line", "content"})
                          for item in evidence_items[:3]]},
        )

    # 4. Save analysis record in DB
    analysis_record = AnalysisModel(
        id=analysis_id,
        repository_id=request.repository_id,
        analysis_type="question_answering",
        request=request.model_dump(),
        result={
            "answer": answer, "timing_ms": result.timing_ms, "retrieval_mode": result.retrieval_mode,
            "degraded": result.degraded, "degradation_reason": result.degradation_reason,
            "llm_explanation": llm_explanation.model_dump() if llm_explanation else None,
        },
        evidence=[e.model_dump() for e in evidence_items],
        status=StatusEnum.COMPLETED.value,
        model_version=model_name,
        created_at=utcnow(),
        completed_at=utcnow(),
    )
    session.add(analysis_record)
    await session.commit()

    return AnalysisResponse(
        id=analysis_id,
        repository_id=request.repository_id,
        question=request.question,
        answer=answer,
        evidence=evidence_items,
        retrieval_mode=result.retrieval_mode,
        degraded=result.degraded,
        degradation_reason=result.degradation_reason,
        model_used=model_name,
        llm_explanation=llm_explanation,
        created_at=analysis_record.created_at,
    )


@router.get("/{analysis_id}", response_model=AnalysisResponse)
async def get_analysis(
    analysis_id: str,
    session: AsyncSession = Depends(get_session),
) -> AnalysisResponse:
    """Retrieves a previously computed analysis by ID."""
    record = await session.get(AnalysisModel, analysis_id)
    if not record:
        raise to_http_exception(NotFoundError(f"Analysis not found: {analysis_id}"), 404)

    req = record.request or {}
    res = record.result or {}
    raw_evidence = record.evidence or []

    evidence_items = [
        EvidenceItem(
            file_path=item.get("file_path", ""),
            symbol=item.get("symbol"),
            start_line=item.get("start_line"),
            end_line=item.get("end_line"),
            content=item.get("content", ""),
            relevance_score=item.get("relevance_score", 0.0),
            retrieval_method=item.get("retrieval_method", "hybrid"),
        )
        for item in raw_evidence
    ]

    return AnalysisResponse(
        id=record.id,
        repository_id=record.repository_id,
        question=req.get("question", ""),
        answer=res.get("answer"),
        evidence=evidence_items,
        retrieval_mode=res.get("retrieval_mode", req.get("retrieval_mode", "hybrid")),
        degraded=res.get("degraded", False),
        degradation_reason=res.get("degradation_reason"),
        model_used=record.model_version,
        llm_explanation=res.get("llm_explanation"),
        created_at=record.created_at,
    )
