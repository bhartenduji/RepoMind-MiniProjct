"""Client for the VM's socket-activated, isolated Docker test runner."""
import io
import json
import os
import shlex
import socket
import stat
import threading
import zipfile
from pathlib import Path


MAX_INPUT = 32 * 1024 * 1024
_slots = threading.BoundedSemaphore(2)
SOURCE_SUFFIXES = {".py", ".pyi", ".txt", ".cfg", ".ini", ".toml", ".csv", ".json",
                   ".xml", ".yaml", ".yml", ".sql", ".html", ".j2", ".jinja", ".md"}
IGNORED_DIRS = {".git", ".venv", "venv", "__pycache__", ".pytest_cache", ".mypy_cache",
                "node_modules", "dist", "build", ".tox", ".ssh"}


def pack_workspace(root: Path, command: str, overlays: dict[str, str]) -> bytes:
    root = root.resolve(strict=True)
    packet = io.BytesIO()
    size = count = 0
    # Stored entries keep both request size and unpacked size bounded.
    with zipfile.ZipFile(packet, "w", compression=zipfile.ZIP_STORED) as archive:
        archive.writestr("command.json", json.dumps(shlex.split(command)))

        def put(name, contents):
            nonlocal size, count
            size += len(contents)
            count += 1
            if size > MAX_INPUT or count > 12000:
                raise ValueError("Python test workspace exceeds the runner input limit.")
            archive.writestr("src/" + name, contents)

        for directory, dirs, names in os.walk(root):
            dirs[:] = [name for name in dirs if name not in IGNORED_DIRS
                       and not Path(directory, name).is_symlink()]
            for name in names:
                path = Path(directory, name)
                rel = path.relative_to(root).as_posix()
                if rel in overlays or path.suffix.lower() not in SOURCE_SUFFIXES:
                    continue
                info = path.lstat()
                if not stat.S_ISREG(info.st_mode):
                    continue
                if size + info.st_size > MAX_INPUT:
                    raise ValueError("Python test workspace exceeds the runner input limit.")
                with path.open("rb") as stream:
                    put(rel, stream.read(MAX_INPUT - size + 1))
        for rel, contents in overlays.items():
            put(rel, contents.encode("utf-8"))
    if packet.tell() > MAX_INPUT:
        raise ValueError("Python test workspace exceeds the runner input limit.")
    return packet.getvalue()


def request(socket_path: str, packet: bytes | None = None, timeout: float = 8):
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as channel:
        channel.settimeout(timeout)
        channel.connect(socket_path)
        if packet is None:
            channel.sendall(b"PING\n")
        else:
            channel.sendall(str(len(packet)).encode() + b"\n")
            channel.sendall(packet)
        channel.shutdown(socket.SHUT_WR)
        with channel.makefile("rb") as stream:
            raw = stream.read(1024 * 1024)
            if not raw:
                raise OSError("The isolated verification runner did not respond.")
            return json.loads(raw)


# Health endpoints can be polled together by several workspace components.
_health_lock = threading.Lock()


def check_health(socket_path: str):
    with _health_lock:
        return request(socket_path)


def execute(socket_path: str, root: Path, command: str, overlays: dict[str, str]):
    if not _slots.acquire(blocking=False):
        raise OSError("Both verification slots are busy. Retry when a run finishes.")
    try:
        return request(socket_path, pack_workspace(root, command, overlays), timeout=85)
    finally:
        _slots.release()
