"""
Team 3 finance engine: UnderwritingRequest -> UnderwritingResult.

    underwrite(request: dict) -> dict

Method (details in services/finance-engine/METHODOLOGY.md):
  1. Build each option's monthly incremental cash flows versus continuing manually, from the shift
     upward and from the actual contract terms (commitment, notice, exit fee, buyout, resale).
  2. Run every option of a process through the same simulated futures (common random numbers),
     including the discrete event that matters most: orders stopping after the secured period.
  3. Desired option = highest expected NPV. Permissible = passes every hard gate (upfront budget,
     cash reserve, monthly affordability, bad-case loss, commitment limit, technical feasibility).
     Approved = best permissible option by the owner's objective, or doing nothing (approved
     option = the best one inside the limits).
  4. Reverse underwriting: the value each term must reach for NPV = 0 and for approval, with the
     binding constraint. Counteroffer packages are re-run through the full model before they appear.
  5. Staged strategies (flexible first, commit later, no look-ahead) and the value of flexibility.
  6. Decision sensitivity: which inputs move NPV, flip the approved option or fail a gate. That
     ranking becomes `dataRequests`, so the intake asks the question that matters next.

Arithmetic is unit-tested; forecasting accuracy is not validated. Results are only as good as the
three-point estimates they receive, which is why thresholds are reported next to percentiles.
"""
from __future__ import annotations

from datetime import datetime, timezone

import numpy as np

from .contracts import SCHEMA_VERSION
from .model import metrics as mx
from .model import negotiate as ng
from .model import strategies as st
from .model import unit_economics as ue
from .model.evaluate import Evaluator, commitment_months, is_flexible
from .model.inputs import Log, parse
from .model.simulate import Overrides, random_draws, scenario_draws

ENGINE_NAME = "underwriting-engine"
ENGINE_VERSION = "0.1.0"
DEFAULT_RUNS = 10000
FAST_RUNS = 2000
OBJECTIVE_LABEL = {"expected_value": "highest expected NPV", "liquidity": "lowest peak cash need",
                   "downside": "smallest bad-case loss", "flexibility": "shortest commitment"}
DRIVER_LABELS = {
    "volume": "Volume (demand, hours saved and utilisation move together)", "operators": "Operators per shift",
    "labour_cost": "Loaded labour cost per hour", "labour_growth": "Labour cost growth", "demand_growth": "Demand growth",
    "go_live": "Months to go-live", "ramp": "Ramp-up months", "availability": "Technical availability",
    "one_time": "Customer one-time cost", "monthly": "Customer monthly running cost", "failure_p": "Deployment failure probability",
}
DRIVER_FIELD = {
    "volume": "candidates.{c}.assumptions.labourHoursSavedPerMonth", "operators": "processes.{p}.operatorsPerShift",
    "labour_cost": "processes.{p}.loadedLabourCostPerHour", "labour_growth": "processes.{p}.annualLabourCostGrowth",
    "demand_growth": "processes.{p}.annualDemandGrowth", "go_live": "candidates.{c}.assumptions.monthsToGoLive",
    "ramp": "candidates.{c}.assumptions.rampUpMonths", "availability": "candidates.{c}.assumptions.technicalAvailability",
    "one_time": "candidates.{c}.assumptions.customerOneTimeCost", "monthly": "candidates.{c}.assumptions.customerMonthlyCost",
    "failure_p": "candidates.{c}.assumptions.deploymentFailureProbability",
}


def _driver_est(key, proc, a):
    return {"volume": a.hours_saved, "operators": proc.operators, "labour_cost": proc.labour_cost, "labour_growth": proc.labour_growth,
            "demand_growth": proc.demand_growth, "go_live": a.go_live, "ramp": a.ramp, "availability": a.availability,
            "one_time": a.one_time, "monthly": a.monthly, "failure_p": a.failure}[key]


def _priced(offer: dict) -> bool:
    return offer["priceStatus"] != "on_request" and bool(offer["charges"])


def _objective_key(objective: str, o: dict):
    e = o["eval"]
    if objective == "downside":
        return (-e.stats.expected_shortfall, e.stats.mean_npv)
    if objective == "liquidity":
        return (-e.stats.peak_p95, e.stats.mean_npv)
    if objective == "flexibility":
        cm = o.get("commitment")
        return (-(cm if cm is not None else 10**6), e.stats.mean_npv)
    return (e.stats.mean_npv,)


