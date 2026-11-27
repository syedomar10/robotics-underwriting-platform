/**
 * Five independent gates. A failure in any gate decides the outcome; strength elsewhere
 * never compensates. The financial gate only relays the finance engine.
 */
import type { Evaluation, UnderwritingResult } from "@robo/contracts";
import { bool, num, str, type Profile } from "../discovery/profile";
import { percent, type Analysis } from "./analysis";
import { candidateIdFor } from "./underwriting";
import { publishedThroughput, type Matching, type Shortlisted } from "./filtering";

export type Decision = "proceed" | "pilot" | "redesign" | "defer" | "reject";
export type GateId = "necessity" | "value" | "technical" | "financial" | "readiness";
export type GateStatus = "pass" | "conditional" | "fail" | "unknown";
type Consequence = "reject" | "redesign" | "defer";

export interface Gate {
  id: GateId;
  title: string;
  status: GateStatus;
  /** Set when status is "fail". */
  consequence?: Consequence;
  findings: string[];
  /** Must be satisfied before capital is committed. */
  conditions: string[];
  /** Based on placeholder finance output. */
  placeholder?: boolean;
}

export type FinanceInput =
  | { status: "completed"; result: UnderwritingResult }
  | { status: "skipped"; missing: string[] }
  | { status: "failed"; message: string };

export interface Selection { candidate: Shortlisted; evaluation?: Evaluation }

const TITLES: Record<GateId, string> = {
  necessity: "Automation necessity",
  value: "Operational value",
  technical: "Technical feasibility",
  financial: "Financial feasibility",
  readiness: "Deployment readiness",
};

const gate = (id: GateId, status: GateStatus, findings: string[], conditions: string[] = [], consequence?: Consequence): Gate => ({ id, title: TITLES[id], status, findings, conditions, consequence });
const fail = (id: GateId, consequence: Consequence, finding: string, conditions: string[] = []) => gate(id, "fail", [finding], conditions, consequence);

function necessity(profile: Profile, analysis: Analysis): Gate {
  const step = profile.steps.find((s) => s.id === analysis.focusStepId);
  const a = analysis.steps.find((s) => s.id === analysis.focusStepId);
  if (!step || !a) return gate("necessity", "unknown", ["No process step has been described."], ["Describe your workflow."]);
  const necessary = str(step.facts, "necessary");
  const tried = str(step.facts, "improvementTried");
  const idea = str(step.facts, "improvementIdea");
  if (necessary === "no") return fail("necessity", "redesign", `“${step.name}” is not truly required. Remove it.`, [`Eliminate “${step.name}” and confirm output quality holds.`]);
  if (tried === "no") return fail("necessity", "redesign", `“${step.name}” has not been simplified yet. Automating now would lock in the waste.`, [idea ? `Implement: ${idea}.` : "Standardise work, layout and changeovers.", "Measure capacity again afterwards."]);

  const throughputLed = !analysis.goal || analysis.goal === "throughput";
  const humanReason = a.signals.some((s) => /staff|safety/i.test(s));
  const allMeasured = analysis.requiredPerHour !== undefined && analysis.steps.every((s) => s.load !== undefined);
  if (throughputLed && allMeasured && analysis.steps.every((s) => s.load! <= 1) && !a.signals.length) {
    return fail("necessity", "reject", "The line already keeps pace with demand and no other problem was reported. Automation is not needed.", ["Revisit if demand rises or staffing changes."]);
  }
  const evidence = (a.load ?? 0) > 1 || a.signals.length > 0 || (analysis.goal === "labour" && (num(step.facts, "operatorsPerShift") ?? 0) > 0);
  if (!evidence) return gate("necessity", "unknown", ["No evidence of a problem at this step yet."], ["Document what goes wrong, with numbers."]);

  const conditions: string[] = [];
  if (necessary !== "yes") conditions.push(`Prove that “${step.name}” must exist.`);
  if (!str(step.facts, "requirementOwner")) conditions.push("Name the person who owns the requirement.");
  if (!tried) conditions.push("Confirm that simpler, non-robot fixes were exhausted.");
  if (throughputLed && a.load !== undefined && a.load <= 1 && humanReason) conditions.push("Capacity is not the reason: justify this on staffing or safety explicitly.");
  const findings = [(a.load ?? 0) > 1 ? `Runs at ${percent(a.load!)} load: it cannot meet demand.` : `Problem reported: ${a.signals.join("; ") || "manual labour at this step"}.`];
  return gate("necessity", conditions.length ? "conditional" : "pass", findings, conditions);
}

