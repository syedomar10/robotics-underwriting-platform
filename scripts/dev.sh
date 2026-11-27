#!/usr/bin/env bash
# Starts web (:3000) and marketplace (:3001). Add --all to also start the finance engine (:8000).
set -euo pipefail
cd "$(dirname "$0")/.."
trap 'kill 0' EXIT INT TERM
npm run dev:marketplace &
npm run dev:web &
if [ "${1:-}" = "--all" ]; then npm run dev:finance & fi
wait
