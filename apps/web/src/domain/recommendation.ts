/**
 * Combines the finance result with technical and data risk.
 * Invariants:
 *   1. No financial figure is computed or adjusted here.
 *   2. We may be MORE cautious than the finance verdict, never less.
 */
import type { Candidate, DataGap, Evaluation, UnderwritingResult } from "@robo/contracts";

export type Decision = "proceed" | "pilot" | "request_information" | "reject_equipment" | "postpone" | "no_investment";

export interface Reason { source: "finance" | "technical" | "data" | "catalogue"; text: string }
export interface RoadmapStage { order: number; title: string; gate: string }

export interface Recommendation {
  decision: Decision;
  /** true while the finance engine is a stub: figures and decision are for development only. */
  illustrative: boolean;
  selected?: { candidateId: string; offerId: string; evaluationId: string };
  reasons: Reason[];
  conditions: string[];
  informationNeeded: DataGap[];
  roadmap: RoadmapStage[];
}

export function recommend(candidates: Candidate[], result: UnderwritingResult | undefined, dataGaps: DataGap[], rejected: string[]): Recommendation {
  const base = { illustrative: result?.engine.mode === "stub", reasons: [] as Reason[], conditions: [] as string[], informationNeeded: [...dataGaps, ...(result?.dataRequests ?? [])], roadmap: [] as RoadmapStage[] };

  if (candidates.length === 0 || !result) {
    return rejected.length
      ? { ...base, decision: "reject_equipment", reasons: rejected.map((text) => ({ source: "technical", text })) }
      : { ...base, decision: "no_investment", reasons: [{ source: "catalogue", text: "No suitable priced solution was found for these requirements" }] };
  }
  const blocking = base.informationNeeded.filter((g) => g.impact === "blocking");
  if (blocking.length || result.status === "insufficient_data" || result.status === "failed") {
    return { ...base, decision: "request_information", reasons: (blocking.length ? blocking.map((g) => g.reason) : ["The finance engine could not evaluate any option"]).map((text) => ({ source: "data", text })) };
  }

  const candidateOf = (e: Evaluation) => candidates.find((c) => c.candidateId === e.candidateId);
  const evaluated = result.evaluations.filter((e) => e.status === "evaluated");
  const eligible = evaluated.filter((e) => {
    const candidate = candidateOf(e);
    return candidate && candidate.technicalAssessment.verdict !== "infeasible" && (e.verdict === "proceed" || e.verdict === "pilot") && !e.riskGates.some((g) => g.hard && g.status === "fail");
  });

  if (eligible.length === 0) {
    const allRejected = evaluated.every((e) => e.verdict === "reject");
    return {
      ...base,
      decision: allRejected ? "no_investment" : "postpone",
      reasons: evaluated.map((e) => ({ source: "finance", text: `${e.acquisitionModel}: ${e.explanation}` })),
    };
  }

  const rankOf = (e: Evaluation) => result.ranking.find((r) => r.refId === e.evaluationId)?.rank ?? Number.MAX_SAFE_INTEGER;
  const best = [...eligible].sort((a, b) => rankOf(a) - rankOf(b))[0]!;
  const candidate = candidateOf(best)!;
  const technical = candidate.technicalAssessment;

  const caution: Reason[] = [];
  if (best.verdict === "pilot" || result.overallVerdict === "pilot") caution.push({ source: "finance", text: "The finance engine advises piloting before a larger commitment" });
  if (result.overallVerdict === "defer" || result.overallVerdict === "reject") {
    return { ...base, decision: "postpone", reasons: [{ source: "finance", text: `Portfolio verdict is "${result.overallVerdict}"` }] };
  }
  if (technical.verdict === "uncertain") caution.push({ source: "technical", text: "Technical fit is not yet verified" });
  if (technical.risks.some((r) => r.severity === "high")) caution.push({ source: "technical", text: "A high-severity implementation risk is open" });

  const decision: Decision = caution.length ? "pilot" : "proceed";
  return {
    ...base,
    decision,
    selected: { candidateId: best.candidateId, offerId: best.offerId, evaluationId: best.evaluationId },
    reasons: [{ source: "finance", text: `${candidate.solution.name} via ${best.acquisitionModel} ranks best among eligible options. ${best.explanation}` }, ...caution],
    conditions: technical.conditions,
    roadmap: [
      { order: 1, title: "Site validation", gate: "All technical conditions confirmed" },
      ...(decision === "pilot" ? [{ order: 2, title: "Time-boxed pilot", gate: "Finance advance conditions met; re-underwrite with measured data" }] : []),
      { order: decision === "pilot" ? 3 : 2, title: "Deployment and acceptance", gate: "Throughput and availability accepted" },
      { order: decision === "pilot" ? 4 : 3, title: "Operate and re-underwrite", gate: "Compare actuals with underwriting assumptions" },
    ],
  };
}
