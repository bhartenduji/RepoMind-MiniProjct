import os
import pytest
import asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker

from app.db.engine import Base, get_session, set_session_factory
from app.main import create_app


@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest.fixture
async def app(monkeypatch, request, tmp_path):
    monkeypatch.setenv("REPOSITORY_TOKEN_SECRET", "test-repository-token-key-at-least-32-characters")
    # Ensure non-auth test suites don't inherit AUTH_REQUIRED=true from local backend/.env
    if "AUTH_REQUIRED" not in os.environ:
        monkeypatch.setenv("AUTH_REQUIRED", "false")
    # Concurrent requests need independent SQLite connections to the same database.
    database = tmp_path / 'workspace.db' if getattr(request, 'param', None) == 'file' else ':memory:'
    engine = create_async_engine(f"sqlite+aiosqlite:///{database}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    set_session_factory(factory)
    
    async def override_get_session():
        async with factory() as session:
            yield session
    
    test_app = create_app()
    test_app.dependency_overrides[get_session] = override_get_session
    
    yield test_app
    
    set_session_factory(None)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest.fixture
async def client(app):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
