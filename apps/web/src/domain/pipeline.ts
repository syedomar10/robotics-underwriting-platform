import type { AcquisitionModel, HandoffParams, SolutionMatch } from "@robo/contracts";
import { underwrite } from "../clients/finance";
import { getSolution } from "../clients/marketplace";
import type { Profile } from "../discovery/profile";
import type { FinanceRequest, OperatingContext } from "../finance/types";
import { analyze, type Analysis } from "./analysis";
import { decide, evaluateGates, type Decision, type FinanceInput, type Gate, type Selection } from "./gates";
import { compareInterventions, recommendedIntervention, stepsToCompare, type Intervention } from "./interventions";
import { MODEL_NAME } from "./labels";
import { fetchPool, runMatching, type Matching } from "./matching";
import { buildBrief, buildRoadmap, type Brief, type Stage } from "./plan";
import { stepForSolution } from "./preselection";
import { buildRegister, type Register } from "./register";
import { prepareUnderwriting } from "./underwriting";

export interface Recommendation {
  decision: Decision;
  /** True while the finance engine is a placeholder. */
  provisional: boolean;
  headline: string;
  because: string[];
  /** Only present when the decision supports moving towards equipment. */
  action?: {
    step: string;
    solution: string;
    supplier: string;
    integration: string;
    acquisition?: { model: AcquisitionModel; offerId: string; explanation: string };
    strategy?: { name: string; stages: string[] };
  };
  risks: { source: "technical" | "supplier" | "financial"; severity: "low" | "medium" | "high"; text: string }[];
  uncertainties: string[];
  conditions: string[];
}

export interface Outcome {
  analysis: Analysis;
  matching: Matching;
  /** Marketplace result for every step that was compared, keyed by step id. */
  matchings: Record<string, Matching>;
  interventions: Intervention[];
  recommendedInterventionId?: string;
  register: Register;
  finance: FinanceInput;
  request?: FinanceRequest;
  /** Operating facts per candidate, for scenario re-derivation in the terminal. */
  contexts: Record<string, OperatingContext>;
  assumptions: string[];
  gates: Gate[];
  recommendation: Recommendation;
  roadmap: Stage[];
  brief: Brief;
}

export interface Options { focusStepId?: string; preselected?: HandoffParams }

export async function runRecommendation(profile: Profile, options: Options = {}): Promise<Outcome> {
  let focus = options.focusStepId;
  if (!focus && options.preselected) {
    // If the marketplace is down, matching reports it; the default focus is used meanwhile.
    const chosen = await getSolution(options.preselected.solutionId).catch(() => undefined);
    if (chosen) focus = stepForSolution(profile, chosen.solution.applications);
  }
  const analysis = analyze(profile, focus);
  const matching = await runMatching(profile, analysis, options.preselected);
  const matchings: Record<string, Matching> = analysis.focusStepId ? { [analysis.focusStepId]: matching } : {};
  for (const stepId of stepsToCompare(analysis)) matchings[stepId] ??= await runMatching(profile, analysis, undefined, stepId);

  const targets = Object.entries(matchings)
    .map(([stepId, m]) => ({ stepId, matching: m }))
    .sort((x, y) => Number(y.stepId === analysis.focusStepId) - Number(x.stepId === analysis.focusStepId));
  const preparation = prepareUnderwriting(profile, analysis, targets, { requestId: `req-${crypto.randomUUID()}`, projectId: `prj-${crypto.randomUUID()}`, preselected: Boolean(options.preselected) });
  let finance: FinanceInput;
  if (!preparation.ok) finance = { status: "skipped", missing: preparation.missing };
  else {
    try {
      finance = { status: "completed", ...(await underwrite(preparation.request)) };
    } catch (error) {
      console.error("Underwriting failed:", error);
      finance = { status: "failed", message: "The finance engine could not be reached or returned an invalid answer." };
    }
  }

  const { gates, selection } = evaluateGates(profile, analysis, matching, finance);
  const decision = decide(gates);
  const selected = (decision === "proceed" || decision === "pilot") && selection && analysis.focusStepId ? { stepId: analysis.focusStepId, solutionId: selection.candidate.match.solution.id } : undefined;
  const interventions = compareInterventions({ profile, analysis, matchings, selected });
  const pool: SolutionMatch[] = await fetchPool().catch(() => matching.candidates.map((c) => c.match));
  const register = buildRegister(profile, pool, { focusStepId: focus, preselected: options.preselected, finance: finance.status === "completed" ? finance.result : undefined });
  const recommendedInterventionId = recommendedIntervention(profile, analysis, interventions, decision);
  const context = { profile, analysis, matching, gates, decision, selection, finance, register };
  return {
    analysis, matching, matchings, interventions, recommendedInterventionId, register, finance, gates,
    request: preparation.ok ? preparation.request : undefined,
    contexts: preparation.ok ? preparation.contexts : {},
    assumptions: preparation.assumptions,
    recommendation: recommend(analysis, matching, finance, gates, decision, selection, register),
    roadmap: buildRoadmap(context),
    brief: buildBrief(context),
  };
}

