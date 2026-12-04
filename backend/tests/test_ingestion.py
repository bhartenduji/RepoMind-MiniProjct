import pytest
import tempfile
from pathlib import Path
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy import select

from app.db.engine import Base
from app.db.models import RepositoryModel, FileModel, SymbolModel, JobModel
from app.schemas.repository import RepositoryStatus
from app.ingestion.discovery import FileDiscovery
from app.ingestion.secrets import SecretScanner
from app.ingestion.normalizer import FileNormalizer
from app.ingestion.pipeline import IngestionPipeline


@pytest.fixture
def sample_repo_dir():
    with tempfile.TemporaryDirectory() as tmpdir:
        root = Path(tmpdir)

        # .gitignore
        (root / ".gitignore").write_text("ignored_dir/\n*.ignored\n", encoding="utf-8")

        # Source Python file
        src_dir = root / "src"
        src_dir.mkdir()
        (src_dir / "main.py").write_text(
            '"""Main module."""\nimport os\n\ndef run():\n    return 42\n',
            encoding="utf-8"
        )

        # Source JavaScript file
        (src_dir / "utils.js").write_text(
            'function helper(x) {\n    return x * 2;\n}\n',
            encoding="utf-8"
        )

        # Test file
        tests_dir = root / "tests"
        tests_dir.mkdir()
        (tests_dir / "test_main.py").write_text(
            'def test_run():\n    assert True\n',
            encoding="utf-8"
        )

        # Config file
        (root / "config.json").write_text('{"debug": true}', encoding="utf-8")

        # Documentation file
        (root / "README.md").write_text("# Test Project\nDocumentation here.", encoding="utf-8")

        # Ignored files
        ign_dir = root / "ignored_dir"
        ign_dir.mkdir()
        (ign_dir / "secret.py").write_text('SECRET = "hidden"', encoding="utf-8")
        (root / "temp.ignored").write_text('ignore me', encoding="utf-8")

        # Secret file
        (root / "keys.env").write_text(
            'API_KEY="sk-abcdef1234567890abcdef"\nAWS_ACCESS_KEY="AKIAIOSFODNN7EXAMPLE"\n',
            encoding="utf-8"
        )

        yield root


def test_file_discovery_and_classification(sample_repo_dir):
    discovery = FileDiscovery(sample_repo_dir)
    files = discovery.discover_files()
    rel_paths = {f.path: f for f in files}

    # Verify gitignored files are excluded
    assert "ignored_dir/secret.py" not in rel_paths
    assert "temp.ignored" not in rel_paths

    # Verify classifications and language detections
    assert "src/main.py" in rel_paths
    assert rel_paths["src/main.py"].file_type == "source"
    assert rel_paths["src/main.py"].language == "python"
    assert rel_paths["src/main.py"].content_hash is not None

    assert "src/utils.js" in rel_paths
    assert rel_paths["src/utils.js"].file_type == "source"
    assert rel_paths["src/utils.js"].language == "javascript"

    assert "tests/test_main.py" in rel_paths
    assert rel_paths["tests/test_main.py"].file_type == "test"
    assert rel_paths["tests/test_main.py"].language == "python"

    assert "config.json" in rel_paths
    assert rel_paths["config.json"].file_type == "config"

    assert "README.md" in rel_paths
    assert rel_paths["README.md"].file_type == "doc"


def test_secret_scanner():
    scanner = SecretScanner()
    content = '''
    # Sample config
    api_key = "abc12345def67890ghij"
    aws_access_key = "AKIA1111222233334444"
    password = "SuperSecretPassword123"
    safe_var = "hello world"
    '''
    findings = scanner.scan_text(content, file_path="config.py")
    assert len(findings) >= 2

    pattern_names = {f.pattern_name for f in findings}
    assert "Generic API Key" in pattern_names or "AWS Access Key" in pattern_names

    # Check redaction preview masks sensitive portion
    for f in findings:
        assert "***" in f.redacted_preview


