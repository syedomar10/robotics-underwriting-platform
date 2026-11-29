# Financial methodology

> **Publication status:** the finance team must approve this page before the repository is made public
> (see [PUBLICATION_AUDIT.md](PUBLICATION_AUDIT.md)). It describes only what the code in
> [`services/finance-engine`](../services/finance-engine) does, in standard financial terms.

The engine answers one question for each automation candidate: **which way of acquiring it, if any, is the best
choice that stays inside the company's own limits?** It returns distributions, not single numbers, and explains
every gate, strategy and recommendation in plain language.

## 1. Inputs

An `UnderwritingRequest` ([contract](../packages/contracts/src/underwriting.ts)) holds:

- **The company profile:** cash, available capital, minimum cash reserve, upfront and monthly budgets, maximum
  acceptable bad-case loss, maximum commitment, payback target, discount rate, horizon, risk tolerance and objective.
- **Each process:** demand, growth, shifts, operators, loaded labour cost, how many months of orders are secured and
  the chance they renew.
- **Each candidate:** the technical verdict, operating assumptions (hours saved, utilisation, availability, months to
  go-live, ramp-up, deployment-failure probability, customer-side costs) and the supplier's offers, with every charge
  and contract term (commitment, notice, exit fees, buyout, residual value).

Uncertain inputs are **three-point estimates** (low, most likely, high), each tagged with its source and confidence.
Missing essential inputs produce `insufficient_data` and a list of `dataRequests`, never a silent zero. Every
default the engine applies is reported in `assumptionsApplied`.

## 2. Simulation

- **Distributions.** Each three-point estimate is sampled as a triangular distribution over its range.
- **Discrete events.** Each simulated future also decides whether orders continue after the secured period and
  whether the deployment fails acceptance. These two events drive most of the commitment risk.
- **Common random numbers.** Every option of a process is run through the *same* simulated futures, so differences
  between options come from their contracts, not from sampling noise.
- **Runs.** 10,000 futures by default (2,000 in a fast pass used for some sensitivity checks), with a fixed seed, so
  results are exactly reproducible.

## 3. Cash flows and metrics

For each option and each future, the engine builds **monthly incremental cash flows** against continuing manually,
from contract signature (month 0) to the horizon: labour savings, contribution from extra units sold (when margin
and throughput are given), operating costs, and every contract charge in the month it falls due, including payments still owed after orders stop.

| Metric | Definition |
|---|---|
| NPV | Monthly cash flows discounted at `(1 + annual rate)^(1/12) − 1` |
| ROI | (total benefit − TCO) / TCO |
| TCO | Total outflows over the horizon |
| Payback | Last month the cumulative cash flow is negative; "beyond horizon" if it never recovers |
| Cumulative cash-flow bands | p5, p50 and p95 of cumulative cash flow, month by month |

NPV, ROI, TCO and payback are reported as p5, p50, p95 and mean.

## 4. Downside risk

| Measure | Definition |
|---|---|
| P(NPV < 0) | Share of futures in which the option loses money |
| Expected shortfall (95 %) | Average loss across the worst 5 % of futures |
| Peak cash exposure | 95th percentile of the deepest cumulative outflow |
| Probability of regret | Share of futures in which a permissible alternative, or doing nothing, would have done materially better in that same future |
| Committed capital | What the contract obliges the company to pay regardless of outcome |

## 5. Risk gates

Each option is tested against the company's limits. **Hard** gates cannot be offset by a higher return.

| Gate | Test | Hard |
|---|---|---|
| Upfront cash within budget | p95 of cash paid up to go-live ≤ upfront budget (or available capital) | Yes |
| Cash reserve never breached | p95 peak cumulative outflow ≤ what capital and the reserve floor allow | Yes |
| Monthly payments affordable | p95 of the highest monthly payment ≤ monthly budget | Yes |
| Bad-case loss within limit | Expected shortfall ≤ maximum acceptable loss | Yes |
| Commitment covered by secured orders | Contract commitment ≤ maximum acceptable commitment (hard), or ≤ secured order months (warning) | If a limit is given |
| Payback within target | Median payback ≤ target | No |
| Technically feasible | From the technical assessment | Yes |
| Prices binding | Warns when prices are indicative | No |

## 6. Decision rule

1. **Economically preferred:** the option with the highest expected NPV, whatever its risk.
2. **Permissible:** passes every hard gate and has a non-negative expected NPV.
3. **Approved:** the best permissible option by the company's objective (highest expected NPV by default; also lowest
   peak cash, smallest bad-case loss or shortest commitment), or **doing nothing** if none is permissible.

When the economically preferred option is not permissible, the result says so and names the blocking gate.

## 7. Acquisition strategy optimisation

Besides single contracts (purchase, lease, rental, robot-as-a-service), the engine evaluates **staged strategies**:
start with a flexible contract (rental or RaaS) and switch to a committing one (lease or purchase) later.

- A transparent grid search over the switch month (around the end of the secured-order period) and a utilisation
  trigger.
- **No look-ahead.** A switch at month *m* uses only what is known at *m*: whether orders were renewed, whether the
  cell passed acceptance, and the utilisation observed so far.
- **Value of flexibility:** the strategy's expected NPV minus the best single contract, among all options and among
  permissible ones only. A negative value means flexibility costs more than it protects.

## 8. Reverse underwriting

For an option that fails, the engine works backwards:

- **Single-term thresholds.** For each contract term (fee, set-up cost, firm term, exit fee) and key assumption
  (share of savings achieved, renewal probability), a bisection search finds the value at which NPV reaches zero and
  the value at which the option would be approved, holding everything else fixed. It also states when no value of
  one term alone can fix the binding gate.
- **Contract frontier.** For time-bound offers, the highest fee the company can carry at each firm term.
- **Counteroffer packages.** Combinations of terms, because single-term thresholds are not jointly feasible in
  general. Every package is **re-run through the full simulation** and must pass every gate before it is shown.
  Supplier acceptance stays open.

## 9. Decision support

- **Sensitivity:** which inputs move NPV most, which flip the approved option, and which change a gate outcome. The
  ranking feeds `dataRequests`, so the product asks next for the fact that matters most.
- **Reliability stress:** the approved single contract when only 100 %, 75 % or 50 % of the estimated savings arrive.
- **Order-renewal thresholds:** the renewal probability each option needs to beat staying manual.
- **Named scenarios:** base case, downside and early order loss.
- **Unit economics:** cost per good unit today and with each contract.

## 10. Limits of the method

- The arithmetic is unit-tested; **forecast accuracy is not validated** against real deployments.
- Triangular distributions sampled independently: correlations between inputs are not modelled beyond the shared
  volume driver.
- Results are only as good as the three-point estimates supplied, which is why thresholds are reported alongside
  percentiles.
- Results are pre-tax: no depreciation tax shield is modelled, nor financing costs beyond the contract terms.
