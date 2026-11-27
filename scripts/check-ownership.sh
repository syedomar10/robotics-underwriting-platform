#!/usr/bin/env bash
# Fails when a branch touches files its team does not own.
# Usage: scripts/check-ownership.sh <branch-name> <base-ref>
set -euo pipefail
branch="$1"; base="$2"
case "$branch" in
  team1/*) allowed='^(apps/marketplace/|docs/teams/team-1)' ;;
  team2/*) allowed='^(apps/web/|docs/teams/team-2)' ;;
  team3/*) allowed='^(services/finance-engine/|docs/teams/team-3)' ;;
  shared/*) echo "shared/* branch: needs approval from all three teams"; exit 0 ;;
  *) echo "Branch must start with team1/, team2/, team3/ or shared/ (got '$branch')"; exit 1 ;;
esac
changed=$(git diff --name-only "$base"...HEAD)
# The root lockfile may change when a team adds a dependency to its own app.
bad=$(printf '%s\n' "$changed" | grep -Ev "$allowed|^package-lock\.json$" | grep -v '^$' || true)
if [ -n "$bad" ]; then
  echo "Files outside this team's area (move them to a shared/* PR):"; echo "$bad"; exit 1
fi
echo "Ownership OK"
