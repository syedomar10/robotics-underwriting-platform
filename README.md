# Robotics underwriting & procurement platform

8.8.8 Start-a-thon, THWS, 27 Nov 2026. **Challenge 06, The right robot business model:**
*How can a company with a concrete problem find out which robotics business model fits its process, its budget and its risk?*

Two journeys (browse a marketplace, or get guided from your problem) converge into one financial
assessment, a risk-adjusted recommendation and a staged deployment roadmap. "Do not invest" and
"not yet" are valid answers.

## Teams

| Team | Owns | Port | Branch prefix | Briefing |
|---|---|---|---|---|
| 1 Marketplace | `apps/marketplace` | 3001 | `team1/` | [team-1](docs/teams/team-1-marketplace.md) |
| 2 Intelligence & experience | `apps/web` | 3000 | `team2/` | [team-2](docs/teams/team-2-intelligence.md) |
| 3 Finance & underwriting | `services/finance-engine` | 8000 | `team3/` | [team-3](docs/teams/team-3-finance.md) |
| All three | `packages/contracts`, root files, CI, shared docs | | `shared/` | [interfaces](docs/INTERFACES.md) |

## Quick start

Needs Node 24 (or 22.12+) and Python 3.10+.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. By default the web app runs against built-in **mocks**, so no other
service is needed. To integrate, create `apps/web/.env.local`:

```
MARKETPLACE_MODE=http
FINANCE_MODE=http
```

and start everything:

```bash
bash scripts/dev.sh --all
```

```bash
npm run smoke
```

Tests: `npm test`, `bash services/finance-engine/run.sh test`.

## Status

Walking skeleton. All suppliers, products and prices are **fictitious demo data**. The finance engine
is a **stub that calculates nothing**; the UI labels its output as illustrative.

Read next: [Architecture](docs/ARCHITECTURE.md) · [Interfaces](docs/INTERFACES.md) · [Execution plan](docs/EXECUTION_PLAN.md) · [Contributing](CONTRIBUTING.md)
