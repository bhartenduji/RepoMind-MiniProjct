import pytest
import tempfile
from pathlib import Path
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker

from app.db.engine import Base
from app.db.models import RepositoryModel, WorkflowModel
from app.agents.base import AgentContext
from app.agents.repository_explorer import RepositoryExplorerAgent
from app.agents.architecture_analyst import ArchitectureAnalystAgent
from app.agents.bug_analyst import BugAnalystAgent
from app.agents.test_generator import TestGeneratorAgent
from app.agents.code_reviewer import CodeReviewerAgent
from app.agents.documentation_agent import DocumentationAgent
from app.agents.change_planner import ChangePlannerAgent
from app.orchestration.workflow import WorkflowOrchestrator
from app.orchestration.state import WorkflowPhase


@pytest.fixture
def sample_repo():
    with tempfile.TemporaryDirectory() as tmpdir:
        root = Path(tmpdir)
        src = root / "app"
        src.mkdir()
        (src / "service.py").write_text(
            'def calculate_total(prices: list[float]) -> float:\n    """Calculates total price."""\n    return sum(prices)\n',
            encoding="utf-8",
        )
        (src / "buggy.py").write_text(
            'def faulty_func():\n    try:\n        x = 10 / 0\n    except:\n        pass\n    return False\n',
            encoding="utf-8",
        )
        yield root


@pytest.mark.asyncio
async def test_repository_explorer_agent(sample_repo):
    agent = RepositoryExplorerAgent()
    ctx = AgentContext(
        repository_id="test-repo",
        repo_path=str(sample_repo),
        user_request="Investigate calculate_total in service",
    )
    result = await agent.run(ctx)
    assert result.status == "success"
    assert len(result.data.get("relevant_files", [])) >= 1
    assert "app/service.py" in [f.replace("\\", "/") for f in result.data["relevant_files"]]


@pytest.mark.asyncio
async def test_architecture_analyst_agent():
    agent = ArchitectureAnalystAgent()
    ctx = AgentContext(repository_id="test-repo", user_request="Analyze coupling")
    result = await agent.run(ctx)
    assert result.status in ("success", "degraded")
    assert "modules" in result.data


@pytest.mark.asyncio
async def test_explicit_workflow_path_wins_over_keyword_matches(sample_repo):
    (sample_repo / "tests").mkdir()
    (sample_repo / "tests/test_service.py").write_text("def test_demo(): pass", encoding="utf-8")
    result = await RepositoryExplorerAgent().run(AgentContext(
        repo_path=str(sample_repo), user_request="Generate tests for `app/service.py`.",
    ))
    assert result.data["relevant_files"] == ["app/service.py"]


@pytest.mark.asyncio
async def test_bug_analyst_agent(sample_repo):
    agent = BugAnalystAgent()
    buggy_path = "app/buggy.py"
    ctx = AgentContext(
        repository_id="test-repo",
        repo_path=str(sample_repo),
        target_files=[buggy_path],
        user_request="Find bugs in buggy file",
    )
    result = await agent.run(ctx)
    assert result.status == "success"
    candidates = result.data.get("candidates", [])
    assert len(candidates) >= 1
    for c in candidates:
        assert isinstance(c["is_hypothesis"], bool)


@pytest.mark.asyncio
async def test_test_generator_agent(sample_repo):
    agent = TestGeneratorAgent()
    ctx = AgentContext(
        repository_id="test-repo",
        repo_path=str(sample_repo),
        target_files=["app/service.py"],
        user_request="Generate tests for calculate_total",
    )
    result = await agent.run(ctx)
    assert result.status == "success"
    tests = result.data.get("generated_tests", [])
    assert len(tests) >= 1
    assert "def test_calculate_total" in tests[0]["code"]


@pytest.mark.asyncio
async def test_code_reviewer_agent():
    agent = CodeReviewerAgent()
    diff = """diff --git a/app/core.py b/app/core.py
--- a/app/core.py
+++ b/app/core.py
@@ -1 +1,2 @@
+password = "hardcoded_secret_123"
"""
    ctx = AgentContext(repository_id="test-repo", diff_text=diff, user_request="Review PR")
    result = await agent.run(ctx)
    assert result.status in ("success", "degraded")
    assert len(result.findings) >= 1
    assert result.findings[0]["category"] == "security"


@pytest.mark.asyncio
async def test_documentation_agent(sample_repo):
    agent = DocumentationAgent()
    ctx = AgentContext(
        repository_id="test-repo",
        repo_path=str(sample_repo),
        target_files=["app/service.py"],
        user_request="Generate module docs",
    )
    result = await agent.run(ctx)
    assert result.status == "success"
    docs = result.data.get("documents", [])
    assert len(docs) >= 1
    assert "calculate_total" in docs[0]["markdown"]


@pytest.mark.asyncio
async def test_change_planner_agent():
    agent = ChangePlannerAgent()
    ctx = AgentContext(repository_id="test-repo", user_request="Fix division by zero bug")
    result = await agent.run(ctx)
    assert result.status == "success"
    phases = result.data.get("phases", [])
    assert len(phases) >= 4
    assert result.data["is_bounded"] is True


@pytest.mark.asyncio
async def test_workflow_orchestrator_execution(sample_repo):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with factory() as session:
        repo = RepositoryModel(
            name="workflow-repo",
            source="local",
            path=str(sample_repo),
        )
        session.add(repo)
        await session.commit()
        await session.refresh(repo)

        wf = WorkflowModel(repository_id=repo.id, request="Fix bug in service")
        session.add(wf)
        await session.commit()
        await session.refresh(wf)

        orchestrator = WorkflowOrchestrator(
            workflow_id=wf.id,
            repository_id=repo.id,
            user_request="Fix bug in service",
            session=session,
            repo_path=str(sample_repo),
            max_steps=10,
        )

        state = await orchestrator.execute()
        assert state.current_phase == WorkflowPhase.COMPLETED
        assert state.step_count >= 5
        assert len(state.step_logs) >= 5

        # Check DB persistence
        await session.refresh(wf)
        assert wf.status == "completed"
        assert wf.steps_executed >= 5
        assert wf.report is not None

    await engine.dispose()


@pytest.mark.asyncio
async def test_workflow_endpoints(client, sample_repo):
    # Register repo
    r_resp = await client.post("/api/v1/repositories", json={
        "name": "wf-api-repo",
        "source": "local",
        "path": str(sample_repo),
    })
    repo_id = r_resp.json()["id"]

    # Start workflow
    wf_resp = await client.post("/api/v1/workflows", json={
        "repository_id": repo_id,
        "request": "Implement comprehensive verification suite",
    })
    assert wf_resp.status_code in [201, 202]
    wf_id = wf_resp.json()["workflow_id"]

    # Query workflow status
    get_resp = await client.get(f"/api/v1/workflows/{wf_id}")
    assert get_resp.status_code == 200
    assert get_resp.json()["id"] == wf_id

    # Test cancel endpoint
    cancel_resp = await client.post(f"/api/v1/workflows/{wf_id}/cancel")
    assert cancel_resp.status_code == 200
    assert "status" in cancel_resp.json()
