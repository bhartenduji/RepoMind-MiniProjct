import pytest
import json

from dataset.data_foundry import DatasetAuditError, main, prepare_dataset


def record(repo: str, commit: str, when: str, patch: str, label: int = 1):
    return {
        "repository_id": repo,
        "commit_hash": commit,
        "timestamp": when,
        "patch": patch,
        "label": label,
    }


def test_foundry_emits_reproducible_disjoint_and_temporal_views():
    source = [
        record("org/a", "a1", "2024-01-01T00:00:00Z", "def alpha():\n    return 1", 1),
        record("org/a", "a2", "2024-01-02T00:00:00Z", "def beta():\n    return 2", 0),
        record("org/b", "b1", "2024-01-03T00:00:00Z", "def gamma():\n    return 3", 1),
        record("org/c", "c1", "2024-01-04T00:00:00Z", "def delta():\n    return 4", 0),
        record("org/d", "d1", "2024-01-05T00:00:00Z", "def epsilon():\n    return 5", 1),
        record("org/e", "e1", "2024-01-06T00:00:00Z", "def zeta():\n    return 6", 0),
    ]

    splits, manifest = prepare_dataset(source)
    repeated_splits, repeated_manifest = prepare_dataset(source)
    assert splits == repeated_splits
    assert manifest == repeated_manifest

    repo_view = splits["repository_disjoint"]
    repo_sets = {
        name: {row["repository_id"] for row in rows}
        for name, rows in repo_view.items()
    }
    assert repo_sets["train"].isdisjoint(repo_sets["validation"])
    assert repo_sets["train"].isdisjoint(repo_sets["test"])
    assert repo_sets["validation"].isdisjoint(repo_sets["test"])

    temporal_view = splits["temporal_commit_ordered"]
    temporal_sets = {
        name: {row["commit_hash"] for row in rows}
        for name, rows in temporal_view.items()
    }
    assert temporal_sets["train"].isdisjoint(temporal_sets["validation"])
    assert temporal_sets["train"].isdisjoint(temporal_sets["test"])
    assert temporal_sets["validation"].isdisjoint(temporal_sets["test"])
    assert manifest["source_sha256"]
    assert manifest["schema_version"] == "repomind_patch_foundry_v1"


def test_foundry_rejects_missing_repository_identity_instead_of_fabricating_it():
    source = [record("org/a", "a1", "2024-01-01T00:00:00Z", "patch")]
    del source[0]["repository_id"]
    with pytest.raises(DatasetAuditError, match="repository_id"):
        prepare_dataset(source)


def test_foundry_rejects_timezone_free_commit_timestamps():
    source = [record("org/a", "a1", "2024-01-01T00:00:00", "patch")]
    with pytest.raises(DatasetAuditError, match="timezone"):
        prepare_dataset(source)


def test_foundry_excludes_identical_patch_groups_with_conflicting_labels():
    source = [
        record("org/a", "a1", "2024-01-01T00:00:00Z", "same patch", 0),
        record("org/b", "b1", "2024-01-02T00:00:00Z", "same patch", 1),
        record("org/c", "c1", "2024-01-03T00:00:00Z", "different patch", 1),
    ]
    splits, manifest = prepare_dataset(source)
    all_rows = [row for view in splits.values() for rows in view.values() for row in rows]
    assert manifest["conflicting_exact_patch_groups_excluded"] == 1
    assert all(row["patch"] != "same patch" for row in all_rows)
    assert manifest["usable_records"] == 1


def test_foundry_groups_near_duplicate_patches_for_split_leakage_control():
    first = "def calculate_total(items):\n    total = 0\n    for item in items:\n        total += item.price\n    return total"
    second = "def calculate_total(items):\n    total = 0\n    for item in items:\n        total += item.cost\n    return total"
    _, manifest = prepare_dataset([
        record("org/a", "a1", "2024-01-01T00:00:00Z", first, 1),
        record("org/b", "b1", "2024-01-02T00:00:00Z", second, 1),
    ])
    assert manifest["near_duplicate_components"] == 1


def test_foundry_cli_writes_both_split_views_and_manifest(tmp_path):
    source = tmp_path / "source.json"
    output = tmp_path / "prepared"
    source.write_text(json.dumps([
        record("org/a", "a1", "2024-01-01T00:00:00Z", "patch one", 1),
        record("org/b", "b1", "2024-01-02T00:00:00Z", "patch two", 0),
        record("org/c", "c1", "2024-01-03T00:00:00Z", "patch three", 1),
    ]), encoding="utf-8")

    assert main(["--input", str(source), "--output", str(output)]) == 0
    assert (output / "manifest.json").is_file()
    assert (output / "repository_disjoint" / "train.json").is_file()
    assert (output / "temporal_commit_ordered" / "test.json").is_file()
