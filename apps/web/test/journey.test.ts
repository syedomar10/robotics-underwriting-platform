import { UnderwritingRequest, UnderwritingResult } from "@robo/contracts";
import { describe, expect, it } from "vitest";
import { openRouterAdapter, type LlmAdapter } from "../src/ai/adapter";
import { groundedOnly } from "../src/ai/explain";
import { DEMOS } from "../src/discovery/demos";
import { nextQuestion } from "../src/discovery/planner";
import { emptyProfile, type Profile } from "../src/discovery/profile";
import { discoveryTurn, Extraction } from "../src/discovery/turn";
import { numbersIn } from "../src/discovery/verify";
import { analyze } from "../src/domain/analysis";
import { decide, evaluateGates, type Gate } from "../src/domain/gates";
import { Assessment, toProfile } from "../src/domain/legacy";
import { runRecommendation } from "../src/domain/pipeline";

const demo = (id: string): Profile => structuredClone(DEMOS.find((d) => d.id === id)!.profile);
const fake = (extraction: Partial<Extraction>): LlmAdapter => ({
  model: "fake",
  async completeJson(task) {
    return { data: task.schema.parse({ steps: [], facts: [], unknown: [], ...extraction }), model: "fake" };
  },
});

describe("discovery never fabricates", () => {
  const message = "We pack cases by hand. About 90.000 cases a month, 5 days a week.";

  it("accepts only facts evidenced in the message", async () => {
    const turn = await discoveryTurn({ profile: emptyProfile(), message }, fake({
      steps: [{ name: "case packing", quote: "pack cases by hand", taskType: "packaging" }, { name: "Welding", quote: "we weld frames", taskType: "welding" }],
      facts: [
        { field: "line.monthlyDemand", step: null, value: "90000", quote: "90.000 cases a month" },
        { field: "line.operatingDaysPerYear", step: null, value: "250", quote: "5 days a week" },
        { field: "finance.availableCapital", step: null, value: "100000", quote: "we have 100000" },
        { field: "operatorsPerShift", step: "Case packing", value: "4", quote: "by hand" },
      ],
    }));
    expect(turn.profile.steps.map((s) => s.name)).toEqual(["Case packing"]);
    expect(turn.profile.facts["line.monthlyDemand"]?.value).toBe(90000);
    expect(turn.profile.facts["finance.availableCapital"]).toBeUndefined();
    expect(turn.profile.facts["line.operatingDaysPerYear"]).toBeUndefined();
    expect(turn.suggestions.map((s) => s.key)).toEqual(["line.operatingDaysPerYear", "operatorsPerShift"]);
  });

  it("asks before accepting a judgement the wording does not support", async () => {
    const turn = await discoveryTurn({ profile: emptyProfile(), message: "I want to buy a palletising robot." }, fake({ facts: [{ field: "goal.primary", step: null, value: "labour", quote: "buy a palletising robot" }] }));
    expect(turn.profile.facts["goal.primary"]).toBeUndefined();
    expect(turn.suggestions).toHaveLength(1);
  });

  it("never records or restates anything for a stray word", async () => {
    const profile = demo("right-target");
    const asked = { key: "site.preparationCost", question: "?", why: "" };
    // What a model did in practice: invented a reading and declared the field unknown.
    const turn = await discoveryTurn({ profile, message: "floor", asked }, fake({
      facts: [{ field: "site.preparationCost", step: null, value: "0", quote: "floor" }, { field: "site.powerAvailable", step: null, value: "true", quote: "floor" }, { field: "site.constraints", step: null, value: "floor is already in place", quote: "floor" }],
      unknown: [{ field: "site.preparationCost", step: null }],
    }));
    expect(turn.captured).toEqual([]);
    expect(turn.profile.facts["site.preparationCost"]).toBeUndefined();
    expect(turn.profile.facts["site.constraints"]).toBeUndefined();
    expect(turn.profile.skipped).toEqual([]);
    expect(turn.reply).not.toMatch(/already in place|no site preparation cost/i);
    expect(turn.suggestions.length).toBeGreaterThan(0);
  });

  it("says plainly when nothing was recorded", async () => {
    const asked = { key: "site.preparationCost", question: "?", why: "" };
    const turn = await discoveryTurn({ profile: demo("right-target"), message: "fllor", asked }, fake({ unknown: [{ field: "site.preparationCost", step: null }] }));
    expect(turn.reply).toContain("nothing was recorded");
    expect(turn.profile.skipped).toEqual([]);
  });

  it("confirms exactly the recorded facts", async () => {
    const turn = await discoveryTurn({ profile: emptyProfile(), message }, fake({ facts: [{ field: "line.monthlyDemand", step: null, value: "90000", quote: "90.000 cases a month" }] }));
    expect(turn.reply).toBe("Recorded: Monthly demand: 90,000.");
  });

  it("marks unknown only when the customer says so", async () => {
    const asked = { key: "site.preparationCost", question: "?", why: "" };
    for (const message of ["I don’t know", "idk", "skip"]) {
      const turn = await discoveryTurn({ profile: demo("right-target"), message, asked }, undefined);
      expect(turn.profile.skipped).toEqual([":site.preparationCost"]);
    }
    const hedged = await discoveryTurn({ profile: demo("right-target"), message: "not sure, maybe 5000", asked }, undefined);
    expect(hedged.profile.skipped).toEqual([]);
  });

  it("falls back visibly when the model fails", async () => {
    const broken: LlmAdapter = { model: "x", completeJson: async () => { throw new Error("down"); } };
    const profile = demo("right-target");
    delete profile.facts["line.shiftsPerDay"];
    const turn = await discoveryTurn({ profile, message: "3", asked: { key: "line.shiftsPerDay", question: "?", why: "" } }, broken);
    expect(turn.mode).toBe("basic");
    expect(turn.notice).toMatch(/unavailable/);
    expect(turn.profile.facts["line.shiftsPerDay"]?.value).toBe(3);
  });

  it("works without a model and remembers unknowns", async () => {
    const first = await discoveryTurn({ profile: emptyProfile(), message: "Filling, then case packing, then palletising", asked: nextQuestion(emptyProfile())! }, undefined);
    expect(first.profile.steps).toHaveLength(3);
    const second = await discoveryTurn({ profile: first.profile, message: "I don't know", asked: first.next! }, undefined);
    expect(second.next?.key).not.toBe(first.next?.key);
  });

  it("reads common number formats", () => {
    expect(numbersIn("€150k")).toContain(150000);
    expect(numbersIn("90,000 units")).toContain(90000);
    expect(numbersIn("1,5 FTE")).toContain(1.5);
    expect(numbersIn("two 8-hour shifts")).toEqual(expect.arrayContaining([2, 8]));
  });
});

