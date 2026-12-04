from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, Any
from pydantic import BaseModel, Field

try:
    import git
except ImportError:
    git = None


class GitContributor(BaseModel):
    name: str
    email: Optional[str] = None
    commit_count: int = 0
    first_commit_date: Optional[str] = None
    last_commit_date: Optional[str] = None


class GitCommitItem(BaseModel):
    commit_sha: str
    short_sha: str
    author_name: str
    author_email: Optional[str] = None
    date: str
    message: str
    files_changed: Optional[int] = None
    insertions: Optional[int] = None
    deletions: Optional[int] = None


class FileChurnItem(BaseModel):
    file_path: str
    change_count: int
    insertions: int = 0
    deletions: int = 0


class CoChangePair(BaseModel):
    file_a: str
    file_b: str
    co_change_count: int


class GitHistoryAnalysisResult(BaseModel):
    is_git_repository: bool = False
    source: str = "unavailable"
    total_commits: int = 0
    sampled_commits: int = 0
    total_contributors: int = 0
    contributors_truncated: bool = False
    github: Optional[dict[str, Any]] = None
    contributors: list[GitContributor] = Field(default_factory=list)
    recent_commits: list[GitCommitItem] = Field(default_factory=list)
    monthly_activity: list[dict[str, Any]] = Field(default_factory=list)
    churn_hotspots: list[FileChurnItem] = Field(default_factory=list)
    co_change_pairs: list[CoChangePair] = Field(default_factory=list)
    active_branches: list[str] = Field(default_factory=list)
    first_commit_date: Optional[str] = None
    latest_commit_date: Optional[str] = None


class GitHistoryAnalyzer:
    """Extracts actual Git development telemetry, contributor rankings, and churn metrics."""

    def __init__(self, repo_dir: Path | str):
        self.repo_dir = Path(repo_dir)

    def analyze(self, max_commits: int = 200) -> GitHistoryAnalysisResult:
        if not git or not (self.repo_dir / ".git").exists():
            return GitHistoryAnalysisResult(
                is_git_repository=False,
                total_commits=0,
                total_contributors=0,
            )

        try:
            repo = git.Repo(self.repo_dir)
        except Exception:
            return GitHistoryAnalysisResult(is_git_repository=False)

        try:
            return self._analyze_repository(repo, max_commits)
        finally:
            repo.close()

    def _analyze_repository(self, repo: Any, max_commits: int) -> GitHistoryAnalysisResult:

        contributors_map: dict[str, dict[str, Any]] = {}
        commits_list: list[GitCommitItem] = []
        file_churn: dict[str, dict[str, int]] = {}
        co_changes: dict[tuple[str, str], int] = {}
        monthly_counts: dict[str, int] = {}

        try:
            commits = list(repo.iter_commits(max_count=max_commits))
        except Exception:
            commits = []

        sampled_commits = len(commits)
        try:
            total_commits = int(repo.git.rev_list("--count", "HEAD"))
        except Exception:
            total_commits = sampled_commits

        for commit in commits:
            author_name = commit.author.name or "Unknown"
            author_email = commit.author.email or ""
            c_date = datetime.fromtimestamp(commit.committed_date, tz=timezone.utc).isoformat()
            month_key = datetime.fromtimestamp(commit.committed_date, tz=timezone.utc).strftime("%Y-%m")

            monthly_counts[month_key] = monthly_counts.get(month_key, 0) + 1

            # Contributor tracking
            if author_name not in contributors_map:
                contributors_map[author_name] = {
                    "name": author_name,
                    "email": author_email,
                    "commit_count": 0,
                    "first_commit_date": c_date,
                    "last_commit_date": c_date,
                }
            contributors_map[author_name]["commit_count"] += 1
            contributors_map[author_name]["first_commit_date"] = c_date

            # Stats & changed files
            changed_files_list = []
            insertions = 0
            deletions = 0
            try:
                stats = commit.stats
                insertions = stats.total.get("insertions", 0)
                deletions = stats.total.get("deletions", 0)
                changed_files_list = list(stats.files.keys())
            except Exception:
                pass

            for f in changed_files_list:
                clean_f = f.replace("\\", "/")
                if clean_f not in file_churn:
                    file_churn[clean_f] = {"change_count": 0, "insertions": 0, "deletions": 0}
                file_churn[clean_f]["change_count"] += 1

            # Co-change pairwise tracking
            for i in range(len(changed_files_list)):
                for j in range(i + 1, min(len(changed_files_list), i + 6)):
                    f1 = changed_files_list[i].replace("\\", "/")
                    f2 = changed_files_list[j].replace("\\", "/")
                    pair = tuple(sorted([f1, f2]))
                    co_changes[pair] = co_changes.get(pair, 0) + 1

            commits_list.append(
                GitCommitItem(
                    commit_sha=commit.hexsha,
                    short_sha=commit.hexsha[:7],
                    author_name=author_name,
                    author_email=author_email,
                    date=c_date,
                    message=commit.message.strip().splitlines()[0] if commit.message else "",
                    files_changed=len(changed_files_list),
                    insertions=insertions,
                    deletions=deletions,
                )
            )

        # Format contributors
        contributors = [
            GitContributor(
                name=c["name"],
                email=c["email"],
                commit_count=c["commit_count"],
                first_commit_date=c["first_commit_date"],
                last_commit_date=c["last_commit_date"],
            )
            for c in sorted(contributors_map.values(), key=lambda x: x["commit_count"], reverse=True)
        ]

        # Top churn hotspots
        churn_items = [
            FileChurnItem(
                file_path=fpath,
                change_count=vals["change_count"],
                insertions=vals["insertions"],
                deletions=vals["deletions"],
            )
            for fpath, vals in sorted(file_churn.items(), key=lambda x: x[1]["change_count"], reverse=True)[:15]
        ]

        # Top co-change pairs
        top_co_changes = [
            CoChangePair(file_a=pair[0], file_b=pair[1], co_change_count=count)
            for pair, count in sorted(co_changes.items(), key=lambda x: x[1], reverse=True)[:10]
        ]

        # Monthly activity sorted
        monthly_activity = [
            {"month": m, "commits": count}
            for m, count in sorted(monthly_counts.items())
        ]

        branches = []
        try:
            branches = [b.name for b in repo.branches]
        except Exception:
            pass

        first_date = commits_list[-1].date if commits_list else None
        latest_date = commits_list[0].date if commits_list else None

        return GitHistoryAnalysisResult(
            is_git_repository=True,
            source="local_git",
            total_commits=total_commits,
            sampled_commits=sampled_commits,
            total_contributors=len(contributors),
            contributors=contributors,
            recent_commits=commits_list[:50],
            monthly_activity=monthly_activity,
            churn_hotspots=churn_items,
            co_change_pairs=top_co_changes,
            active_branches=branches,
            first_commit_date=first_date,
            latest_commit_date=latest_date,
        )
