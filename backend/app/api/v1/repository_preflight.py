"""GitHub repository checks before a hosted user starts indexing."""

from urllib.parse import quote, urlsplit

import httpx
from pydantic import BaseModel, Field


class RepositoryPreflightRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2048)
    branch: str | None = Field(default=None, max_length=255)
    access_token: str | None = Field(default=None, max_length=4096)


class RepositoryPreflightResponse(BaseModel):
    repository: str
    branch: str
    primary_language: str | None = None
    size_kb: int
    private: bool
    warnings: list[str] = Field(default_factory=list)


class RepositoryPreflightError(ValueError):
    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.status_code = status_code


def _github_parts(url: str) -> tuple[str, str]:
    try:
        parsed = urlsplit(url.strip())
        port = parsed.port
    except ValueError as exc:
        raise RepositoryPreflightError('Use an HTTPS GitHub repository URL.') from exc
    parts = parsed.path.strip('/').split('/')
    if (parsed.scheme != 'https' or parsed.hostname != 'github.com'
            or port is not None or parsed.username is not None
            or parsed.password is not None or parsed.query or parsed.fragment
            or len(parts) != 2 or not all(parts)):
        raise RepositoryPreflightError('Use an HTTPS GitHub repository URL.')
    owner, name = parts
    if name.endswith('.git'):
        name = name[:-4]
    import re
    if not re.fullmatch(r'[A-Za-z0-9-]+', owner) or not re.fullmatch(r'[A-Za-z0-9_.-]+', name):
        raise RepositoryPreflightError('Use an HTTPS GitHub repository URL.')
    return owner, name


async def check_github_repository(data: RepositoryPreflightRequest) -> RepositoryPreflightResponse:
    owner, name = _github_parts(data.url)
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'RepoMind'}
    if data.access_token:
        headers['Authorization'] = f'Bearer {data.access_token}'
    base = f'https://api.github.com/repos/{quote(owner)}/{quote(name)}'
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=False) as client:
            response = await client.get(base, headers=headers)
            if response.status_code == 404:
                raise RepositoryPreflightError('Repository not found or your token cannot access it.', 404)
            if response.status_code == 401:
                raise RepositoryPreflightError('GitHub rejected the access token.', 401)
            if response.status_code == 403:
                raise RepositoryPreflightError('GitHub denied the repository check. Check token access or try later.', 403)
            response.raise_for_status()
            metadata = response.json()
            branch = (data.branch or '').strip() or metadata.get('default_branch') or 'main'
            branch_response = await client.get(f'{base}/branches/{quote(branch, safe="")}', headers=headers)
            if branch_response.status_code == 404:
                raise RepositoryPreflightError(f'Branch {branch} was not found or is not accessible.', 404)
            if branch_response.status_code == 403:
                raise RepositoryPreflightError('GitHub denied the branch check. Check token access or try later.', 403)
            branch_response.raise_for_status()
    except RepositoryPreflightError:
        raise
    except (httpx.TimeoutException, httpx.NetworkError) as exc:
        raise RepositoryPreflightError('GitHub did not respond. Check the network and retry.', 503) from exc
    except httpx.HTTPStatusError as exc:
        raise RepositoryPreflightError('GitHub could not validate this repository right now.', 502) from exc

    size_kb = int(metadata.get('size') or 0)
    warnings = []
    if size_kb > 100_000:
        warnings.append('This repository is over 100 MB; indexing may take longer on the current server.')
    return RepositoryPreflightResponse(
        repository=f'{owner}/{name}', branch=branch,
        primary_language=metadata.get('language'), size_kb=size_kb,
        private=bool(metadata.get('private')), warnings=warnings,
    )
