/** Reads one engine response into rows, and explains how two responses differ. No money is computed. */
import type { AcquisitionModel, Evaluation, SwitchingStrategy, UnderwritingResult } from "@robo/contracts";
import { MODEL_NAME } from "../domain/labels";
import type { Underwriting } from "./types";

export interface Option {
  ref: string;
  kind: "evaluation" | "strategy";
  name: string;
  model: AcquisitionModel;
  /** Ranked above "do nothing" by the engine: passes every hard gate with positive expected value. */
  permissible: boolean;
  rank: number;
  evaluation?: Evaluation;
  strategy?: SwitchingStrategy;
}

export function options(result: UnderwritingResult): Option[] {
  const rankOf = (ref: string) => result.ranking.find((r) => r.refId === ref)?.rank ?? Number.MAX_SAFE_INTEGER;
  const nothing = result.ranking.find((r) => r.refType === "do_nothing")?.rank ?? Number.MAX_SAFE_INTEGER;
  const blocked = (e: Evaluation) => e.riskGates.some((g) => g.hard && g.status === "fail");
  const singles: Option[] = result.evaluations.filter((e) => e.status === "evaluated").map((e) => ({
    ref: e.evaluationId, kind: "evaluation", name: MODEL_NAME[e.acquisitionModel], model: e.acquisitionModel, rank: rankOf(e.evaluationId),
    permissible: rankOf(e.evaluationId) < nothing && !blocked(e), evaluation: e,
  }));
  const staged: Option[] = result.strategies.map((s) => ({
    // A short label; the full conditions are shown with the strategy itself.
    ref: s.strategyId, kind: "strategy", name: s.stages.map((x, i) => `${MODEL_NAME[x.acquisitionModel]}${i ? ` at month ${x.startMonth}` : ""}`).join(" → "), model: s.stages[0]!.acquisitionModel, rank: rankOf(s.strategyId),
    permissible: rankOf(s.strategyId) < nothing, strategy: s,
  }));
  return [...singles, ...staged];
}

export function recommendation({ result, support }: Underwriting) {
  const process = support?.processes[0];
  const list = options(result);
  const nothing = result.ranking.find((r) => r.refType === "do_nothing")?.rank ?? Number.MAX_SAFE_INTEGER;
  const top = [...result.ranking].sort((a, b) => a.rank - b.rank)[0];
  const approvedRef = process ? process.decision.approved : top && top.rank < nothing ? top.refId : null;
  const preferredRef = process ? process.decision.economicallyPreferred : null;
  return {
    approved: list.find((o) => o.ref === approvedRef),
    preferred: list.find((o) => o.ref === preferredRef),
    explanation: process?.decision.explanation,
    verdict: result.overallVerdict,
  };
}

export const failedGates = (o: Option | undefined) => o?.evaluation?.riskGates.filter((g) => g.hard && g.status === "fail") ?? [];
const meanNpv = (o: Option | undefined) => (o?.evaluation?.metrics ?? o?.strategy?.metrics)?.npv.mean;

export interface Change { recommendationChanged: boolean; headline: string; reasons: string[] }

export function explainChange(base: Underwriting, next: Underwriting, format: (v: number) => string): Change {
  const a = recommendation(base);
  const b = recommendation(next);
  const label = (o: Option | undefined) => o?.name ?? "Continue manually";
  const before = a.approved;
  const same = before?.ref === b.approved?.ref && label(before) === label(b.approved);
  const reasons: string[] = [];
  const nextOptions = options(next.result);

  if (!same) {
    const was = before && nextOptions.find((o) => o.ref === before.ref);
    if (before && !was) reasons.push(`“${before.name}” is no longer offered by the engine under these assumptions.`);
    for (const g of failedGates(was)) reasons.push(`“${before!.name}” now fails ${g.name.toLowerCase()}: ${g.explanation}`);
    if (was && was.permissible && meanNpv(was) !== undefined && meanNpv(b.approved) !== undefined) reasons.push(`“${label(b.approved)}” now ranks above it: expected NPV ${format(meanNpv(b.approved)!)} against ${format(meanNpv(was)!)}.`);
    if (was && !was.permissible && !failedGates(was).length) reasons.push(`“${was.name}” is no longer ranked as permissible (expected NPV ${meanNpv(was) !== undefined ? format(meanNpv(was)!) : "unavailable"}).`);
    const earlier = b.approved && options(base.result).find((o) => o.ref === b.approved!.ref);
    for (const g of failedGates(earlier)) if (!failedGates(b.approved).some((x) => x.gateId === g.gateId)) reasons.push(`“${b.approved!.name}” now passes ${g.name.toLowerCase()}, which it failed before.`);
    if (!b.approved) reasons.push("No option is permissible within the approved limits.");
  } else {
    const was = meanNpv(before);
    const now = meanNpv(b.approved);
    if (was !== undefined && now !== undefined && was !== now) reasons.push(`Its expected NPV moves from ${format(was)} to ${format(now)}.`);
  }
  if (a.preferred?.ref !== b.preferred?.ref) reasons.push(`Highest expected value moves from “${label(a.preferred)}” to “${label(b.preferred)}”.`);
  if (base.result.overallVerdict !== next.result.overallVerdict) reasons.push(`Overall verdict changes from ${base.result.overallVerdict} to ${next.result.overallVerdict}.`);

  return {
    recommendationChanged: !same,
    headline: same ? `Recommendation holds: ${label(b.approved)}` : `Recommendation changes: ${label(before)} → ${label(b.approved)}`,
    reasons,
  };
}
