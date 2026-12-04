from git import Actor, Repo

from app.knowledge.git_analyzer import GitHistoryAnalyzer
from app.knowledge.github_insights import github_coordinates


def test_git_insights_count_full_history_and_label_recent_sample(tmp_path):
    repo = Repo.init(tmp_path)
    author = Actor("Ada Developer", "ada@example.test")
    source = tmp_path / "app.py"
    source.write_text("value = 1\n", encoding="utf-8")
    repo.index.add(["app.py"])
    repo.index.commit("First commit", author=author, committer=author)
    source.write_text("value = 2\n", encoding="utf-8")
    repo.index.add(["app.py"])
    repo.index.commit("Second commit", author=author, committer=author)
    repo.close()

    result = GitHistoryAnalyzer(tmp_path).analyze(max_commits=1)

    assert result.source == "local_git"
    assert result.total_commits == 2
    assert result.sampled_commits == 1
    assert result.total_contributors == 1
    assert result.recent_commits[0].message == "Second commit"
    assert result.recent_commits[0].date


def test_only_github_repository_urls_are_accepted():
    assert github_coordinates("https://github.com/owner/project.git") == ("owner", "project")
    assert github_coordinates("git@github.com:owner/project.git") == ("owner", "project")
    assert github_coordinates("https://github.com.evil.example/owner/project") is None
    assert github_coordinates("https://github.com/owner/project/extra") is None
