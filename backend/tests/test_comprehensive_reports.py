import pytest
import tempfile
from io import BytesIO
from pathlib import Path
import uuid
from httpx import AsyncClient
from pypdf import PdfReader
from app.db.engine import get_session_factory
from app.db.models import WorkspaceResult

from app.parsers.database_schema import DatabaseSchemaExtractor
from app.parsers.api_routes import ApiRouteExtractor
from app.parsers.config_extractor import ConfigExtractor
from app.reports.engine import ComprehensiveReportGenerator
from app.knowledge.git_analyzer import GitHistoryAnalyzer


def test_database_schema_extractor():
    sample_code = """
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import String, Integer, ForeignKey

class UserModel(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    orders: Mapped[list["OrderModel"]] = relationship(back_populates="user")

class OrderModel(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    total_amount: Mapped[float] = mapped_column()
    user: Mapped["UserModel"] = relationship(back_populates="orders")
"""
    extractor = DatabaseSchemaExtractor()
    entities = extractor.extract_from_file("models.py", sample_code)
    assert len(entities) == 2
    user_ent = next(e for e in entities if e.class_name == "UserModel")
    order_ent = next(e for e in entities if e.class_name == "OrderModel")

    assert user_ent.table_name == "users"
    assert order_ent.table_name == "orders"

    # Check columns
    id_col = next(c for c in user_ent.columns if c.name == "id")
    assert id_col.primary_key is True

    fk_col = next(c for c in order_ent.columns if c.name == "user_id")
    assert fk_col.foreign_key == "users.id"

    # Check relationships
    assert len(user_ent.relationships) == 1
    assert user_ent.relationships[0].cardinality == "one_to_many"

    # Test Mermaid ER Generation
    er_mermaid = extractor.generate_mermaid_er(entities)
    assert "erDiagram" in er_mermaid
    assert "users {" in er_mermaid
    assert "orders {" in er_mermaid
    assert "users ||--o{ orders" in er_mermaid


def test_api_route_extractor():
    sample_code = """
from fastapi import APIRouter

router = APIRouter(prefix="/users")

@router.get("/{user_id}", summary="Fetch user details", tags=["Users"])
async def get_user(user_id: int):
    return {"id": user_id}

@router.post("", summary="Create a new user", tags=["Users"])
async def create_user(data: dict):
    return {"created": True}
"""
    extractor = ApiRouteExtractor()
    endpoints = extractor.extract_from_file("api/users.py", sample_code)
    assert len(endpoints) == 2

    get_ep = next(e for e in endpoints if e.method == "GET")
    assert get_ep.path == "/users/{user_id}"
    assert get_ep.summary == "Fetch user details"
    assert "Users" in get_ep.tags

    post_ep = next(e for e in endpoints if e.method == "POST")
    assert post_ep.path == "/users"

    # Sequence diagram generation
    seq = extractor.generate_workflow_sequence_diagram(endpoints)
    assert "sequenceDiagram" in seq
    assert "GET /users/{user_id}" in seq


def test_config_extractor_secret_redaction():
    sample_env = """
DATABASE_URL=sqlite+aiosqlite:///./repomind.db
API_SECRET_KEY=super_secret_production_key_12345
GITHUB_TOKEN=ghp_secrettokenabc123
PORT=8000
"""
    extractor = ConfigExtractor()
    settings = extractor.extract_from_env_file(sample_env)
    assert len(settings) == 4

    secret_key_setting = next(s for s in settings if s.key == "API_SECRET_KEY")
    assert secret_key_setting.is_secret is True
    assert secret_key_setting.default_value == "[REDACTED]"

    token_setting = next(s for s in settings if s.key == "GITHUB_TOKEN")
    assert token_setting.is_secret is True
    assert token_setting.default_value == "[REDACTED]"

    port_setting = next(s for s in settings if s.key == "PORT")
    assert port_setting.is_secret is False
    assert port_setting.default_value == "8000"


