"""Staged acquisition: start flexible, commit only when the information exists.

Transparent grid search over (decision month, utilisation trigger). A switch at month m uses only
what is known at m: whether orders were renewed (known once m >= secured months), whether the cell
passed acceptance, and the utilisation observed since go-live. No future information is used.
"""
from __future__ import annotations

import numpy as np

from . import metrics as mx
from .evaluate import Evaluator, commitment_months
from .simulate import Draws, Mods, Overrides


def candidates_for(offers: list[dict]) -> list[tuple[dict, dict]]:
    flex = [o for o in offers if o["acquisitionModel"] in ("rental", "raas")]
    commit = [o for o in offers if o["acquisitionModel"] in ("lease", "purchase")]
    return [(f, c) for f in flex for c in commit]


def search(ev: Evaluator, first: dict, second: dict, d_fast: Draws, d_full: Draws) -> dict | None:
    H, S = ev.pr.horizon, ev.proc.secured_months
    m1 = commitment_months(first) or 0
    base = max(S or 0, m1, 1)
    months = sorted({m for m in (base, base + 3, base + 6, base + 12) if m <= H - 6})
    u = ev.cand.a.utilisation
    triggers = sorted({0.0, u.low, u.mode})
    best = None
    for mo in months:
        for tr in triggers:
            e, _ = ev.run_switch(first, second, mo, tr, d_fast)
            key = (e.ok, e.stats.mean_npv)
            if best is None or key > best[0]:
                best = (key, mo, tr)
    if best is None:
        return None
    _, mo, tr = best
    e, switched = ev.run_switch(first, second, mo, tr, d_full)
    return {"month": mo, "trigger": tr, "eval": e, "switchRate": float(switched.mean())}


def to_contract(ev: Evaluator, first: dict, second: dict, r: dict) -> dict:
    e, mo, tr = r["eval"], r["month"], r["trigger"]
    S = ev.proc.secured_months
    ccy = ev.pr.currency
    up1 = float(np.percentile(e.stats.upfront, 50))
    from .negotiate import upfront_other
    from .simulate import equipment_price
    stage2_capital = equipment_price(second) + upfront_other(second) if second["acquisitionModel"] == "purchase" else upfront_other(second)
    advance = [{"metric": "utilisation", "operator": ">=", "value": round(tr, 4), "unit": "fraction",
                "description": f"Observed robot utilisation since go-live is at least {tr:.0%}."}]
    if S is not None and mo >= S:
        advance.insert(0, {"metric": "ordersRenewedBeyondMonths", "operator": ">=", "value": float(S), "unit": "months",
                           "description": f"Customer orders have been renewed beyond the secured {S} months."})
    exits = [{"metric": "ordersRenewedBeyondMonths", "operator": "<", "value": float(S or 0), "unit": "months",
              "description": "Orders not renewed: give notice on the flexible contract instead of committing."}] if S else []
    name = f"{first['acquisitionModel'].upper() if first['acquisitionModel']=='raas' else first['acquisitionModel'].title()} first, then {second['acquisitionModel']} at month {mo} if conditions hold"
    return {
        "strategyId": f"strat-{ev.cand.candidate_id}-{first['id']}-{second['id']}"[:128],
        "candidateId": ev.cand.candidate_id,
        "name": name,
        "stages": [
            {"order": 1, "label": "Validate on a flexible contract", "offerId": first["id"], "acquisitionModel": first["acquisitionModel"],
             "startMonth": 0, "durationMonths": mo, "capitalCommitted": round(up1, 2), "advanceConditions": advance, "exitConditions": exits,
             "reunderwriteAtMonth": max(mo - 1, 0)},
            {"order": 2, "label": "Commit once demand is proven", "offerId": second["id"], "acquisitionModel": second["acquisitionModel"],
             "startMonth": mo, "durationMonths": None, "capitalCommitted": round(stage2_capital, 2), "advanceConditions": [], "exitConditions": [],
             "reunderwriteAtMonth": None},
        ],
        "metrics": mx.metrics_block(e.stats),
        "explanation": (f"Run on the {first['acquisitionModel']} contract until month {mo}. Then, using only what is known at that point "
                        f"(order renewal, acceptance, observed utilisation ≥ {tr:.0%}), switch to the {second['acquisitionModel']} offer; otherwise exit with notice. "
                        f"In {r['switchRate']:.0%} of simulated futures the switch is made. Stage-2 one-time charges are paid again in full; "
                        f"a credit for the installed cell is a negotiation ask, not an assumption."),
    }
