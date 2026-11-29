# Automation Advisor

**Find out what to automate, with which robot, and on which business model, or why not yet.**

> 🥉 **Third place out of 18 teams** at the 8.8.8 Start-a-thon, THWS (Technische Hochschule Würzburg-Schweinfurt),
> 27 November 2026. Challenge 06, *The right robot business model*: how can a company with a concrete problem find out
> which robotics business model fits its process, its budget and its risk?

Automation Advisor is a working hackathon prototype that takes a manufacturer from "we should probably buy a robot" to
an underwritten decision. It combines three things that are usually done separately, by different people, in different
spreadsheets:

| Layer | Question it answers | Built in |
|---|---|---|
| **Operational intelligence** | *What* should we automate? Is that step actually the bottleneck? | [`apps/web`](apps/web) |
| **Robotics marketplace** | *Which* equipment fits the task, and who supplies it? | [`apps/marketplace`](apps/marketplace) |
| **Financial underwriting** | *How* should we commit capital: purchase, lease, rental, robot-as-a-service, or a staged mix? | [`services/finance-engine`](services/finance-engine) |

"Don't invest", "redesign the process first" and "not yet" are valid answers.

> **All companies, prices and offers in the demonstration are hypothetical or illustrative.** Nothing here is a quote,
> a forecast of real results, or investment advice.

