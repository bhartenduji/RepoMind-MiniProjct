#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "$0")" && pwd)"
if command -v powershell.exe >/dev/null 2>&1; then
  exec powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$SCRIPT_DIR/Start-RepoMind.ps1" "$@"
elif command -v pwsh.exe >/dev/null 2>&1; then
  exec pwsh.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$SCRIPT_DIR/Start-RepoMind.ps1" "$@"
else
  echo "RepoMind startup requires Windows PowerShell." >&2
  exit 1
fi