describe("OpenRouter adapter", () => {
  it("sends a strict schema and falls back to the next model", async () => {
    const bodies: any[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      if (body.model === "a") return new Response("busy", { status: 429 });
      return Response.json({ model: "b", choices: [{ message: { content: JSON.stringify({ steps: [], facts: [], unknown: [] }) } }] });
    }) as typeof fetch;
    const out = await openRouterAdapter({ apiKey: "test", model: "a", fallbacks: ["b"], fetchImpl }).completeJson({ name: "extraction", system: "s", user: "u", schema: Extraction });
    expect(out.model).toBe("b");
    expect(bodies[0].response_format.json_schema.strict).toBe(true);
    expect(bodies[0].provider.data_collection).toBe("deny");
  });

  it("retries models that cannot disable reasoning", async () => {
    const seen: unknown[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      seen.push(body.reasoning);
      if (body.reasoning.enabled === false) return new Response("Reasoning is mandatory", { status: 400 });
      return Response.json({ choices: [{ message: { content: '```json\n{"steps":[],"facts":[],"unknown":[]}\n```' } }] });
    }) as typeof fetch;
    await openRouterAdapter({ apiKey: "test", model: "a", fetchImpl }).completeJson({ name: "x", system: "s", user: "u", schema: Extraction });
    expect(seen).toEqual([{ enabled: false }, { effort: "low" }]);
  });
});

describe("first-principles analysis", () => {
  it("challenges automating a step that is not the constraint", () => {
    const a = analyze(demo("wrong-target"));
    expect(a.constraint).toMatchObject({ stepId: "s2", certain: true, shortfall: true });
    expect(a.recommendedStepId).toBe("s2");
    expect(a.challenge?.reasons.join(" ")).toContain("would not raise line output");
  });
});

