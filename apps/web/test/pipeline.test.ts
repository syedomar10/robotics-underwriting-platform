import { UnderwritingRequest, UnderwritingResult } from "@robo/contracts";
import { describe, expect, it } from "vitest";
import { demoAssessment } from "../src/domain/demo";
import { Assessment } from "../src/domain/intake";
import { runAssessment } from "../src/domain/pipeline";
import { recommend } from "../src/domain/recommendation";

const withProcess = (patch: object) => Assessment.parse({ ...demoAssessment, processes: [{ ...demoAssessment.processes[0], ...patch }] });

describe("assessment pipeline (mock mode)", () => {
  it("produces a contract-valid underwriting request and an illustrative pilot", async () => {
    const outcome = await runAssessment(demoAssessment);
    expect(() => UnderwritingRequest.parse(outcome.request)).not.toThrow();
    expect(() => UnderwritingResult.parse(outcome.result)).not.toThrow();
    expect(outcome.recommendation).toMatchObject({ decision: "pilot", illustrative: true });
  });

  it("recommends no investment when nothing fits", async () => {
    const outcome = await runAssessment(withProcess({ itemWeightKg: 500 }));
    expect(outcome.recommendation.decision).toBe("no_investment");
    expect(outcome.request).toBeUndefined();
  });

  it("rejects unsuitable preselected equipment", async () => {
    const outcome = await runAssessment({ ...demoAssessment, preselected: { solutionId: "sol-demo-amr" } });
    expect(outcome.recommendation.decision).toBe("reject_equipment");
  });

  it("asks for information when no price exists", async () => {
    const assessment = withProcess({ application: "machine_tending", itemWeightKg: 5 });
    const outcome = await runAssessment({ ...assessment, preselected: { solutionId: "sol-demo-tending" } });
    expect(outcome.recommendation.decision).toBe("request_information");
  });

  it("never overrides a failed hard gate", async () => {
    const { request, result } = await runAssessment(demoAssessment);
    const failed = structuredClone(result!);
    for (const e of failed.evaluations) e.riskGates = [{ gateId: "liquidity", name: "Liquidity", status: "fail", hard: true, observed: 0, threshold: 1, unit: "EUR", explanation: "breach" }];
    expect(recommend(request!.candidates, failed, [], []).decision).toBe("postpone");
  });
});
