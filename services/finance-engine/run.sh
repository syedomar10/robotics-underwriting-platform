#!/usr/bin/env bash
# Creates the virtualenv on first run, then serves the engine on :8000.
set -euo pipefail
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
if [ "${1:-serve}" = "test" ]; then
  exec .venv/bin/python -m pytest -q
fi
exec .venv/bin/python -m uvicorn app.main:app --port "${PORT:-8000}" --reload
