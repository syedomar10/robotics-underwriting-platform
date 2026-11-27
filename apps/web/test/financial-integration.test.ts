/** Scenario mapping, engine-response reading and the financial gate. No engine needed. */
import { UnderwritingRequest, UnderwritingResult } from "@robo/contracts";
import { demoCatalogue, mockUnderwrite } from "@robo/contracts/mocks";
import { describe, expect, it } from "vitest";
import { DEMOS } from "../src/discovery/demos";
import { runRecommendation } from "../src/domain/pipeline";
import { evaluateGates } from "../src/domain/gates";
import { applyScenario, baselineVariables, singleCandidate, withTerms } from "../src/finance/scenario";
import { explainChange, options, recommendation } from "../src/finance/view";
import type { Underwriting } from "../src/finance/types";

const setup = async () => {
  const profile = structuredClone(DEMOS.find((d) => d.id === "tight-cash")!.profile);
  const out = await runRecommendation(profile);
  const candidate = out.request!.candidates.find((c) => c.solution.id === "sol-demo-pal-cobot")!;
  const base = singleCandidate(out.request!, candidate.candidateId, false);
  const context = out.contexts[candidate.candidateId]!;
  return { profile, out, base, context, vars: baselineVariables(base, context) };
};

describe("request sent to the finance engine", () => {
  it("is contract valid, seeded, and carries the engine's optional inputs only when given", async () => {
    const { out } = await setup();
    expect(() => UnderwritingRequest.parse(out.request)).not.toThrow();
    expect(out.request!.options.seed).toBe(7);
    expect(out.request!.financialProfile.maxDownsideLoss).toBe(40000);
    expect(out.request!.financialProfile.maxCommitmentMonths).toBeUndefined();
    expect(out.request!.processes[0]!.orderRenewalProbability).toBe(0.65);
  });

  it("applies the cash share of labour savings and never invents it", async () => {
    const profile = structuredClone(DEMOS.find((d) => d.id === "right-target")!.profile);
    const full = (await runRecommendation(profile)).request!.candidates[0]!.assumptions.labourHoursSavedPerMonth.mode;
    profile.facts["finance.savingsType"] = { value: "partly", origin: "edited" };
    profile.facts["finance.cashSavingsShare"] = { value: 0.4, origin: "edited" };
    expect((await runRecommendation(profile)).request!.candidates[0]!.assumptions.labourHoursSavedPerMonth.mode).toBeCloseTo(full * 0.4, 6);
    delete profile.facts["finance.savingsType"];
    delete profile.facts["finance.cashSavingsShare"];
    const unknown = await runRecommendation(profile);
    expect(unknown.assumptions.join(" ")).toContain("treated as cash savings");
  });
});

