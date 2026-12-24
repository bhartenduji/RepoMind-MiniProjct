"""Auditable patch-dataset preparation without inventing missing provenance.

The repository-disjoint and temporal splits are independent evaluation views.
This module prepares data only; it does not train or load a production model.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


SCHEMA_VERSION = "repomind_patch_foundry_v1"
TOKEN_RE = re.compile(r"[A-Za-z_][A-Za-z_0-9]*|\d+|[^\s]", re.UNICODE)


class DatasetAuditError(ValueError):
    """Raised when source data cannot support a reproducible evaluation."""


def _canonical_patch(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return "\n".join(line.rstrip() for line in value.replace("\r\n", "\n").replace("\r", "\n").splitlines()).strip()


def _repo_identity(row: dict[str, Any]) -> str:
    for key in ("repository_id", "repo_id", "repository", "repo_url", "repository_url"):
        value = row.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip().lower()
    raise DatasetAuditError("Every record must carry repository_id, repo_id, repository, repo_url, or repository_url.")


def _timestamp(row: dict[str, Any]) -> datetime:
    value = row.get("timestamp") or row.get("commit_timestamp") or row.get("committed_at")
    if not isinstance(value, str) or not value.strip():
        raise DatasetAuditError("Every record must carry an ISO commit timestamp.")
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError as exc:
        raise DatasetAuditError("Commit timestamps must be valid ISO-8601 values.") from exc
    if parsed.tzinfo is None:
        raise DatasetAuditError("Commit timestamps must include a timezone.")
    return parsed.astimezone(timezone.utc)


def _shingles(text: str) -> set[str]:
    tokens = TOKEN_RE.findall(text.lower())
    if not tokens:
        return {""}
    return {" ".join(tokens[i:i + 3]) for i in range(max(1, len(tokens) - 2))}


def _minhash(shingles: set[str]) -> tuple[int, ...]:
    prime = (1 << 61) - 1
    hashes = [int.from_bytes(hashlib.blake2b(item.encode("utf-8"), digest_size=8).digest(), "big") for item in shingles]
    signature = []
    for seed in range(16):
        a = 2 * seed + 1
        b = (seed + 1) * 0x9E3779B1
        signature.append(min(((a * value + b) % prime) for value in hashes))
    return tuple(signature)


def _duplicate_components(patches: list[str]) -> list[int]:
    """Return deterministic connected component IDs for exact/near patches.

    Eight two-row MinHash bands produce candidate pairs, then Jaccard similarity
    of token trigrams is checked. This avoids all-pairs comparison while making
    the near-duplicate threshold explicit and reviewable.
    """
    parent = list(range(len(patches)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[max(ra, rb)] = min(ra, rb)

    buckets: dict[tuple[int, tuple[int, int]], list[int]] = defaultdict(list)
    signatures: list[tuple[int, ...]] = []
    shingles_by_row = [_shingles(patch) for patch in patches]
    for index in range(len(patches)):
        shingles = shingles_by_row[index]
        signature = _minhash(shingles)
        signatures.append(signature)
        candidates: set[int] = set()
        for band in range(8):
            candidates.update(buckets[(band, signature[band * 2:band * 2 + 2])])
        for candidate in candidates:
            other = shingles_by_row[candidate]
            similarity = len(shingles & other) / max(1, len(shingles | other))
            if similarity >= 0.7:
                union(index, candidate)
        for band in range(8):
            buckets[(band, signature[band * 2:band * 2 + 2])].append(index)
    roots = sorted({find(i) for i in range(len(patches))})
    root_ids = {root: component for component, root in enumerate(roots)}
    return [root_ids[find(i)] for i in range(len(patches))]


def _split_sizes(total: int, ratios: tuple[float, float, float]) -> tuple[int, int, int]:
    if total == 0:
        return 0, 0, 0
    first = int(total * ratios[0])
    second = int(total * ratios[1])
    sizes = [first, second, total - first - second]
    if total >= 3:
        for index in range(3):
            if sizes[index] == 0:
                largest = max(range(3), key=lambda candidate: sizes[candidate])
                sizes[largest] -= 1
                sizes[index] = 1
    elif total == 2:
        sizes = [1, 0, 1]
    else:
        sizes = [1, 0, 0]
    return tuple(sizes)  # type: ignore[return-value]


def _assign_groups(groups: dict[str, list[int]], rows: list[dict[str, Any]], ratios: tuple[float, float, float], temporal: bool) -> dict[str, str]:
    if temporal:
        ordered = sorted(groups, key=lambda group: (min(rows[i]["_timestamp"] for i in groups[group]), group))
    else:
        ordered = sorted(groups, key=lambda group: hashlib.sha256(("repomind-foundry-v1:" + group).encode()).hexdigest())
    sizes = _split_sizes(len(ordered), ratios)
    boundaries = (sizes[0], sizes[0] + sizes[1])
    result: dict[str, str] = {}
    for index, group in enumerate(ordered):
        result[group] = "train" if index < boundaries[0] else "validation" if index < boundaries[1] else "test"
    return result


def prepare_dataset(records: list[dict[str, Any]], ratios: tuple[float, float, float] = (0.7, 0.15, 0.15)) -> tuple[dict[str, list[dict[str, Any]]], dict[str, Any]]:
    if len(ratios) != 3 or any(r <= 0 for r in ratios) or abs(sum(ratios) - 1.0) > 1e-9:
        raise DatasetAuditError("Split ratios must be three positive values summing to 1.0.")
    if not records:
        raise DatasetAuditError("The source dataset is empty.")

    rows: list[dict[str, Any]] = []
    for row_number, source in enumerate(records, start=1):
        if not isinstance(source, dict):
            raise DatasetAuditError(f"Record {row_number} must be an object.")
        patch = _canonical_patch(source.get("patch"))
        commit = str(source.get("commit_hash") or source.get("commit") or "").strip().lower()
        label = source.get("label")
        if not patch or not commit or label not in (0, 1, "0", "1", False, True):
            raise DatasetAuditError(f"Record {row_number} needs a patch, commit hash, and binary label.")
        rows.append({
            **source,
            "patch": patch,
            "label": int(label),
            "commit_hash": commit,
            "repository_id": _repo_identity(source),
            "_timestamp": _timestamp(source),
        })

    normalized_hashes = [hashlib.sha256(row["patch"].encode("utf-8")).hexdigest() for row in rows]
    duplicate_labels: dict[str, set[int]] = defaultdict(set)
    duplicate_rows: dict[str, list[int]] = defaultdict(list)
    for index, (digest, row) in enumerate(zip(normalized_hashes, rows)):
        duplicate_labels[digest].add(row["label"])
        duplicate_rows[digest].append(index)
    conflicts = {digest for digest, labels in duplicate_labels.items() if len(labels) > 1}
    if conflicts:
        rows = [row for row, digest in zip(rows, normalized_hashes) if digest not in conflicts]
        normalized_hashes = [digest for digest in normalized_hashes if digest not in conflicts]
    if not rows:
        raise DatasetAuditError("All records have conflicting labels for identical normalized patches.")

    components = _duplicate_components([row["patch"] for row in rows])
    exact_dup_records = sum(max(0, len(indexes) - 1) for digest, indexes in duplicate_rows.items() if digest not in conflicts)
    component_members: dict[int, list[int]] = defaultdict(list)
    for index, component in enumerate(components):
        component_members[component].append(index)
    near_component_count = sum(1 for members in component_members.values() if len(members) > 1)

    # Repository-disjoint view: keep all records from a repository and all
    # detected duplicate patches together. Connected grouping is conservative
    # when one near duplicate appears in more than one repository.
    repo_parent = list(range(len(rows)))
    def find(parent: list[int], i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    def union(parent: list[int], a: int, b: int) -> None:
        ra, rb = find(parent, a), find(parent, b)
        if ra != rb:
            parent[max(ra, rb)] = min(ra, rb)
    repos: dict[str, list[int]] = defaultdict(list)
    for index, row in enumerate(rows):
        repos[row["repository_id"]].append(index)
    for members in repos.values():
        for index in members[1:]: union(repo_parent, members[0], index)
    for members in component_members.values():
        for index in members[1:]: union(repo_parent, members[0], index)
    repo_groups: dict[str, list[int]] = defaultdict(list)
    for index in range(len(rows)):
        repo_groups[str(find(repo_parent, index))].append(index)
    repo_assignments = _assign_groups(repo_groups, rows, ratios, temporal=False)

    # Temporal view: commits and near duplicates remain in one split so a
    # change cannot leak across adjacent commit-level records.
    temporal_parent = list(range(len(rows)))
    commit_members: dict[str, list[int]] = defaultdict(list)
    for index, row in enumerate(rows): commit_members[row["commit_hash"]].append(index)
    for members in commit_members.values():
        for index in members[1:]: union(temporal_parent, members[0], index)
    for members in component_members.values():
        for index in members[1:]: union(temporal_parent, members[0], index)
    temporal_groups: dict[str, list[int]] = defaultdict(list)
    for index in range(len(rows)):
        temporal_groups[str(find(temporal_parent, index))].append(index)
    temporal_assignments = _assign_groups(temporal_groups, rows, ratios, temporal=True)

    def materialize(assignments: dict[str, str], parent: list[int]) -> dict[str, list[dict[str, Any]]]:
        output = {name: [] for name in ("train", "validation", "test")}
        for index, row in enumerate(rows):
            clean = {key: value for key, value in row.items() if not key.startswith("_")}
            output[assignments[str(find(parent, index))]].append(clean)
        return output

    repository_splits = materialize(repo_assignments, repo_parent)
    temporal_splits = materialize(temporal_assignments, temporal_parent)
    source_payload = json.dumps(records, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    manifest = {
        "schema_version": SCHEMA_VERSION,
        "source_sha256": hashlib.sha256(source_payload).hexdigest(),
        "input_records": len(records),
        "usable_records": len(rows),
        "conflicting_exact_patch_groups_excluded": len(conflicts),
        "exact_duplicate_records": exact_dup_records,
        "near_duplicate_components": near_component_count,
        "repository_count": len({row["repository_id"] for row in rows}),
        "commit_count": len({row["commit_hash"] for row in rows}),
        "label_counts": dict(sorted(Counter(str(row["label"]) for row in rows).items())),
        "split_ratios_requested": {"train": ratios[0], "validation": ratios[1], "test": ratios[2]},
        "views": {
            "repository_disjoint": {name: len(items) for name, items in repository_splits.items()},
            "temporal_commit_ordered": {name: len(items) for name, items in temporal_splits.items()},
        },
        "limitations": [
            "Repository-disjoint and temporal splits are separate evaluation views.",
            "Near duplicates are candidate-matched with token-trigram MinHash bands and confirmed at Jaccard similarity >= 0.7.",
            "This audit does not confirm label correctness or model quality.",
            "The manifest does not promote, train, or integrate a model.",
        ],
    }
    return {"repository_disjoint": repository_splits, "temporal_commit_ordered": temporal_splits}, manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=Path("data/processed/change_classifier_dataset.json"))
    parser.add_argument("--output", type=Path, default=Path("data/processed/patch_foundry_v1"))
    parser.add_argument("--ratios", nargs=3, type=float, default=(0.7, 0.15, 0.15), metavar=("TRAIN", "VALIDATION", "TEST"))
    args = parser.parse_args(argv)
    try:
        source = json.loads(args.input.read_text(encoding="utf-8"))
        if not isinstance(source, list):
            raise DatasetAuditError("The input JSON root must be an array of records.")
        splits, manifest = prepare_dataset(source, tuple(args.ratios))
    except (OSError, json.JSONDecodeError, DatasetAuditError) as exc:
        print(f"Data Foundry check failed: {exc}", file=sys.stderr)
        return 2
    args.output.mkdir(parents=True, exist_ok=True)
    for view, datasets in splits.items():
        view_dir = args.output / view
        view_dir.mkdir(parents=True, exist_ok=True)
        for name, records in datasets.items():
            (view_dir / f"{name}.json").write_text(json.dumps(records, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(manifest, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
