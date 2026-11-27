"""Metrics, risk measures and risk gates computed from simulated incremental cash flows."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .inputs import NEGATIVE_NPV_TOLERANCE, Process, Profile
from .simulate import Outcome


@dataclass
class Stats:
    npv: np.ndarray
    roi: np.ndarray
    tco: np.ndarray
    payback: np.ndarray        # float months, inf = not within horizon
    cum: np.ndarray            # [n, H+1]
    peak: np.ndarray           # positive cumulative outflow
    upfront: np.ndarray
    max_monthly: np.ndarray

    @property
    def mean_npv(self) -> float:
        return float(self.npv.mean())

    @property
    def p_negative(self) -> float:
        return float((self.npv < 0).mean())

    @property
    def expected_shortfall(self) -> float:
        k = max(1, int(np.ceil(0.05 * self.npv.size)))
        worst = np.sort(self.npv)[:k]
        return float(max(0.0, -worst.mean()))

    @property
    def peak_p95(self) -> float:
        return float(np.percentile(self.peak, 95))


def stats(out: Outcome, monthly_rate: float) -> Stats:
    H = out.cf.shape[1] - 1
    disc = (1 + monthly_rate) ** -np.arange(H + 1)
    npv = out.cf @ disc
    cum = np.cumsum(out.cf, axis=1)
    tco = np.maximum(out.outflow.sum(axis=1), 0.0)
    benefit = out.benefit.sum(axis=1)
    with np.errstate(divide="ignore", invalid="ignore"):
        roi = np.where(tco > 1e-9, (benefit - tco) / tco, np.nan)
    neg = cum < -1e-9
    last_neg = np.where(neg.any(axis=1), H - np.argmax(neg[:, ::-1], axis=1), 0)
    payback = np.where(cum[:, -1] < -1e-9, np.inf, last_neg.astype(float))
    peak = np.maximum(0.0, -cum.min(axis=1))
    return Stats(npv=npv, roi=roi, tco=tco, payback=payback, cum=cum, peak=peak, upfront=out.upfront, max_monthly=out.max_monthly)


def dist(x: np.ndarray) -> dict:
    x = x[np.isfinite(x)]
    if x.size == 0:
        return {"p5": 0.0, "p50": 0.0, "p95": 0.0, "mean": 0.0}
    p = np.percentile(x, [5, 50, 95])
    return {"p5": _r(p[0]), "p50": _r(p[1]), "p95": _r(p[2]), "mean": _r(x.mean())}


def _pct_inf(x: np.ndarray, q: list) -> np.ndarray:
    """Percentiles where inf means 'never'; a percentile that lands on 'never' stays inf."""
    big = 1e12
    p = np.percentile(np.where(np.isfinite(x), x, big), q, method="lower")
    return np.where(p >= big, np.inf, p)


def _r(v: float, nd: int = 2) -> float:
    return float(round(float(v), nd))


def metrics_block(s: Stats) -> dict:
    pb = _pct_inf(s.payback, [5, 50, 95])
    roi = dist(s.roi)
    return {
        "npv": dist(s.npv), "roi": {k: round(v, 4) for k, v in roi.items()}, "tco": dist(s.tco),
        "paybackMonths": {k: (None if not np.isfinite(v) else _r(v, 1)) for k, v in zip(("p5", "p50", "p95"), pb)},
    }


def cumulative_block(s: Stats) -> list[dict]:
    p = np.percentile(s.cum, [5, 50, 95], axis=0)
    return [{"month": int(t), "p5": _r(p[0, t]), "p50": _r(p[1, t]), "p95": _r(p[2, t])} for t in range(s.cum.shape[1])]


# ───────────────────────── gates ─────────────────────────

def _gate(gid, name, status, hard, observed, threshold, unit, explanation):
    return {"gateId": gid, "name": name, "status": status, "hard": hard,
            "observed": None if observed is None else _r(observed), "threshold": None if threshold is None else _r(threshold),
            "unit": unit, "explanation": explanation}


def gates(s: Stats, pr: Profile, proc: Process, offer: dict | None, technical: dict, commitment_months: int | None,
          ccy: str) -> list[dict]:
    g = []
    # 1. Upfront budget (hard)
    lim = pr.max_upfront if pr.max_upfront is not None else pr.available_capital
    up = float(np.percentile(s.upfront, 95))
    if lim is None:
        g.append(_gate("upfront-budget", "Upfront cash within budget", "not_evaluated", True, up, None, ccy, "No upfront budget or available capital provided."))
    else:
        ok = up <= lim + 1e-6
        g.append(_gate("upfront-budget", "Upfront cash within budget", "pass" if ok else "fail", True, up, lim, ccy,
                       f"Cash paid up to go-live in a bad case (p95) is {up:,.0f} {ccy} against an approved upfront budget of {lim:,.0f} {ccy}."))
    # 2. Liquidity / capital exposure (hard)
    exp_lim = pr.exposure_limit
    peak = s.peak_p95
    if exp_lim is None:
        g.append(_gate("liquidity-floor", "Cash reserve never breached", "not_evaluated", True, peak, None, ccy, "Current cash and reserve floor (or available capital) are needed to test liquidity."))
    else:
        ok = peak <= exp_lim + 1e-6
        g.append(_gate("liquidity-floor", "Cash reserve never breached", "pass" if ok else "fail", True, peak, exp_lim, ccy,
                       f"The deepest cumulative cash outflow in a bad case (p95) is {peak:,.0f} {ccy}. Capital and the reserve floor allow at most {exp_lim:,.0f} {ccy}."))
    # 3. Monthly affordability (hard)
    mm = float(np.percentile(s.max_monthly, 95))
    if pr.monthly_budget is None:
        g.append(_gate("monthly-affordability", "Monthly payments affordable in a slow month", "not_evaluated", True, mm, None, f"{ccy}/month", "No monthly budget provided."))
    else:
        ok = mm <= pr.monthly_budget + 1e-6
        g.append(_gate("monthly-affordability", "Monthly payments affordable in a slow month", "pass" if ok else "fail", True, mm, pr.monthly_budget, f"{ccy}/month",
                       f"The highest recurring payment (annual charges spread monthly, plus running costs) is {mm:,.0f} {ccy}/month. It is owed even in a month with no orders; the stated budget is {pr.monthly_budget:,.0f}."))
    # 4. Downside loss (hard)
    es = s.expected_shortfall
    if pr.max_downside_loss is None:
        g.append(_gate("downside-loss", "Bad-case loss within limit", "not_evaluated", True, es, None, ccy, "No loss limit could be set."))
    else:
        ok = es <= pr.max_downside_loss + 1e-6
        src = " (engine default: confirm it)" if pr.max_downside_is_default else ""
        g.append(_gate("downside-loss", "Bad-case loss within limit", "pass" if ok else "fail", True, es, pr.max_downside_loss, ccy,
                       f"Across the worst 5 % of simulated futures the average loss is {es:,.0f} {ccy}, against your limit of {pr.max_downside_loss:,.0f} {ccy}{src}. Losses include payments still owed after orders stop."))
    # 5. Commitment versus order book
    if commitment_months is None:
        g.append(_gate("commitment-vs-orders", "Commitment covered by secured orders", "not_evaluated", False, None, None, "months",
                       "Ownership has no contractual term; its exposure is tested by the downside-loss and liquidity gates."))
    else:
        hard = pr.max_commitment_months is not None
        thr = pr.max_commitment_months if hard else proc.secured_months
        if thr is None:
            g.append(_gate("commitment-vs-orders", "Commitment covered by secured orders", "not_evaluated", False, commitment_months, None, "months", "Secured order months not provided."))
        else:
            ok = commitment_months <= thr
            what = "your maximum acceptable commitment" if hard else "the months of secured orders"
            g.append(_gate("commitment-vs-orders", "Commitment covered by secured orders", "pass" if ok else ("fail" if hard else "warn"), hard, commitment_months, thr, "months",
                           f"The contract binds you for {commitment_months} months against {thr} months of {what}. Uncovered months are paid even if orders stop."))
    # 6. Payback target (soft)
    pb = float(_pct_inf(s.payback, [50])[0])
    if pr.max_payback is None:
        g.append(_gate("payback-target", "Payback within target", "not_evaluated", False, None if not np.isfinite(pb) else pb, None, "months", "No payback target provided."))
    else:
        ok = np.isfinite(pb) and pb <= pr.max_payback
        g.append(_gate("payback-target", "Payback within target", "pass" if ok else "warn", False, None if not np.isfinite(pb) else pb, pr.max_payback, "months",
                       "Median payback " + (f"is {pb:.0f} months" if np.isfinite(pb) else "is not reached within the horizon") + f" against a target of {pr.max_payback} months."))
    # 7. Technical feasibility
    v = technical["verdict"]
    st = {"feasible": "pass", "feasible_with_conditions": "pass", "uncertain": "warn", "infeasible": "fail"}[v]
    cond = "; ".join(technical.get("conditions", [])) or "none"
    g.append(_gate("technical", "Technically feasible", st, True, None, None, "verdict",
                   f"Technical assessment: {v.replace('_', ' ')}. Conditions to validate: {cond}."))
    # 8. Pricing status
    if offer is not None and offer["priceStatus"] in ("indicative", "list"):
        g.append(_gate("price-status", "Prices binding", "warn", False, None, None, "status",
                       f"Prices are {offer['priceStatus']}, not a binding quote. Confirm before committing."))
    return g


def hard_failures(gs: list[dict]) -> list[dict]:
    return [x for x in gs if x["hard"] and x["status"] == "fail"]


def approvable(s: Stats, gs: list[dict]) -> bool:
    return not hard_failures(gs) and s.mean_npv >= 0


def verdict(s: Stats, gs: list[dict], pr: Profile, flexible: bool) -> str:
    if hard_failures(gs) or s.mean_npv <= 0:
        return "reject"
    warns = [x for x in gs if x["status"] == "warn" and x["gateId"] not in ("price-status",)]
    if s.p_negative > NEGATIVE_NPV_TOLERANCE[pr.risk_tolerance] or warns:
        return "pilot" if flexible else "defer"
    return "proceed"
