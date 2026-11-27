/** Demand scenarios, control requirements and numerical consistency. */
import { UnderwritingRequest } from "@robo/contracts";
import { describe, expect, it } from "vitest";
import { DEMOS } from "../src/discovery/demos";
import { formatValue, globalField } from "../src/discovery/fields";
import type { Profile, Step } from "../src/discovery/profile";
import { coerce, verify } from "../src/discovery/verify";
import { analyze } from "../src/domain/analysis";
import { isControlStep } from "../src/domain/controls";
import { atLeast, meets, monthsUntilExceeded, percent, projected, rate } from "../src/domain/demand";
import { runRecommendation } from "../src/domain/pipeline";

/** Two shifts of 8 h on 250 days: 4,000 h a year, so 100,000 units a month need exactly 300/h. */
const line = (capacity: number, demand: { monthly: number; peak?: number; growth?: number }, step: Record<string, string | number | boolean> = {}): Profile => {
  const profile = structuredClone(DEMOS.find((d) => d.id === "right-target")!.profile);
  const set = (key: string, value: number | undefined) => {
    if (value === undefined) delete profile.facts[key];
    else profile.facts[key] = { value, origin: "edited" };
  };
  set("line.monthlyDemand", demand.monthly);
  set("line.monthlyDemandHigh", demand.peak);
  set("line.monthlyDemandLow", undefined);
  set("line.annualDemandGrowth", demand.growth);
  const target = profile.steps[2]!;
  target.facts = { capacityPerHour: { value: capacity, origin: "edited" } };
  for (const [key, value] of Object.entries({ necessary: "yes", improvementTried: "yes", requirementOwner: "Logistics lead", application: "palletizing", operatorsPerShift: 2, ...step })) target.facts[key] = { value, origin: "edited" };
  profile.steps = [target];
  return profile;
};
const gateOf = async (p: Profile, id: string) => {
  const out = await runRecommendation(p);
  return { out, gate: out.gates.find((g) => g.id === id)!, pace: out.analysis.principles.find((x) => x.number === 4)! };
};

describe("typical, peak and projected demand", () => {
  it("never calls a line adequate on average demand alone", async () => {
    const { out, gate, pace } = await gateOf(line(350, { monthly: 100000 }), "necessity");
    expect(out.analysis.outlook.status).toBe("unverified");
    expect(gate.status).toBe("unknown");
    expect(pace.status).toBe("open");
    expect(out.recommendation.decision).toBe("defer");
    expect(out.recommendation.because.join(" ")).not.toMatch(/line (already )?keeps pace\./);
    expect(out.register.items.filter((i) => i.impact === "blocking").map((i) => i.field?.key)).toEqual(expect.arrayContaining(["line.monthlyDemandHigh", "line.annualDemandGrowth"]));
  });

  it("detects a shortfall that only appears at peak", async () => {
    const { out, gate, pace } = await gateOf(line(320, { monthly: 100000, peak: 120000, growth: 0 }), "necessity");
    expect(out.analysis.outlook.status).toBe("short_peak");
    expect(out.analysis.constraint?.shortfall).toBe(true);
    expect(gate.status).toBe("conditional");
    expect(pace.finding).toContain("not the peak");
    expect(out.recommendation.decision).toBe("pilot");
  });

  it("flags a near-term future constraint as conditional", async () => {
    const { out, gate } = await gateOf(line(330, { monthly: 100000, peak: 105000, growth: 0.08 }), "necessity");
    expect(out.analysis.outlook).toMatchObject({ status: "short_future", shortFromMonth: monthsUntilExceeded(330, 315, 0.08) });
    expect(out.analysis.outlook.shortFromMonth).toBeLessThanOrEqual(12);
    expect(gate.status).toBe("conditional");
  });

  it("defers a constraint that is further away than the planning lead, with a reassessment date", async () => {
    const { out, gate } = await gateOf(line(360, { monthly: 100000, peak: 105000, growth: 0.04 }), "necessity");
    const month = out.analysis.outlook.shortFromMonth!;
    expect(month).toBeGreaterThan(12);
    expect(gate).toMatchObject({ status: "fail", consequence: "defer" });
    expect(gate.conditions.join(" ")).toContain(`month ${month - 12}`);
    expect(out.recommendation.decision).toBe("defer");
    expect(out.roadmap.at(-1)?.timing).toContain(`month ${month}`);
  });

  it("rejects only when every scenario is covered", async () => {
    const { out, pace } = await gateOf(line(500, { monthly: 100000, peak: 110000, growth: 0.02 }), "necessity");
    expect(out.analysis.outlook.status).toBe("covered");
    expect(pace.status).toBe("passed");
    expect(out.recommendation.decision).toBe("reject");
  });

  it("states the growth that would use up headroom instead of assuming one", () => {
    const a = analyze(line(360, { monthly: 100000, peak: 105000 }));
    expect(a.scenarios.map((s) => s.id)).toEqual(["typical", "peak"]);
    expect(projected(315, a.outlook.breakEvenGrowth!, 60)).toBeCloseTo(360, 6);
  });

  it("passes stated growth to the finance engine", async () => {
    const out = await runRecommendation(structuredClone(DEMOS.find((d) => d.id === "right-target")!.profile));
    expect(UnderwritingRequest.parse(out.request).processes[0]!.annualDemandGrowth).toMatchObject({ mode: 0.03, source: "customer_provided" });
  });

  it("keeps the direction of a demand change", () => {
    const def = globalField("line.annualDemandGrowth")!;
    expect(coerce(def, "-5 %")).toBe(-0.05);
    expect(coerce(def, "shrinking 3% a year")).toBe(-0.03);
    expect(coerce(def, "flat")).toBe(0);
    expect(verify(def, 0.05, "shrinking 5% a year", "shrinking 5% a year")).toBe("confirm");
    expect(verify(def, -0.05, "shrinking 5% a year", "shrinking 5% a year")).toBe("accept");
  });
});

