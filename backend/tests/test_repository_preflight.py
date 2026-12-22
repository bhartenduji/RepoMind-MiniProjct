import httpx
import pytest

from app.api.v1.repository_preflight import (
    RepositoryPreflightError, RepositoryPreflightRequest, check_github_repository,
)


@pytest.mark.asyncio
async def test_preflight_uses_default_branch_and_checks_access(monkeypatch):
    requested = []

    def handler(request):
        requested.append(request)
        if request.url.path == '/repos/example/project':
            return httpx.Response(200, json={
                'default_branch': 'develop', 'language': 'Python',
                'size': 400, 'private': True,
            })
        if request.url.path == '/repos/example/project/branches/develop':
            return httpx.Response(200, json={'name': 'develop'})
        return httpx.Response(404)

    real_client = httpx.AsyncClient
    monkeypatch.setattr('app.api.v1.repository_preflight.httpx.AsyncClient',
                        lambda **kwargs: real_client(transport=httpx.MockTransport(handler), **kwargs))
    result = await check_github_repository(RepositoryPreflightRequest(
        url='https://github.com/example/project', access_token='test-secret',
    ))
    assert result.branch == 'develop'
    assert result.private is True
    assert result.size_kb == 400
    assert len(requested) == 2
    assert all(request.headers['authorization'] == 'Bearer test-secret' for request in requested)


@pytest.mark.asyncio
async def test_preflight_reports_missing_branch_without_registering(monkeypatch):
    def handler(request):
        if '/branches/' in request.url.path:
            return httpx.Response(404)
        return httpx.Response(200, json={'default_branch': 'main', 'size': 1})

    real_client = httpx.AsyncClient
    monkeypatch.setattr('app.api.v1.repository_preflight.httpx.AsyncClient',
                        lambda **kwargs: real_client(transport=httpx.MockTransport(handler), **kwargs))
    with pytest.raises(RepositoryPreflightError, match='Branch missing'):
        await check_github_repository(RepositoryPreflightRequest(
            url='https://github.com/example/project', branch='missing',
        ))


@pytest.mark.parametrize('url', [
    'http://github.com/example/project',
    'https://github.com.evil.test/example/project',
    'https://github.com/example/project?token=secret',
    'https://github.com:444/example/project',
    'https://github.com/example/project/more',
])
@pytest.mark.asyncio
async def test_preflight_rejects_noncanonical_urls(url):
    with pytest.raises(RepositoryPreflightError):
        await check_github_repository(RepositoryPreflightRequest(url=url))
