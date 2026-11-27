"""Reverse underwriting and contract engineering.

Single-lever thresholds answer "how far can this one term move, holding everything else fixed?".
Counteroffer packages combine levers and are re-run through the complete model before they are
offered, because thresholds solved one at a time are not jointly feasible in general.
A buyer-feasible package is a negotiating position; supplier acceptance stays open.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import numpy as np

from .evaluate import Eval, Evaluator, bisect
from .simulate import Draws, Mods, Overrides, RATE_CATEGORIES, OWNERSHIP_CATEGORIES, equipment_price

GATE_NAMES = {"upfront-budget": "upfront budget", "liquidity-floor": "cash reserve floor", "monthly-affordability": "monthly budget",
              "downside-loss": "bad-case loss limit", "commitment-vs-orders": "commitment limit", "technical": "technical feasibility",
              "expected-npv": "positive expected value"}


@dataclass
class Lever:
    key: str
    label: str
    unit: str
    want_max: bool          # True: "at most" (a cost), False: "at least" (a performance)
    lo: float
    hi: float
    assumed: float
    apply: Callable[[float], tuple[Mods, Overrides]]
    integer: bool = False
    held: str = "all other offer terms and operating assumptions"


def monthly_fee(offer: dict) -> float:
    return sum(float(c["amount"]["amount"]) for c in offer["charges"] if c["timing"] == "monthly" and c["category"] in RATE_CATEGORIES)


def upfront_other(offer: dict) -> float:
    return sum(float(c["amount"]["amount"]) for c in offer["charges"] if c["timing"] == "one_time"
               and c["category"] not in OWNERSHIP_CATEGORIES and c["category"] not in ("deposit", "decommissioning"))


def committed_fees(offer: dict) -> float:
    M = offer["terms"].get("minCommitmentMonths", 0)
    return monthly_fee(offer) * M


def levers(ev: Evaluator, offer: dict) -> list[Lever]:
    ccy, H, proc, a = ev.pr.currency, ev.pr.horizon, ev.proc, ev.cand.a
    out: list[Lever] = []
    fee = monthly_fee(offer)
    if fee > 0:
        out.append(Lever("monthlyFee", "Monthly fee", f"{ccy}/month", True, 0.0, 3 * fee, fee, lambda x, f=fee: (Mods(fee_scale=x / f), Overrides())))
    up = upfront_other(offer)
    if up > 0:
        out.append(Lever("upfrontIntegration", "Integration and set-up (one-time)", ccy, True, 0.0, 4 * up, up, lambda x, u=up: (Mods(one_time_scale=x / u), Overrides())))
    eq = equipment_price(offer)
    if eq > 0:
        out.append(Lever("equipmentPrice", "Equipment price", ccy, True, 0.0, 3 * eq, eq, lambda x, e=eq: (Mods(equipment_scale=x / e), Overrides())))
    M = offer["terms"].get("minCommitmentMonths", 0)
    if offer["acquisitionModel"] != "purchase" and M > 0:
        out.append(Lever("minCommitmentMonths", "Firm (minimum) term", "months", True, 0, max(M, H), M,
                         lambda x: (Mods(min_commit=int(x)), Overrides()), integer=True))
        etf = offer["terms"].get("earlyTerminationFee")
        cf = committed_fees(offer)
        out.append(Lever("earlyExitFee", "Early-exit fee replacing all remaining obligations", ccy, True, 0.0, max(cf, 1.0),
                         float(etf["amount"]) if etf else cf, lambda x: (Mods(exit_fee_abs=x), Overrides())))
    out.append(Lever("savingsRealisation", "Share of estimated labour savings actually achieved", "fraction", False, 0.0, 3.0, 1.0,
                     lambda x: (Mods(), Overrides(savings_factor=x)), held="all contract terms; savings scaled uniformly"))
    if proc.secured_months is not None and proc.secured_months < H:
        out.append(Lever("orderRenewalProbability", "Probability orders continue after the secured period", "probability", False, 0.0, 1.0,
                         proc.renewal_probability, lambda x: (Mods(), Overrides(renewal_probability=x))))
    if a.availability_given:
        out.append(Lever("technicalAvailability", "Technical availability (uptime) of the robot", "fraction", False, 0.0, 1.0,
                         a.availability.mode, lambda x: (Mods(), Overrides(availability_value=x))))
    return out


def solve(ev: Evaluator, offer: dict, lv: Lever, d: Draws, target: str) -> tuple[float | None, str | None]:
    def ok(x):
        m, ov = lv.apply(x)
        e = ev.run(offer, d, m, ov)
        return e.ok if target == "approve" else e.stats.mean_npv >= 0
    x = bisect(ok, lv.lo, lv.hi, lv.want_max, integer=lv.integer)
    binding = None
    if x is not None and target == "approve":
        step = 1 if lv.integer else max(abs(x) * 0.01, 1e-3 * (lv.hi - lv.lo))
        beyond = x + step if lv.want_max else x - step
        if lv.lo <= beyond <= lv.hi:
            m, ov = lv.apply(beyond)
            binding = ev.run(offer, d, m, ov).binding
    elif x is None and target == "approve":
        m, ov = lv.apply(lv.lo if lv.want_max else lv.hi)
        binding = ev.run(offer, d, m, ov).binding
    return x, binding


def _round(x: float, unit: str, down: bool) -> float:
    if unit in ("fraction", "probability"):
        return float(np.ceil(x * 1000) / 1000 if not down else np.floor(x * 1000) / 1000)
    if unit == "months":
        return float(x)
    step = 10.0 if x < 10000 else 100.0
    return float(np.floor(x / step) * step if down else np.ceil(x / step) * step)


def thresholds(ev: Evaluator, offer: dict, d: Draws) -> tuple[list[dict], list[dict]]:
    """Returns (contract reverseDcf rows for NPV = 0, approval thresholds with binding constraint)."""
    rdcf, approve = [], []
    for lv in levers(ev, offer):
        x0, _ = solve(ev, offer, lv, d, "npv0")
        xa, bind = solve(ev, offer, lv, d, "approve")
        direction = "at_most" if lv.want_max else "at_least"
        xa = None if xa is None else _round(xa, lv.unit, lv.want_max)
        rdcf.append({"driver": lv.label, "direction": direction,
                     "requiredValue": None if x0 is None else _round(x0, lv.unit, lv.want_max),
                     "assumedValue": round(float(lv.assumed), 4), "unit": lv.unit})
        approve.append({"lever": lv.key, "label": lv.label, "direction": direction, "unit": lv.unit,
                        "offered": round(float(lv.assumed), 4),
                        "threshold": xa,
                        "boundAtSearchLimit": xa is not None and abs(xa - (lv.hi if lv.want_max else lv.lo)) < 1e-9,
                        "bindingConstraint": bind, "heldConstant": lv.held,
                        "meaning": _meaning(lv, xa, bind, ev.pr.currency)})
    return rdcf, approve


def _meaning(lv: Lever, x: float | None, bind: str | None, ccy: str) -> str:
    name = GATE_NAMES.get(bind, bind or "")
    if x is not None and lv.want_max and lv.unit != "months" and lv.assumed > 0 and x < (1 - MAX_REALISTIC_CUT) * lv.assumed:
        return (f"{lv.label} alone would have to fall below {x:,.0f} {lv.unit} (more than {MAX_REALISTIC_CUT:.0%} off) before the {name} passes. "
                "This term is not the real blocker; change the terms that drive the {name} instead.").replace("{name}", name)
    if x is None:
        return f"No value of '{lv.label.lower()}' alone makes this option permissible; the {name} still fails. A package of changes is needed."
    fmt = f"{x:,.0f} {lv.unit}" if lv.unit not in ("fraction", "probability") else f"{x:.0%}"
    word = "at most" if lv.want_max else "at least"
    return f"{lv.label} must be {word} {fmt}, holding {lv.held} fixed" + (f"; beyond that the {name} fails." if name else ".")


# ───────────────────────── counteroffers ─────────────────────────

def _supplier_receipts(ev: Evaluator, offer: dict, d: Draws, m: Mods) -> float:
    from .simulate import contract_flows, realise
    path = realise(ev.proc, ev.cand.a, d, ev.pr.horizon)
    f = contract_flows(offer, 0, path, m)
    return float((f.payments.sum(axis=1)).mean())


MAX_REALISTIC_CUT = 0.5


def _package(ev: Evaluator, offer: dict, name: str, rationale: str, m: Mods, d_full: Draws, changes: list[dict]) -> dict | None:
    cuts = [1 - v for v in (m.fee_scale, m.one_time_scale, m.equipment_scale)]
    if max(cuts) > MAX_REALISTIC_CUT:
        return None  # a >50 % price cut is not a negotiating position; reported in the threshold table instead
    e = ev.run(offer, d_full, m)
    if not e.ok:
        return None
    return {"name": name, "rationale": rationale, "changes": changes, "mods": m.label(),
            "verified": {"approvable": True, "expectedNpv": round(e.stats.mean_npv, 2), "probabilityNegativeNpv": round(e.stats.p_negative, 4),
                         "expectedShortfall95": round(e.stats.expected_shortfall, 2), "peakCashExposure": round(e.stats.peak_p95, 2),
                         "gates": [{"gateId": g["gateId"], "status": g["status"]} for g in e.gates]},
            "expectedSupplierReceipts": round(_supplier_receipts(ev, offer, d_full, m), 2),
            "supplierMustConfirm": [c["term"] for c in changes]}


def counteroffer(ev: Evaluator, offer: dict, current: Eval, approve_rows: list[dict], d_fast: Draws, d_full: Draws) -> dict | None:
    if current.ok or ev.cand.technical["verdict"] == "infeasible":
        return None
    ccy = ev.pr.currency
    t = offer["terms"]
    M = t.get("minCommitmentMonths", 0)
    fee = monthly_fee(offer)
    S = ev.proc.secured_months
    packages: list[dict] = []
    frontier: list[dict] = []

    def max_fee(m: Mods) -> float | None:
        def ok(x):
            return ev.run(offer, d_fast, Mods(**{**m.__dict__, "fee_scale": x / fee})).ok
        return bisect(ok, 0.0, 3 * fee, True)

    if offer["acquisitionModel"] != "purchase" and fee > 0:
        grid = sorted({c for c in [0, 3, 6, S or 0, 12, 18, 24, 36, 48, M] if 0 <= c <= M})
        for c in grid:
            x = max_fee(Mods(min_commit=c))
            frontier.append({"firmTermMonths": c, "maxMonthlyFee": None if x is None else _round(x, ccy, True)})
        # A: firm term matched to the order book, fee set as high as the buyer can carry.
        c_a = min(S, M) if S is not None else None
        if c_a is not None and c_a < M:
            x = max_fee(Mods(min_commit=c_a))
            if x is not None:
                f_new = _round(min(x, 3 * fee), ccy, True)
                p = _package(ev, offer, "Firm term matched to secured orders",
                             f"Cut the firm term from {M} to {c_a} months so the commitment never outlives secured orders; the buyer can carry a monthly fee up to {f_new:,.0f} {ccy} in exchange.",
                             Mods(min_commit=c_a, fee_scale=f_new / fee), d_full,
                             [{"term": "Firm term", "from": f"{M} months", "to": f"{c_a} months"},
                              {"term": "Monthly fee", "from": f"{fee:,.0f} {ccy}", "to": f"{f_new:,.0f} {ccy}"}])
                if p:
                    packages.append(p)
        # B: keep the firm term, cap the exit liability as a share of unpaid committed fees.
        if M > 0:
            def ok_frac(x):
                return ev.run(offer, d_fast, Mods(exit_fee_abs=0.0, exit_fee_frac=x)).ok
            x = bisect(ok_frac, 0.0, 1.0, True)
            if x is not None and x < 0.999:
                frac = float(np.floor(x * 100) / 100)
                p = _package(ev, offer, "Keep the term, cap the exit fee",
                             f"Keep the {M}-month term and monthly fee, but allow exit at any time against a fee of {frac:.0%} of the unpaid committed fees, replacing all remaining obligations.",
                             Mods(exit_fee_abs=0.0, exit_fee_frac=frac), d_full,
                             [{"term": "Early exit", "from": "pay all remaining committed fees" if not t.get("earlyTerminationFee") else f"fee {float(t['earlyTerminationFee']['amount']):,.0f} {ccy}",
                               "to": f"{frac:.0%} of unpaid committed fees (base: fixed monthly fees remaining in the firm term)"}])
                if p:
                    packages.append(p)
        # C: price only.
        x = max_fee(Mods())
        if x is not None and x < fee:
            f_new = _round(x, ccy, True)
            p = _package(ev, offer, "Price reduction only", f"Keep every term and lower the monthly fee to {f_new:,.0f} {ccy}.",
                         Mods(fee_scale=f_new / fee), d_full, [{"term": "Monthly fee", "from": f"{fee:,.0f} {ccy}", "to": f"{f_new:,.0f} {ccy}"}])
            if p:
                packages.append(p)

    up = upfront_other(offer)
    eq = equipment_price(offer)
    if offer["acquisitionModel"] == "purchase" and eq > 0:
        x = bisect(lambda v: ev.run(offer, d_fast, Mods(equipment_scale=v / eq)).ok, 0.0, eq, True)
        if x is not None and x < eq:
            v = _round(x, ccy, True)
            p = _package(ev, offer, "Equipment price reduction", f"Lower the equipment price from {eq:,.0f} to {v:,.0f} {ccy}.",
                         Mods(equipment_scale=v / eq), d_full, [{"term": "Equipment price", "from": f"{eq:,.0f} {ccy}", "to": f"{v:,.0f} {ccy}"}])
            if p:
                packages.append(p)
    if up > 0:
        x = bisect(lambda v: ev.run(offer, d_fast, Mods(one_time_scale=v / up)).ok, 0.0, up, True)
        if x is not None and x < up:
            v = _round(x, ccy, True)
            p = _package(ev, offer, "Integration cost absorbed by supplier", f"Reduce one-time integration and set-up from {up:,.0f} to {v:,.0f} {ccy}.",
                         Mods(one_time_scale=v / up), d_full, [{"term": "Integration and set-up", "from": f"{up:,.0f} {ccy}", "to": f"{v:,.0f} {ccy}"}])
            if p:
                packages.append(p)

    packages.sort(key=lambda p: -p["expectedSupplierReceipts"])
    blockers = mx_blockers(current)
    table = [{"term": r["label"], "offered": r["offered"], "limit": r["threshold"], "unit": r["unit"], "direction": r["direction"],
              "consequence": r["meaning"]} for r in approve_rows]
    return {"offerId": offer["id"], "blockers": blockers, "currentOfferTable": table, "packages": packages, "frontier": frontier,
            "recommendedPackage": packages[0]["name"] if packages else None,
            "note": "Packages are buyer-feasible negotiating positions, re-checked against every gate with the full simulation. Supplier acceptance is open; every changed term must be confirmed in writing."}


def mx_blockers(e: Eval) -> list[dict]:
    out = [{"gateId": g["gateId"], "name": g["name"], "observed": g["observed"], "threshold": g["threshold"], "unit": g["unit"], "explanation": g["explanation"]}
           for g in e.gates if g["hard"] and g["status"] == "fail"]
    if e.stats.mean_npv < 0:
        out.append({"gateId": "expected-npv", "name": "Positive expected value", "observed": round(e.stats.mean_npv, 2), "threshold": 0.0,
                    "unit": "currency", "explanation": "Expected incremental NPV versus continuing manually is negative."})
    return out


def supplier_brief(offer: dict, solution: dict, co: dict, ccy: str) -> dict:
    """Supplier-facing content. Only `shareable` lines go out by default; the buyer decides the rest."""
    pk = co["packages"]
    lines = [f"Your {solution['name']} meets our operating requirements (subject to the technical conditions listed separately).",
             "Under the current commercial terms the investment exceeds our approved risk limits"
             + (f" ({', '.join(b['name'].lower() for b in co['blockers'])})." if co["blockers"] else ".")]
    if pk:
        lines.append("We could proceed on either of the following terms:")
        for p in pk[:3]:
            lines.append(f"- {p['name']}: " + "; ".join(f"{c['term']} {c['from']} → {c['to']}" for c in p["changes"]))
    else:
        lines.append("We have not found contract terms within our limits; we would welcome a proposal with a shorter firm term or a capped exit fee.")
    private = [{"field": b["gateId"], "label": b["name"], "value": b["threshold"], "unit": b["unit"]} for b in co["blockers"] if b["threshold"] is not None]
    return {"offerId": offer["id"], "subject": f"Commercial terms for {solution['name']}", "shareable": lines,
            "optionalDisclosures": private,
            "note": "Internal limits (cash, loss limit, budgets) are excluded unless the buyer chooses to disclose them."}