describe("scenario mapping", () => {
  it("returns the original request itself when nothing changed", async () => {
    const { base, context, vars } = await setup();
    expect(applyScenario(base, context, { ...vars }).request).toBe(base);
  });

  it("adds savings from longer hours only while there is work to do, and never adds demand", async () => {
    const { base, context, vars } = await setup();
    const before = base.candidates[0]!.assumptions.labourHoursSavedPerMonth.mode;
    // 100,000 units at 250/h manually is 400 h of work against 333 scheduled hours.
    const longer = applyScenario(base, context, { ...vars, hoursPerShift: 10 }).request;
    expect(longer.candidates[0]!.assumptions.labourHoursSavedPerMonth.mode).toBeCloseTo(before * 1.2, 6);
    const longest = applyScenario(base, context, { ...vars, hoursPerShift: 12 }).request;
    expect(longest.candidates[0]!.assumptions.labourHoursSavedPerMonth.mode).toBeCloseTo(before * 1.2, 6);
    expect(longest.processes[0]!.monthlyDemandUnits).toEqual(base.processes[0]!.monthlyDemandUnits);
    expect(longer.candidates[0]!.assumptions.utilisation.mode).toBeCloseTo(0.5, 6);
  });

  it("warns when the schedule cannot produce the demand", async () => {
    const { base, context, vars } = await setup();
    expect(applyScenario(base, context, { ...vars, shiftsPerDay: 1 }).warnings.join(" ")).toContain("less than the demand");
  });

  it("maps labour, demand, orders and realisable savings onto engine fields and stays contract valid", async () => {
    const { base, context, vars } = await setup();
    const { request } = applyScenario(base, context, { ...vars, labourCost: 40, monthlyDemand: 60000, renewalProbability: 0.2, cashShare: 0.5, integrationCost: 9000 });
    expect(() => UnderwritingRequest.parse(request)).not.toThrow();
    expect(request.processes[0]!.loadedLabourCostPerHour.mode).toBe(40);
    expect(request.processes[0]!.orderRenewalProbability).toBe(0.2);
    expect(request.candidates[0]!.assumptions.customerOneTimeCost?.mode).toBe(9000);
    expect(request.financialProfile).toEqual(base.financialProfile);
  });

  it("marks changed contract costs as hypothetical and leaves approved limits alone", async () => {
    const { base, context, vars } = await setup();
    const changed = applyScenario(base, context, { ...vars, feeChange: -0.2 }).request;
    expect(changed.candidates[0]!.offers.every((o) => o.priceStatus !== "quoted")).toBe(true);
    const lease = base.candidates[0]!.offers.find((o) => o.acquisitionModel === "lease")!;
    const tested = withTerms(base, lease.id, { minCommitmentMonths: 9, monthlyFee: 1500 }).candidates[0]!.offers.find((o) => o.id === lease.id)!;
    expect(tested.terms.minCommitmentMonths).toBe(9);
    expect(tested.charges.find((c) => c.category === "service_fee")!.amount.amount).toBe(1500);
    expect(demoCatalogue.offers.find((o) => o.id === lease.id)!.terms.minCommitmentMonths).toBe(48);
  });
});

/** A response in the live engine's shape: staged strategy approved, purchase blocked. */
const response = (approved: "strategy" | "nothing"): Underwriting => {
  const request = UnderwritingRequest.parse({ ...JSON.parse(JSON.stringify(sample)), requestId: "r" });
  const result = mockUnderwrite(request);
  const [purchase] = result.evaluations;
  purchase!.riskGates = [{ gateId: "upfront-budget", name: "Upfront cash within budget", status: "fail", hard: true, observed: 103000, threshold: 60000, unit: "EUR", explanation: "103,000 against 60,000." }];
  const strategy = result.strategies[0]!;
  const nothing = { rank: approved === "strategy" ? 2 : 1, refType: "do_nothing" as const, refId: null, rationale: "" };
  result.ranking = approved === "strategy" ? [{ rank: 1, refType: "strategy", refId: strategy.strategyId, rationale: "" }, nothing] : [nothing];
  result.overallVerdict = approved === "strategy" ? "pilot" : "defer";
  return { result: UnderwritingResult.parse(result) };
};
let sample: unknown;

describe("reading engine results", () => {
  it("accepts an approved staged strategy in the financial gate", async () => {
    const { profile, out } = await setup();
    sample = out.request;
    const candidateId = out.request!.candidates[0]!.candidateId;
    const live = response("strategy");
    live.result.strategies[0]!.candidateId = candidateId;
    const { gates, selection } = evaluateGates(profile, out.analysis, out.matching, { status: "completed", result: live.result });
    expect(selection?.strategy).toBeDefined();
    expect(gates.find((g) => g.id === "financial")?.status).toBe("conditional");
  });

  it("rejects when the engine ranks doing nothing first, and explains the change", async () => {
    const { profile, out } = await setup();
    sample = out.request;
    const a = response("strategy");
    const b = response("nothing");
    const { gates } = evaluateGates(profile, out.analysis, out.matching, { status: "completed", result: b.result });
    expect(gates.find((g) => g.id === "financial")?.status).toBe("fail");
    expect(recommendation(b).approved).toBeUndefined();
    expect(options(b.result).every((o) => !o.permissible)).toBe(true);
    const change = explainChange(a, b, String);
    expect(change.recommendationChanged).toBe(true);
    expect(change.reasons.join(" ")).toContain("No option is permissible");
    expect(explainChange(a, a, String).recommendationChanged).toBe(false);
  });
});
