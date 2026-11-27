"""Engine tests: independently calculated examples, zero-volatility, infeasible contracts, no look-ahead."""
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.contracts import schema_errors
from app.engine import underwrite
from app.main import app
from app.model.evaluate import Evaluator, bisect
from app.model.inputs import Log, parse
from app.model.simulate import Mods, random_draws, run_offer, run_switch, scenario_draws
from app.model.unit_economics import manual
from helpers import brief_case, clone, demo, evaluation, exact, monthly, offer, scenario

client = TestClient(app)


def post(req: dict) -> dict:
    assert schema_errors("UnderwritingRequest", req) == []
    r = client.post("/v1/underwrite", json=req)
    assert r.status_code == 200, r.text
    body = r.json()
    assert schema_errors("UnderwritingResult", body) == []
    return body


def _model(req):
    pr, procs, cands = parse(req, Log())
    return pr, list(procs.values())[0], cands[0]


# ───────────── Brief section 9: acceptance test through the normal entry point ─────────────

def test_brief_lease_vs_rent_orders_end_at_month_nine():
    res = post(brief_case())
    assert res["engine"]["mode"] == "live"
    assert scenario(res, "off-lease")["npvEarlyOrderLoss"] == pytest.approx(40500 - 90000)
    assert scenario(res, "off-rent")["npvEarlyOrderLoss"] == pytest.approx(40500 - 31500)


def test_brief_lease_vs_rent_orders_continue_to_36():
    res = post(brief_case())
    assert scenario(res, "off-lease")["npvBase"] == pytest.approx(72000)
    assert scenario(res, "off-rent")["npvBase"] == pytest.approx(36000)


def test_brief_crossover_month_26():
    pr, proc, cand = _model(brief_case())
    lease, rent = cand.offers
    first = None
    for n in range(1, 37):
        proc.secured_months = n
        d = scenario_draws("early_order_loss") if n < 36 else scenario_draws("base")
        L = run_offer(proc, cand.a, lease, d, 36).cf.sum()
        R = run_offer(proc, cand.a, rent, d, 36).cf.sum()
        if L >= R and first is None:
            first = n
    assert 90000 / 3500 == pytest.approx(25.714, abs=1e-3)
    assert first == 26


def test_brief_max_exit_fee_to_match_rental_is_9000():
    pr, proc, cand = _model(brief_case())
    lease, rent = cand.offers
    d = scenario_draws("early_order_loss")
    rental = run_offer(proc, cand.a, rent, d, 36).cf.sum()
    fee = bisect(lambda f: run_offer(proc, cand.a, lease, d, 36, Mods(exit_fee_abs=f)).cf.sum() >= rental - 1e-9, 0.0, 90000.0, True, iters=80, rel_tol=1e-12)
    assert fee == pytest.approx(31500 - 9 * 2500, abs=0.01)  # 31,500 rental cost - 22,500 lease payments already due


@pytest.mark.parametrize("edit,offer_id,expected", [
    (dict(lease_fee=2000.0), "off-lease", 40500 - 72000),
    (dict(rent_fee=3000.0), "off-rent", 40500 - 27000),
    (dict(hours_saved=100.0), "off-rent", 27000 - 31500),
    (dict(secured=12), "off-rent", 12 * 1000),
])
def test_brief_edits_recalculate(edit, offer_id, expected):
    res = post(brief_case(**edit))
    assert scenario(res, offer_id)["npvEarlyOrderLoss"] == pytest.approx(expected)


def test_winner_not_hard_coded():
    sure = post(brief_case(renewal=1.0))
    unsure = post(brief_case(renewal=0.0))
    assert evaluation(sure, "off-lease")["metrics"]["npv"]["mean"] > evaluation(sure, "off-rent")["metrics"]["npv"]["mean"]
    assert evaluation(unsure, "off-rent")["metrics"]["npv"]["mean"] > evaluation(unsure, "off-lease")["metrics"]["npv"]["mean"]


