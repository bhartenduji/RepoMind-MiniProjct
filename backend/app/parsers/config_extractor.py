import re
from typing import Optional, Any
from pydantic import BaseModel, Field


class ConfigSetting(BaseModel):
    key: str
    source: str  # ".env.example", "BaseSettings", "os.getenv", etc.
    default_value: Optional[str] = None
    is_secret: bool = False
    is_required: bool = False
    description: Optional[str] = None


class ConfigAnalysisResult(BaseModel):
    settings: list[ConfigSetting] = Field(default_factory=list)
    total_settings: int = 0
    secret_keys_count: int = 0
    config_sources: list[str] = Field(default_factory=list)
    mermaid_config_flow: str = ""


class ConfigExtractor:
    """Extracts application settings, environment variables, and configuration dependencies with secret redaction."""

    SECRET_PATTERNS = [
        re.compile(r"(key|secret|token|password|auth|jwt|private|cert|cred)", re.IGNORECASE)
    ]

    def is_secret_key(self, key_name: str) -> bool:
        return any(p.search(key_name) for p in self.SECRET_PATTERNS)

    def extract_from_env_file(self, content: str, source_name: str = ".env.example") -> list[ConfigSetting]:
        settings = []
        for line in content.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "=" in line:
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip().strip("'\"")
                is_sec = self.is_secret_key(key)
                # Redact value if secret
                safe_val = "[REDACTED]" if is_sec and val and not val.startswith("your_") and not "example" in val.lower() else val
                settings.append(
                    ConfigSetting(
                        key=key,
                        source=source_name,
                        default_value=safe_val if safe_val else None,
                        is_secret=is_sec,
                        is_required=not bool(safe_val),
                    )
                )
        return settings

    def extract_from_python_code(self, file_path: str, content: str) -> list[ConfigSetting]:
        settings = []
        # Find os.getenv("NAME", "default")
        getenv_matches = re.finditer(r"os\.(?:getenv|environ\.get)\(['\"]([A-Z0-9_]+)['\"](?:\s*,\s*['\"]([^'\"]*)['\"])?", content)
        for m in getenv_matches:
            key = m.group(1)
            default_val = m.group(2)
            is_sec = self.is_secret_key(key)
            settings.append(
                ConfigSetting(
                    key=key,
                    source=f"code:{file_path}",
                    default_value="[REDACTED]" if is_sec and default_val else default_val,
                    is_secret=is_sec,
                    is_required=default_val is None,
                )
            )
        return settings

    def generate_config_flow_diagram(self, settings: list[ConfigSetting]) -> str:
        if not settings:
            return "graph TD\n    ENV[.env Configuration] --> App[RepoMind Application]"

        lines = [
            "graph TD",
            "    subgraph EnvironmentSources[Configuration Sources]",
            "        ENVFILE[.env / .env.example]",
            "        SYSENV[System Environment Variables]",
            "    end",
            "",
            "    subgraph SettingsLayer[Settings & Configuration Registry]",
            "        CORECONF[Settings / BaseSettings]",
            "    end",
            "",
            "    subgraph ConsumerSubsystems[Consumer Subsystems]",
            "        API[FastAPI Gateway]",
            "        DB[Database Engine]",
            "        GRAPH[Knowledge Graph Store]",
            "        LLM[Intelligence Models]",
            "    end",
            "",
            "    ENVFILE --> CORECONF",
            "    SYSENV --> CORECONF",
            "    CORECONF --> API",
            "    CORECONF --> DB",
            "    CORECONF --> GRAPH",
            "    CORECONF --> LLM",
        ]
        return "\n".join(lines)

    def analyze_repository(self, file_contents: dict[str, str]) -> ConfigAnalysisResult:
        all_settings: dict[str, ConfigSetting] = {}

        # 1. Inspect .env and .env.example
        for fpath, content in file_contents.items():
            if fpath.endswith(".env") or fpath.endswith(".env.example"):
                env_settings = self.extract_from_env_file(content, source_name=fpath)
                for s in env_settings:
                    all_settings[s.key] = s

        # 2. Inspect code references
        for fpath, content in file_contents.items():
            if fpath.endswith(".py"):
                code_settings = self.extract_from_python_code(fpath, content)
                for s in code_settings:
                    if s.key not in all_settings:
                        all_settings[s.key] = s

        settings_list = sorted(all_settings.values(), key=lambda s: s.key)
        secret_count = sum(1 for s in settings_list if s.is_secret)
        sources = list(set(s.source for s in settings_list))

        return ConfigAnalysisResult(
            settings=settings_list,
            total_settings=len(settings_list),
            secret_keys_count=secret_count,
            config_sources=sources,
            mermaid_config_flow=self.generate_config_flow_diagram(settings_list),
        )