function recommend(analysis: Analysis, matching: Matching, finance: FinanceInput, gates: Gate[], decision: Decision, selection: Selection | undefined, register: Register): Recommendation {
  const step = analysis.steps.find((s) => s.id === analysis.focusStepId)?.name ?? "this process";
  const goAhead = decision === "proceed" || decision === "pilot";
  const headlines: Record<Decision, string> = {
    proceed: `Proceed with automating “${step}”`,
    pilot: `Pilot automation at “${step}” before committing`,
    redesign: gates.find((g) => g.id === "value")?.status === "fail" ? `Don't automate “${step}”: it is not what limits you` : `Redesign “${step}” before automating anything`,
    defer: `Do not commit capital to “${step}” yet`,
    reject: `Do not automate “${step}”`,
  };
  const decisive = gates.filter((g) => (goAhead ? g.status !== "fail" : g.status === "fail" || g.status === "unknown"));
  const evaluation = selection?.evaluation;
  const strategy = selection?.strategy;
  const result = finance.status === "completed" ? finance.result : undefined;

  let action: Recommendation["action"];
  if (goAhead && selection) {
    const { candidate } = selection;
    const stage = strategy?.stages[0];
    action = {
      step,
      solution: candidate.match.solution.name,
      supplier: candidate.match.supplier.name,
      integration: { included: "Integration is included in at least one offer", separately_priced: "Integration is priced separately", not_offered: "A system integrator must be engaged" }[candidate.integration],
      acquisition: stage
        ? { model: stage.acquisitionModel, offerId: stage.offerId, explanation: strategy!.explanation }
        : evaluation && { model: evaluation.acquisitionModel, offerId: evaluation.offerId, explanation: evaluation.explanation },
      strategy: strategy && { name: strategy.name, stages: strategy.stages.map((s) => `${s.label}: ${MODEL_NAME[s.acquisitionModel]} from month ${s.startMonth}`) },
    };
  }

  const risks: Recommendation["risks"] = [];
  if (selection) {
    for (const r of selection.candidate.assessment.risks) risks.push({ source: "technical", severity: r.severity, text: r.description });
    for (const n of selection.candidate.supplierNotes) risks.push({ source: "supplier", severity: "medium", text: n });
  }
  for (const g of evaluation?.riskGates ?? []) if (g.status === "warn" || g.status === "fail") risks.push({ source: "financial", severity: g.status === "fail" ? "high" : "medium", text: `${g.name}: ${g.explanation}` });

  return {
    decision,
    provisional: result?.engine.mode === "stub",
    headline:
      decision === "reject" && gates.some((g) => g.id === "technical" && g.status === "fail" && g.consequence === "reject")
        ? `No suitable equipment for “${step}” as specified`
        : decision === "defer" && register.blocking > 0
          ? `Not enough information to decide on “${step}” yet`
          : headlines[decision],
    because: decisive.flatMap((g) => g.findings.slice(0, g.id === "readiness" ? 0 : 1)),
    action,
    risks,
    uncertainties: register.next.map((i) => i.label),
    conditions: [...new Set(gates.flatMap((g) => g.conditions))],
  };
}