def test_renewal_crossover_threshold_matches_hand_calculation():
    res = post(brief_case())
    x = res["decisionSupport"]["processes"][0]["thresholds"]["crossovers"][0]
    # lease: 121,500p - 49,500; rent: 27,000p + 9,000  ->  p = 58,500 / 94,500
    assert x["renewalProbability"] == pytest.approx(58500 / 94500, abs=1e-4)


# ───────────── Shift-level economics ─────────────

def test_sanity_shift_unit_economics():
    u = manual(2, 8, 25.0, 7, 700)
    assert u["labourCostPerShift"] == 400
    assert u["costPerProductiveLineHour"] == pytest.approx(57.1429, abs=1e-4)
    assert u["costPerGoodUnit"] == pytest.approx(0.5714, abs=1e-4)


def test_zero_volume_unit_cost_undefined_but_obligations_remain():
    u = manual(2, 8, 25.0, 7, 0)
    assert u["costPerGoodUnit"] is None
    req = brief_case(hours_saved=0.0)
    res = post(req)
    e = evaluation(res, "off-lease")
    assert e["metrics"]["npv"]["mean"] == pytest.approx(-90000)
    assert e["metrics"]["paybackMonths"]["p50"] is None


# ───────────── Simulation properties ─────────────

def test_zero_volatility_simulation_equals_deterministic_case():
    res = post(brief_case(renewal=1.0))
    for oid, v in (("off-lease", 72000), ("off-rent", 36000)):
        npv = evaluation(res, oid)["metrics"]["npv"]
        assert npv["p5"] == npv["p50"] == npv["p95"] == pytest.approx(v)


def test_seed_reproducible_and_seed_sensitive():
    a, b = demo(), demo()
    a["options"]["monteCarloRuns"] = b["options"]["monteCarloRuns"] = 1000
    r1, r2 = underwrite(a), underwrite(clone(a))
    for k in ("createdAt",):
        r1.pop(k), r2.pop(k)
    assert r1 == r2
    b["options"]["seed"] = 99
    assert underwrite(b)["evaluations"][0]["metrics"] != r1["evaluations"][0]["metrics"]


def test_identical_contracts_identical_results_regardless_of_label():
    terms = {"termMonths": 36, "minCommitmentMonths": 36}
    offers = [offer("off-a", "lease", [monthly(2500, 1, 36)], terms), offer("off-b", "raas", [monthly(2500, 1, 36)], terms)]
    req = brief_case(offers=offers)
    req["processes"][0]["loadedLabourCostPerHour"] = {"low": 26, "mode": 30, "high": 33, "unit": "EUR/h", "source": "customer_provided", "confidence": "medium"}
    res = post(req)
    a, b = evaluation(res, "off-a"), evaluation(res, "off-b")
    assert a["metrics"] == b["metrics"] and a["risk"] == b["risk"]


def test_supplier_identity_and_offer_order_do_not_change_results():
    req = demo()
    req["options"]["monteCarloRuns"] = 1000
    r1 = underwrite(req)
    req2 = clone(req)
    req2["candidates"][0]["offers"].reverse()
    for o in req2["candidates"][0]["offers"]:
        o["supplierId"] = "sup-other"
    r2 = underwrite(req2)
    m1 = {e["offerId"]: e["metrics"] for e in r1["evaluations"]}
    m2 = {e["offerId"]: e["metrics"] for e in r2["evaluations"]}
    assert m1 == m2
    assert r1["decisionSupport"]["processes"][0]["decision"]["approved"] == r2["decisionSupport"]["processes"][0]["decision"]["approved"]


# ───────────── Contracts ─────────────