def test_file_normalizer(sample_repo_dir):
    normalizer = FileNormalizer(sample_repo_dir)
    discovery = FileDiscovery(sample_repo_dir)
    files = discovery.discover_files()
    main_py = next(f for f in files if f.path == "src/main.py")

    record = normalizer.normalize(main_py)
    assert record.path == "src/main.py"
    assert record.content is not None
    assert "\r\n" not in record.content
    assert record.line_count > 0
    assert record.content_hash == main_py.content_hash


@pytest.mark.asyncio
async def test_ingestion_pipeline_end_to_end(sample_repo_dir):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with factory() as session:
        # 1. Register repository
        repo = RepositoryModel(
            name="test-repo",
            source="local",
            path=str(sample_repo_dir),
            status=RepositoryStatus.REGISTERED.value,
        )
        session.add(repo)
        await session.commit()
        await session.refresh(repo)

        # 2. Run IngestionPipeline
        pipeline = IngestionPipeline(repository_id=repo.id, session=session)
        result = await pipeline.run()

        assert result.total_files > 0
        assert result.total_symbols > 0
        assert "python" in result.language_distribution

        # 3. Verify DB state
        await session.refresh(repo)
        assert repo.status == RepositoryStatus.INDEXED.value
        assert repo.file_count == result.total_files
        assert repo.symbol_count == result.total_symbols

        # Verify FileModel records
        files_stmt = select(FileModel).where(FileModel.repository_id == repo.id)
        db_files = (await session.execute(files_stmt)).scalars().all()
        assert len(db_files) == result.total_files

        # Verify SymbolModel records
        symbols_stmt = select(SymbolModel).where(SymbolModel.repository_id == repo.id)
        db_symbols = (await session.execute(symbols_stmt)).scalars().all()
        assert len(db_symbols) == result.total_symbols

        # 4. Test Incremental Indexing (no changes -> 0 added, 0 modified)
        incremental_res = await pipeline.run()
        assert incremental_res.added_files == 0
        assert incremental_res.modified_files == 0
        assert incremental_res.unchanged_files == result.total_files

        # 5. Modify a file and re-run pipeline
        main_py = sample_repo_dir / "src" / "main.py"
        main_py.write_text('"""Updated module."""\ndef new_func():\n    return 100\n', encoding="utf-8")

        mod_res = await pipeline.run()
        assert mod_res.modified_files == 1
        assert mod_res.unchanged_files == result.total_files - 1

    await engine.dispose()


@pytest.mark.asyncio
async def test_repository_summary_endpoint(client, sample_repo_dir):
    # Register repository
    create_resp = await client.post("/api/v1/repositories", json={
        "name": "summary-test-repo",
        "source": "local",
        "path": str(sample_repo_dir),
    })
    assert create_resp.status_code == 201
    repo_id = create_resp.json()["id"]

    # Trigger indexing
    index_resp = await client.post(f"/api/v1/repositories/{repo_id}/index")
    assert index_resp.status_code == 200

    # Get repository summary
    sum_resp = await client.get(f"/api/v1/repositories/{repo_id}/summary")
    assert sum_resp.status_code == 200
    data = sum_resp.json()

    assert data["id"] == repo_id
    assert data["name"] == "summary-test-repo"
    assert "file_count" in data
    assert "symbol_count" in data
    assert "module_count" in data
    assert "language_distribution" in data
    assert "test_file_count" in data


@pytest.mark.asyncio
async def test_parse_error_graceful_handling(sample_repo_dir):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    # Add a file with a syntax error
    bad_py = sample_repo_dir / "src" / "broken.py"
    bad_py.write_text("def broken_syntax(:\n   this is not valid python", encoding="utf-8")

    async with factory() as session:
        repo = RepositoryModel(
            name="error-repo",
            source="local",
            path=str(sample_repo_dir),
            status=RepositoryStatus.REGISTERED.value,
        )
        session.add(repo)
        await session.commit()
        await session.refresh(repo)

        pipeline = IngestionPipeline(repository_id=repo.id, session=session)
        result = await pipeline.run()

        # Pipeline completes despite the parse error
        assert result.total_files > 0
        await session.refresh(repo)
        assert repo.status == RepositoryStatus.INDEXED.value

    await engine.dispose()

