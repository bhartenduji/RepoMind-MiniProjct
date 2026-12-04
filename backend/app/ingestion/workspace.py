"""Bounded, read-only access to registered repository checkouts."""
from pathlib import Path
import subprocess
import difflib

LIMIT = 1_000_000


def checkout_file(root: Path, file: str) -> Path:
    target = (root / file).resolve()
    if target == root or not target.is_relative_to(root):
        raise ValueError("File must be inside the repository")
    return target


def read_source_file(root: Path, file: str) -> str:
    target = checkout_file(root, file)
    with target.open("rb") as stream:
        raw = stream.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise ValueError("Selected file exceeds the 1 MB preview limit")
    if b"\0" in raw:
        raise ValueError("Binary files cannot be analyzed as source code")
    return raw.decode("utf-8", errors="replace")


def read_workspace(root, file="", mode="working", kind="diff"):
    root = Path(root).resolve()
    if not root.is_dir():
        raise ValueError("Repository checkout is unavailable")
    if mode not in ("working", "staged") or kind not in ("source", "diff"):
        raise ValueError("Invalid source selection")
    def git(*args):
        result = subprocess.run(["git", "--literal-pathspecs", "-C", str(root), *args], capture_output=True, timeout=15)
        if result.returncode:
            raise RuntimeError("Git could not read this checkout: " + result.stderr.decode("utf-8", errors="replace")[:300])
        return result.stdout.decode("utf-8", errors="replace")
    try:
        git_root = Path(git("rev-parse", "--show-toplevel").strip()).resolve()
        is_git = git_root == root
    except (OSError, RuntimeError):
        is_git = False
    if is_git:
        paths = sorted(set(filter(None, git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0"))))
    else:
        from os import walk
        paths = []
        for directory, dirs, names in walk(root):
            dirs[:] = [d for d in dirs if d not in {".git", ".venv", "node_modules", "__pycache__", "artifacts"} and not Path(directory, d).is_symlink()]
            paths.extend(Path(directory, name).relative_to(root).as_posix() for name in names)
            if len(paths) > 10000:
                raise ValueError("Checkout exceeds 10000 files; use a smaller repository")
        paths.sort()
    if kind == "source" and not file:
        file = next((p for p in paths if p.lower().endswith(".py")), paths[0] if paths else "")
    content = ""
    if file:
        target = checkout_file(root, file)
        if kind == "source" or target.is_file():
            content = read_source_file(root, file)
    diff = ""
    if is_git and kind == "diff":
        args = ["diff", "--no-ext-diff", "--no-textconv", "--no-color"]
        if mode == "staged":
            args.append("--cached")
        diff = git(*args, "--", *([file] if file else []))
        if mode == "working":
            untracked = filter(None, git("ls-files", "--others", "--exclude-standard", "-z").split("\0"))
            for name in untracked:
                if file and name != file:
                    continue
                target = checkout_file(root, name)
                if not target.is_file() or target.stat().st_size > LIMIT:
                    continue
                raw = target.read_bytes()
                if b"\0" in raw:
                    continue
                diff += "".join(difflib.unified_diff([], raw.decode("utf-8", errors="replace").splitlines(True), fromfile="/dev/null", tofile="b/" + name))
                if len(diff) > LIMIT:
                    break
    if len(diff) > LIMIT:
        raise ValueError("Diff exceeds 1 MB; select a single file")
    return {"files": paths, "file": file, "content": content, "diff": diff, "is_git": is_git,
            "message": "" if is_git else "This directory is not a Git repository root. Source browsing is available; Git changes are unavailable."}
