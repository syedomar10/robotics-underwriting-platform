# Instructions for AI coding assistants

Three teams, each with its own assistant, work in this monorepo at the same time.

- First find out which team you work for. If unclear, ask.
- Edit only that team's directory (table in README.md). Everything else is read-only.
- `packages/contracts` changes only through a dedicated `shared/` branch agreed by the teams (CONTRIBUTING.md).
- Cross-team communication goes through the contracts and HTTP. No cross-directory imports.
- Money is calculated only in `services/finance-engine`. Other modules display what it returns.
- Label demo data and stub results as such. Never invent real supplier specs or prices.
- Before a PR: run the tests of your area.
