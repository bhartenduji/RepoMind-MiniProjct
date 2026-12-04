import shutil
import subprocess
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath, PureWindowsPath
from typing import Optional

from app.core.config import get_settings
from app.core.logging import get_logger
from app.sandbox import socket_runner

logger = get_logger("sandbox.docker")


def _safe_injected_path(root: Path, relative_path: str) -> Path:
    normalized = relative_path.replace("\\", "/")
    posix = PurePosixPath(normalized)
    windows = PureWindowsPath(relative_path)
    if posix.is_absolute() or windows.is_absolute() or windows.drive or ".." in posix.parts:
        raise ValueError("Injected sandbox file path must stay inside the temporary workspace")
    target = root.joinpath(*posix.parts).resolve()
    target.relative_to(root.resolve())
    return target

ALLOWLISTED_COMMANDS = [
    "pytest",
    "python -m pytest",
    "python -m unittest",
    "python -m py_compile",
    "ruff check",
    "ruff format --check",
    "mypy",
]


@dataclass
class SandboxExecutionResult:
    command: str
    exit_code: int
    stdout: str
    stderr: str
    duration_seconds: float
    status: str  # "COMPLETED", "FAILED", "TIMEOUT", "BLOCKED", "COMMAND_NOT_ALLOWED"
    memory_limit: str
    cpu_limit: float
    network_disabled: bool
    workspace_path: Optional[str] = None
    diagnostics: dict = field(default_factory=dict)


@dataclass(frozen=True)
class DockerEngineStatus:
    installed: bool
    running: bool
    message: str


def check_docker_engine() -> DockerEngineStatus:
    settings = get_settings()
    runner = settings.sandbox_runner_socket
    if runner:
        try:
            health = socket_runner.check_health(settings.sandbox_health_socket or runner)
            return DockerEngineStatus(True, health["ready"], health["message"])
        except (OSError, ValueError, KeyError) as exc:
            return DockerEngineStatus(True, False, f"Isolated Docker runner unavailable: {exc}")
    if shutil.which("docker") is None:
        return DockerEngineStatus(False, False, "Docker CLI is not on the backend's PATH.")

    try:
        result = subprocess.run(
            ["docker", "version", "--format", "{{.Server.Version}}"],
            capture_output=True,
            text=True,
            timeout=12,
        )
    except subprocess.TimeoutExpired:
        return DockerEngineStatus(True, False, "Docker Engine did not respond to the status check in time.")
    except OSError:
        return DockerEngineStatus(True, False, "The backend could not start the Docker CLI.")

    if result.returncode == 0 and result.stdout.strip():
        return DockerEngineStatus(True, True, "Docker Engine is reachable.")
    return DockerEngineStatus(True, False, "Docker CLI could not connect to Docker Engine.")