describe("control requirements", () => {
  const unsafe = /trial a day without|skip(ping)? the|remove the work|without “quality|bypass(?!.*not)/i;

  for (const necessary of ["no", "unsure", "yes"]) {
    it(`never proposes removing a quality control (required: ${necessary})`, async () => {
      const profile = structuredClone(DEMOS.find((d) => d.id === "wrong-target")!.profile);
      profile.steps[1]!.facts.necessary = { value: necessary, origin: "edited" };
      const out = await runRecommendation(profile);
      const option = out.interventions.find((i) => i.id === "eliminate")!;
      expect(option).toMatchObject({ evidence: "needs_data", title: "Meet the requirement behind “Quality inspection” another way" });
      expect(option.lineCapacity).toBeUndefined();
      expect(option.detail).toContain("Keep the current control running");
      expect(option.needs.join(" ")).toContain("compliance validation");
      expect(out.recommendedInterventionId).not.toBe("eliminate");
      const text = JSON.stringify([out.analysis.principles, out.interventions, out.gates, out.roadmap, out.recommendation, out.brief]);
      expect(text).not.toMatch(unsafe);
      expect(text).not.toMatch(/Remove it\b|Eliminate “Quality/);
    });
  }

  it("requires validation for any change to a control, including simpler fixes", async () => {
    const out = await runRecommendation(structuredClone(DEMOS.find((d) => d.id === "wrong-target")!.profile));
    for (const id of ["simplify", "conventional"]) expect(out.interventions.find((i) => i.id === id)!.needs.join(" ")).toContain("compliance validation");
  });

  it("recognises safety and compliance steps by name or owner, and leaves ordinary work alone", () => {
    const step = (name: string, owner = ""): Step => ({ id: "s", name, facts: owner ? { requirementOwner: { value: owner, origin: "edited" } } : {} });
    for (const s of [step("Metal detection"), step("Safety check"), step("Allergen cleaning"), step("Weighing", ""), step("Sealing", "Food safety law")]) expect(isControlStep(s)).toBe(true);
    for (const s of [step("Palletising", "Logistics lead"), step("Case packing")]) expect(isControlStep(s)).toBe(false);
  });

  it("separates removing manual work from dropping its requirement", async () => {
    const out = await runRecommendation(line(250, { monthly: 100000, peak: 105000, growth: 0 }, { necessary: "unsure" }));
    expect(out.interventions.find((i) => i.id === "eliminate")!.detail).toContain("underlying requirement");
  });
});

describe("numerical consistency", () => {
  it("never rounds a shortfall to 100 % or invents an extra unit", () => {
    expect(percent(1.004)).toBe("100.4 %");
    expect(percent(0.998)).toBe("99.8 %");
    expect(percent(1)).toBe("100 %");
    expect(atLeast((112000 * 12) / 4000)).toBe(336);
    expect(atLeast(317.25)).toBe(318);
    expect(meets(300, (100000 * 12) / 4000)).toBe(true);
    expect(formatValue("line.annualDemandGrowth", 0.025)).toBe("2.5 %");
  });

  it("quotes the gain to the first target exactly", async () => {
    // 300/h to 336/h is +12 %, not +13 % through floating-point noise.
    const profile = line(300, { monthly: 108000, peak: 112000, growth: 0 });
    delete profile.steps[0]!.facts.improvementTried;
    const out = await runRecommendation(profile);
    expect(out.interventions.find((i) => i.id === "simplify")!.detail).toContain("+12 %");
  });

  it("agrees across loads, capacities and the line for every example", async () => {
    for (const demo of DEMOS) {
      const out = await runRecommendation(structuredClone(demo.profile));
      const { analysis } = out;
      for (const s of analysis.steps) {
        expect(s.load! * s.capacityPerHour!).toBeCloseTo(analysis.requiredPerHour!, 6);
        expect(s.peakLoad! * s.capacityPerHour!).toBeCloseTo(analysis.peakPerHour!, 6);
      }
      expect(out.interventions.find((i) => i.id === "maintain")!.lineCapacity).toBe(Math.min(...analysis.steps.map((s) => s.capacityPerHour!)));
      for (const i of out.interventions) {
        if (i.meetsDemand === "all") expect(i.type === "extra_hours" || i.lineCapacity! >= analysis.highestPerHour! - 1e-6).toBe(true);
        if (i.meetsDemand === "no" && i.lineCapacity) expect(i.lineCapacity).toBeLessThan(analysis.requiredPerHour!);
      }
    }
  });

  it("charts the selected solution's output, not a faster alternative's", async () => {
    const out = await runRecommendation(structuredClone(DEMOS.find((d) => d.id === "right-target")!.profile));
    const robot = out.interventions.find((i) => i.id === out.recommendedInterventionId)!;
    expect(robot.detail).toContain(`Selected: ${out.recommendation.action!.solution}`);
    const selected = out.matching.candidates.find((c) => c.match.solution.name === out.recommendation.action!.solution)!;
    const own = selected.match.solution.capabilities.throughputPerHour!.palletizing!;
    expect(rate(robot.lineCapacity!)).toBe(Math.min(own, 420));
  });
});
