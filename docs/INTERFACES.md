# Interfaces (schema version 1.0)

Source of truth: `packages/contracts/src`. Generated JSON Schema: `packages/contracts/schema`.
Examples: `packages/contracts/fixtures`. If this page and the code disagree, the code wins.

## Endpoints

| Provider | Method and path | Request | Response |
|---|---|---|---|
| Marketplace (1) | `GET /marketplace/api/health` | | `HealthResponse` |
| | `GET /marketplace/api/v1/solutions` | | `SolutionListResponse` |
| | `POST /marketplace/api/v1/solutions/search` | `SolutionSearchRequest` | `SolutionSearchResponse` |
| | `GET /marketplace/api/v1/solutions/{id}` | | `SolutionMatch` |
| | `GET /marketplace/api/v1/offers/{id}` | | `CommercialOffer` |
| | `GET /marketplace/api/v1/suppliers/{id}` | | `Supplier` |
| Finance (3) | `GET /health` | | `HealthResponse` |
| | `POST /v1/underwrite` | `UnderwritingRequest` | `UnderwritingResult` |
| Web (2) | page `/assess?solutionId=&offerId=` | `HandoffParams` | |

Errors use `ApiError` with HTTP 400, 404, 500 or 502.

## Conventions (binding)

| Topic | Rule |
|---|---|
| Money | Plain numbers in the stated currency, no minor units. One currency per request, no FX in v1. Amounts excl. VAT. |
| Rates | Fractions (0.08 = 8 %). Discount rate and growth are annual. |
| Time | Month 0 = contract signature. Durations in months unless the name says otherwise. |
| Estimates | `low <= mode <= high` by numeric value (not "worst/best"). Known exactly: all equal. |
| Unknown | Omit the field and add a `DataGap`. Never send 0 to mean unknown. |
| Percentiles | p5 / p50 / p95 are numeric percentiles of the value. For TCO, p95 is therefore the bad case; for NPV, p5 is. Payback: p5 is the fastest; `null` = beyond horizon. |
| Cash flow sign | Offer `charges`: positive = customer pays. Result cash flows and NPV: negative = net outflow. TCO, exposure, shortfall, committed capital: positive numbers. |
| Baseline | Result NPV, ROI and cash flows are incremental to continuing the current process. |
| Charges | `startMonth`/`endMonth` are inclusive. Missing `startMonth` = 0; missing `endMonth` = end of term, or of horizon if no term. Renewal beyond term is the engine's scenario choice and must appear in `assumptionsApplied`. |
| Double counting | `customerOneTimeCost` / `customerMonthlyCost` exclude everything already in offer charges. |
| Verdicts | `proceed`, `pilot`, `defer`, `reject`, `insufficient_data`. A failed `hard` risk gate blocks an option. |
| Compatibility | Consumers ignore unknown fields. Producers stay on major version 1. |
| Identifiers | `[A-Za-z0-9._:-]`, max 128. Result references must echo request ids. |

## What Team 2 sends Team 3

| Block | Content |
|---|---|
| `company` | name, industry, country, size |
| `financialProfile` | capital, cash and reserve floor, upfront and monthly budgets, discount and tax rate if known, horizon, max payback, risk tolerance |
| `processes[]` | demand range and growth, secured months, shifts, operators, labour cost, throughput, scrap, margin |
| `candidates[]` | solution and offer snapshots, operating assumptions as ranges, technical assessment |
| `dataGaps`, `options` | what is weak or missing; runs, seed, switching strategies, reverse DCF |

Not every optional field is collected by the skeleton intake yet. Team 3 should tell Team 2 which
ones it actually needs.

## What Team 3 returns

| Block | Content |
|---|---|
| `engine` | name, version, `stub` or `live`, runs, seed |
| `evaluations[]` | per candidate and offer: NPV, ROI, TCO, payback distributions; downside and regret risk; risk gates; monthly cumulative cash flow; reverse DCF; sensitivities; verdict and explanation |
| `strategies[]` | staged switching paths with capital committed, advance and exit conditions, re-underwriting month |
| `ranking`, `overallVerdict` | ordered options including "do nothing" |
| `assumptionsApplied`, `dataRequests`, `warnings` | transparency and next questions |

## Known gaps in v1 (raise as `shared/` PRs when needed)

Portfolio-level capital allocation across several processes, correlated uncertainties, demand
scenarios beyond one range and growth rate, FX, financing structures such as loans, asynchronous jobs.