def _decide(options: list[dict], objective: str) -> tuple[dict | None, dict | None]:
    """(desired, approved). None means doing nothing."""
    desired = max(options, key=lambda o: o["eval"].stats.mean_npv, default=None)
    if desired is not None and desired["eval"].stats.mean_npv <= 0:
        desired = None
    ok = [o for o in options if o["eval"].ok and o["eval"].stats.mean_npv > 0]
    approved = max(ok, key=lambda o: _objective_key(objective, o), default=None)
    return desired, approved


def _name(o: dict | None) -> str:
    return "Continue manually" if o is None else o["name"]


def underwrite(request: dict) -> dict:
    log = Log()
    pr, procs, cands = parse(request, log)
    opts = request["options"]
    runs = int(opts.get("monteCarloRuns") or DEFAULT_RUNS)
    if "monteCarloRuns" not in opts:
        log.assume("monteCarloRuns", runs, "Default number of simulated futures.")
    seed = opts.get("seed")
    if seed is None:
        seed = 0
        log.assume("seed", seed, "No seed provided; fixed seed used so results are reproducible.")
    fast_n = min(runs, FAST_RUNS)
    ccy, H = pr.currency, pr.horizon

    evaluations: list[dict] = []
    strategies_out: list[dict] = []
    support: dict = {"engine": "Decision support beyond the v1.0 contract; consumers may ignore it.", "processes": []}
    all_options: list[dict] = []
    any_insufficient = False

    for pidx, (pid, proc) in enumerate(procs.items()):
        d = random_draws(runs, seed + 7919 * pidx)
        dfast = d.subset(fast_n)
        pcands = [c for c in cands if c.process_id == pid]
        options: list[dict] = []
        pv = {"processId": pid, "unitEconomics": [], "scenarios": [], "thresholds": {}, "counteroffers": [], "supplierBriefs": [],
              "approvalThresholds": [], "decisionSensitivity": [], "reliability": [], "valueOfFlexibility": None}

        for cand in pcands:
            ev = Evaluator(pr, proc, cand)
            for offer in cand.offers:
                eid = f"eval-{cand.candidate_id}-{offer['id']}"[:128]
                base = {"evaluationId": eid, "candidateId": cand.candidate_id, "offerId": offer["id"], "acquisitionModel": offer["acquisitionModel"]}
                if not _priced(offer):
                    any_insufficient = True
                    log.need(f"candidates.{cand.candidate_id}.offers.{offer['id']}.charges", "Offer has no prices; it cannot be evaluated.", "material")
                    evaluations.append({**base, "status": "insufficient_data", "verdict": "insufficient_data", "riskGates": [],
                                        "monthlyCumulativeCashFlow": [], "reverseDcf": [], "sensitivities": [],
                                        "explanation": "The supplier has not priced this offer, so no financial result can be computed. Request a quote."})
                    continue
                if offer.get("priceStatus") in ("indicative", "list"):
                    log.warn(f"Offer {offer['id']}: prices are {offer['priceStatus']}, not binding quotes.")
                if offer.get("isDemoData"):
                    log.warn(f"Offer {offer['id']} is fictitious demo data.")
                e = ev.run(offer, d)
                options.append({"kind": "evaluation", "id": eid, "name": f"{cand.solution['name']} – {offer['acquisitionModel']}",
                                "offer": offer, "cand": cand, "ev": ev, "eval": e, "base": base,
                                "commitment": commitment_months(offer), "flexible": is_flexible(offer, proc)})

        # Scenarios and order-renewal thresholds (do not depend on the guessed renewal probability).
        for o in options:
            ev, offer = o["ev"], o["offer"]
            disc = (1 + pr.monthly_rate) ** -np.arange(H + 1)
            sc = {name: float(ev.scenario_cf(offer, name) @ disc) for name in ("base", "downside", "early_order_loss")}
            o["scen"] = sc
            pv["scenarios"].append({"ref": o["id"], "name": o["name"], "npvBase": round(sc["base"], 2), "npvDownside": round(sc["downside"], 2),
                                    "npvEarlyOrderLoss": round(sc["early_order_loss"], 2)})
            committed = -float(ev.scenario_cf(offer, "stop_at_go_live").sum())
            o["committed"] = max(0.0, committed)

        if proc.secured_months is not None and proc.secured_months < H and options:
            rows = []
            for o in options:
                R, L = o["scen"]["base"], o["scen"]["early_order_loss"]
                p = None if R <= L else (0.0 if L >= 0 else (-L / (R - L) if R > 0 else None))
                rows.append({"ref": o["id"], "name": o["name"], "minRenewalProbabilityToBeatManual": None if p is None else round(p, 4)})
            pairs = []
            for i, a in enumerate(options):
                for b in options[i + 1:]:
                    Ra, La, Rb, Lb = a["scen"]["base"], a["scen"]["early_order_loss"], b["scen"]["base"], b["scen"]["early_order_loss"]
                    den = (Ra - La) - (Rb - Lb)
                    if abs(den) > 1e-9:
                        p = (Lb - La) / den
                        if 0 < p < 1:
                            hi, lo = (a, b) if (Ra - La) > (Rb - Lb) else (b, a)
                            pairs.append({"between": [a["id"], b["id"]], "renewalProbability": round(p, 4),
                                          "meaning": f"{hi['name']} has the higher base-case expected value only if you are more than {p:.0%} confident orders continue after month {proc.secured_months}; below that {lo['name']} is better. Hard gates still apply."})
            pv["thresholds"] = {"secureMonths": proc.secured_months, "renewalProbabilityUsed": proc.renewal_probability,
                                "renewalProbabilityIsDefault": proc.renewal_is_default, "perOption": rows, "crossovers": pairs}

        # Switching strategies.
        if opts.get("includeSwitchingStrategies") and options:
            best_static = max([o["eval"].stats.mean_npv for o in options] + [0.0])
            best_ok_static = max([o["eval"].stats.mean_npv for o in options if o["eval"].ok] + [0.0])
            flex_best = None
            for cand in pcands:
                ev = Evaluator(pr, proc, cand)
                priced = [o for o in cand.offers if _priced(o)]
                for first, second in st.candidates_for(priced):
                    res = st.search(ev, first, second, dfast, d)
                    if res is None:
                        continue
                    sc = st.to_contract(ev, first, second, res)
                    o = {"kind": "strategy", "id": sc["strategyId"], "name": sc["name"], "cand": cand, "ev": ev, "eval": res["eval"],
                         "contract": sc, "commitment": commitment_months(first), "flexible": True, "first": first, "second": second,
                         "res": res, "committed": float(np.percentile(res["eval"].stats.upfront, 50))}
                    options.append(o)
                    if flex_best is None or (res["eval"].ok, res["eval"].stats.mean_npv) > (flex_best["eval"].ok, flex_best["eval"].stats.mean_npv):
                        flex_best = o
            if flex_best is not None:
                v = flex_best["eval"].stats.mean_npv
                pv["valueOfFlexibility"] = {"strategy": flex_best["id"], "strategyName": flex_best["name"], "strategyPermissible": flex_best["eval"].ok,
                                            "expectedNpvStrategy": round(v, 2),
                                            "bestStaticExpectedNpv": round(best_static, 2), "bestPermissibleStaticExpectedNpv": round(best_ok_static, 2),
                                            "valueVsBestStatic": round(v - best_static, 2), "valueVsBestPermissibleStatic": round(v - best_ok_static, 2),
                                            "meaning": "Expected NPV of starting flexible and committing only on evidence observed at the switch month, minus the best single-contract option (all options, and permissible ones only). Negative means flexibility costs more than it protects."}

        # Regret against every option of the process, including doing nothing, in the same futures.
        if options:
            npvs = np.vstack([o["eval"].stats.npv for o in options])
            ok_rows = [i for i, o in enumerate(options) if o["eval"].ok]
            best_ok = np.maximum(npvs[ok_rows].max(axis=0), 0.0) if ok_rows else np.zeros(npvs.shape[1])
            thr = max(1000.0, 0.02 * max(float(o["eval"].stats.tco.mean()) for o in options))
            log.assume("regretMateriality", f"{thr:,.0f} {ccy}", "Regret counts when a permissible option or doing nothing would have been better, in the same simulated future, by more than 1,000 or 2 % of the largest expected TCO. Options that fail a hard gate are excluded as benchmarks because the company could not have chosen them.")
            for i, o in enumerate(options):
                s = o["eval"].stats
                o["risk"] = {
                    "probabilityNegativeNpv": round(s.p_negative, 4),
                    "probabilityOfRegret": round(float(((np.maximum(best_ok, npvs[i]) - npvs[i]) > thr).mean()), 4),
                    "expectedShortfall95": round(s.expected_shortfall, 2),
                    "peakCashExposure": round(s.peak_p95, 2),
                    "committedCapital": round(o["committed"], 2),
                    "breakEvenUtilisation": None,
                }

        # Reverse underwriting (contract reverseDcf + approval thresholds).
        if opts.get("includeReverseDcf"):
            for o in [x for x in options if x["kind"] == "evaluation"]:
                rdcf, appr = ng.thresholds(o["ev"], o["offer"], dfast)
                o["rdcf"] = rdcf
                pv["approvalThresholds"].append({"ref": o["id"], "name": o["name"], "levers": appr})
                rho = next((r for r in rdcf if r["driver"].startswith("Share of estimated labour")), None)
                if rho and rho["requiredValue"] is not None:
                    beu = rho["requiredValue"] * o["cand"].a.utilisation.mode
                    o["risk"]["breakEvenUtilisation"] = round(beu, 4) if beu <= 1 else None
                o["approve_rows"] = appr

        # Decision.
        desired, approved = _decide(options, pr.objective)
        statics = [o for o in options if o["kind"] == "evaluation"]

        # Decision sensitivity: which inputs flip the approved option, fail a gate, or move NPV.
        if options:
            keys = [k for k in DRIVER_LABELS if any(_driver_est(k, proc, c.a).uncertain for c in pcands)]
            picks = [(k, {k: "low"}, {k: "high"}) for k in keys]
            if proc.secured_months is not None and proc.secured_months < H:
                picks.append(("renewal", {"renewal_event": "lose"}, {"renewal_event": "renew"}))
            appr_id = approved["id"] if approved else None
            for key, lo_p, hi_p in picks:
                res = {}
                for side, pin in (("low", lo_p), ("high", hi_p)):
                    dd = dfast.pin(**pin)
                    alt = []
                    for o in statics:
                        alt.append({**o, "eval": o["ev"].run(o["offer"], dd)})
                    _, ap = _decide(alt, pr.objective)
                    res[side] = {"approved": ap["id"] if ap else None, "npv": {a["id"]: a["eval"].stats.mean_npv for a in alt},
                                 "gatesFailing": sorted({f"{a['id']}:{g['gateId']}" for a in alt for g in mx.hard_failures(a["eval"].gates)})}
                for o in statics:
                    o.setdefault("sens", []).append({"driver": DRIVER_LABELS.get(key, "Orders continue after the secured period"),
                                                     "npvAtLow": round(res["low"]["npv"][o["id"]], 2), "npvAtHigh": round(res["high"]["npv"][o["id"]], 2)})
                swing = max((abs(res["high"]["npv"][o["id"]] - res["low"]["npv"][o["id"]]) for o in statics), default=0.0)
                stat_appr = appr_id if (approved is None or approved["kind"] == "evaluation") else None
                flips = (res["low"]["approved"] != stat_appr) or (res["high"]["approved"] != stat_appr)
                new_fail = bool(set(res["low"]["gatesFailing"]) ^ set(res["high"]["gatesFailing"]))
                pv["decisionSensitivity"].append({"driver": DRIVER_LABELS.get(key, "Orders continue after the secured period"), "key": key,
                                                  "flipsDecision": flips, "changesGateOutcome": new_fail, "maxNpvSwing": round(swing, 2),
                                                  "approvedAtLow": res["low"]["approved"], "approvedAtHigh": res["high"]["approved"]})
            pv["decisionSensitivity"].sort(key=lambda r: (not r["flipsDecision"], not r["changesGateOutcome"], -r["maxNpvSwing"]))
            for r in pv["decisionSensitivity"][:6]:
                if r["key"] == "renewal":
                    path = f"processes.{pid}.orderRenewalProbability"
                else:
                    path = DRIVER_FIELD[r["key"]].format(p=pid, c=pcands[0].candidate_id)
                if r["flipsDecision"]:
                    log.need(path, f"Decision-critical: the recommended option changes between the low and high value of '{r['driver']}'. Narrow this estimate first.", "material")
                elif r["changesGateOutcome"]:
                    log.need(path, f"A hard risk gate passes or fails depending on '{r['driver']}'.", "material")

            # Reliability stress: does the recommendation survive weaker savings?
            for rho in (1.0, 0.75, 0.5):
                alt = [{**o, "eval": o["ev"].run(o["offer"], dfast, ov=Overrides(savings_factor=rho))} for o in statics]
                _, ap = _decide(alt, pr.objective)
                pv["reliability"].append({"savingsRealised": rho, "approved": ap["id"] if ap else None, "approvedName": _name(ap)})

        # Counteroffers for technically suitable offers blocked by their terms.
        if opts.get("includeReverseDcf"):
            blocked = sorted([o for o in statics if not o["eval"].ok and o["scen"]["base"] > 0], key=lambda o: -o["eval"].stats.mean_npv)[:3]
            for o in blocked:
                co = ng.counteroffer(o["ev"], o["offer"], o["eval"], o.get("approve_rows", []), dfast, d)
                if co:
                    co["ref"] = o["id"]
                    pv["counteroffers"].append(co)
                    pv["supplierBriefs"].append(ng.supplier_brief(o["offer"], o["cand"].solution, co, ccy))

        # Unit economics per candidate.
        for cand in pcands:
            cand_opts = [o for o in statics if o["cand"] is cand]
            for o in cand_opts:
                monthly_contract = float(o["eval"].stats.tco.mean() - o["cand"].a.one_time.mode) / max(H, 1)
                pv["unitEconomics"].append({"ref": o["id"], "name": o["name"], **ue.for_candidate(proc, cand.a, monthly_contract, ccy)})

        pv["decision"] = {
            "economicallyPreferred": None if desired is None else desired["id"], "economicallyPreferredName": _name(desired),
            "approved": None if approved is None else approved["id"], "approvedName": _name(approved),
            "objective": pr.objective,
            "explanation": _decision_text(desired, approved, options, pr, ccy),
        }
        ranked_ok = sorted([o for o in options if o["eval"].ok and o["eval"].stats.mean_npv > 0], key=lambda o: _objective_key(pr.objective, o), reverse=True)
        if len(ranked_ok) > 1:
            pv["decision"]["runnerUp"] = ranked_ok[1]["id"]
            pv["decision"]["valueGapToRunnerUp"] = round(ranked_ok[0]["eval"].stats.mean_npv - ranked_ok[1]["eval"].stats.mean_npv, 2)
        support["processes"].append(pv)
        all_options.extend(options)

        # Contract evaluation and strategy blocks.
        for o in options:
            e = o["eval"]
            if o["kind"] == "evaluation":
                v = mx.verdict(e.stats, e.gates, pr, o["flexible"])
                o["verdict"] = v
                evaluations.append({**o["base"], "status": "evaluated", "verdict": v, "metrics": mx.metrics_block(e.stats), "risk": o["risk"],
                                    "riskGates": e.gates, "monthlyCumulativeCashFlow": mx.cumulative_block(e.stats),
                                    "reverseDcf": o.get("rdcf", []), "sensitivities": o.get("sens", []),
                                    "explanation": _eval_text(o, v, pr, ccy)})
            else:
                strategies_out.append({**o["contract"], "risk": o["risk"]})

    # Ranking across everything evaluated, including doing nothing.
    ok = sorted([o for o in all_options if o["eval"].ok and o["eval"].stats.mean_npv > 0], key=lambda o: _objective_key(pr.objective, o), reverse=True)
    rest = sorted([o for o in all_options if o not in ok], key=lambda o: -o["eval"].stats.mean_npv)
    ranking = []
    for o in ok:
        ranking.append({"rank": len(ranking) + 1, "refType": o["kind"], "refId": o["id"],
                        "rationale": f"Passes every hard gate; expected NPV {o['eval'].stats.mean_npv:,.0f} {ccy}, ranked by {OBJECTIVE_LABEL[pr.objective]}."})
    ranking.append({"rank": len(ranking) + 1, "refType": "do_nothing", "refId": None,
                    "rationale": "Continue the current process: zero incremental NPV and no new commitment."})
    for o in rest:
        why = "; ".join(g["name"].lower() for g in mx.hard_failures(o["eval"].gates)) or "expected NPV not positive"
        ranking.append({"rank": len(ranking) + 1, "refType": o["kind"], "refId": o["id"],
                        "rationale": f"Not permissible: {why}. Expected NPV {o['eval'].stats.mean_npv:,.0f} {ccy}."})

    approved_all = ok[0] if ok else None
    if approved_all is None:
        overall = "insufficient_data" if not all_options else ("defer" if any(o["eval"].stats.mean_npv > 0 for o in all_options) else "reject")
    elif approved_all["kind"] == "strategy":
        overall = "pilot"
    else:
        overall = approved_all["verdict"]

    evaluated = [e for e in evaluations if e["status"] == "evaluated"]
    status = "insufficient_data" if not evaluated else ("partial" if any_insufficient else "completed")
    log.warn("Results are pre-tax incremental cash flows versus continuing manually. Arithmetic is unit-tested; the forecasts depend on the estimates supplied and are not validated against realised outcomes.")
    return {
        "schemaVersion": SCHEMA_VERSION,
        "resultId": f"res-{request['requestId']}"[:128],
        "requestId": request["requestId"],
        "projectId": request["projectId"],
        "createdAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "status": status,
        "engine": {"name": ENGINE_NAME, "version": ENGINE_VERSION, "mode": "live", "monteCarloRuns": runs, "seed": int(seed)},
        "currency": ccy,
        "horizonMonths": H,
        "annualDiscountRateUsed": pr.annual_rate,
        "evaluations": evaluations,
        "strategies": strategies_out,
        "ranking": ranking,
        "overallVerdict": overall,
        "assumptionsApplied": log.assumptions,
        "dataRequests": log.data_requests,
        "warnings": log.warnings,
        "decisionSupport": support,
    }