function value(profile: Profile, analysis: Analysis): Gate {
  const step = profile.steps.find((s) => s.id === analysis.focusStepId);
  const a = analysis.steps.find((s) => s.id === analysis.focusStepId);
  if (!step || !a) return gate("value", "unknown", ["No focus step."]);
  const goal = analysis.goal;
  const operators = num(step.facts, "operatorsPerShift");

  if (!goal || goal === "throughput") {
    const c = analysis.steps.find((s) => s.id === analysis.constraint?.stepId);
    if (!c || a.capacityPerHour === undefined) return gate("value", "unknown", ["Capacity of this step is not measured, so its effect on output is unknown."], ["Measure units per hour at each step."]);
    if (c.id !== a.id && a.capacityPerHour > c.capacityPerHour!) return fail("value", "redesign", `“${c.name}” (${c.capacityPerHour}/h) limits the line, not “${a.name}” (${a.capacityPerHour}/h). Output would not increase.`, [`Address “${c.name}” first.`]);
    if (a.load === undefined) return gate("value", "unknown", ["Demand or operating time is missing."], ["Provide monthly demand and shift pattern."]);
    if (a.load <= 1) {
      return a.signals.some((s) => /staff|safety/i.test(s))
        ? gate("value", "conditional", ["No extra output to gain; value rests on staffing or safety."], ["Agree the labour or safety target that justifies it."])
        : fail("value", "reject", "This step already keeps pace with demand: there is no output to gain.");
    }
    const conditions = [...(analysis.constraint?.certain ? [] : ["Measure the remaining steps to confirm this is the constraint."]), ...(goal ? [] : ["State your main objective."])];
    return gate("value", conditions.length ? "conditional" : "pass", [`This is the constraint: closing the gap lets the line meet ${analysis.requiredPerHour}/h.`], conditions);
  }
  if (goal === "safety") {
    const concern = bool(step.facts, "safetyConcern");
    return concern === undefined ? gate("value", "unknown", ["Safety situation unknown."], ["Assess the ergonomic risk."]) : concern ? gate("value", "pass", ["Removes a reported safety or ergonomic problem."]) : fail("value", "reject", "No safety problem at this step, so no safety value.");
  }
  if (goal === "quality") {
    const defects = num(step.facts, "defectRate");
    if (defects === undefined) return gate("value", "unknown", ["Defect rate unknown."], ["Measure defects at this step."]);
    return defects > 0 ? gate("value", "pass", [`${percent(defects)} defects originate here.`]) : fail("value", "reject", "No defects at this step, so no quality value.");
  }
  if (operators === undefined) return gate("value", "unknown", ["Labour at this step is unknown."], ["Count operators per shift."]);
  return operators > 0 ? gate("value", "pass", [`${operators} operator(s) per shift work here.`]) : fail("value", "reject", "No manual labour at this step to relieve.");
}

function technical(matching: Matching, selection: Selection | undefined): Gate {
  switch (matching.status) {
    case "unknown_task":
    case "unavailable":
      return gate("technical", "unknown", [matching.message]);
    case "no_category":
    case "no_coverage":
      return fail("technical", "defer", matching.message, ["Obtain a proposal from a system integrator."]);
    case "all_excluded":
      return fail("technical", "reject", `${matching.message} ${matching.excluded.map((e) => `${e.solutionName}: ${e.reasons.join("; ")}`).join(". ")}`, ["Change the requirement or wait for suitable equipment."]);
  }
  const candidate = selection?.candidate;
  if (!candidate) return gate("technical", "unknown", ["No candidate selected."]);
  const r = matching.requirements;
  if (r.throughputPerHour === undefined || (r.needsPayload && r.payloadKg === undefined)) {
    return gate("technical", "unknown", ["A mandatory requirement is missing, so suitability cannot be confirmed."], candidate.assessment.conditions);
  }
  if (publishedThroughput(candidate.match, r.application) === undefined) {
    return gate("technical", "unknown", [`Achievable cycle time of ${candidate.match.solution.name} is not published, so it cannot be confirmed to keep pace.`], [`Obtain a cycle-time test at ${Math.ceil(r.throughputPerHour)}/h from the supplier.`, ...candidate.assessment.conditions]);
  }
  const status = candidate.assessment.verdict === "feasible" ? "pass" : "conditional";
  return gate("technical", status, [`${candidate.match.solution.name} meets the checkable mandatory requirements.`], candidate.assessment.conditions);
}

