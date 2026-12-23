from fastapi import APIRouter, Depends, HTTPException, Response, Request
from fastapi.responses import HTMLResponse, PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from pathlib import Path
import asyncio
import httpx

from app.core.config import get_settings
from app.core.logging import get_logger
from app.db.engine import get_session
from app.db.models import RepositoryModel, FileModel, SymbolModel
from app.reports.engine import ComprehensiveReportGenerator
from app.reports.models import ComprehensiveRepositoryReport
from app.reports.pdf import render_report_pdf
from app.knowledge.git_analyzer import GitHistoryAnalyzer, GitHistoryAnalysisResult
from app.knowledge.github_insights import github_insights
from app.api.v1.team_access import visible_repositories

router = APIRouter(tags=["reports"])
logger = get_logger("api.reports")


@router.get("/repositories/{repository_id}/report", response_model=ComprehensiveRepositoryReport)
async def get_comprehensive_report(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Generates or retrieves a full 13-section evidence-backed repository report."""
    generator = ComprehensiveReportGenerator(session)
    try:
        report = await generator.generate(repository_id)
        return report
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as exc:
        logger.exception("Repository report generation failed for %s", repository_id)
        raise HTTPException(status_code=500, detail="Repository report generation failed.") from exc


@router.get("/repositories/{repository_id}/report/markdown", response_class=PlainTextResponse)
async def get_report_markdown(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Exports the technical report in Markdown format."""
    generator = ComprehensiveReportGenerator(session)
    try:
        report = await generator.generate(repository_id)
        md = generator.to_markdown(report)
        return PlainTextResponse(content=md, media_type="text/markdown")
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as exc:
        logger.exception("Repository Markdown export failed for %s", repository_id)
        raise HTTPException(status_code=500, detail="Repository report export failed.") from exc


@router.get("/repositories/{repository_id}/report/pdf", response_class=Response)
async def get_report_pdf(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Download a one-page A4 repository brief."""
    generator = ComprehensiveReportGenerator(session)
    try:
        report = await generator.generate(repository_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    pdf = await asyncio.to_thread(render_report_pdf, report)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="repomind-report.pdf"',
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/repositories/{repository_id}/report/html", response_class=HTMLResponse)
async def get_report_html(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Exports the technical report as a self-contained, publication-ready HTML document with Mermaid diagrams."""
    generator = ComprehensiveReportGenerator(session)
    try:
        report = await generator.generate(repository_id)
        html = generator.to_html(report)
        return HTMLResponse(content=html, headers={
            "Content-Security-Policy": (
                "sandbox allow-scripts; default-src 'none'; "
                "script-src https://cdn.jsdelivr.net 'unsafe-inline'; "
                "style-src 'unsafe-inline'; img-src data:; "
                "connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"
            ),
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        })
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as exc:
        logger.exception("Repository HTML export failed for %s", repository_id)
        raise HTTPException(status_code=500, detail="Repository report export failed.") from exc


@router.get("/projects/{project_id}/health")
async def get_project_health(
    project_id: str,
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    """Return inventory scoped to the signed-in user's repositories when auth is enabled."""
    statement = select(RepositoryModel)
    if get_settings().auth_required:
        owner_user_id = getattr(request.state, "auth_user_id", None)
        if not owner_user_id:
            raise HTTPException(status_code=401, detail="Sign in to access this workspace.")
        statement = statement.where(visible_repositories(owner_user_id))
        if project_id != "default":
            statement = statement.where(RepositoryModel.id == project_id)
    repos_res = await session.execute(statement)
    repos = repos_res.scalars().all()
    return {
        "project_id": project_id,
        "repositories": len(repos),
        "source_files": sum(repo.file_count for repo in repos),
        "ast_symbols": sum(repo.symbol_count for repo in repos),
        "overall_score": None,
        "radar_metrics": {"maintainability": None, "test_health": None, "modularity": None,
                          "documentation": None, "churn_stability": None, "security": None},
        "defect_to_feature_ratio": None, "test_health_trends": [],
        "risk_distribution": {}, "recent_hotspots": [],
    }


@router.get("/repositories/{repository_id}/history")
async def get_repository_history(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Extracts actual Git commits for the repository if a Git repository exists."""
    repo = await session.get(RepositoryModel, repository_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    repo_dir = Path(repo.path) if repo.path else None
    if repo_dir and repo_dir.exists():
        analyzer = GitHistoryAnalyzer(repo_dir)
        git_res = analyzer.analyze(max_commits=30)
        if git_res.is_git_repository and git_res.recent_commits:
            return [
                {
                    "commit": c.short_sha,
                    "message": c.message,
                    "date": c.date.split("T")[0],
                    "author": c.author_name,
                    "changes": c.files_changed,
                }
                for c in git_res.recent_commits
            ]

    return []


@router.get("/repositories/{repository_id}/git-insights", response_model=GitHistoryAnalysisResult)
async def get_repository_git_insights(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Return real commit and contributor activity from the selected checkout."""
    repo = await session.get(RepositoryModel, repository_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    repo_dir = Path(repo.path) if repo.path else None
    if repo_dir and repo_dir.is_dir():
        local = await asyncio.to_thread(GitHistoryAnalyzer(repo_dir).analyze, 500)
        if local.is_git_repository:
            return local
    try:
        return await github_insights(repo.url, repo.access_token)
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"GitHub history could not be read (GitHub status {exc.response.status_code}).") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="GitHub history is temporarily unavailable.") from exc