@pytest.mark.asyncio
async def test_comprehensive_report_endpoints(client: AsyncClient):
    with tempfile.TemporaryDirectory() as tmpdir:
        # Create a repo with a dummy python model file
        p = Path(tmpdir)
        (p / "models.py").write_text("""
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
class Base(DeclarativeBase): pass
class Item(Base):
    __tablename__ = "items"
    id: Mapped[int] = mapped_column(primary_key=True)
""", encoding="utf-8")

        create_res = await client.post("/api/v1/repositories", json={
            "name": "report-test-repo",
            "source": "local",
            "path": tmpdir,
        })
        assert create_res.status_code == 201
        repo_id = create_res.json()["id"]
        async with get_session_factory()() as session:
            session.add(WorkspaceResult(
                id=str(uuid.uuid4()), record_type="review_feedback", repository_id=repo_id,
                payload={
                    "feedback_version": "review_feedback_v1",
                    "findings": [{"id": "finding-1"}, {"id": "finding-2"}],
                    "feedback": [
                        {"finding_id": "finding-1", "actor_id": "private-reviewer-id", "outcome": "useful"},
                        {"finding_id": "finding-2", "actor_id": "private-reviewer-id", "outcome": "needs_context"},
                    ],
                },
            ))
            await session.commit()

        # 1. Test JSON report endpoint
        report_res = await client.get(f"/api/v1/repositories/{repo_id}/report")
        assert report_res.status_code == 200
        report_data = report_res.json()
        assert "executive_summary" in report_data
        assert "inventory" in report_data
        assert "architecture" in report_data
        assert "database_er" in report_data
        assert "api_catalog" in report_data
        assert "configuration" in report_data
        assert "git_analytics" in report_data
        assert "code_quality" in report_data
        assert "roadmap" in report_data
        assert "limitations" in report_data
        assert report_data["index_status"] == "registered"
        assert report_data["indexed_commit"] is None
        assert report_data["indexed_at"] is None
        assert report_data["generated_at"]
        assert report_data["metric_version"] == "repository_report_v1"
        assert report_data["metric_definitions"]["test_ratio"]["denominator"] == "source_files_count (minimum 1 for division)"
        assert "not code coverage" in report_data["metric_definitions"]["test_ratio"]["definition"]
        assert report_data["review_feedback"]["reviews_with_feedback"] == 1
        assert report_data["review_feedback"]["findings_total"] == 2
        assert report_data["review_feedback"]["votes_total"] == 2
        assert report_data["review_feedback"]["outcome_counts"] == {
            "useful": 1, "incorrect": 0, "needs_context": 1,
        }
        assert "private-reviewer-id" not in str(report_data["review_feedback"])

        # 2. Test Markdown export endpoint
        md_res = await client.get(f"/api/v1/repositories/{repo_id}/report/markdown")
        assert md_res.status_code == 200
        assert "# RepoMind Comprehensive Technical Report" in md_res.text
        assert "## A. Executive Summary" in md_res.text
        assert "**Index status:** registered" in md_res.text
        assert "**Indexed commit:** `unavailable`" in md_res.text
        assert "### Metric definitions and scope" in md_res.text
        assert "`test_ratio`" in md_res.text
        assert "### Reviewer feedback summary" in md_res.text
        assert "votes: 2" in md_res.text
        assert "## F. Database Schemas & Entity-Relationship (ER) Diagram" in md_res.text

        # 2b. The brief PDF remains one page and identifies the definition set.
        pdf_res = await client.get(f"/api/v1/repositories/{repo_id}/report/pdf")
        assert pdf_res.status_code == 200
        pdf_reader = PdfReader(BytesIO(pdf_res.content))
        assert len(pdf_reader.pages) == 1
        assert "repository_report_v1" in (pdf_reader.pages[0].extract_text() or "")
        assert "Reviewer feedback: 2 structured votes" in (pdf_reader.pages[0].extract_text() or "")

        # 3. Test HTML export endpoint
        html_res = await client.get(f"/api/v1/repositories/{repo_id}/report/html")
        assert html_res.status_code == 200
        assert "<!DOCTYPE html>" in html_res.text
        assert "mermaid.min.js" in html_res.text
        assert "DOMPurify.sanitize" in html_res.text
        assert "sandbox allow-scripts" in html_res.headers["content-security-policy"]
        assert "allow-same-origin" not in html_res.headers["content-security-policy"]

        # 4. Test ER diagram endpoint
        er_res = await client.get(f"/api/v1/repositories/{repo_id}/er-diagram")
        assert er_res.status_code == 200
        er_data = er_res.json()
        assert "entities" in er_data
        assert "mermaid_er" in er_data

        # 5. Test Routes endpoint
        routes_res = await client.get(f"/api/v1/repositories/{repo_id}/routes")
        assert routes_res.status_code == 200
        routes_data = routes_res.json()
        assert "endpoints" in routes_data
        assert "workflow_sequence_diagram" in routes_data
