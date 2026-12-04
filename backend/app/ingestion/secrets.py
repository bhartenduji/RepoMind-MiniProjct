import re
from pathlib import Path
from typing import Optional
from pydantic import BaseModel


class SecretFinding(BaseModel):
    file_path: str
    line_number: int
    pattern_name: str
    match_value: str
    redacted_preview: str


SECRET_PATTERNS: dict[str, re.Pattern] = {
    "AWS Access Key": re.compile(r"(?<![A-Z0-9])(AKIA[0-9A-Z]{16})(?![A-Z0-9])"),
    "AWS Secret Key": re.compile(r"(?i)(?:aws_secret_access_key|aws_secret_key)\s*[:=]\s*['\"]?([A-Za-z0-9/+=]{40})['\"]?"),
    "GitHub Token": re.compile(r"(ghp_[0-9a-zA-Z]{36}|github_pat_[0-9a-zA-Z_]{22,})"),
    "Private Key": re.compile(r"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----"),
    "Generic API Key": re.compile(r"(?i)(?:api[_-]?key|access[_-]?key|secret[_-]?key|api[_-]?secret)\s*[:=]\s*['\"]([A-Za-z0-9_\-]{16,64})['\"]"),
    "Generic Token": re.compile(r"(?i)(?:bearer|auth[_-]?token|access[_-]?token)\s*[:=]\s*['\"]([A-Za-z0-9_\-\.]{20,})['\"]"),
    "Password in Config": re.compile(r"(?i)(?:password|passwd|pwd)\s*[:=]\s*['\"]([^'\"\s]{6,64})['\"]"),
    "Database Connection String": re.compile(r"(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s'\":]+:([^\s'@\"]+)@[^\s'\"]+"),
    "Slack Token": re.compile(r"xox[baprs]-[0-9a-zA-Z]{10,48}"),
}


class SecretScanner:
    def __init__(self, patterns: Optional[dict[str, re.Pattern]] = None):
        self.patterns = patterns or SECRET_PATTERNS

    def mask_secret(self, secret: str) -> str:
        if len(secret) <= 6:
            return "***"
        return secret[:3] + "*" * (len(secret) - 6) + secret[-3:]

    def scan_text(self, text: str, file_path: str = "") -> list[SecretFinding]:
        findings: list[SecretFinding] = []
        lines = text.splitlines()

        for line_idx, line in enumerate(lines, start=1):
            for pattern_name, pattern in self.patterns.items():
                for match in pattern.finditer(line):
                    # Pick capturing group 1 if present, otherwise group 0
                    matched_str = match.group(1) if match.groups() else match.group(0)
                    if not matched_str or len(matched_str.strip()) == 0:
                        continue

                    # Skip common dummy/example values
                    lower_val = matched_str.lower()
                    if lower_val in {"your_api_key", "your-api-key", "my_secret_key", "placeholder", "changeme", "password", "test", "dummy"}:
                        continue

                    masked = self.mask_secret(matched_str)
                    redacted_line = line.replace(matched_str, masked)

                    findings.append(
                        SecretFinding(
                            file_path=file_path,
                            line_number=line_idx,
                            pattern_name=pattern_name,
                            match_value=masked,
                            redacted_preview=redacted_line.strip(),
                        )
                    )
        return findings

    def scan_file(self, file_path: Path | str, repo_rel_path: Optional[str] = None) -> list[SecretFinding]:
        path = Path(file_path)
        display_path = repo_rel_path or str(file_path)
        if not path.is_file():
            return []
        try:
            content = path.read_text(encoding="utf-8", errors="ignore")
            return self.scan_text(content, file_path=display_path)
        except Exception:
            return []

    def redact_content(self, text: str) -> str:
        redacted = text
        for _, pattern in self.patterns.items():
            def repl(m: re.Match) -> str:
                full = m.group(0)
                sub = m.group(1) if m.groups() else full
                return full.replace(sub, self.mask_secret(sub))
            redacted = pattern.sub(repl, redacted)
        return redacted
