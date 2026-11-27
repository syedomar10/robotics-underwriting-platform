/** The presentation case must always have everything needed for a full result. */
import { UnderwritingRequest } from "@robo/contracts";
import { describe, expect, it } from "vitest";
import { DEMOS, SCHWEINFURT_ID } from "../src/discovery/demos";
import { analyze } from "../src/domain/analysis";
import { prepareUnderwriting } from "../src/domain/underwriting";
import { runRecommendation } from "../src/domain/pipeline";

const example = () => structuredClone(DEMOS.find((d) => d.id === SCHWEINFURT_ID)!.profile);

describe("Schweinfurt worked example", () => {
  it("is clearly fictitious and listed first", () => {
    expect(DEMOS[0]!.id).toBe(SCHWEINFURT_ID);
    expect(String(example().facts["company.name"]!.value)).toContain("fictitious");
  });

  it("finds that palletising, not the requested CNC loading, limits the line", () => {
    const a = analyze(example());
    expect(a.constraint).toMatchObject({ stepId: "s5", certain: true, shortfall: true });
    expect(a.challenge).toBeDefined();
  });

  it("has nothing missing for underwriting", async () => {
    const profile = example();
    const out = await runRecommendation(profile);
    expect(out.finance.status).toBe("completed");
    const request = UnderwritingRequest.parse(out.request);
    expect(request.financialProfile).toMatchObject({ availableCapital: 120000, currentCash: 380000, minCashReserve: 300000 });
    expect(request.processes.map((p) => p.processId)).toContain("s5");
    expect(prepareUnderwriting(profile, out.analysis, [{ stepId: "s5", matching: out.matching }], { requestId: "r", projectId: "p", preselected: false }).ok).toBe(true);
  });
});