def test_bundled_maintenance_not_double_counted():
    raas = offer("off-raas", "raas", [{"category": "installation", "label": "setup", "timing": "one_time", "amount": {"amount": 5000, "currency": "EUR"}},
                                      monthly(3000, 1)], {"minCommitmentMonths": 1}, included=["maintenance", "spare_parts"])
    res = post(brief_case(offers=[raas], renewal=1.0))
    e = evaluation(res, "off-raas")
    assert e["metrics"]["tco"]["mean"] == pytest.approx(5000 + 36 * 3000)


def test_usage_based_raas_bills_operating_hours():
    usage = {"category": "usage_fee", "label": "per hour", "timing": "per_operating_hour", "amount": {"amount": 10.0, "currency": "EUR"}, "startMonth": 1}
    res = post(brief_case(offers=[offer("off-use", "raas", [usage], {"minCommitmentMonths": 0})], renewal=1.0))
    hours = 0.7 * 8 * 250 / 12  # utilisation x scheduled hours per month
    assert evaluation(res, "off-use")["metrics"]["tco"]["mean"] == pytest.approx(36 * hours * 10.0)


def test_delayed_ramp_up_lowers_value_and_defers_savings():
    fast, slow = brief_case(renewal=1.0), brief_case(renewal=1.0)
    slow["candidates"][0]["assumptions"]["monthsToGoLive"] = exact(6, "months")
    slow["candidates"][0]["assumptions"]["rampUpMonths"] = exact(3, "months")
    rf, rs = post(fast), post(slow)
    assert evaluation(rs, "off-rent")["metrics"]["npv"]["mean"] < evaluation(rf, "off-rent")["metrics"]["npv"]["mean"]
    cum = evaluation(rs, "off-rent")["monthlyCumulativeCashFlow"]
    assert cum[6]["p50"] == pytest.approx(-6 * 3500)  # rent paid, no savings before go-live


def test_purchase_resale_on_early_exit():
    buy = offer("off-buy", "purchase", [{"category": "equipment", "label": "cell", "timing": "one_time", "amount": {"amount": 100000, "currency": "EUR"}}],
                {"minCommitmentMonths": 0, "residualValue": {"afterMonths": 36, "value": {"amount": 28000, "currency": "EUR"}}})
    res = post(brief_case(offers=[buy]))
    resale_at_9 = 100000 - (100000 - 28000) * 9 / 36
    assert scenario(res, "off-buy")["npvEarlyOrderLoss"] == pytest.approx(40500 - 100000 + resale_at_9)
    assert scenario(res, "off-buy")["npvBase"] == pytest.approx(36 * 4500 - 100000 + 28000)


def test_unpriced_offer_is_insufficient_data_not_zero():
    req = brief_case()
    req["candidates"][0]["offers"].append(offer("off-quote", "raas", [], {"minCommitmentMonths": 12}) | {"priceStatus": "on_request"})
    res = post(req)
    e = evaluation(res, "off-quote")
    assert e["status"] == "insufficient_data" and "metrics" not in e
    assert res["status"] == "partial"
    assert any("off-quote" in d["field"] for d in res["dataRequests"])


# ───────────── Gates and the decision rule ─────────────

def test_attractive_npv_blocked_by_liquidity():
    res = post(demo())
    buy = evaluation(res, "off-demo-buy")
    lease = evaluation(res, "off-demo-lease")
    dec = res["decisionSupport"]["processes"][0]["decision"]
    assert buy["metrics"]["npv"]["mean"] == max(e["metrics"]["npv"]["mean"] for e in res["evaluations"])
    assert any(g["gateId"] == "liquidity-floor" and g["status"] == "fail" and g["hard"] for g in buy["riskGates"])
    assert buy["verdict"] == "reject" and lease["verdict"] == "reject"
    assert dec["economicallyPreferred"].endswith("off-demo-buy") and dec["approved"] != dec["economicallyPreferred"]
    first = res["ranking"][0]
    assert first["refId"] == dec["approved"]


