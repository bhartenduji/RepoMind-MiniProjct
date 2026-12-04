import uuid
import pytest
from pydantic import ValidationError
from fastapi import HTTPException
from fastapi.routing import APIRoute
from starlette.requests import Request

from app.api.v1 import auth, reviews
from app.db.auth_models import AuthUser
from app.db.engine import get_session, get_session_factory
from app.db.models import RepositoryModel, WorkspaceResult
from app.ingestion.pipeline import sanitize_remote_git_url
from app.main import app
from app.schemas.repository import RepositoryCreate, RepositorySource


@pytest.mark.parametrize("url", [
    "https://github.com/owner/repository.git",
    "git@github.com:owner/repository.git",
    "git@source.example:team/repository.git",
    "ssh://git@github.com/owner/repository.git",
])
def test_repository_schema_accepts_supported_git_remote_formats(url):
    repository = RepositoryCreate(
        name="sample",
        source=RepositorySource.GIT_URL,
        url=url,
    )
    assert repository.url == url


def test_repository_schema_rejects_ssh_passwords_and_unsupported_schemes():
    for url in (
        "ssh://git:password@github.com/owner/repository.git",
        "ftp://github.com/owner/repository.git",
    ):
        with pytest.raises(ValidationError):
            RepositoryCreate(name="sample", source=RepositorySource.GIT_URL, url=url)


@pytest.mark.parametrize(("url", "safe_url", "clone_url", "hostname"), [
    (
        "ssh://git@github.com/owner/repository",
        "ssh://git@github.com/owner/repository",
        "ssh://git@github.com/owner/repository.git",
        "github.com",
    ),
    (
        "ssh://git@code.example:2222/team/repository.git",
        "ssh://git@code.example:2222/team/repository.git",
        "ssh://git@code.example:2222/team/repository.git",
        "code.example",
    ),
    (
        "git@github.com:owner/repository",
        "git@github.com:owner/repository",
        "git@github.com:owner/repository.git",
        "github.com",
    ),
    (
        "git@source.example:team/repository.git",
        "git@source.example:team/repository.git",
        "git@source.example:team/repository.git",
        "source.example",
    ),
])
def test_clone_url_normalization_preserves_supported_ssh_transport(url, safe_url, clone_url, hostname):
    assert sanitize_remote_git_url(url) == (safe_url, clone_url, hostname)


def test_clone_url_normalization_rejects_embedded_passwords():
    with pytest.raises(ValueError, match="embedded credentials"):
        sanitize_remote_git_url("ssh://git:password@github.com/owner/repository.git")
    with pytest.raises(ValueError, match="embedded credentials"):
        sanitize_remote_git_url("https://name:password@github.com/owner/repository.git")


def test_proposal_routes_are_unique_and_auth_scoped_with_unique_openapi_ids():
    expected = {
        ("POST", "/api/v1/reviews/proposals"): "create_change_proposal",
        ("GET", "/api/v1/reviews/proposals/{proposal_id}"): "get_change_proposal",
        ("POST", "/api/v1/reviews/proposals/{proposal_id}/approve"): "approve_change_proposal",
        ("POST", "/api/v1/reviews/proposals/{proposal_id}/reject"): "reject_change_proposal",
    }
    routes = [route for route in reviews.router.routes if isinstance(route, APIRoute)]
    for (method, path), endpoint_name in expected.items():
        local_path = path.removeprefix("/api/v1")
        matches = [route for route in routes if route.path == local_path and method in route.methods]
        assert len(matches) == 1
        route = matches[0]
        assert route.endpoint.__name__ == endpoint_name
        assert get_session in {dependency.call for dependency in route.dependant.dependencies}

    included_review_router = next(
        route for route in app.routes
        if getattr(route, "original_router", None) is reviews.router
    )
    router_dependencies = {
        dependency.dependency
        for dependency in included_review_router.include_context.dependencies
    }
    assert auth.require_session in router_dependencies

    operation_ids = [
        operation["operationId"]
        for path_item in app.openapi()["paths"].values()
        for key, operation in path_item.items()
        if key in {"get", "post", "put", "patch", "delete", "options", "head"}
    ]
    assert len(operation_ids) == len(set(operation_ids))


@pytest.mark.asyncio
async def test_proposal_resource_scope_rejects_another_repository_owner(app):
    owner_id = str(uuid.uuid4())
    repository_id = str(uuid.uuid4())
    proposal_id = str(uuid.uuid4())
    factory = get_session_factory()

    async with factory() as session:
        session.add(AuthUser(
            id=owner_id,
            email=f"owner-{owner_id}@example.test",
            provider="email",
            created_at=1,
            last_login_at=1,
        ))
        session.add(RepositoryModel(
            id=repository_id,
            name="owned-repository",
            source="local",
            status="registered",
            owner_user_id=owner_id,
        ))
        session.add(WorkspaceResult(
            id=proposal_id,
            record_type="proposal",
            repository_id=repository_id,
            payload={"proposal_id": proposal_id},
        ))
        await session.commit()

    path = f"/api/v1/reviews/proposals/{proposal_id}"
    request = Request({
        "type": "http",
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "headers": [],
        "server": ("test", 80),
        "client": ("test", 1),
        "path_params": {"proposal_id": proposal_id},
    })

    async with factory() as session:
        with pytest.raises(HTTPException) as exc:
            await auth._enforce_repository_scope(session=session, user_id=str(uuid.uuid4()), request=request)
        assert exc.value.status_code == 404
        await auth._enforce_repository_scope(session=session, user_id=owner_id, request=request)