class DockerSandbox:
    """Provides secure, isolated container execution with disposable workspaces and resource quotas."""

    def __init__(
        self,
        enabled: Optional[bool] = None,
        timeout_seconds: Optional[int] = None,
        memory_limit: Optional[str] = None,
        cpu_limit: Optional[float] = None,
        base_image: str = "repomind-sandbox:latest",
    ):
        settings = get_settings()
        self.enabled = enabled if enabled is not None else settings.docker_sandbox_enabled
        self.timeout_seconds = timeout_seconds or settings.sandbox_timeout_seconds
        self.memory_limit = memory_limit or settings.sandbox_memory_limit
        self.cpu_limit = cpu_limit or settings.sandbox_cpu_limit
        self.base_image = base_image

    def is_docker_available(self) -> bool:
        return self.enabled and check_docker_engine().running

    def validate_command(self, command: str) -> bool:
        cmd_clean = command.strip()
        return any(cmd_clean == allowed or cmd_clean.startswith(f"{allowed} ") for allowed in ALLOWLISTED_COMMANDS)

    def execute_in_sandbox(
        self,
        command: str,
        workspace_src: Path | str,
        files_to_copy: Optional[dict[str, str]] = None,
        allow_local_fallback: bool = False,
    ) -> SandboxExecutionResult:
        # Check command allowlist
        if not self.validate_command(command):
            return SandboxExecutionResult(
                command=command,
                exit_code=126,
                stdout="",
                stderr=f"Command '{command}' rejected: not in sandbox allowlist.",
                duration_seconds=0.0,
                status="COMMAND_NOT_ALLOWED",
                memory_limit=self.memory_limit,
                cpu_limit=self.cpu_limit,
                network_disabled=True,
            )

        if files_to_copy:
            try:
                for rel_path in files_to_copy:
                    _safe_injected_path(Path("/repomind-validation-root"), rel_path)
            except (ValueError, OSError):
                return SandboxExecutionResult(command=command, exit_code=126, stdout="",
                    stderr="Injected file path escapes the temporary workspace.", duration_seconds=0.0,
                    status="COMMAND_NOT_ALLOWED", memory_limit=self.memory_limit,
                    cpu_limit=self.cpu_limit, network_disabled=True)

        runner = get_settings().sandbox_runner_socket
        if self.enabled and runner:
            start = time.monotonic()
            try:
                reply = socket_runner.execute(runner, Path(workspace_src), command, files_to_copy or {})
            except (OSError, ValueError) as exc:
                reply = {"status": "BLOCKED", "exit_code": 1, "stderr": str(exc)}
            return SandboxExecutionResult(
                command=command, exit_code=reply["exit_code"], status=reply["status"],
                stdout=reply.get("stdout", ""), stderr=reply.get("stderr", ""),
                duration_seconds=round(time.monotonic() - start, 3),
                memory_limit="512m", cpu_limit=1.0, network_disabled=True,
            )
        # Check docker daemon availability
        if not self.is_docker_available():
            logger.warning("Docker sandbox execution requested but Docker daemon is disabled or unreachable.")
            return SandboxExecutionResult(
                command=command, exit_code=1, stdout="",
                stderr="Docker sandbox is disabled or Docker daemon is unreachable. Execution reported as BLOCKED.",
                duration_seconds=0.0, status="BLOCKED", memory_limit=self.memory_limit,
                cpu_limit=self.cpu_limit, network_disabled=True,
                diagnostics={"reason": "docker_daemon_unavailable_or_disabled"},
            )

        # Create disposable sandbox workspace
        # Create disposable sandbox workspace
        with tempfile.TemporaryDirectory(prefix="repomind_sandbox_") as tmp_dir:
            tmp_path = Path(tmp_dir)
            src_path = Path(workspace_src)

            if src_path.exists() and src_path.is_dir():
                # Copy repository files into disposable workspace
                for item in src_path.iterdir():
                    if item.name not in [".git", "__pycache__", ".pytest_cache", ".venv", "venv", "node_modules"]:
                        if item.is_dir():
                            shutil.copytree(item, tmp_path / item.name)
                        else:
                            shutil.copy2(item, tmp_path / item.name)

            # Write any virtual or generated files
            if files_to_copy:
                for rel_p, content in files_to_copy.items():
                    dest_p = _safe_injected_path(tmp_path, rel_p)
                    dest_p.parent.mkdir(parents=True, exist_ok=True)
                    dest_p.write_text(content, encoding="utf-8")

            # Formulate secure docker run command
            docker_cmd = [
                "docker", "run", "--rm",
                "--network", "none",  # Network disabled
                "--memory", self.memory_limit,
                f"--cpus={self.cpu_limit}",
                "-v", f"{str(tmp_path)}:/workspace:rw",
                "-w", "/workspace",
                self.base_image,
                "sh", "-c", command,
            ]

            start_t = time.perf_counter()
            try:
                proc = subprocess.run(
                    docker_cmd,
                    capture_output=True,
                    text=True,
                    timeout=self.timeout_seconds,
                )
                duration = time.perf_counter() - start_t
                status = "COMPLETED" if proc.returncode == 0 else "FAILED"
                return SandboxExecutionResult(
                    command=command,
                    exit_code=proc.returncode,
                    stdout=proc.stdout,
                    stderr=proc.stderr,
                    duration_seconds=round(duration, 3),
                    status=status,
                    memory_limit=self.memory_limit,
                    cpu_limit=self.cpu_limit,
                    network_disabled=True,
                    workspace_path=str(tmp_path),
                )
            except subprocess.TimeoutExpired:
                duration = time.perf_counter() - start_t
                return SandboxExecutionResult(
                    command=command,
                    exit_code=124,
                    stdout="",
                    stderr=f"Execution exceeded timeout limit of {self.timeout_seconds}s.",
                    duration_seconds=round(duration, 3),
                    status="TIMEOUT",
                    memory_limit=self.memory_limit,
                    cpu_limit=self.cpu_limit,
                    network_disabled=True,
                )
            except Exception as e:
                duration = time.perf_counter() - start_t
                return SandboxExecutionResult(
                    command=command,
                    exit_code=1,
                    stdout="",
                    stderr=f"Sandbox execution error: {str(e)}",
                    duration_seconds=round(duration, 3),
                    status="FAILED",
                    memory_limit=self.memory_limit,
                    cpu_limit=self.cpu_limit,
                    network_disabled=True,
                )
