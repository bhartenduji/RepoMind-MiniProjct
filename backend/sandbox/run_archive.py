"""Executed only inside the disposable, unprivileged test container."""
import io
import json
import os
import sys
import zipfile
from pathlib import Path


def main():
    limit = 32 * 1024 * 1024
    data = sys.stdin.buffer.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Workspace too large")
    root = Path("/workspace")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > 12001 or sum(item.file_size for item in entries) > limit:
            raise ValueError("Workspace too large")
        args = json.loads(archive.read("command.json"))
        allowed = (["pytest"], ["python", "-m", "pytest"], ["python", "-m", "unittest"],
                   ["python", "-m", "py_compile"], ["ruff", "check"], ["ruff", "format", "--check"], ["mypy"])
        if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args) or not any(
            args[:len(prefix)] == prefix for prefix in allowed
        ):
            raise ValueError("Unsupported test command")
        for item in entries:
            if item.filename == "command.json":
                continue
            parts = item.filename.split("/")
            if parts[0] != "src" or len(parts) < 2 or any(p in ("", ".", "..") for p in parts):
                raise ValueError("Invalid workspace entry")
            dest = root.joinpath(*parts[1:])
            dest.parent.mkdir(parents=True, exist_ok=True)
            # Always create a new regular file, ignoring archive permissions and links.
            with dest.open("xb") as out:
                out.write(archive.read(item))
    os.chdir(root)
    os.execvp(args[0], args)


if __name__ == "__main__":
    main()
