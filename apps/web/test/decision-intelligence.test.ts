/** The three cases that show the intelligence improves the decision. */
import { UnderwritingRequest } from "@robo/contracts";
import { demoCatalogue, searchCatalogue } from "@robo/contracts/mocks";
import { describe, expect, it } from "vitest";
import { DEMOS } from "../src/discovery/demos";
import { nextQuestion } from "../src/discovery/planner";
import type { Profile } from "../src/discovery/profile";
import { runRecommendation } from "../src/domain/pipeline";
import { buildRegister } from "../src/domain/register";

const demo = (id: string): Profile => structuredClone(DEMOS.find((d) => d.id === id)!.profile);
const pool = searchCatalogue({ schemaVersion: "1.0", applications: ["palletizing", "depalletizing", "intralogistics", "machine_tending", "pick_and_place"], constraints: {}, limit: 50 }, demoCatalogue).matches;
const set = (p: Profile, key: string, value: number | boolean) => {
  p.facts[key] = { value, origin: "edited" };
  return p;
};

describe("case 1: the customer asks to automate the wrong process", () => {
  it("shows that the request adds no output and recommends the better intervention", async () => {
    const out = await runRecommendation(demo("wrong-target"));
    const by = (id: string) => out.interventions.find((i) => i.id === id)!;
    expect(out.analysis.challenge).toBeDefined();
    expect(out.analysis.validation).toBeUndefined();
    expect(by("maintain")).toMatchObject({ lineCapacity: 300, meetsDemand: "no" });
    expect(by("robot-s3")).toMatchObject({ lineCapacity: 300, meetsDemand: "no" });
    expect(by("robot-s3").operatorHoursAtStake).toBe(12000);
    expect(by("simplify")).toMatchObject({ evidence: "ceiling", meetsDemand: "until_month", exceededFromMonth: 9 });
    expect(by("simplify").lineCapacity).toBeCloseTo(300 / 0.88, 6);
    expect(by("conventional")).toMatchObject({ evidence: "needs_data", meetsDemand: "unknown" });
    // Inspection is a control: its requirement is never offered for removal.
    expect(by("eliminate")).toMatchObject({ evidence: "needs_data", meetsDemand: "unknown" });
    expect(out.recommendation.decision).toBe("redesign");
    expect(out.recommendedInterventionId).toBe("simplify");
  });

  it("finds the facts that would flip the answer", async () => {
    const { register } = await runRecommendation(demo("wrong-target"));
    const demand = register.items.find((i) => i.id === ":line.monthlyDemand")!;
    expect(demand.impact).toBe("decision_changing");
    // At the weak-month figure the peak is still unmet, so the line is not declared adequate.
    expect(demand.effects.join(" ")).toContain("from short today to short at peak");
    expect(demand.effects.join(" ")).not.toContain("reject");
  });
});

describe("case 2: the proposed automation is appropriate", () => {
  it("validates it instead of challenging it", async () => {
    const out = await runRecommendation(demo("right-target"));
    expect(out.analysis.challenge).toBeUndefined();
    expect(out.analysis.validation?.title).toBe("Your choice holds up");
    expect(out.recommendation.decision).toBe("pilot");
    expect(out.recommendedInterventionId).toBe("robot-s3");
    expect(out.interventions.find((i) => i.id === "robot-s3")).toMatchObject({ lineCapacity: 420, meetsDemand: "all", underwrite: true, nextConstraint: "Case packing" });
    expect(out.register.blocking).toBe(0);
  });
});

describe("case 3: a critical uncertainty prevents a recommendation", () => {
  it("defers, names the missing fact first, and reassesses once it arrives", async () => {
    const profile = demo("missing-fact");
    const out = await runRecommendation(profile);
    expect(out.recommendation.decision).toBe("defer");
    expect(out.recommendation.headline).toContain("Not enough information");
    expect(out.recommendation.action).toBeUndefined();
    expect(out.recommendedInterventionId).toBeUndefined();
    expect(out.register.next[0]).toMatchObject({ impact: "blocking", field: { key: "site.itemWeightKg" } });
    expect(out.brief.markdown).toContain("Heaviest item");
    expect(nextQuestion(profile, pool)).toMatchObject({ key: "site.itemWeightKg", impact: "blocking" });

    const answered = await runRecommendation(set(profile, "site.itemWeightKg", 12));
    expect(answered.recommendation.decision).toBe("pilot");
    const consistency = answered.register.items.find((i) => i.field?.key === "site.consistentProduct")!;
    expect(consistency).toMatchObject({ state: "unknown", impact: "decision_changing" });
    expect(consistency.effects.join(" ")).toContain("redesign");

    const worse = await runRecommendation(set(profile, "site.consistentProduct", false));
    expect(worse.recommendation.decision).toBe("redesign");
  });
});

describe("question discipline", () => {
  it("stops asking once nothing askable can change the decision", () => {
    const profile = demo("right-target");
    set(profile, "site.preparationCost", 5000);
    profile.steps[2]!.facts.labourSavedShare = { value: 0.7, origin: "edited" };
    expect(nextQuestion(profile, pool)).toBeNull();
    expect(profile.facts["company.employees"]).toBeUndefined();
  });

  it("classifies inputs whose tested values change nothing as low impact", () => {
    const register = buildRegister(demo("right-target"), pool);
    expect(register.items.find((i) => i.id === "s1:capacityPerHour")?.impact).toBe("low");
    expect(register.items.some((i) => i.field?.key === "company.employees")).toBe(false);
  });

  it("sends the original request to finance marked as adding no throughput", async () => {
    const profile = demo("wrong-target");
    profile.steps[2]!.facts.application = { value: "palletizing", origin: "edited" };
    profile.steps[1]!.facts.application = { value: "palletizing", origin: "edited" };
    const out = await runRecommendation(profile);
    const request = UnderwritingRequest.parse(out.request);
    expect(request.processes.map((p) => p.processId)).toEqual(["s2", "s3"]);
    expect(request.dataGaps.some((g) => g.field === "processes.s3" && g.reason.includes("not the line constraint"))).toBe(true);
  });
});
