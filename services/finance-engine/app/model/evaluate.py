"""One place that turns (offer, contract changes, stress) into stats, gates and approvability.

Reverse underwriting, counteroffers, sensitivities and switching strategies all call this, so every
hypothetical is checked against the complete cash-flow, liquidity, downside and technical rules.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import metrics as mx
from .inputs import Candidate, Process, Profile
from .simulate import Draws, Mods, Overrides, assemble, contract_flows, realise, run_offer, run_switch, scenario_draws


def commitment_months(offer: dict, m: Mods = Mods()) -> int | None:
    if offer["acquisitionModel"] == "purchase":
        return None
    M = offer["terms"].get("minCommitmentMonths", 0) if m.min_commit is None else m.min_commit
    return int(M)


def is_flexible(offer: dict, proc: Process, m: Mods = Mods()) -> bool:
    c = commitment_months(offer, m)
    return c is not None and (proc.secured_months is None or c <= proc.secured_months)


@dataclass
class Eval:
    stats: mx.Stats
    gates: list
    ok: bool

    @property
    def binding(self) -> str | None:
        f = mx.hard_failures(self.gates)
        if f:
            return f[0]["gateId"]
        return "expected-npv" if self.stats.mean_npv < 0 else None


class Evaluator:
    def __init__(self, pr: Profile, proc: Process, cand: Candidate):
        self.pr, self.proc, self.cand = pr, proc, cand
        self._paths: dict = {}

    def path(self, d: Draws, ov: Overrides):
        """Simulated futures are identical for every contract variant, so they are built once per draw set."""
        key = (id(d), ov.savings_factor, ov.renewal_probability, ov.availability_value)
        if key not in self._paths:
            self._paths[key] = (d, realise(self.proc, self.cand.a, d, self.pr.horizon, ov))
        return self._paths[key][1]

    def run(self, offer: dict, d: Draws, m: Mods = Mods(), ov: Overrides = Overrides()) -> Eval:
        p = self.path(d, ov)
        f = contract_flows(offer, 0, p, m)
        out = assemble(p, [(f, np.ones(p.n, bool))], f.avail_end)
        s = mx.stats(out, self.pr.monthly_rate)
        g = mx.gates(s, self.pr, self.proc, offer, self.cand.technical, commitment_months(offer, m), self.pr.currency)
        return Eval(s, g, mx.approvable(s, g))

    def run_switch(self, first: dict, second: dict, month: int, trigger: float, d: Draws, ov: Overrides = Overrides()):
        out, switched = run_switch(self.proc, self.cand.a, first, second, month, trigger, d, self.pr.horizon, ov=ov)
        s = mx.stats(out, self.pr.monthly_rate)
        g = mx.gates(s, self.pr, self.proc, None, self.cand.technical, commitment_months(first), self.pr.currency)
        return Eval(s, g, mx.approvable(s, g)), switched

    def scenario_cf(self, offer: dict, name: str, m: Mods = Mods()) -> np.ndarray:
        return run_offer(self.proc, self.cand.a, offer, scenario_draws(name), self.pr.horizon, m).cf[0]


def bisect(pred, lo: float, hi: float, want_max: bool, iters: int = 22, integer: bool = False, rel_tol: float = 1e-3) -> float | None:
    """Largest (want_max) or smallest x in [lo, hi] with pred(x) True, assuming pred is monotone."""
    a, b = (lo, hi)
    good_end, bad_end = (a, b) if want_max else (b, a)
    if not pred(good_end):
        return None
    if pred(bad_end):
        return bad_end
    for _ in range(iters):
        mid = (good_end + bad_end) / 2
        if integer:
            mid = int(np.floor(mid)) if want_max else int(np.ceil(mid))
            if mid in (good_end, bad_end):
                break
        if pred(mid):
            good_end = mid
        else:
            bad_end = mid
        if integer and abs(bad_end - good_end) <= 1:
            break
        if not integer and abs(bad_end - good_end) <= rel_tol * (hi - lo):
            break
    return good_end