def _eval_text(o: dict, v: str, pr, ccy: str) -> str:
    s = o["eval"].stats
    fails = mx.hard_failures(o["eval"].gates)
    txt = (f"Expected NPV {s.mean_npv:,.0f} {ccy} versus continuing manually (p5 {np.percentile(s.npv, 5):,.0f}, p95 {np.percentile(s.npv, 95):,.0f}); "
           f"{s.p_negative:.0%} of simulated futures lose money. ")
    sc = o.get("scen")
    if sc:
        txt += f"If orders stop after the secured period the NPV is {sc['early_order_loss']:,.0f} {ccy}. "
    if fails:
        txt += "Blocked by: " + "; ".join(f["name"].lower() for f in fails) + ". "
    txt += {"proceed": "Verdict: proceed.", "pilot": "Verdict: pilot on flexible terms first.", "defer": "Verdict: defer until risk is reduced or terms change.",
            "reject": "Verdict: reject on current terms."}.get(v, "")
    return txt


def _decision_text(desired, approved, options, pr, ccy) -> str:
    if not options:
        return "No priced option could be evaluated."
    if approved is None:
        if desired is None:
            return "No automation option has a positive expected value; continuing manually is the recommendation."
        fails = "; ".join(g["name"].lower() for g in mx.hard_failures(desired["eval"].gates)) or "risk limits"
        return (f"{desired['name']} has the highest expected value ({desired['eval'].stats.mean_npv:,.0f} {ccy}) but fails: {fails}. "
                f"No option is currently permissible, so continue manually and negotiate the terms in the counteroffer.")
    if desired is not None and desired["id"] != approved["id"]:
        fails = "; ".join(g["name"].lower() for g in mx.hard_failures(desired["eval"].gates)) or "your objective"
        return (f"{desired['name']} has the highest expected value ({desired['eval'].stats.mean_npv:,.0f} {ccy}) but is not permissible ({fails}). "
                f"Recommended within your limits: {approved['name']} ({approved['eval'].stats.mean_npv:,.0f} {ccy}).")
    return f"{approved['name']} has the highest expected value and passes every hard gate ({approved['eval'].stats.mean_npv:,.0f} {ccy})."
