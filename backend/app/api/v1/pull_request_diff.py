"""Bounded GitHub pull request diff retrieval for Patch Intelligence."""

from urllib.parse import quote

import httpx

from app.api.v1.repository_preflight import _github_parts, RepositoryPreflightError

MAX_DIFF_BYTES = 1_000_000


class PullRequestDiffError(ValueError):
    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.status_code = status_code


async def fetch_pull_request_diff(url: str, number: int, access_token: str | None) -> str:
    try:
        owner, name = _github_parts(url)
    except RepositoryPreflightError as exc:
        raise PullRequestDiffError('PR import requires an HTTPS GitHub repository URL.') from exc
    headers = {
        'Accept': 'application/vnd.github.diff',
        'User-Agent': 'RepoMind',
        'X-GitHub-Api-Version': '2022-11-28',
    }
    if access_token:
        headers['Authorization'] = f'Bearer {access_token}'
    endpoint = f'https://api.github.com/repos/{quote(owner)}/{quote(name)}/pulls/{number}'
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=False) as client:
            async with client.stream('GET', endpoint, headers=headers) as response:
                if response.status_code == 404:
                    raise PullRequestDiffError('Pull request not found or GitHub access is missing.', 404)
                if response.status_code in {401, 403}:
                    raise PullRequestDiffError('GitHub denied access to this pull request.', 403)
                if response.status_code != 200:
                    raise PullRequestDiffError('GitHub could not provide the pull request diff.', 502)
                if int(response.headers.get('content-length', '0')) > MAX_DIFF_BYTES:
                    raise PullRequestDiffError('Pull request diff exceeds the 1 MB import limit.', 413)
                chunks = []
                size = 0
                async for chunk in response.aiter_bytes():
                    size += len(chunk)
                    if size > MAX_DIFF_BYTES:
                        raise PullRequestDiffError('Pull request diff exceeds the 1 MB import limit.', 413)
                    chunks.append(chunk)
    except PullRequestDiffError:
        raise
    except (httpx.TimeoutException, httpx.NetworkError) as exc:
        raise PullRequestDiffError('GitHub did not respond. Try again shortly.', 503) from exc
    try:
        diff = b''.join(chunks).decode('utf-8')
    except UnicodeDecodeError as exc:
        raise PullRequestDiffError('GitHub returned a diff that could not be read.', 502) from exc
    if not diff.startswith('diff --git '):
        raise PullRequestDiffError('GitHub returned no unified diff for this pull request.', 502)
    return diff
