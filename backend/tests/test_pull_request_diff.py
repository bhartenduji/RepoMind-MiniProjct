import httpx
import pytest

from app.api.v1.pull_request_diff import PullRequestDiffError, fetch_pull_request_diff
from app.api.v1.auth import SESSION_COOKIE


@pytest.mark.asyncio
async def test_pull_request_diff_is_bounded_and_uses_stored_token(monkeypatch):
    requests = []

    def respond(request):
        requests.append(request)
        return httpx.Response(200, text='diff --git a/a.py b/a.py\n+pass\n')

    real_client = httpx.AsyncClient
    monkeypatch.setattr('app.api.v1.pull_request_diff.httpx.AsyncClient',
                        lambda **kwargs: real_client(transport=httpx.MockTransport(respond), **kwargs))
    diff = await fetch_pull_request_diff('https://github.com/example/project', 12, 'stored-secret')
    assert diff.startswith('diff --git ')
    assert str(requests[0].url) == 'https://api.github.com/repos/example/project/pulls/12'
    assert requests[0].headers['authorization'] == 'Bearer stored-secret'
    assert requests[0].headers['accept'] == 'application/vnd.github.diff'


@pytest.mark.asyncio
async def test_pull_request_diff_rejects_oversized_response(monkeypatch):
    real_client = httpx.AsyncClient
    monkeypatch.setattr('app.api.v1.pull_request_diff.httpx.AsyncClient',
                        lambda **kwargs: real_client(transport=httpx.MockTransport(
                            lambda request: httpx.Response(200, content=b'diff --git ' + b'x' * 1_000_000)), **kwargs))
    with pytest.raises(PullRequestDiffError, match='1 MB'):
        await fetch_pull_request_diff('https://github.com/example/project', 1, None)


@pytest.mark.asyncio
async def test_pull_request_diff_enforces_repository_access(client, monkeypatch):
    for name, value in {
        'AUTH_REQUIRED': 'true', 'AUTH_ORIGIN': 'http://localhost:5173',
        'AUTH_SECRET': 'test-pull-request-secret-longer-than-thirty-two-characters',
        'AUTH_ALLOWED_EMAILS': '', 'AUTH_GITHUB_PUBLIC': 'false',
    }.items():
        monkeypatch.setenv(name, value)

    async def fake_fetch(url, number, access_token):
        assert number == 5
        return 'diff --git a/a.py b/a.py\n+pass\n'

    monkeypatch.setattr('app.api.v1.repositories.fetch_pull_request_diff', fake_fetch)
    headers = {'Origin': 'http://localhost:5173'}
    owner = await client.post('/api/v1/auth/register', headers=headers,
                              json={'email': 'owner@example.org', 'password': 'secure-test-password'})
    assert owner.status_code == 200
    owner_cookie = client.cookies.get(SESSION_COOKIE)
    repo = await client.post('/api/v1/repositories', headers=headers, json={
        'name': 'Private', 'source': 'git_url', 'url': 'https://github.com/example/project',
    })
    assert repo.status_code == 201
    repo_id = repo.json()['id']
    route = f'/api/v1/repositories/{repo_id}/pull-requests/5/diff'
    assert (await client.get(route)).json()['diff'].startswith('diff --git ')
    assert (await client.get(route.replace('/5/', '/0/'))).status_code == 422

    client.cookies.clear()
    other = await client.post('/api/v1/auth/register', headers=headers,
                              json={'email': 'other@example.org', 'password': 'secure-test-password'})
    assert other.status_code == 200
    assert (await client.get(route)).status_code == 404
    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE, owner_cookie)
    assert (await client.get(route)).status_code == 200
