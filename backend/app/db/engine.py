from sqlalchemy import inspect, text
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from app.core.config import get_settings
from app.core.logging import get_logger
from app.core.repository_tokens import decrypt_token, encrypt_token, needs_reencryption

logger = get_logger("db")


class Base(DeclarativeBase):
    pass


_engine = None
_session_factory = None


def get_engine():
    global _engine
    if _engine is None:
        settings = get_settings()
        _engine = create_async_engine(
            settings.database_url,
            echo=settings.debug and settings.environment.value == "development",
            pool_pre_ping=True,
        )
        logger.info(f"Database engine created: {settings.database_url.split('://')[0]}")
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(
            get_engine(),
            class_=AsyncSession,
            expire_on_commit=False,
        )
    return _session_factory


def set_session_factory(factory: async_sessionmaker[AsyncSession] | None) -> None:
    global _session_factory
    _session_factory = factory



async def get_session():
    factory = get_session_factory()
    async with factory() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db():
    """Create tables. Use Alembic for production migrations."""
    engine = get_engine()
    if (engine.url.get_backend_name() == "sqlite" and engine.url.database not in (None, "", ":memory:")
            and engine.url.query.get("mode") != "memory"):
        async with engine.connect() as conn:
            journal_mode = (await conn.execute(text("PRAGMA journal_mode=WAL"))).scalar_one()
            await conn.commit()
            logger.info("SQLite journal mode: %s", journal_mode)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

        auth_columns = await conn.run_sync(
            lambda sync_conn: {column["name"] for column in inspect(sync_conn).get_columns("auth_users")}
        )
        if "role" not in auth_columns:
            await conn.execute(text("ALTER TABLE auth_users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'developer'"))
        if "requested_role" not in auth_columns:
            await conn.execute(text("ALTER TABLE auth_users ADD COLUMN requested_role VARCHAR(20)"))
        if "is_active" not in auth_columns:
            await conn.execute(text("ALTER TABLE auth_users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1"))

        columns = await conn.run_sync(
            lambda sync_conn: {column["name"] for column in inspect(sync_conn).get_columns("repositories")}
        )
        if "access_token" not in columns:
            await conn.execute(text("ALTER TABLE repositories ADD COLUMN access_token TEXT"))
        # Migrate legacy plaintext in the same transaction as schema setup.
        # Raw SQL intentionally bypasses the ORM encryption type on both sides.
        await migrate_repository_tokens(conn)
        if "owner_user_id" not in columns:
            await conn.execute(text(
                "ALTER TABLE repositories ADD COLUMN owner_user_id VARCHAR(36) REFERENCES auth_users(id)"
            ))
        await conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_repositories_owner_user_id ON repositories(owner_user_id)"
        ))
    logger.info("Database tables created and synchronized")


async def migrate_repository_tokens(conn):
    legacy_tokens = (await conn.execute(text(
        "SELECT id, access_token FROM repositories WHERE access_token IS NOT NULL AND access_token != ''"
    ))).all()
    for repository_id, token in legacy_tokens:
        if needs_reencryption(token):
            await conn.execute(text(
                "UPDATE repositories SET access_token = :token WHERE id = :repository_id"
            ), {"token": encrypt_token(decrypt_token(token)), "repository_id": repository_id})


async def close_db():
    global _engine, _session_factory
    if _engine:
        await _engine.dispose()
        _engine = None
        _session_factory = None
        logger.info("Database connections closed")
