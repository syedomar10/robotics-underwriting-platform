"""Operating futures and contract cash flows, vectorised over simulated futures (rows) and months (columns).

Month 0 = contract signature. Operating months are 1..H. A future fixes every uncertain driver and the
two discrete events that drive commitment risk: whether orders continue after the secured period and
whether the deployment fails acceptance. Every option of a process is run through the SAME futures
(common random numbers), so differences between options come from their contracts, not from noise.
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace

import numpy as np

from .inputs import Assumptions, Est, Process

DRIVERS = ("volume", "operators", "labour_cost", "labour_growth", "demand_growth", "go_live", "ramp",
           "availability", "one_time", "monthly", "failure_p", "margin", "throughput")
EVENTS = ("renewal_event", "failure_event")

RATE_CATEGORIES = {"service_fee", "usage_fee"}
OWNERSHIP_CATEGORIES = {"equipment", "tooling"}
# Direction in which a driver hurts the business case (used for the named downside scenario).
ADVERSE = {"volume": "low", "operators": "low", "labour_cost": "low", "labour_growth": "low", "demand_growth": "low",
           "go_live": "high", "ramp": "high", "availability": "low", "one_time": "high", "monthly": "high",
           "failure_p": "mode", "margin": "low", "throughput": "low"}


@dataclass
class Draws:
    """Quantiles (arrays in [0,1]) or fixed picks ("low" | "mode" | "high") per driver; events likewise."""
    n: int
    q: dict

    def value(self, key: str, e: Est) -> np.ndarray:
        v = self.q[key]
        if isinstance(v, str):
            return np.full(self.n, getattr(e, v), dtype=float)
        return e.ppf(v)

    def pin(self, **picks) -> "Draws":
        return Draws(self.n, {**self.q, **picks})

    def subset(self, n: int) -> "Draws":
        if n >= self.n:
            return self
        return Draws(n, {k: (v if isinstance(v, str) else v[:n]) for k, v in self.q.items()})


def random_draws(n: int, seed: int) -> Draws:
    rng = np.random.default_rng(seed)
    return Draws(n, {k: rng.random(n) for k in DRIVERS + EVENTS})


def scenario_draws(name: str) -> Draws:
    if name == "base":
        return Draws(1, {**{k: "mode" for k in DRIVERS}, "renewal_event": "renew", "failure_event": "none"})
    if name == "downside":
        return Draws(1, {**{k: ADVERSE[k] for k in DRIVERS}, "renewal_event": "renew", "failure_event": "none"})
    if name == "stop_at_go_live":
        return Draws(1, {**{k: "mode" for k in DRIVERS}, "renewal_event": "renew", "failure_event": "fail"})
    if name == "early_order_loss":
        return Draws(1, {**{k: "mode" for k in DRIVERS}, "renewal_event": "lose", "failure_event": "none"})
    raise ValueError(name)


@dataclass
class Overrides:
    savings_factor: float = 1.0          # reliability stress (rho): share of estimated savings achieved
    renewal_probability: float | None = None
    availability_value: float | None = None


@dataclass
class Path:
    n: int
    H: int
    go_live: np.ndarray        # int months
    savings: np.ndarray        # [n, H+1] labour cash saving if the robot runs that month
    contribution: np.ndarray   # [n, H+1] margin on extra units actually sold
    units: np.ndarray          # [n, H+1] demand units
    op_hours: np.ndarray       # [n] robot operating hours per month
    need_end: np.ndarray       # [n] last month the process needs the robot (H = to horizon)
    failed: np.ndarray         # [n] bool, acceptance failed
    utilisation: np.ndarray    # [n]
    one_time: np.ndarray       # [n]
    monthly: np.ndarray        # [n]


def realise(proc: Process, a: Assumptions, d: Draws, H: int, ov: Overrides = Overrides()) -> Path:
    n = d.n
    t = np.arange(H + 1, dtype=float)[None, :]
    go_live = np.maximum(0, np.rint(d.value("go_live", a.go_live))).astype(int)
    ramp = np.maximum(0.0, d.value("ramp", a.ramp))
    avail = d.value("availability", a.availability) if ov.availability_value is None else np.full(n, ov.availability_value)
    avail_ratio = avail / a.availability.mode if a.availability.mode > 0 else np.ones(n)
    hours = d.value("volume", a.hours_saved) * avail_ratio * ov.savings_factor
    demand = d.value("volume", proc.demand)
    util = np.clip(d.value("volume", a.utilisation), 0, 1)
    paid_hours = d.value("operators", proc.operators) * proc.scheduled_hours_per_month
    dg = d.value("demand_growth", proc.demand_growth)
    lg = d.value("labour_growth", proc.labour_growth)
    years = np.maximum(t - 1, 0) / 12.0
    g_d = np.power(np.maximum(1 + dg[:, None], 0.0), years)
    g_l = np.power(np.maximum(1 + lg[:, None], 0.0), years)
    ramp_f = np.clip((t - go_live[:, None]) / (ramp[:, None] + 1.0), 0.0, 1.0)
    hours_t = np.minimum(hours[:, None] * g_d, paid_hours[:, None])
    savings = hours_t * ramp_f * d.value("labour_cost", proc.labour_cost)[:, None] * g_l
    savings[:, 0] = 0.0

    contribution = np.zeros_like(savings)
    if proc.margin is not None and proc.current_throughput is not None and a.achievable_throughput is not None:
        line_hours = proc.shifts_per_month * proc.productive_hours_per_shift
        cur = d.value("throughput", proc.current_throughput)
        ach = d.value("throughput", a.achievable_throughput)
        cap = cur * line_hours
        extra = np.minimum(np.maximum(0.0, demand[:, None] * g_d - cap[:, None]), np.maximum(0.0, ach - cur)[:, None] * line_hours)
        contribution = extra * ramp_f * avail_ratio[:, None] * d.value("margin", proc.margin)[:, None]
        contribution[:, 0] = 0.0

    need_end = np.full(n, H, dtype=int)
    S = proc.secured_months
    if S is not None and S < H:
        p = proc.renewal_probability if ov.renewal_probability is None else ov.renewal_probability
        ev = d.q["renewal_event"]
        renew = np.full(n, ev == "renew") if isinstance(ev, str) else ev < p
        need_end = np.where(renew, H, S)
    fe = d.q["failure_event"]
    if isinstance(fe, str):
        failed = np.full(n, fe == "fail")
    else:
        failed = fe < d.value("failure_p", a.failure)
    need_end = np.where(failed, np.minimum(go_live, need_end), need_end)

    return Path(n=n, H=H, go_live=go_live, savings=savings, contribution=contribution, units=demand[:, None] * g_d,
                op_hours=util * proc.scheduled_hours_per_month, need_end=need_end, failed=failed, utilisation=util,
                one_time=d.value("one_time", a.one_time), monthly=d.value("monthly", a.monthly))


# ───────────────────────── contracts ─────────────────────────

@dataclass(frozen=True)
class Mods:
    """Hypothetical changes to an offer, used for reverse underwriting and counteroffers."""
    fee_scale: float = 1.0            # monthly service_fee / usage_fee charges
    one_time_scale: float = 1.0       # non-equipment one-time charges (integration, installation, ...)
    equipment_scale: float = 1.0      # equipment and tooling
    min_commit: int | None = None
    exit_fee_abs: float | None = None  # replaces the offer's earlyTerminationFee
    exit_fee_frac: float = 0.0         # fraction of unpaid committed fixed fees, payable on early exit
    waive_one_time: bool = False       # stage-2 integration waived (switching strategies)

    def label(self) -> dict:
        return {k: v for k, v in self.__dict__.items() if v != Mods.__dataclass_fields__[k].default}


@dataclass
class Flows:
    payments: np.ndarray        # [n, H+1] positive = paid
    recoveries: np.ndarray      # [n, H+1] resale, refunds
    avail_end: np.ndarray       # [n] last month the robot is available to this customer
    max_monthly: np.ndarray     # [n] highest recurring monthly-equivalent payment
    exit_fee_paid: np.ndarray   # [n]


def _amount(c: dict, m: Mods) -> float:
    a = float(c["amount"]["amount"])
    cat = c["category"]
    if c["timing"] == "one_time":
        if cat in OWNERSHIP_CATEGORIES:
            return a * m.equipment_scale
        if cat in ("deposit", "decommissioning"):
            return a
        return 0.0 if m.waive_one_time else a * m.one_time_scale
    if cat in RATE_CATEGORIES:
        return a * m.fee_scale
    return a


def equipment_price(offer: dict, m: Mods = Mods()) -> float:
    return sum(_amount(c, m) for c in offer["charges"] if c["timing"] == "one_time" and c["category"] in OWNERSHIP_CATEGORIES)


def contract_flows(offer: dict, s: int, path: Path, m: Mods = Mods(), need_end: np.ndarray | None = None) -> Flows:
    n, H = path.n, path.H
    terms = offer["terms"]
    owned = offer["acquisitionModel"] == "purchase"
    T = terms.get("termMonths")
    M = terms.get("minCommitmentMonths", 0) if m.min_commit is None else m.min_commit
    N = terms.get("noticePeriodMonths") or 0
    renewable = bool(terms.get("renewable"))
    bo = terms.get("buyoutOption")
    etf = terms.get("earlyTerminationFee")
    F = m.exit_fee_abs if m.exit_fee_abs is not None else (float(etf["amount"]) if etf else None)
    G = H + 2 + (T or 0) + M + N
    tg = np.arange(G)
    L = np.minimum(path.need_end if need_end is None else need_end, H)

    if owned or T is None or renewable or bo is not None:
        avail_end = np.full(n, H)
    else:
        avail_end = np.full(n, min(s + T, H))
    use_end = np.minimum(L, avail_end)                     # last month the robot is used
    in_use_at_H = use_end >= H
    bought = np.zeros(n, bool)
    if not owned and bo is not None and T is not None and s + T <= H:
        bought = L > s + T

    # Fixed recurring schedule if the contract were held every month (1-D over the extended grid).
    def window(c: dict) -> np.ndarray:
        st = s + int(c.get("startMonth", 0))
        en_raw = c.get("endMonth")
        if en_raw is not None and not (renewable and T is not None and en_raw >= T):
            en = s + int(en_raw)
        elif T is not None and not renewable and not owned and not (bo is not None and c["category"] not in RATE_CATEGORIES):
            en = s + T
        else:
            en = G - 1
        w = (tg >= max(st, s + (0 if c["timing"] != "monthly" else 0))) & (tg <= en)
        return w, st

    def escal(c: dict, st: int) -> np.ndarray:
        e = c.get("annualEscalation") or 0.0
        return np.power(1 + e, np.floor(np.maximum(tg - st, 0) / 12.0))

    fixed_rate = np.zeros(G)       # service_fee-type fixed charges (stop on buyout)
    fixed_other = np.zeros(G)      # maintenance etc. (continue after buyout while owned)
    equiv_rate = np.zeros(G)
    equiv_other = np.zeros(G)
    usage = []
    for c in offer["charges"]:
        if c["timing"] in ("one_time", "end_of_term"):
            continue
        w, st = window(c)
        amt = _amount(c, m) * escal(c, st)
        is_rate = c["category"] in RATE_CATEGORIES
        if c["timing"] == "monthly":
            v = np.where(w, amt, 0.0)
            (fixed_rate if is_rate else fixed_other)[:] += v
            (equiv_rate if is_rate else equiv_other)[:] += v
        elif c["timing"] == "annual":
            due = w & (((tg - st) % 12) == 0)
            (fixed_rate if is_rate else fixed_other)[:] += np.where(due, amt, 0.0)
            (equiv_rate if is_rate else equiv_other)[:] += np.where(w, amt / 12.0, 0.0)
        else:
            usage.append((c, w, amt, is_rate))

    # How long the customer keeps paying after the need ends.
    if owned:
        hold = np.where(in_use_at_H, H, use_end)
        fee_paid = np.zeros(n)
        use_fee = np.zeros(n, bool)
    else:
        free_exit = s + M
        hold_nofee = np.maximum(use_end + N, free_exit)
        if T is not None and not renewable:
            hold_nofee = np.minimum(hold_nofee, s + T)
        hold_nofee = np.where(in_use_at_H, H, hold_nofee)
        fixed_all = fixed_rate + fixed_other
        cum = np.concatenate([[0.0], np.cumsum(fixed_all)])
        seg = lambda a, b: cum[np.clip(b, 0, G - 1) + 1] - cum[np.clip(a, 0, G - 1) + 1]  # sum over months a+1..b
        early = (~in_use_at_H) & (use_end < free_exit)
        fee_avail = F is not None or m.exit_fee_frac > 0
        fee = (F or 0.0) + m.exit_fee_frac * np.maximum(seg(use_end, free_exit), 0.0)
        use_fee = early & fee_avail & (fee < seg(use_end, hold_nofee))
        hold = np.where(use_fee, use_end, hold_nofee)
        fee_paid = np.where(use_fee, fee, 0.0)

    held = (tg[None, :] <= hold[:, None]) & (tg[None, :] >= s)
    after_buyout = bought[:, None] & (tg[None, :] > s + (T or 0))
    pay = held * fixed_other[None, :] + (held & ~after_buyout) * fixed_rate[None, :]
    eq = held * equiv_other[None, :] + (held & ~after_buyout) * equiv_rate[None, :]

    if usage:
        tH = np.arange(G)
        units = np.zeros((n, G))
        hours = np.zeros((n, G))
        units[:, : H + 1] = path.units
        hours[:, : H + 1] = path.op_hours[:, None]
        active = (tH[None, :] > np.maximum(path.go_live, s)[:, None]) & (tH[None, :] <= use_end[:, None])
        for c, w, amt, is_rate in usage:
            qty = units if c["timing"] == "per_unit" else hours
            billable = np.maximum(qty - float(c.get("includedQuantityPerMonth") or 0.0), 0.0)
            mask = active & w[None, :] & held & ~(after_buyout if is_rate else False)
            v = billable * amt[None, :] * mask
            pay += v
            eq += v

    rec = np.zeros((n, G))
    rows = np.arange(n)
    release = np.where(in_use_at_H, G - 1, np.where(owned, use_end, hold))  # month the robot leaves
    leaves = ~in_use_at_H
    for c in offer["charges"]:
        amt = _amount(c, m)
        st = s + int(c.get("startMonth", 0))
        if c["timing"] == "one_time" and c["category"] not in ("deposit", "decommissioning"):
            pay[:, min(st, G - 1)] += amt
        elif c["category"] == "deposit":
            pay[:, min(st, G - 1)] += amt
            if c.get("refundable"):
                rec[rows, np.minimum(np.where(leaves, release, H), G - 1)] += amt
        elif c["category"] == "decommissioning" or c["timing"] == "end_of_term":
            due = leaves & ~bought
            pay[rows[due], np.minimum(release[due], G - 1)] += amt
    pay[rows, np.minimum(np.where(use_fee, use_end, 0), G - 1)] += fee_paid

    # Buyout and ownership: resale on exit, terminal value at the horizon.
    rv = terms.get("residualValue")
    if not owned and bo is not None and bought.any():
        paid_rate = (held & ~after_buyout)[:, : s + (T or 0) + 1] * fixed_rate[None, : s + (T or 0) + 1]
        credit = float(bo.get("feeCreditFraction") or 0.0) * paid_rate.sum(axis=1)
        price = np.maximum(float(bo["price"]["amount"]) - credit, 0.0)
        pay[bought, s + T] += price[bought]
    if owned or bought.any():
        P = equipment_price(offer, m) if owned else float(bo["price"]["amount"]) if bo else 0.0
        if rv:
            A, V = int(rv["afterMonths"]), float(rv["value"]["amount"])
            age = np.where(in_use_at_H, H - s, use_end - s).astype(float)
            resale = np.maximum(P - (P - V) * age / A, 0.0) if P > V else np.full(n, V) * np.maximum(1 - np.maximum(age - A, 0) / A, 0)
        else:
            resale = np.zeros(n)
        holder = np.full(n, True) if owned else bought
        when = np.where(in_use_at_H, H, use_end)
        rec[rows[holder], np.minimum(when[holder], G - 1)] += resale[holder]

    pay[:, H] += pay[:, H + 1:].sum(axis=1)
    rec[:, H] += rec[:, H + 1:].sum(axis=1)
    eq_h = eq[:, 1: H + 1]
    return Flows(payments=pay[:, : H + 1], recoveries=rec[:, : H + 1], avail_end=avail_end,
                 max_monthly=(eq_h.max(axis=1) if eq_h.size else np.zeros(n)), exit_fee_paid=fee_paid)


@dataclass
class Outcome:
    """Incremental cash flows of one option versus continuing manually."""
    cf: np.ndarray              # [n, H+1]
    benefit: np.ndarray         # [n, H+1] savings + contribution actually realised
    outflow: np.ndarray         # [n, H+1] payments + customer costs - recoveries
    max_monthly: np.ndarray     # [n] including customer running cost
    upfront: np.ndarray         # [n] cash out before go-live (incl. month of go-live)
    exit_fee_paid: np.ndarray
    flows: list = field(default_factory=list)


def assemble(path: Path, parts: list[tuple[Flows, np.ndarray]], avail_end: np.ndarray) -> Outcome:
    """parts: (flows, row mask). Savings accrue while the process needs the robot and one is available."""
    H = path.H
    t = np.arange(H + 1)[None, :]
    op_end = np.minimum(path.need_end, avail_end)
    running = (t > path.go_live[:, None]) & (t <= op_end[:, None])
    benefit = (path.savings + path.contribution) * running
    pay = np.zeros_like(benefit)
    rec = np.zeros_like(benefit)
    maxm = np.zeros(path.n)
    fee = np.zeros(path.n)
    for f, rows in parts:
        pay += f.payments * rows[:, None]
        rec += f.recoveries * rows[:, None]
        maxm = np.maximum(maxm, f.max_monthly * rows)
        fee += f.exit_fee_paid * rows
    cust = path.monthly[:, None] * running
    cust[:, 0] += path.one_time
    outflow = pay + cust - rec
    cf = benefit - outflow
    pre = t <= path.go_live[:, None]
    upfront = ((pay + cust) * pre).sum(axis=1)
    return Outcome(cf=cf, benefit=benefit, outflow=outflow, max_monthly=maxm + path.monthly, upfront=upfront,
                   exit_fee_paid=fee)


def run_offer(proc: Process, a: Assumptions, offer: dict, d: Draws, H: int, m: Mods = Mods(), ov: Overrides = Overrides()) -> Outcome:
    path = realise(proc, a, d, H, ov)
    f = contract_flows(offer, 0, path, m)
    return assemble(path, [(f, np.ones(path.n, bool))], f.avail_end)


def run_switch(proc: Process, a: Assumptions, first: dict, second: dict, month: int, util_trigger: float,
               d: Draws, H: int, m2: Mods = Mods(), ov: Overrides = Overrides()) -> tuple[Outcome, np.ndarray]:
    """Start with `first`; at `month` switch to `second` only on information known at that month."""
    path = realise(proc, a, d, H, ov)
    S = proc.secured_months
    renewal_known = S is None or month >= S
    switch = (path.need_end > month) & (~path.failed) & (path.go_live < month) & (path.utilisation >= util_trigger)
    if not renewal_known:
        switch &= False
    f1 = contract_flows(first, 0, path, Mods(), need_end=np.where(switch, month, path.need_end))
    f2 = contract_flows(second, month, path, m2)
    avail = np.where(switch, f2.avail_end, f1.avail_end)
    out = assemble(path, [(f1, np.ones(path.n, bool)), (f2, switch)], avail)
    return out, switch
