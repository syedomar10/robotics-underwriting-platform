"""Builders for contract-valid test requests (all data fictitious)."""
import copy
import json
from pathlib import Path

FIXTURES = Path(__file__).parent / "fixtures"


def demo() -> dict:
    return json.loads((FIXTURES / "demo-contract-packer.json").read_text())


def exact(v, unit="u", source="customer_provided"):
    return {"low": v, "mode": v, "high": v, "unit": unit, "source": source, "confidence": "high"}


def money(a):
    return {"amount": a, "currency": "EUR"}


def monthly(amount, start=1, end=None, category="service_fee"):
    c = {"category": category, "label": category, "timing": "monthly", "amount": money(amount), "startMonth": start}
    if end is not None:
        c["endMonth"] = end
    return c


def offer(oid, model, charges, terms, included=()):
    return {"id": oid, "solutionId": "sol-demo-pal-cell", "supplierId": "sup-demo-a", "acquisitionModel": model, "priceStatus": "quoted",
            "currency": "EUR", "charges": charges, "terms": terms, "includedServices": list(included), "exclusions": [], "region": ["DE"],
            "isDemoData": True}


def brief_case(lease_fee=2500.0, rent_fee=3500.0, hours_saved=150.0, secured=9, horizon=36, renewal=0.5, offers=None) -> dict:
    """Brief section 9: 4,500/month saving, lease 2,500 x 36 committed, rent 3,500 per active month."""
    r = demo()
    r["requestId"] = "req-test-brief"
    r["financialProfile"] = {"currency": "EUR", "investmentHorizonMonths": horizon, "annualDiscountRate": 0.0, "riskTolerance": "medium",
                             "availableCapital": 1_000_000, "currentCash": 2_000_000, "minCashReserve": 0, "maxDownsideLoss": 1_000_000}
    p = r["processes"][0]
    for k in ("annualDemandGrowth", "annualLabourCostGrowth"):
        p.pop(k, None)
    p.update({"shiftsPerDay": 1, "hoursPerShift": 8, "operatingDaysPerYear": 250, "operatorsPerShift": exact(2, "FTE"),
              "loadedLabourCostPerHour": exact(30.0, "EUR/h"), "monthlyDemandUnits": exact(10000, "cases/month"),
              "demandSecuredMonths": secured, "orderRenewalProbability": renewal})
    c = r["candidates"][0]
    c["assumptions"] = {"labourHoursSavedPerMonth": exact(hours_saved, "h/month"), "utilisation": exact(0.7, "fraction"),
                        "rampUpMonths": exact(0, "months"), "monthsToGoLive": exact(0, "months")}
    c["technicalAssessment"] = {"verdict": "feasible", "confidence": "high", "conditions": [], "risks": []}
    c["offers"] = offers if offers is not None else [
        offer("off-lease", "lease", [monthly(lease_fee, 1, 36)], {"termMonths": 36, "minCommitmentMonths": 36}),
        offer("off-rent", "rental", [monthly(rent_fee, 1)], {"minCommitmentMonths": 1}),
    ]
    r["options"] = {"monteCarloRuns": 2000, "seed": 1, "includeSwitchingStrategies": False, "includeReverseDcf": False}
    return r


def scenario(result: dict, offer_id: str) -> dict:
    sc = result["decisionSupport"]["processes"][0]["scenarios"]
    return next(s for s in sc if s["ref"].endswith(offer_id))


def evaluation(result: dict, offer_id: str) -> dict:
    return next(e for e in result["evaluations"] if e["offerId"] == offer_id)


def clone(r: dict) -> dict:
    return copy.deepcopy(r)
