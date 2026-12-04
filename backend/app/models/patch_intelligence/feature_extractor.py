import math
import re
from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class PatchFeatures:
    lines_added: int = 0
    lines_deleted: int = 0
    files_changed: int = 0
    has_test_changes: bool = False
    has_doc_changes: bool = False
    languages_affected: list[str] = field(default_factory=list)
    max_file_changes: int = 0
    avg_file_changes: float = 0.0
    has_import_changes: bool = False
    has_config_changes: bool = False
    change_entropy: float = 0.0
    hunks_count: int = 0
    binary_files_changed: bool = False
    file_paths: list[str] = field(default_factory=list)

    def to_vector(self) -> list[float]:
        """Convert numeric features into a normalized float vector for neural net input."""
        return [
            math.log1p(max(0.0, float(self.lines_added))),
            math.log1p(max(0.0, float(self.lines_deleted))),
            math.log1p(max(0.0, float(self.files_changed))),
            1.0 if self.has_test_changes else 0.0,
            1.0 if self.has_doc_changes else 0.0,
            math.log1p(max(0.0, float(self.max_file_changes))),
            math.log1p(max(0.0, float(self.avg_file_changes))),
            1.0 if self.has_import_changes else 0.0,
            1.0 if self.has_config_changes else 0.0,
            float(self.change_entropy),
            math.log1p(max(0.0, float(self.hunks_count))),
            1.0 if self.binary_files_changed else 0.0,
        ]


LANGUAGE_EXTENSIONS = {
    ".py": "python",
    ".js": "javascript",
    ".jsx": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".java": "java",
    ".go": "go",
    ".rs": "rust",
    ".cpp": "cpp",
    ".c": "c",
    ".cs": "csharp",
    ".rb": "ruby",
    ".php": "php",
    ".html": "html",
    ".css": "css",
}

DOC_EXTENSIONS = {".md", ".rst", ".txt", ".adoc"}
CONFIG_EXTENSIONS = {".json", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".xml", ".env"}


class PatchFeatureExtractor:
    """Extracts structural, lexical, and statistical features from git diffs."""

    def extract_from_diff(self, diff_text: str) -> PatchFeatures:
        if not diff_text or not diff_text.strip():
            return PatchFeatures()

        lines = diff_text.splitlines()

        files: dict[str, dict[str, int]] = {}
        current_file = None
        old_file = None
        hunks_count = 0
        binary_files_changed = False
        has_import_changes = False

        diff_file_re = re.compile(r"^diff --git a/(.*?) b/(.*?)$")
        new_file_re = re.compile(r"^\+\+\+ b/(.*?)$")
        hunk_re = re.compile(r"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@")
        binary_re = re.compile(r"^Binary files .* differ$")
        import_re = re.compile(r"^[+-]\s*(import\s+|from\s+\w+\s+import|const\s+.*?=\s*require\(|#include\s+)")

        for line in lines:
            if binary_re.match(line):
                binary_files_changed = True
                continue

            diff_match = diff_file_re.match(line)
            if diff_match:
                current_file = diff_match.group(2)
                if current_file not in files:
                    files[current_file] = {"added": 0, "deleted": 0}
                continue

            if line.startswith("--- a/"):
                old_file = line[6:].split("\t")[0]
                continue
            if line.startswith("+++ /dev/null") and old_file:
                current_file = old_file
                files.setdefault(current_file, {"added": 0, "deleted": 0})
                continue

            new_file_match = new_file_re.match(line)
            if new_file_match:
                fn = new_file_match.group(1)
                if fn != "/dev/null":
                    current_file = fn
                    if current_file not in files:
                        files[current_file] = {"added": 0, "deleted": 0}
                continue

            if hunk_re.match(line):
                hunks_count += 1
                continue

            if line.startswith("+") and not line.startswith("+++"):
                if current_file:
                    files[current_file]["added"] += 1
                if import_re.match(line):
                    has_import_changes = True

            elif line.startswith("-") and not line.startswith("---"):
                if current_file:
                    files[current_file]["deleted"] += 1
                if import_re.match(line):
                    has_import_changes = True

        file_paths = list(files.keys())
        total_files = len(file_paths)
        total_added = sum(f["added"] for f in files.values())
        total_deleted = sum(f["deleted"] for f in files.values())

        file_changes = [f["added"] + f["deleted"] for f in files.values()]
        max_file_changes = max(file_changes) if file_changes else 0
        avg_file_changes = sum(file_changes) / total_files if total_files > 0 else 0.0

        # Change entropy
        total_changes = total_added + total_deleted
        change_entropy = 0.0
        if total_changes > 0 and total_files > 1:
            for changes in file_changes:
                if changes > 0:
                    p = changes / total_changes
                    change_entropy -= p * math.log2(p)

        # Detect types of files
        has_test_changes = any(
            any(tp in p.lower() for tp in ["test", "spec", "tests/"])
            for p in file_paths
        )

        has_doc_changes = any(
            Path(p).suffix.lower() in DOC_EXTENSIONS or "docs/" in p.lower() or "readme" in p.lower()
            for p in file_paths
        )

        has_config_changes = any(
            Path(p).suffix.lower() in CONFIG_EXTENSIONS or Path(p).name.startswith(".env")
            for p in file_paths
        )

        languages_set: set[str] = set()
        for p in file_paths:
            ext = Path(p).suffix.lower()
            lang = LANGUAGE_EXTENSIONS.get(ext)
            if lang:
                languages_set.add(lang)

        return PatchFeatures(
            lines_added=total_added,
            lines_deleted=total_deleted,
            files_changed=total_files,
            has_test_changes=has_test_changes,
            has_doc_changes=has_doc_changes,
            languages_affected=sorted(list(languages_set)),
            max_file_changes=max_file_changes,
            avg_file_changes=avg_file_changes,
            has_import_changes=has_import_changes,
            has_config_changes=has_config_changes,
            change_entropy=change_entropy,
            hunks_count=hunks_count,
            binary_files_changed=binary_files_changed,
            file_paths=file_paths,
        )
