# Working in parallel

1. Edit only your team's directory. CI checks this from the branch prefix.
2. Short-lived branches, small PRs into `main`, merge at least at every milestone.
3. `git pull --rebase origin main` before opening a PR.
4. Never import code from another team's directory. Talk through `@robo/contracts` and HTTP.
5. Never wait: use the mocks.

## Changing a contract

`packages/contracts` is the only shared code.

1. Open a `shared/<topic>` PR containing only the contract change.
2. Additive and **optional** changes (minor version): one approval from each consuming team.
3. Renames, removals, new required fields, changed meaning (major version): all three teams agree first.
4. Run `npm run contracts:generate` and commit the schemas. CI fails on drift.
5. Keep `mocks.ts` and the Python stub behaviour in line with the change.

## Lockfile conflicts

All Node apps share `package-lock.json`. On conflict: take `main`'s version, run `npm install`, commit.

## Secrets and data

No secrets, customer data or private research in the repository. Use `.env.local` (git-ignored).
