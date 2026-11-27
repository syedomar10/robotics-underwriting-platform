"""Turns an UnderwritingRequest into explicit, labelled model inputs.

Every default the engine applies is logged in `Log.assumptions` and every weak or missing input
that could matter is logged in `Log.data_requests`. Missing is never silently treated as zero.

Optional request fields read here that are NOT yet in the v1.0 contract (proposed for a
`shared/` v1.1 PR). They are used when present and replaced by reported defaults otherwise:
  financialProfile.maxDownsideLoss        positive money, worst-5 % average loss the owner accepts
  financialProfile.maxCommitmentMonths    longest contractual commitment the owner accepts (hard)
  financialProfile.objective              "expected_value" | "liquidity" | "downside" | "flexibility"
  processes[].orderRenewalProbability     probability orders continue after demandSecuredMonths
  processes[].productiveLineHoursPerShift line hours actually producing, per shift
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

DEFAULT_DISCOUNT_RATE = 0.08
DEFAULT_RENEWAL_PROBABILITY = 0.5
DOWNSIDE_SHARE_BY_TOLERANCE = {"low": 0.10, "medium": 0.20, "high": 0.35}
NEGATIVE_NPV_TOLERANCE = {"low": 0.10, "medium": 0.20, "high": 0.35}
OBJECTIVES = ("expected_value", "liquidity", "downside", "flexibility")


@dataclass(frozen=True)
class Est:
    """Three-point estimate. low/high are treated as the absolute range of a triangular distribution."""
    low: float
    mode: float
    high: float
    source: str = "default_assumption"
    confidence: str = "low"

    @staticmethod
    def exact(v: float, source: str = "customer_provided") -> "Est":
        return Est(v, v, v, source, "high")

    def ppf(self, q: np.ndarray) -> np.ndarray:
        lo, mo, hi = self.low, self.mode, self.high
        if hi - lo <= 1e-12:
            return np.full_like(q, mo, dtype=float)
        c = (mo - lo) / (hi - lo)
        left = lo + np.sqrt(np.clip(q, 0, 1) * (hi - lo) * (mo - lo))
        right = hi - np.sqrt(np.clip(1 - q, 0, 1) * (hi - lo) * (hi - mo))
        return np.where(q < c, left, right)

    @property
    def uncertain(self) -> bool:
        return self.high - self.low > 1e-12


def est(node: dict | None) -> Est | None:
    if node is None:
        return None
    return Est(float(node["low"]), float(node["mode"]), float(node["high"]), node.get("source", "default_assumption"), node.get("confidence", "low"))


@dataclass
class Log:
    assumptions: list[dict] = field(default_factory=list)
    data_requests: list[dict] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def assume(self, name: str, value: object, reason: str) -> None:
        if not any(a["name"] == name for a in self.assumptions):
            self.assumptions.append({"name": name, "value": str(value), "reason": reason})

    def need(self, path: str, reason: str, impact: str) -> None:
        for r in self.data_requests:
            if r["field"] == path:
                if ["minor", "material", "blocking"].index(impact) > ["minor", "material", "blocking"].index(r["impact"]):
                    r["impact"], r["reason"] = impact, reason
                return
        self.data_requests.append({"field": path, "reason": reason, "impact": impact})

    def warn(self, text: str) -> None:
        if text not in self.warnings:
            self.warnings.append(text)


@dataclass
class Profile:
    currency: str
    horizon: int
    annual_rate: float
    monthly_rate: float
    risk_tolerance: str
    objective: str
    max_upfront: float | None
    available_capital: float | None
    current_cash: float | None
    min_cash_reserve: float | None
    monthly_budget: float | None
    max_payback: int | None
    max_downside_loss: float | None
    max_downside_is_default: bool
    max_commitment_months: int | None

    @property
    def exposure_limit(self) -> float | None:
        """Largest cumulative outflow the programme may reach without breaching capital or reserve."""
        limits = []
        if self.available_capital is not None:
            limits.append(self.available_capital)
        if self.current_cash is not None and self.min_cash_reserve is not None:
            limits.append(max(0.0, self.current_cash - self.min_cash_reserve))
        return min(limits) if limits else None


@dataclass
class Process:
    process_id: str
    name: str
    unit_name: str
    shifts_per_day: float
    hours_per_shift: float
    days_per_year: int
    productive_hours_per_shift: float
    productive_hours_is_default: bool
    demand: Est
    demand_growth: Est
    operators: Est
    labour_cost: Est
    labour_growth: Est
    secured_months: int | None
    renewal_probability: float
    renewal_is_default: bool
    current_throughput: Est | None
    scrap: Est | None
    margin: Est | None

    @property
    def scheduled_hours_per_month(self) -> float:
        return self.shifts_per_day * self.hours_per_shift * self.days_per_year / 12.0

    @property
    def shifts_per_month(self) -> float:
        return self.shifts_per_day * self.days_per_year / 12.0


@dataclass
class Assumptions:
    hours_saved: Est
    utilisation: Est
    ramp: Est
    go_live: Est
    availability: Est
    availability_given: bool
    one_time: Est
    monthly: Est
    failure: Est
    achievable_throughput: Est | None
    scrap_after: Est | None


@dataclass
class Candidate:
    candidate_id: str
    process_id: str
    solution: dict
    offers: list[dict]
    a: Assumptions
    technical: dict


def _opt_num(d: dict, key: str) -> float | None:
    v = d.get(key)
    return None if v is None else float(v)


def parse(request: dict, log: Log) -> tuple[Profile, dict[str, Process], list[Candidate]]:
    fp = request["financialProfile"]
    horizon = int(fp["investmentHorizonMonths"])
    rate = fp.get("annualDiscountRate")
    if rate is None:
        rate = DEFAULT_DISCOUNT_RATE
        log.assume("annualDiscountRate", rate, "Not provided. 8 % is a placeholder cost of capital for an SME; it prices time and financing only, not project risk (risk is handled by simulation and gates). Replace with your own rate.")
        log.need("financialProfile.annualDiscountRate", "The engine used a placeholder 8 % discount rate.", "minor")
    tol = fp["riskTolerance"]
    objective = fp.get("objective", "expected_value")
    if objective not in OBJECTIVES:
        objective = "expected_value"
    if "objective" not in fp:
        log.assume("objective", objective, "Not provided. Options that pass every hard limit are ranked by expected NPV.")

    profile = Profile(
        currency=fp["currency"], horizon=horizon, annual_rate=float(rate),
        monthly_rate=(1 + float(rate)) ** (1 / 12) - 1, risk_tolerance=tol, objective=objective,
        max_upfront=_opt_num(fp, "maxUpfrontSpend"), available_capital=_opt_num(fp, "availableCapital"),
        current_cash=_opt_num(fp, "currentCash"), min_cash_reserve=_opt_num(fp, "minCashReserve"),
        monthly_budget=_opt_num(fp, "monthlyOperatingBudget"),
        max_payback=fp.get("maxPaybackMonths"), max_downside_loss=_opt_num(fp, "maxDownsideLoss"),
        max_downside_is_default=False, max_commitment_months=fp.get("maxCommitmentMonths"),
    )
    if profile.max_downside_loss is None:
        base = profile.exposure_limit
        if base is not None:
            share = DOWNSIDE_SHARE_BY_TOLERANCE[tol]
            profile.max_downside_loss = round(share * base, 2)
            profile.max_downside_is_default = True
            log.assume("maxDownsideLoss", f"{profile.max_downside_loss:.0f} {profile.currency}",
                       f"Not provided. Set to {share:.0%} of the deployable capital headroom for '{tol}' risk tolerance. This limit decides which options are permissible: confirm it.")
            log.need("financialProfile.maxDownsideLoss", "The largest loss you would accept in a bad case decides which contracts are permissible; the engine used a default.", "material")
        else:
            log.need("financialProfile.availableCapital", "Without capital, cash or a loss limit the downside gate cannot be evaluated.", "material")
    if profile.exposure_limit is None:
        log.need("financialProfile.currentCash", "Needed with minCashReserve to test liquidity.", "material")

    processes: dict[str, Process] = {}
    for p in request["processes"]:
        pid = p["processId"]
        hours = float(p["hoursPerShift"])
        prod = p.get("productiveLineHoursPerShift")
        dg = est(p.get("annualDemandGrowth")) or Est.exact(0.0, "default_assumption")
        if "annualDemandGrowth" not in p:
            log.assume(f"{pid}.annualDemandGrowth", 0, "Not provided: demand assumed flat.")
        lg = est(p.get("annualLabourCostGrowth")) or Est.exact(0.0, "default_assumption")
        if "annualLabourCostGrowth" not in p:
            log.assume(f"{pid}.annualLabourCostGrowth", 0, "Not provided: labour cost held flat (conservative for automation).")
        secured = p.get("demandSecuredMonths")
        if secured is None:
            log.need(f"processes.{pid}.demandSecuredMonths", "How long orders are contractually secured decides how much commitment is safe.", "material")
        if secured is not None and secured < horizon:
            log.assume(f"{pid}.orderRenewalModel", "one renewal event", "Orders either end at the secured month or continue to the horizon; repeated renewal cycles are not modelled, which flatters long commitments made after a renewal.")
        renewal = p.get("orderRenewalProbability")
        renewal_default = renewal is None
        if renewal_default:
            renewal = DEFAULT_RENEWAL_PROBABILITY
            if secured is not None and secured < horizon:
                log.assume(f"{pid}.orderRenewalProbability", renewal, "Not provided. 50 % is deliberately uninformative; see the break-even renewal probability in decisionSupport, which does not depend on this guess.")
                log.need(f"processes.{pid}.orderRenewalProbability", "Your own estimate that orders continue after the secured period; the engine reports the threshold at which the answer flips.", "material")
        processes[pid] = Process(
            process_id=pid, name=p["name"], unit_name=p["unitName"],
            shifts_per_day=float(p["shiftsPerDay"]), hours_per_shift=hours, days_per_year=int(p["operatingDaysPerYear"]),
            productive_hours_per_shift=float(prod) if prod is not None else hours, productive_hours_is_default=prod is None,
            demand=est(p["monthlyDemandUnits"]), demand_growth=dg, operators=est(p["operatorsPerShift"]),
            labour_cost=est(p["loadedLabourCostPerHour"]), labour_growth=lg, secured_months=secured,
            renewal_probability=float(renewal), renewal_is_default=renewal_default,
            current_throughput=est(p.get("currentThroughputPerHour")), scrap=est(p.get("scrapRate")),
            margin=est(p.get("contributionMarginPerUnit")),
        )
        if prod is None:
            log.assume(f"{pid}.productiveLineHoursPerShift", hours, "Not provided: all paid shift hours treated as productive line hours, which understates cost per productive hour.")
        log.assume(f"{pid}.staffingChange", "cash-releasing", "The contract has no field for what happens to each saved hour. Saved hours are treated as cash savings (removed overtime, agency or future hires). If staff are redeployed at unchanged pay, the saving is capacity, not cash.")
        log.need(f"processes.{pid}.staffingChange", "Whether saved hours remove cash cost or only release capacity changes the economics directly.", "material")

    candidates: list[Candidate] = []
    for c in request["candidates"]:
        a = c["assumptions"]
        cid = c["candidateId"]
        avail = est(a.get("technicalAvailability"))
        one = est(a.get("customerOneTimeCost"))
        mon = est(a.get("customerMonthlyCost"))
        fail = est(a.get("deploymentFailureProbability"))
        if one is None:
            log.need(f"candidates.{cid}.assumptions.customerOneTimeCost", "Customer-side one-time cost not in the offer (site works, safety, downtime) not provided; treated as zero.", "minor")
        if mon is None:
            log.need(f"candidates.{cid}.assumptions.customerMonthlyCost", "Customer-side running cost not provided; treated as zero.", "minor")
        if fail is None:
            log.assume(f"{cid}.deploymentFailureProbability", 0, "Not provided: acceptance failure not modelled.")
        candidates.append(Candidate(
            candidate_id=cid, process_id=c["processId"], solution=c["solution"], offers=c["offers"],
            a=Assumptions(
                hours_saved=est(a["labourHoursSavedPerMonth"]), utilisation=est(a["utilisation"]),
                ramp=est(a["rampUpMonths"]), go_live=est(a["monthsToGoLive"]),
                availability=avail or Est.exact(1.0, "default_assumption"), availability_given=avail is not None,
                one_time=one or Est.exact(0.0, "default_assumption"), monthly=mon or Est.exact(0.0, "default_assumption"),
                failure=fail or Est.exact(0.0, "default_assumption"),
                achievable_throughput=est(a.get("achievableThroughputPerHour")), scrap_after=est(a.get("scrapRateAfter")),
            ),
            technical=c["technicalAssessment"],
        ))
    log.assume("estimateInterpretation", "triangular(low, mode, high)", "low/high are read as the absolute range. If Team 2 means p10/p90, tails are understated.")
    log.assume("taxTreatment", "pre-tax cash", "Results are pre-tax incremental cash flows; no depreciation tax shield is modelled.")
    return profile, processes, candidates
