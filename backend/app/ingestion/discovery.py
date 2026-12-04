import fnmatch
import hashlib
from pathlib import Path
from typing import Optional
from pydantic import BaseModel, ConfigDict

try:
    import pathspec
except ImportError:
    pathspec = None

# Extension to programming language mapping
LANGUAGE_EXTENSIONS: dict[str, str] = {
    ".py": "python",
    ".pyw": "python",
    ".java": "java",
    ".js": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".jsx": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".go": "go",
    ".rs": "rust",
    ".rb": "ruby",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".cxx": "cpp",
    ".hpp": "cpp",
    ".hxx": "cpp",
    ".h": "cpp",
    ".c": "c",
    ".cs": "csharp",
    ".php": "php",
    ".html": "html",
    ".htm": "html",
    ".css": "css",
    ".scss": "css",
    ".sass": "css",
    ".less": "css",
    ".sh": "shell",
    ".bash": "shell",
    ".zsh": "shell",
    ".sql": "sql",
    ".swift": "swift",
    ".kt": "kotlin",
    ".scala": "scala",
    ".r": "r",
    ".dart": "dart",
    ".lua": "lua",
}

DOC_EXTENSIONS: set[str] = {
    ".md", ".markdown", ".rst", ".txt", ".adoc", ".asciidoc", ".tex"
}

CONFIG_EXTENSIONS: set[str] = {
    ".json", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".conf",
    ".xml", ".env", ".properties", ".editorconfig", ".flake8"
}

BINARY_EXTENSIONS: set[str] = {
    ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".webp", ".tiff",
    ".pdf", ".zip", ".tar", ".gz", ".bz2", ".7z", ".rar",
    ".exe", ".dll", ".so", ".dylib", ".bin", ".iso",
    ".pyc", ".pyd", ".pyo", ".class", ".jar", ".war",
    ".woff", ".woff2", ".ttf", ".eot", ".otf",
    ".mp3", ".mp4", ".wav", ".avi", ".mov", ".mkv",
    ".db", ".sqlite", ".sqlite3"
}

GENERATED_PATH_PATTERNS: list[str] = [
    "*/node_modules/*", "node_modules/*",
    "*/__pycache__/*", "__pycache__/*",
    "*/dist/*", "dist/*",
    "*/build/*", "build/*",
    "*/.git/*", ".git/*",
    "*/.hg/*", ".hg/*",
    "*/.svn/*", ".svn/*",
    "*/.pytest_cache/*", ".pytest_cache/*",
    "*/.mypy_cache/*", ".mypy_cache/*",
    "*/.tox/*", ".tox/*",
    "*/.nox/*", ".nox/*",
    "*/.venv/*", ".venv/*",
    "*/venv/*", "venv/*",
    "*.min.js", "*.min.css",
    "*.generated.*", "*.g.dart"
]

TEST_PATH_PATTERNS: list[str] = [
    "*/test_*", "test_*",
    "*_test.*", "*_test_*",
    "*/tests/*", "tests/*",
    "*/test/*", "test/*",
    "*/spec/*", "spec/*",
    "*_spec.*", "*Spec.*",
    "*Test.*", "*TestCase.*"
]


class DiscoveredFile(BaseModel):
    path: str  # repository-relative canonical path with forward slashes
    absolute_path: Path
    file_type: str  # source, test, doc, config, generated, binary, unknown
    language: Optional[str] = None
    size_bytes: int = 0
    content_hash: Optional[str] = None
    line_count: int = 0
    encoding: Optional[str] = None
    is_binary: bool = False

    model_config = ConfigDict(arbitrary_types_allowed=True)