def test_hard_commitment_limit_when_provided():
    req = brief_case()
    req["financialProfile"]["maxCommitmentMonths"] = 12
    g = next(x for x in evaluation(post(req), "off-lease")["riskGates"] if x["gateId"] == "commitment-vs-orders")
    assert g["hard"] and g["status"] == "fail"


def test_everything_fails_means_continue_manually():
    req = brief_case(hours_saved=10.0)
    res = post(req)
    assert res["ranking"][0]["refType"] == "do_nothing"
    assert res["overallVerdict"] == "reject"


# ───────────── Reverse underwriting and counteroffers ─────────────

def test_counteroffer_packages_pass_every_gate_when_rerun():
    req = demo()
    res = underwrite(req)
    pr, proc, cand = _model(req)
    ev = Evaluator(pr, proc, cand)
    d = random_draws(req["options"]["monteCarloRuns"], req["options"]["seed"])
    cos = res["decisionSupport"]["processes"][0]["counteroffers"]
    assert any(c["packages"] for c in cos)
    for co in cos:
        o = next(x for x in cand.offers if x["id"] == co["offerId"])
        assert not ev.run(o, d).ok  # the original offer is blocked
        for pk in co["packages"]:
            e = ev.run(o, d, Mods(**pk["mods"]))
            assert e.ok, pk["name"]
            assert all(g["status"] != "fail" for g in e.gates if g["hard"])


def test_frontier_is_monotone_shorter_term_allows_higher_fee():
    res = underwrite(demo())
    lease = next(c for c in res["decisionSupport"]["processes"][0]["counteroffers"] if c["offerId"] == "off-demo-lease")
    fees = [p["maxMonthlyFee"] for p in lease["frontier"] if p["maxMonthlyFee"] is not None]
    assert len(fees) >= 3 and all(a >= b for a, b in zip(fees, fees[1:]))


def test_reverse_dcf_thresholds_give_npv_zero():
    req = brief_case(renewal=0.0)
    req["options"]["includeReverseDcf"] = True
    res = post(req)
    row = next(r for r in evaluation(res, "off-lease")["reverseDcf"] if r["driver"] == "Monthly fee")
    # orders stop at 9: 40,500 = 36 x fee  ->  fee = 1,125
    assert row["requiredValue"] == pytest.approx(1125, abs=10)


# ───────────── Switching strategies: no look-ahead ─────────────

def test_switch_uses_only_information_known_at_decision_month():
    req = demo()
    pr, proc, cand = _model(req)
    offs = {o["acquisitionModel"]: o for o in cand.offers}
    d = random_draws(3000, 3)
    # Before the secured period ends the renewal outcome is unknown: no switch may depend on it.
    _, sw_early = run_switch(proc, cand.a, offs["rental"], offs["lease"], 6, 0.0, d, pr.horizon)
    assert not sw_early.any()
    # Changing drivers that only affect months after the decision cannot change the decision.
    _, a = run_switch(proc, cand.a, offs["rental"], offs["lease"], 12, 0.0, d.pin(labour_growth="low", demand_growth="low"), pr.horizon)
    _, b = run_switch(proc, cand.a, offs["rental"], offs["lease"], 12, 0.0, d.pin(labour_growth="high", demand_growth="high"), pr.horizon)
    assert np.array_equal(a, b)


def test_strategies_and_value_of_flexibility_reported():
    res = post(demo())
    assert res["strategies"]
    vf = res["decisionSupport"]["processes"][0]["valueOfFlexibility"]
    assert vf is not None and "valueVsBestPermissibleStatic" in vf


def test_every_gate_evaluation_and_strategy_explained():
    res = post(demo())
    for e in res["evaluations"]:
        assert e["explanation"] and all(g["explanation"] for g in e["riskGates"])
    assert all(s["explanation"] for s in res["strategies"])
    names = {a["name"] for a in res["assumptionsApplied"]}
    assert "estimateInterpretation" in names and "regretMateriality" in names
