"""Read repository activity from GitHub when the indexed source has no Git history."""

import asyncio
import re
from collections import Counter
from datetime import datetime
from urllib.parse import urlparse

import httpx

from app.knowledge.git_analyzer import GitCommitItem, GitContributor, GitHistoryAnalysisResult


def github_coordinates(remote: str | None) -> tuple[str, str] | None:
    if not remote:
        return None
    if remote.startswith("git@github.com:"):
        path = remote.split(":", 1)[1]
    else:
        parsed = urlparse(remote)
        if parsed.scheme not in {"http", "https"} or parsed.hostname != "github.com":
            return None
        path = parsed.path
    parts = path.strip("/").removesuffix(".git").split("/")
    if len(parts) != 2 or not all(re.fullmatch(r"[A-Za-z0-9_.-]+", part) for part in parts):
        return None
    return parts[0], parts[1]


def _last_page(link_header: str) -> int | None:
    for item in link_header.split(","):
        if 'rel="last"' in item:
            match = re.search(r"[?&]page=(\d+)", item)
            return int(match.group(1)) if match else None
    return None


async def github_insights(remote: str | None, token: str | None = None) -> GitHistoryAnalysisResult:
    coordinates = github_coordinates(remote)
    if not coordinates:
        return GitHistoryAnalysisResult()
    owner, name = coordinates
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "RepoMind"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    base = f"https://api.github.com/repos/{owner}/{name}"
    async with httpx.AsyncClient(headers=headers, timeout=20, follow_redirects=False) as client:
        metadata_response = await client.get(base)
        metadata_response.raise_for_status()
        metadata = metadata_response.json()
        branch = metadata.get("default_branch") or "main"
        commits_response, contributors_response = await asyncio.gather(
            client.get(f"{base}/commits", params={"sha": branch, "per_page": 100, "page": 1}),
            client.get(f"{base}/contributors", params={"anon": "true", "per_page": 100, "page": 1}),
        )
        if commits_response.status_code == 409:
            commits_data = []
        else:
            commits_response.raise_for_status()
            commits_data = commits_response.json()
        if contributors_response.status_code == 204:
            contributors_data = []
        else:
            contributors_response.raise_for_status()
            contributors_data = contributors_response.json()

        last_page = _last_page(commits_response.headers.get("link", ""))
        last_commits = commits_data
        if last_page and last_page > 1:
            final_response = await client.get(f"{base}/commits", params={"sha": branch, "per_page": 100, "page": last_page})
            final_response.raise_for_status()
            last_commits = final_response.json()
        total_commits = (last_page - 1) * 100 + len(last_commits) if last_page else len(commits_data)

        last_contributor_page = _last_page(contributors_response.headers.get("link", "")) or 1
        page = 2
        while page <= min(last_contributor_page, 5):
            next_response = await client.get(f"{base}/contributors", params={"anon": "true", "per_page": 100, "page": page})
            next_response.raise_for_status()
            batch = next_response.json()
            if not batch:
                break
            contributors_data.extend(batch)
            page += 1
            if len(batch) < 100:
                break

    commits: list[GitCommitItem] = []
    monthly = Counter()
    for item in commits_data:
        sha = item.get("sha", "")
        author = item.get("commit", {}).get("author") or {}
        date = author.get("date") or ""
        if date:
            try:
                monthly[datetime.fromisoformat(date.replace("Z", "+00:00")).strftime("%Y-%m")] += 1
            except ValueError:
                pass
        commits.append(GitCommitItem(
            commit_sha=sha, short_sha=sha[:7],
            author_name=author.get("name") or (item.get("author") or {}).get("login") or "Unknown",
            author_email=author.get("email"), date=date,
            message=(item.get("commit", {}).get("message") or "").splitlines()[0],
        ))
    contributors = [GitContributor(
        name=item.get("login") or item.get("name") or "Unknown",
        email=item.get("email"), commit_count=item.get("contributions", 0),
    ) for item in contributors_data]
    oldest = (last_commits[-1].get("commit", {}).get("author") or {}).get("date") if last_commits else None
    return GitHistoryAnalysisResult(
        is_git_repository=True, source="github_api", total_commits=total_commits,
        sampled_commits=len(commits), total_contributors=len(contributors),
        contributors_truncated=last_contributor_page > 5,
        github={
            "full_name": metadata.get("full_name"), "html_url": metadata.get("html_url"),
            "description": metadata.get("description"), "default_branch": branch,
            "stars": metadata.get("stargazers_count"), "forks": metadata.get("forks_count"),
            "open_issues": metadata.get("open_issues_count"), "watchers": metadata.get("subscribers_count"),
            "created_at": metadata.get("created_at"), "updated_at": metadata.get("updated_at"),
            "pushed_at": metadata.get("pushed_at"), "homepage": metadata.get("homepage"),
            "topics": metadata.get("topics") or [], "license": (metadata.get("license") or {}).get("spdx_id"),
        },
        contributors=contributors, recent_commits=commits[:50],
        monthly_activity=[{"month": month, "commits": count} for month, count in sorted(monthly.items())],
        active_branches=[branch],
        first_commit_date=oldest,
        latest_commit_date=commits[0].date if commits else None,
    )
