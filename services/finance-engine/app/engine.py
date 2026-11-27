"""
TEAM 3: replace this stub with the real engine. Keep the signature:

    underwrite(request: dict) -> dict      # UnderwritingRequest -> UnderwritingResult

The stub calculates NOTHING. It copies placeholder templates and sets engine.mode = "stub",
which makes the UI label every figure as illustrative. Set mode = "live" only for real results.
"""
import copy
import json
from datetime import datetime, timezone

from .contracts import CONTRACTS_DIR, SCHEMA_VERSION

ENGINE_NAME = "stub"
ENGINE_VERSION = "0.0.0"


def underwrite(request: dict) -> dict:
    templates = json.loads((CONTRACTS_DIR / "fixtures" / "stub-evaluation-templates.json").read_text())
    profile = request["financialProfile"]
    evaluations = []
    strategies = []

    for candidate in request["candidates"]:
        priced = [o for o in candidate["offers"] if o["priceStatus"] != "on_request" and o["charges"]]
        for offer in candidate["offers"]:
            base = {
                "evaluationId": f"eval-{candidate['candidateId']}-{offer['id']}",
                "candidateId": candidate["candidateId"],
                "offerId": offer["id"],
                "acquisitionModel": offer["acquisitionModel"],
            }
            if offer not in priced:
                evaluations.append({**base, "status": "insufficient_data", "verdict": "insufficient_data", "riskGates": [],
                                    "monthlyCumulativeCashFlow": [], "reverseDcf": [], "sensitivities": [],
                                    "explanation": "STUB: offer has no prices."})
                continue
            evaluations.append({**base, **copy.deepcopy(templates[offer["acquisitionModel"]]), "status": "evaluated",
                                "explanation": "STUB: placeholder numbers, not derived from your data."})

        flexible = next((o for o in priced if o["acquisitionModel"] in ("raas", "rental")), None)
        owned = next((o for o in priced if o["acquisitionModel"] == "purchase"), None)
        if request["options"]["includeSwitchingStrategies"] and flexible and owned:
            strategies.append({
                "strategyId": f"strat-{candidate['candidateId']}",
                "candidateId": candidate["candidateId"],
                "name": "Pilot flexibly, then buy",
                "stages": [
                    {"order": 1, "label": "Pilot", "offerId": flexible["id"], "acquisitionModel": flexible["acquisitionModel"],
                     "startMonth": 0, "durationMonths": 12, "capitalCommitted": 31000,
                     "advanceConditions": [{"metric": "utilisation", "operator": ">=", "value": 0.6, "unit": "fraction", "description": "STUB threshold"}],
                     "exitConditions": [{"metric": "utilisation", "operator": "<", "value": 0.4, "unit": "fraction", "description": "STUB threshold"}],
                     "reunderwriteAtMonth": 9},
                    {"order": 2, "label": "Scale", "offerId": owned["id"], "acquisitionModel": owned["acquisitionModel"],
                     "startMonth": 12, "durationMonths": None, "capitalCommitted": 103000,
                     "advanceConditions": [], "exitConditions": [], "reunderwriteAtMonth": None},
                ],
                "explanation": "STUB: illustrative strategy, not optimised.",
            })

    evaluated = [e for e in evaluations if e["status"] == "evaluated"]
    ranked = sorted(evaluated, key=lambda e: e["risk"]["probabilityOfRegret"])
    status = "insufficient_data" if not evaluated else "partial" if len(evaluated) < len(evaluations) else "completed"

    return {
        "schemaVersion": SCHEMA_VERSION,
        "resultId": f"res-{request['requestId']}"[:128],
        "requestId": request["requestId"],
        "projectId": request["projectId"],
        "createdAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "status": status,
        "engine": {"name": ENGINE_NAME, "version": ENGINE_VERSION, "mode": "stub", "monteCarloRuns": 0, "seed": None},
        "currency": profile["currency"],
        "horizonMonths": profile["investmentHorizonMonths"],
        "annualDiscountRateUsed": profile.get("annualDiscountRate", 0.1),
        "evaluations": evaluations,
        "strategies": strategies,
        "ranking": [{"rank": i + 1, "refType": "evaluation", "refId": e["evaluationId"], "rationale": "STUB ordering"} for i, e in enumerate(ranked)],
        "overallVerdict": "insufficient_data" if not evaluated else "pilot" if strategies else "defer",
        "assumptionsApplied": [],
        "dataRequests": [] if evaluated else [{"field": "candidates.offers.charges", "reason": "No priced offer available", "impact": "blocking"}],
        "warnings": ["STUB ENGINE: all financial figures are placeholders."],
    }