class FileDiscovery:
    def __init__(
        self,
        repo_root: Path | str,
        max_file_size_bytes: int = 10 * 1024 * 1024,  # 10MB
        exclude_patterns: Optional[list[str]] = None,
    ):
        self.repo_root = Path(repo_root).resolve()
        self.max_file_size_bytes = max_file_size_bytes
        self.exclude_patterns = exclude_patterns or []
        self._gitignore_spec = self._load_gitignore()

    def _load_gitignore(self):
        gitignore_path = self.repo_root / ".gitignore"
        if gitignore_path.is_symlink() or not gitignore_path.exists():
            return None
        
        try:
            with open(gitignore_path, "r", encoding="utf-8", errors="ignore") as f:
                lines = [line.strip() for line in f if line.strip() and not line.startswith("#")]
            
            if pathspec:
                return pathspec.PathSpec.from_lines("gitwildmatch", lines)
            return lines
        except Exception:
            return None

    def _is_gitignored(self, rel_path_str: str) -> bool:
        if self._gitignore_spec is None:
            return False
        
        if pathspec and hasattr(self._gitignore_spec, "match_file"):
            return self._gitignore_spec.match_file(rel_path_str)
        
        # Fallback gitignore matcher using fnmatch
        lines: list[str] = self._gitignore_spec
        ignored = False
        for pattern in lines:
            negated = pattern.startswith("!")
            p = pattern[1:] if negated else pattern
            # Directory-only match
            if p.endswith("/"):
                p_clean = p.rstrip("/")
                if fnmatch.fnmatch(rel_path_str, f"*{p_clean}*"):
                    ignored = not negated
            else:
                parts = p.split("/")
                if len(parts) == 1:
                    # Match against filename or anywhere
                    if fnmatch.fnmatch(Path(rel_path_str).name, p) or fnmatch.fnmatch(rel_path_str, f"*{p}*"):
                        ignored = not negated
                else:
                    if fnmatch.fnmatch(rel_path_str, p) or fnmatch.fnmatch(rel_path_str, f"*/{p}"):
                        ignored = not negated
        return ignored

    def _is_excluded(self, rel_path_str: str) -> bool:
        # Always exclude internal git database
        if rel_path_str == ".git" or rel_path_str.startswith(".git/"):
            return True
            
        for pattern in self.exclude_patterns:
            if fnmatch.fnmatch(rel_path_str, pattern) or fnmatch.fnmatch(Path(rel_path_str).name, pattern):
                return True
        return False

    def is_binary_file(self, file_path: Path) -> bool:
        ext = file_path.suffix.lower()
        if ext in BINARY_EXTENSIONS:
            return True
        try:
            with open(file_path, "rb") as f:
                chunk = f.read(8192)
                if b"\x00" in chunk:
                    return True
        except Exception:
            return True
        return False

    def classify_file(self, rel_path: str, is_binary: bool) -> tuple[str, Optional[str]]:
        """Returns (file_type, language)."""
        rel_posix = rel_path.replace("\\", "/")
        path_obj = Path(rel_path)
        ext = path_obj.suffix.lower()

        # Check if generated
        for pattern in GENERATED_PATH_PATTERNS:
            if fnmatch.fnmatch(rel_posix, pattern) or fnmatch.fnmatch(path_obj.name, pattern):
                lang = LANGUAGE_EXTENSIONS.get(ext)
                return "generated", lang

        # Check if binary
        if is_binary:
            return "binary", None

        # Check if test file
        is_test = False
        for pattern in TEST_PATH_PATTERNS:
            if fnmatch.fnmatch(rel_posix, pattern) or fnmatch.fnmatch(path_obj.name, pattern):
                is_test = True
                break

        lang = LANGUAGE_EXTENSIONS.get(ext)
        if is_test:
            return "test", lang

        if ext in DOC_EXTENSIONS:
            return "doc", "documentation"

        if ext in CONFIG_EXTENSIONS or path_obj.name.startswith(".env"):
            return "config", "configuration"

        if lang:
            return "source", lang

        return "unknown", None

    def discover_files(self) -> list[DiscoveredFile]:
        discovered: list[DiscoveredFile] = []
        if not self.repo_root.exists():
            return discovered

        for path in self.repo_root.rglob("*"):
            if path.is_symlink() or not path.is_file():
                continue

            rel_path = path.relative_to(self.repo_root).as_posix()

            # Skip excluded / git repository internals
            if self._is_excluded(rel_path):
                continue

            # Respect .gitignore
            if self._is_gitignored(rel_path):
                continue

            # Check file size limit
            try:
                size_bytes = path.stat().st_size
            except OSError:
                continue

            if size_bytes > self.max_file_size_bytes:
                continue

            # Check binary status
            is_bin = self.is_binary_file(path)
            file_type, language = self.classify_file(rel_path, is_bin)

            # Compute content hash, line count, encoding
            content_hash = None
            line_count = 0
            encoding = None

            try:
                content = path.read_bytes()
                content_hash = hashlib.sha256(content).hexdigest()

                if not is_bin:
                    # Detect encoding & line count
                    for enc in ("utf-8", "utf-8-sig", "latin-1", "cp1252"):
                        try:
                            decoded = content.decode(enc)
                            encoding = enc
                            line_count = len(decoded.splitlines())
                            break
                        except (UnicodeDecodeError, LookupError):
                            continue
            except Exception:
                pass

            discovered.append(
                DiscoveredFile(
                    path=rel_path,
                    absolute_path=path,
                    file_type=file_type,
                    language=language,
                    size_bytes=size_bytes,
                    content_hash=content_hash,
                    line_count=line_count,
                    encoding=encoding,
                    is_binary=is_bin,
                )
            )

        return discovered