function financial(finance: FinanceInput, selection: Selection | undefined, stepId: string | undefined): Gate {
  if (finance.status === "skipped") return gate("financial", "unknown", ["Not underwritten: required inputs are missing."], finance.missing.map((m) => `Provide ${m}.`));
  if (finance.status === "failed") return gate("financial", "unknown", [finance.message], ["Re-run when the finance engine is available."]);
  const { result } = finance;
  const placeholder = result.engine.mode === "stub";
  const build = (): Gate => {
    if (result.status === "failed" || result.status === "insufficient_data" || result.overallVerdict === "insufficient_data") {
      return gate("financial", "unknown", ["The finance engine reports insufficient data."], result.dataRequests.map((d) => d.reason));
    }
    const mine = result.evaluations.filter((e) => e.candidateId.startsWith(`cand-${stepId}-`));
    if (!mine.some((e) => e.status === "evaluated")) {
      return gate("financial", "unknown", ["No option at this step could be underwritten."], ["Obtain a priced quote for a suitable solution.", ...result.dataRequests.map((d) => d.reason)]);
    }
    // The portfolio verdict speaks for this step only when nothing else was submitted.
    if (mine.length === result.evaluations.length && (result.overallVerdict === "reject" || result.overallVerdict === "defer")) {
      return fail("financial", result.overallVerdict, `Finance engine verdict: ${result.overallVerdict}.`);
    }
    const evaluation = selection?.evaluation;
    if (!evaluation) {
      const allReject = mine.every((e) => e.verdict === "reject");
      return fail("financial", allReject ? "reject" : "defer", "No option passes the finance engine's verdict and hard risk gates.", mine.flatMap((e) => e.riskGates.filter((g) => g.status === "fail").map((g) => `${g.name}: ${g.explanation}`)));
    }
    const warnings = evaluation.riskGates.filter((g) => g.status !== "pass").map((g) => `${g.name}: ${g.explanation}`);
    const pilot = evaluation.verdict === "pilot" || result.overallVerdict === "pilot";
    const conditions = [...(placeholder ? ["Re-run underwriting on the live finance engine."] : []), ...warnings];
    return gate("financial", pilot || placeholder || warnings.length ? "conditional" : "pass", [`Finance engine verdict for the preferred option: ${evaluation.verdict}.`], conditions);
  };
  return { ...build(), placeholder };
}

function readiness(profile: Profile): Gate {
  const checks: [string, string, string][] = [
    ["site.internalOwner", "Internal project owner", "Appoint an internal owner."],
    ["site.consistentProduct", "Consistent product presentation", "Make product presentation consistent."],
    ["site.powerAvailable", "Power supply", "Arrange the power supply."],
    ["site.staffInformed", "Team involvement", "Involve operators and their representatives."],
  ];
  const findings: string[] = [];
  const conditions: string[] = [];
  for (const [key, label, action] of checks) {
    const v = bool(profile.facts, key);
    findings.push(`${label}: ${v === undefined ? "unknown" : v ? "ready" : "not ready"}`);
    if (v !== true) conditions.push(v === undefined ? `Confirm: ${label.toLowerCase()}.` : action);
  }
  if (num(profile.facts, "site.availableAreaM2") === undefined) conditions.push("Measure the free floor area.");
  if (bool(profile.facts, "site.consistentProduct") === false) return { ...gate("readiness", "fail", findings, conditions, "redesign") };
  if (bool(profile.facts, "site.internalOwner") === false) return { ...gate("readiness", "fail", findings, conditions, "defer") };
  return gate("readiness", conditions.length ? "conditional" : "pass", findings, conditions);
}

/** Best option in the finance engine's own order, restricted to options it did not turn down. */
export function select(matching: Matching, finance: FinanceInput, stepId: string | undefined): Selection | undefined {
  const first = matching.candidates[0];
  if (finance.status !== "completed") return first && { candidate: first };
  const { result } = finance;
  const rank = (e: Evaluation) => result.ranking.find((r) => r.refId === e.evaluationId)?.rank ?? Number.MAX_SAFE_INTEGER;
  const candidateOf = (e: Evaluation) => matching.candidates.find((c) => e.candidateId === candidateIdFor(stepId ?? "", c.match.solution.id));
  const best = result.evaluations
    .filter((e) => e.status === "evaluated" && (e.verdict === "proceed" || e.verdict === "pilot") && !e.riskGates.some((g) => g.hard && g.status === "fail") && candidateOf(e))
    .sort((a, b) => rank(a) - rank(b))[0];
  return best ? { candidate: candidateOf(best)!, evaluation: best } : first && { candidate: first };
}

export function evaluateGates(profile: Profile, analysis: Analysis, matching: Matching, finance: FinanceInput): { gates: Gate[]; selection?: Selection } {
  const selection = select(matching, finance, analysis.focusStepId);
  return { gates: [necessity(profile, analysis), value(profile, analysis), technical(matching, selection), financial(finance, selection, analysis.focusStepId), readiness(profile)], selection };
}

export function decide(gates: Gate[]): Decision {
  const consequences = new Set(gates.filter((g) => g.status === "fail").map((g) => g.consequence));
  for (const severity of ["reject", "redesign", "defer"] as const) if (consequences.has(severity)) return severity;
  if (gates.some((g) => g.status === "unknown")) return "defer";
  return gates.some((g) => g.status === "conditional") ? "pilot" : "proceed";
}