describe("decision", () => {
  it("tells the customer to fix the bottleneck before buying", async () => {
    const out = await runRecommendation(demo("wrong-target"));
    expect(out.recommendation.decision).toBe("redesign");
    expect(out.recommendation.action).toBeUndefined();
    expect(out.brief.kind).toBe("improvement_brief");
  });

  it("rejects value from the customer's preferred non-constraint, despite finance output", async () => {
    const profile = demo("wrong-target");
    profile.steps[2]!.facts.application = { value: "palletizing", origin: "edited" };
    const out = await runRecommendation(profile, { focusStepId: "s3" });
    expect(out.finance.status).toBe("completed");
    expect(out.gates.find((g) => g.id === "value")?.status).toBe("fail");
    expect(out.recommendation.decision).toBe("redesign");
  });

  it("pilots a justified target with contract-valid exchange and a safe supplier brief", async () => {
    const out = await runRecommendation(demo("right-target"));
    expect(() => UnderwritingRequest.parse(out.request)).not.toThrow();
    expect(out.finance.status === "completed" && UnderwritingResult.safeParse(out.finance.result).success).toBe(true);
    expect(out.recommendation).toMatchObject({ decision: "pilot", provisional: true });
    expect(out.recommendation.action?.acquisition?.model).toBeDefined();
    expect(out.brief.kind).toBe("quotation_request");
    for (const secret of ["420000", "420,000", "200000", "150000", "110000 EUR", "31 EUR"]) expect(out.brief.markdown).not.toContain(secret);
    expect(out.roadmap.map((s) => s.title)).toContain("Pilot");
  });

  it("defers rather than invents when finance inputs are missing", async () => {
    const profile = demo("right-target");
    delete profile.facts["line.labourCostPerHour"];
    const out = await runRecommendation(profile);
    expect(out.finance).toMatchObject({ status: "skipped", missing: ["labour cost per hour"] });
    expect(out.request).toBeUndefined();
    expect(out.recommendation.decision).toBe("defer");
  });

  it("defers when payload is unknown", async () => {
    const profile = demo("right-target");
    delete profile.facts["site.itemWeightKg"];
    const out = await runRecommendation(profile);
    expect(out.gates.find((g) => g.id === "technical")?.status).toBe("unknown");
    expect(out.recommendation.decision).toBe("defer");
  });

  it("rejects when no equipment can meet a mandatory requirement", async () => {
    const profile = demo("right-target");
    profile.facts["site.itemWeightKg"] = { value: 500, origin: "edited" };
    expect((await runRecommendation(profile)).recommendation.decision).toBe("reject");
  });

  it("rejects automation when the line already keeps pace and nothing is wrong", async () => {
    const profile = demo("right-target");
    profile.facts["line.monthlyDemand"] = { value: 40000, origin: "edited" };
    profile.facts["line.monthlyDemandHigh"] = { value: 45000, origin: "edited" };
    profile.facts["line.annualDemandGrowth"] = { value: 0.02, origin: "edited" };
    profile.steps[2]!.facts = { capacityPerHour: { value: 280, origin: "edited" } };
    expect((await runRecommendation(profile)).recommendation.decision).toBe("reject");
  });

  it("honours a marketplace preselection", async () => {
    const out = await runRecommendation(demo("right-target"), { preselected: { solutionId: "sol-demo-amr" } });
    expect(out.recommendation.decision).toBe("reject");
  });

  it("tests a marketplace selection at its own step and still challenges it", async () => {
    const profile = demo("wrong-target");
    profile.steps[2]!.facts.application = { value: "palletizing", origin: "edited" };
    const out = await runRecommendation(profile, { preselected: { solutionId: "sol-demo-pal-cobot" } });
    expect(out.analysis.focusStepId).toBe("s3");
    expect(out.analysis.challenge).toBeDefined();
    expect(out.recommendation.decision).toBe("redesign");
  });

  it("never lets a hard finance gate be outweighed", async () => {
    const out = await runRecommendation(demo("right-target"));
    if (out.finance.status !== "completed") throw new Error("expected finance");
    const result = structuredClone(out.finance.result);
    for (const e of result.evaluations) e.riskGates = [{ gateId: "liquidity", name: "Liquidity", status: "fail", hard: true, observed: 0, threshold: 1, unit: "EUR", explanation: "breach" }];
    const { gates } = evaluateGates(demo("right-target"), out.analysis, out.matching, { status: "completed", result });
    expect(decide(gates)).toBe("defer");
  });

  it("orders failures: reject over redesign over defer; unknown blocks", () => {
    const g = (status: Gate["status"], consequence?: Gate["consequence"]): Gate => ({ id: "value", title: "", status, consequence, findings: [], conditions: [] });
    expect(decide([g("fail", "defer"), g("fail", "redesign"), g("fail", "reject")])).toBe("reject");
    expect(decide([g("pass"), g("unknown"), g("conditional")])).toBe("defer");
    expect(decide([g("pass"), g("conditional")])).toBe("pilot");
    expect(decide([g("pass"), g("pass")])).toBe("proceed");
  });

  it("drops ungrounded numbers from AI commentary", () => {
    expect(groundedOnly({ summary: "Fits. Saves 35 % cost.", suitability: ["Payload 20 kg", "Runs 999 per hour"], integration: [], uncertainties: [] }, '{"payloadKg":20}')).toMatchObject({ summary: "Fits.", suitability: ["Payload 20 kg"] });
  });

  it("keeps the original assessment API working", async () => {
    const out = await runRecommendation(toProfile(Assessment.parse({
      company: { name: "S", industry: "food", country: "DE" }, financialProfile: { currency: "EUR", investmentHorizonMonths: 60, riskTolerance: "low" },
      processes: [{ name: "Palletising", application: "palletizing", unitName: "cases", monthlyDemand: { low: 70000, mode: 90000, high: 100000 }, shiftsPerDay: 2, hoursPerShift: 8, operatingDaysPerYear: 250, operatorsPerShift: 2, loadedLabourCostPerHour: 31, itemWeightKg: 12, availableAreaM2: 20 }],
    })));
    expect(out.finance.status).toBe("completed");
  });
});
