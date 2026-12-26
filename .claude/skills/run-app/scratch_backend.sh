#!/usr/bin/env bash
# Runs the backend against a throwaway copy of app/ and data/.
# app/config.py derives every data path from the location of app/, so copying both isolates the databases.
# Usage: bash .claude/skills/run-app/scratch_backend.sh [port]
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
PORT="${1:-8020}"
PY="$ROOT/.venv/Scripts/python"
[ -x "$PY" ] || [ -x "$PY.exe" ] || PY="$ROOT/.venv/bin/python"

if curl -s -o /dev/null -m 2 "http://127.0.0.1:$PORT/"; then
  echo "Port $PORT is already in use, possibly by the real app. Pass another port." >&2
  exit 1
fi

DIR="$(mktemp -d)"
trap 'rm -rf "$DIR"' EXIT
cp -r "$ROOT/app" "$ROOT/data" "$DIR/"
cd "$DIR"
# The copy gets a login of its own: Test / scratch-password
"$PY" -c "from app import accounts as a; 'Test' in a.list_users() or a.add_user('Test', 'scratch-password')"
echo "Scratch copy: $DIR (port $PORT). Code edits need a restart."
"$PY" -m uvicorn app.main:app --port "$PORT" --env-file "$ROOT/.env"