![Financial terminal: recommendation within the company's limits](docs/media/terminal.jpg)

---

## Contents

- [The problem](#the-problem)
- [What the product does](#what-the-product-does)
- [Architecture](#architecture)
- [Operational intelligence](#operational-intelligence)
- [Robotics marketplace](#robotics-marketplace)
- [Financial underwriting engine](#financial-underwriting-engine)
- [Run it locally](#run-it-locally)
- [Reproducible demonstration](#reproducible-demonstration)
- [Screenshots and recording](#screenshots-and-recording)
- [What works and what doesn't](#what-works-and-what-doesnt)
- [What is not in this repository](#what-is-not-in-this-repository)
- [Team](#team)
- [Licence](#licence)

## The problem

A small or mid-sized manufacturer considering its first robot faces three hard questions at once:

1. **What** to automate. The step people complain about is often not the step that limits output. Automating a
   non-bottleneck buys nothing.
2. **Which** equipment. Specifications, integration scope and supplier offers are hard to compare like for like.
3. **How** to pay. Purchase, lease, rental and robot-as-a-service shift risk very differently. The contract with the
   highest expected return can still bind the company for longer than its orders are secured, or drain its cash
   reserve in a bad month.

Today these questions are answered by different parties (production, the integrator, the bank) with no shared model.

## What the product does

A five-stage guided journey, or a shortcut from a marketplace listing:

```mermaid
flowchart LR
  D[1 Discover<br/>describe the line in<br/>plain language] --> G[2 Diagnose<br/>bottleneck under typical,<br/>peak and projected demand]
  G --> F[3 Finance<br/>cash, limits and<br/>risk tolerance]
  F --> C[4 Decide<br/>matched equipment,<br/>underwriting, five gates]
  C --> P[5 Plan<br/>roadmap and<br/>supplier brief]
  M[(Marketplace<br/>listing)] -. "Assess this solution" .-> G
```

The result is a decision (**proceed, pilot, redesign, defer or reject**), the equipment and acquisition strategy that
passes the company's own limits, the reasons for both, and what information would change the answer.

## Architecture

Three independently deployable services in one npm-workspaces monorepo. They communicate only through versioned
contracts over HTTP; no service imports another's code.

```mermaid
flowchart TB
  user([Manufacturer])
  subgraph web["apps/web · Next.js · :3000"]
    ui[Guided journey and<br/>financial terminal]
    ai[AI adapter<br/>OpenRouter, optional]
    dom[Deterministic domain logic<br/>bottleneck, interventions,<br/>matching, five gates, plan]
  end
  subgraph mkt["apps/marketplace · Next.js · :3001"]
    cat[Catalogue UI<br/>search, compare, RFQ]
    api1[Search and detail API<br/>/marketplace/api/v1]
    data[(Catalogue JSON<br/>products, offers,<br/>suppliers, registry)]
  end
  subgraph fin["services/finance-engine · FastAPI + NumPy · :8000"]
    api2[POST /v1/underwrite]
    mc[Monte Carlo cash-flow model<br/>gates, strategies,<br/>reverse underwriting]
  end
  contracts[[packages/contracts<br/>Zod schemas → JSON Schema]]

  user --> ui
  user --> cat
  ui --> dom
  ui -. facts from free text .-> ai
  dom -- SolutionSearchRequest --> api1
  api1 --> data
  cat -- "/automate?solutionId=…" --> ui
  dom -- UnderwritingRequest --> api2
  api2 --> mc
  mc -- UnderwritingResult --> dom
  contracts -. validates .- dom
  contracts -. validates .- api1
  contracts -. validates .- api2
```

Key design decisions (full list in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)):

- **Contracts first.** [`packages/contracts`](packages/contracts) defines every request and response in Zod; JSON
  Schema is generated for the Python engine, and CI fails on drift.
- **The finance engine is the single source of truth for money.** The web app displays its results and never
  recalculates them.
- **AI proposes, rules decide.** The language model only extracts facts from what the user writes. A fact is accepted
  automatically only when the user's own words support it; otherwise the user confirms it. Diagnosis, matching, gates
  and the decision are deterministic.
- **No silent fallbacks.** A missing input produces a data request or a reported assumption; a failing live service is
  shown as failing, never replaced by a mock.
- **Stateless.** Requests carry full snapshots, so every result can be reproduced from its request.

## Operational intelligence

[`apps/web/src/domain`](apps/web/src/domain): all deterministic, no AI.

- **Bottleneck analysis** ([`demand.ts`](apps/web/src/domain/demand.ts), [`analysis.ts`](apps/web/src/domain/analysis.ts)).
  Line output is the lowest good-output capacity of any step. Each step's load is checked against a typical month,
  a peak month (if given) and both projected to the planning horizon (if growth is given). A line counts as covered
  only when every scenario is met.
- **Wrong-target detection.** If the customer asks to automate a step that is not the constraint, the product says
  so before any equipment is matched. In the worked example, CNC loading runs at 55 % of capacity while palletising
  runs at 111 %.
- **Counterfactual interventions** ([`interventions.ts`](apps/web/src/domain/interventions.ts)). Keep as is, run
  longer hours, eliminate, simplify, conventional equipment, or a robot at the constraint or at the requested step,
  each judged by its effect on whole-line output.
- **Control protection** ([`controls.ts`](apps/web/src/domain/controls.ts)). Quality, safety and compliance steps
  are never offered for removal, only for another way of meeting the same requirement.
- **Uncertainty register** ([`register.ts`](apps/web/src/domain/register.ts)). Uncertain inputs are re-run with
  other plausible values, one at a time, and classified as *blocking*, *decision-changing* or *low impact*, so the
  product asks next for the fact that matters most.
- **Five gates** ([`gates.ts`](apps/web/src/domain/gates.ts)). Automation necessity, operational value, technical
  feasibility, financial feasibility and deployment readiness. A failed gate is never compensated by another, and
  "unknown" blocks commitment.

## Robotics marketplace

[`apps/marketplace`](apps/marketplace): a browsable catalogue and the API the guided journey matches against.

- Industrial and collaborative robot arms, mobile robots and pre-configured cells from manufacturers including
  Universal Robots, FANUC, ABB, KUKA, Yaskawa, Doosan, Techman, Stäubli and Epson. Specifications marked
  "Manufacturer declared" cite the official datasheet and access date.
- Registry-driven filters, product passports, side-by-side comparison, a fit check, a supplier directory and a
  request-for-quotation flow.
- Every offer carries a price status (`indicative`, `on_request`, …) and an `isDemoData` flag. **All prices in this
  repository are illustrative**: no manufacturer or supplier has quoted them.
- Only openly licensed photographs are included ([credits](docs/IMAGE_CREDITS.md)). Other products show a schematic.
- Companies in the supplier directory come from public sources. They are **not** partners of this project and have not
  confirmed their entries.

## Financial underwriting engine

[`services/finance-engine`](services/finance-engine): Python 3.10+, FastAPI, NumPy. One endpoint,
`POST /v1/underwrite`, turns an `UnderwritingRequest` into an `UnderwritingResult`.

| Capability | In short |
|---|---|
| Monte Carlo simulation | 10,000 simulated futures by default, fixed seed, every option run through the *same* futures |
| Discounted cash flow | Monthly incremental cash flow against continuing manually, discounted at the company's own rate |
| Distributions, not point estimates | NPV, ROI, TCO and payback as p5 / p50 / p95 and mean; cumulative cash-flow bands for every month |
| Downside risk | Probability of a negative NPV, probability of regret, expected shortfall at 95 %, peak cash exposure |
| Risk gates | Upfront budget, cash-reserve floor, monthly affordability, bad-case loss, commitment versus secured orders, payback target, technical feasibility |
| Acquisition strategies | Purchase, lease, rental, RaaS and staged strategies (start flexible, commit later), using no future information |
| Reverse underwriting | For a blocked offer: which terms would have to change, by how much, and counteroffer packages re-verified by full simulation |
| Decision support | Which inputs move the value, which flip the decision, and the value of flexibility |

The approved option is the best one that passes every hard gate, not the one with the highest expected value. The
method is described in [docs/METHODOLOGY.md](docs/METHODOLOGY.md). It is a hackathon implementation with illustrative
default parameters, not a validated financial model.

![Cumulative cash flow with p5–p95 bands for every acquisition model](docs/media/cashflow.jpg)

## Run it locally

### Requirements

| Tool | Version |
|---|---|
| Node.js | 24 (see [`.nvmrc`](.nvmrc)); 22.12 or later works |
| npm | 10 or later |
| Python | 3.10 or later (CI uses 3.12) |

Python dependencies ([`requirements.txt`](services/finance-engine/requirements.txt)): FastAPI, Uvicorn, NumPy,
jsonschema, httpx and pytest. The run script creates a virtual environment for them.

### Install and start

```bash
git clone https://github.com/syedomar10/robotics-underwriting-platform.git
```

```bash
cd robotics-underwriting-platform && npm install
```

Start the finance engine (the first run installs its virtual environment):

```bash
npm run dev:finance
```

In a second terminal, start the web app and the marketplace:

```bash
npm run dev
```

Open http://localhost:3000. The marketplace is at http://localhost:3000/marketplace (proxied) or
http://localhost:3001/marketplace. Engine API docs: http://localhost:8000/docs.

### Configuration

Copy [`.env.example`](.env.example) to `apps/web/.env.local` and adjust if needed. Everything is optional:

| Variable | Default | Purpose |
|---|---|---|
| `MARKETPLACE_MODE`, `FINANCE_MODE` | `http` | `http` calls the live services; `mock` uses built-in fixtures so the web app runs alone |
| `MARKETPLACE_URL`, `FINANCE_URL` | `http://localhost:3001`, `http://localhost:8000` | Service locations |
| `OPENROUTER_API_KEY` | none | Enables free-text fact extraction. Without it the journey works through direct answers and manual editing |
| `AI_MODEL`, `AI_FALLBACK_MODELS` | `deepseek/deepseek-v4.1-flash` | Any OpenRouter model with structured outputs |

Never commit a real key; `.env*` files other than the examples are git-ignored.

### Tests

```bash
npm test
```

```bash
npm run build && npm run typecheck
```

```bash
bash services/finance-engine/run.sh test
```

CI runs all of these plus a contract-drift check.

## Reproducible demonstration

The company below **does not exist**. Its figures were chosen to exercise every part of the product, and the equipment
offers are illustrative packages, not supplier quotes.

**In the browser.** With all three services running, open
http://localhost:3000/automate?example=schweinfurt (or *See a complete worked example* on the home page). It loads
*Musterwerk Schweinfurt Präzisionsteile GmbH (fictitious)*, a 65-person maker of turned parts with a five-step line,
and goes straight to the decision. Opening the link does not overwrite a session you are working on.

**Against the engine directly.** The same case as a raw request:

```bash
curl -s -X POST http://localhost:8000/v1/underwrite -H 'content-type: application/json' --data @docs/examples/schweinfurt-underwriting-request.json
```

**Expected result** (10,000 runs, seed 7; the same on every run):

| Option | Expected NPV | Hard limits |
|---|---|---|
| Robot-as-a-service | €117,585 | ✕ 12-month commitment, orders secured for 9 |
| Purchase | €111,364 | ✕ €93,500 upfront against a €60,000 budget; breaks the cash reserve |
| Lease | €88,520 | ✕ 48-month commitment |
| Rental | €62,429 | ✓ |
| **Rental, then lease at month 9 if orders hold** | **€72,294** | **✓ recommended** |

The decision is **pilot**: automate palletising (the real constraint), not the CNC loading the company asked about.
With reverse underwriting enabled the engine also proposes a counteroffer for the RaaS contract: a 9-month firm term
at up to €3,590 a month instead of 12 months at €1,900.

**Try changing it.** In the financial terminal, change *Orders secured for* or the loaded labour cost and watch the
recommendation, the curves and the risk measures update.

## Screenshots and recording

| | |
|---|---|
| ![Discover](docs/media/discover.jpg) **Discover:** the line described step by step | ![Diagnose](docs/media/diagnose.jpg) **Diagnose:** the real bottleneck under several demand scenarios |
| ![Decide](docs/media/decide.jpg) **Decide:** the decision and its five gates | ![Options](docs/media/options.jpg) **Options and gates:** every contract against every limit |
| ![Negotiate](docs/media/negotiate.jpg) **Negotiate:** contract frontier and counteroffers | ![Marketplace](docs/media/marketplace.jpg) **Marketplace:** catalogue with licensed photos and schematics |

[▶ Recording of the live financial terminal](docs/media/finance-terminal-demo.mp4): an input is changed, the engine
re-underwrites, and the curves, risk measures and recommendation update.

All screenshots show the hypothetical case.

## What works and what doesn't

**Working today**

- The full five-stage journey with the live marketplace and live finance engine.
- Deterministic bottleneck analysis, counterfactual interventions, uncertainty register, five gates and decision.
- Monte Carlo underwriting of four acquisition models and staged strategies, risk gates, reverse underwriting and
  counteroffers, sensitivity, reliability and order-renewal thresholds.
- An interactive financial terminal that re-underwrites when an input changes.
- Optional AI fact extraction with a check against the user's own words.
- Automated JavaScript and Python tests, run in CI.

**Limitations**

- **Prices are illustrative.** No offer is a binding quote, and the catalogue records no application throughput for real
  robot arms, so suitability must be confirmed by a supplier.
- **Model accuracy is not validated.** The arithmetic is unit-tested; the forecasts are only as good as the three-point
  estimates they receive. No real customer has used the product.
- **Staged strategies** report totals and risk but no monthly cash-flow curve.
- **One process at a time.** Portfolios across several steps are not modelled.
- **No accounts, persistence or authentication.** A session lives in the browser. Neither API is authenticated: do
  not deploy it publicly with real customer data.
- **Non-robot options** (longer hours, simplification) are analysed operationally but not underwritten financially.

**Proposed, not built**

- Paid underwriting with expert review, integrator licensing and enterprise software (the business model presented
  at the hackathon; its pricing and unit economics are assumptions).
- Sending supplier briefs and RFQs to real suppliers, and re-underwriting with measured pilot data.
- System-integrator profiles in the marketplace.

## What is not in this repository

This is a published version of the hackathon project. The following were left out, and the Git history was cleaned to
match, so commit identifiers differ from the ones used during the event:

- Manufacturer product photographs that were not openly licensed.
- Internal team briefings, planning and review notes, and the hackathon presentation.
- Any private research, research data or calibration material. The finance engine here is the hackathon
  implementation, not a complete financial methodology.
- Personal email addresses and private links in commit metadata.

## Team

Built in one day by five students at THWS, with the help of AI coding assistants.

| Name | GitHub |
|---|---|
| Syed Omar | [@syedomar10](https://github.com/syedomar10) |
| Ahillan M | [@ahillanM](https://github.com/ahillanM) |
| Ayushmaan | |
| Mohanish | [@Mohanish07](https://github.com/Mohanish07) |
| ameno | [@menon02](https://github.com/menon02) |

## Repository layout

```
apps/
  web/                 Guided journey, domain logic, financial terminal (Next.js)
  marketplace/         Catalogue, search API, comparison, RFQ (Next.js)
services/
  finance-engine/      Underwriting API and Monte Carlo model (FastAPI, NumPy)
packages/
  contracts/           Shared Zod contracts, generated JSON Schema, fixtures
docs/
  ARCHITECTURE.md      Design decisions and deployment
  INTERFACES.md        Contract conventions
  METHODOLOGY.md       How the finance engine calculates
  IMAGE_CREDITS.md     Authors and licences of the photographs
  examples/            Reproducible requests
  media/               Screenshots and recording
scripts/               Dev runner and smoke test
```

## Licence

**No licence has been granted.** © 2026 the authors. You are welcome to read the code; copying, modifying,
redistributing or using it, commercially or otherwise, requires permission. Third-party photographs and dependencies
keep their own licences.
