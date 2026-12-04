import hashlib
from pathlib import Path
from typing import Optional
from pydantic import BaseModel

try:
    import git
except ImportError:
    git = None

try:
    import chardet
except ImportError:
    chardet = None

from .discovery import DiscoveredFile
from .secrets import SecretScanner, SecretFinding


class FileRecord(BaseModel):
    path: str  # canonical repo-relative path (e.g. "app/main.py")
    language: Optional[str] = None
    file_type: str = "unknown"  # source, test, doc, config, generated, binary, unknown
    content: Optional[str] = None  # None for binary files, normalized \n for text
    content_hash: str
    size_bytes: int = 0
    encoding: Optional[str] = None
    line_count: int = 0
    indexed_at_commit: Optional[str] = None
    is_binary: bool = False
    has_secrets: bool = False
    secret_findings: list[SecretFinding] = []


class FileNormalizer:
    def __init__(self, repo_root: Path | str, secret_scanner: Optional[SecretScanner] = None):
        self.repo_root = Path(repo_root).resolve()
        self.secret_scanner = secret_scanner or SecretScanner()
        self._head_commit = self._resolve_head_commit()

    def _resolve_head_commit(self) -> Optional[str]:
        if git is None:
            return None
        repo = None
        try:
            repo = git.Repo(self.repo_root)
            return repo.head.commit.hexsha
        except Exception:
            return None
        finally:
            if repo is not None:
                repo.close()

    @staticmethod
    def canonicalize_path(rel_path: str) -> str:
        """Converts backslashes to forward slashes and removes leading './'."""
        clean = rel_path.replace("\\", "/").strip()
        while clean.startswith("./"):
            clean = clean[2:]
        return clean.lstrip("/")

    def decode_content(self, raw_bytes: bytes) -> tuple[Optional[str], Optional[str]]:
        """Attempts to decode raw bytes. Returns (text, encoding_name)."""
        # Try UTF-8 first
        try:
            text = raw_bytes.decode("utf-8")
            return text, "utf-8"
        except UnicodeDecodeError:
            pass

        # Try UTF-8 with BOM
        try:
            text = raw_bytes.decode("utf-8-sig")
            return text, "utf-8-sig"
        except UnicodeDecodeError:
            pass

        # Try chardet if available
        if chardet is not None:
            try:
                detection = chardet.detect(raw_bytes[:16384])
                detected_enc = detection.get("encoding")
                if detected_enc:
                    text = raw_bytes.decode(detected_enc)
                    return text, detected_enc
            except Exception:
                pass

        # Fallback to latin-1 (never fails for arbitrary byte sequences)
        try:
            text = raw_bytes.decode("latin-1")
            return text, "latin-1"
        except Exception:
            pass

        return None, None

    def normalize(self, discovered: DiscoveredFile) -> FileRecord:
        canonical_path = self.canonicalize_path(discovered.path)
        raw_bytes = discovered.absolute_path.read_bytes()
        content_hash = hashlib.sha256(raw_bytes).hexdigest()
        size_bytes = len(raw_bytes)

        if discovered.is_binary:
            return FileRecord(
                path=canonical_path,
                language=discovered.language,
                file_type=discovered.file_type,
                content=None,
                content_hash=content_hash,
                size_bytes=size_bytes,
                encoding=None,
                line_count=0,
                indexed_at_commit=self._head_commit,
                is_binary=True,
                has_secrets=False,
                secret_findings=[],
            )

        text, encoding = self.decode_content(raw_bytes)
        if text is None:
            # Fall back to treating as binary if undecodable
            return FileRecord(
                path=canonical_path,
                language=discovered.language,
                file_type="binary",
                content=None,
                content_hash=content_hash,
                size_bytes=size_bytes,
                encoding=None,
                line_count=0,
                indexed_at_commit=self._head_commit,
                is_binary=True,
                has_secrets=False,
                secret_findings=[],
            )

        # Normalize line endings to \n
        normalized_content = text.replace("\r\n", "\n").replace("\r", "\n")
        line_count = len(normalized_content.splitlines())

        # Scan for secrets
        secret_findings = self.secret_scanner.scan_text(normalized_content, file_path=canonical_path)
        has_secrets = len(secret_findings) > 0

        # Redact secrets in stored content if present
        stored_content = normalized_content
        if has_secrets:
            stored_content = self.secret_scanner.redact_content(normalized_content)

        return FileRecord(
            path=canonical_path,
            language=discovered.language,
            file_type=discovered.file_type,
            content=stored_content,
            content_hash=content_hash,
            size_bytes=size_bytes,
            encoding=encoding,
            line_count=line_count,
            indexed_at_commit=self._head_commit,
            is_binary=False,
            has_secrets=has_secrets,
            secret_findings=secret_findings,
        )
