/**
 * Five independent gates. A failure in any gate decides the outcome; strength elsewhere
 * never compensates. The financial gate only relays the finance engine.
 */
import type { Evaluation, SwitchingStrategy, UnderwritingResult } from "@robo/contracts";
import type { DecisionSupport } from "../finance/types";
import { bool, num, str, type Profile } from "../discovery/profile";
import type { Analysis } from "./analysis";
import { CONTROL_RULE, isControlStep } from "./controls";
import { PLANNING_LEAD_MONTHS, atLeast, isShort, meets, missingDemand, percent, rate, share } from "./demand";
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
  | { status: "completed"; result: UnderwritingResult; support?: DecisionSupport }
  | { status: "skipped"; missing: string[] }
  | { status: "failed"; message: string };

export interface Selection { candidate: Shortlisted; evaluation?: Evaluation; strategy?: SwitchingStrategy }

const TITLES: Record<GateId, string> = {
  necessity: "Automation necessity",
  value: "Operational value",
  technical: "Technical feasibility",
  financial: "Financial feasibility",
  readiness: "Deployment readiness",
};

const gate = (id: GateId, status: GateStatus, findings: string[], conditions: string[] = [], consequence?: Consequence): Gate => ({ id, title: TITLES[id], status, findings, conditions, consequence });
const fail = (id: GateId, consequence: Consequence, finding: string, conditions: string[] = []) => gate(id, "fail", [finding], conditions, consequence);

/** What to ask for when typical demand is met but adequacy cannot yet be claimed. */
const demandConditions = (analysis: Analysis) => [
  ...(analysis.demand.peak === undefined ? ["Provide demand in a peak month."] : []),
  ...(analysis.demand.growth === undefined ? ["Provide the expected yearly change in demand."] : []),
  ...(analysis.constraint && !analysis.constraint.certain ? ["Measure the capacity of every step."] : []),
];

function necessity(profile: Profile, analysis: Analysis): Gate {
  const step = profile.steps.find((s) => s.id === analysis.focusStepId);
  const a = analysis.steps.find((s) => s.id === analysis.focusStepId);
  if (!step || !a) return gate("necessity", "unknown", ["No process step has been described."], ["Describe your workflow."]);
  const necessary = str(step.facts, "necessary");
  const tried = str(step.facts, "improvementTried");
  const idea = str(step.facts, "improvementIdea");
  const control = isControlStep(step);
  if (necessary === "no") {
    return control
      ? fail("necessity", "redesign", `“${step.name}” is marked not required, but it is a control activity and is not removed on that basis.`, ["Have the requirement owner confirm or formally withdraw the requirement.", CONTROL_RULE])
      : fail("necessity", "redesign", `The requirement behind “${step.name}” is reported as not needed. Do not automate it.`, ["Get the requirement owner's written confirmation before removing the work."]);
  }
  if (tried === "no") return fail("necessity", "redesign", `“${step.name}” has not been simplified yet. Automating now would lock in the waste.`, [idea ? `Implement: ${idea}.` : "Standardise work, layout and changeovers.", ...(control ? [CONTROL_RULE] : []), "Measure capacity again afterwards."]);

  const throughputLed = !analysis.goal || analysis.goal === "throughput";
  const humanReason = a.signals.some((s) => /staff|safety/i.test(s));
  const { status, shortFromMonth = 0 } = a.outlook;
  if (throughputLed && !a.signals.length) {
    if (analysis.outlook.status === "covered") return fail("necessity", "reject", "The line covers typical, peak and projected demand and no other problem was reported. Automation is not needed.", ["Revisit if demand or staffing changes."]);
    if (analysis.outlook.status === "unverified") {
      return gate("necessity", "unknown", [`Typical demand is met, but that alone does not show the line keeps pace: ${[...missingDemand(analysis.demand), ...(analysis.constraint?.certain ? [] : ["some step capacities"])].join(", ")} not established.`], demandConditions(analysis));
    }
    if (status === "short_future" && shortFromMonth > PLANNING_LEAD_MONTHS) {
      return fail("necessity", "defer", `Adequate today. Projected demand exceeds this step from about month ${shortFromMonth}.`, [`Confirm the growth forecast and reassess by month ${shortFromMonth - PLANNING_LEAD_MONTHS} (our ${PLANNING_LEAD_MONTHS}-month planning lead).`]);
    }
  }
  const evidence = isShort(status) || a.signals.length > 0 || (analysis.goal === "labour" && (num(step.facts, "operatorsPerShift") ?? 0) > 0);
  if (!evidence) return gate("necessity", "unknown", ["No evidence of a problem at this step yet."], [...demandConditions(analysis), "Document what goes wrong, with numbers."]);

  const conditions: string[] = [];
  if (necessary !== "yes") conditions.push(`Confirm the requirement behind “${step.name}”.`);
  if (!str(step.facts, "requirementOwner")) conditions.push("Name the person who owns the requirement.");
  if (!tried) conditions.push("Confirm that simpler, non-robot fixes were exhausted.");
  if (control) conditions.push(CONTROL_RULE);
  if (status === "short_peak") conditions.push("The shortfall appears only at peak demand: compare temporary measures with permanent equipment.");
  if (status === "short_future") conditions.push(`The shortfall is projected, from about month ${shortFromMonth}: confirm the growth forecast before committing.`);
  if (throughputLed && !isShort(status) && humanReason) conditions.push("Capacity is not the reason: justify this on staffing or safety explicitly.");
  const finding =
    status === "short_now" ? `Runs at ${percent(a.load!)} load in a typical month: it cannot meet demand.`
    : status === "short_peak" ? `Runs at ${percent(a.peakLoad!)} load at peak demand (${percent(a.load!)} typical).`
    : status === "short_future" ? `Copes today; projected demand exceeds it from about month ${shortFromMonth}.`
    : `Problem reported: ${a.signals.join("; ") || "manual labour at this step"}.`;
  return gate("necessity", conditions.length ? "conditional" : "pass", [finding], conditions);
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
    if (c.id !== a.id && !meets(c.capacityPerHour!, a.capacityPerHour)) return fail("value", "redesign", `“${c.name}” (${rate(c.capacityPerHour!)}/h) limits the line, not “${a.name}” (${rate(a.capacityPerHour)}/h). Output would not increase.`, [`Address “${c.name}” first.`]);
    if (a.load === undefined) return gate("value", "unknown", ["Demand or operating time is missing."], ["Provide monthly demand and shift pattern."]);
    const { status, shortFromMonth = 0 } = a.outlook;
    const humanReason = a.signals.some((s) => /staff|safety/i.test(s));
    const open = [...(analysis.constraint?.certain ? [] : ["Measure the remaining steps to confirm this is the constraint."]), ...(goal ? [] : ["State your main objective."])];
    if (status === "short_now") {
      return gate("value", open.length ? "conditional" : "pass", [`This is the constraint: typical demand needs ${rate(analysis.requiredPerHour!)}/h and it delivers ${rate(a.capacityPerHour)}/h.`], open);
    }
    if (status === "short_peak") return gate("value", "conditional", [`Output is gained only when demand exceeds ${rate(a.capacityPerHour)}/h, up to ${rate(analysis.peakPerHour!)}/h at peak.`], [...open, "Estimate how many months a year demand is above current capacity."]);
    if (status === "short_future") {
      if (shortFromMonth > PLANNING_LEAD_MONTHS && !humanReason) return fail("value", "defer", `No output to gain yet: capacity is exceeded from about month ${shortFromMonth}.`, [`Reassess by month ${shortFromMonth - PLANNING_LEAD_MONTHS}.`]);
      return gate("value", "conditional", [`Output value depends on the forecast: capacity is exceeded from about month ${shortFromMonth}.`], [...open, "Confirm the growth forecast."]);
    }
    if (humanReason) return gate("value", "conditional", ["No extra output is shown; value rests on staffing or safety."], ["Agree the labour or safety target that justifies it.", ...demandConditions(analysis)]);
    return status === "unverified"
      ? gate("value", "unknown", ["Typical demand is met, but peak and projected demand are not established, so output value cannot be ruled out or confirmed."], demandConditions(analysis))
      : fail("value", "reject", "This step covers typical, peak and projected demand: there is no output to gain.");
  }
  if (goal === "safety") {
    const concern = bool(step.facts, "safetyConcern");
    return concern === undefined ? gate("value", "unknown", ["Safety situation unknown."], ["Assess the ergonomic risk."]) : concern ? gate("value", "pass", ["Removes a reported safety or ergonomic problem."]) : fail("value", "reject", "No safety problem at this step, so no safety value.");
  }
  if (goal === "quality") {
    const defects = num(step.facts, "defectRate");
    if (defects === undefined) return gate("value", "unknown", ["Defect rate unknown."], ["Measure defects at this step."]);
    return defects > 0 ? gate("value", "pass", [`${share(defects)} defects originate here.`]) : fail("value", "reject", "No defects at this step, so no quality value.");
  }
  if (operators === undefined) return gate("value", "unknown", ["Labour at this step is unknown."], ["Count operators per shift."]);
  return operators > 0 ? gate("value", "pass", [`${operators} operator(s) per shift work here.`]) : fail("value", "reject", "No manual labour at this step to relieve.");
}

function technical(matching: Matching, selection: Selection | undefined, analysis: Analysis, control: boolean): Gate {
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
    return gate("technical", "unknown", [`Achievable cycle time of ${candidate.match.solution.name} is not published, so it cannot be confirmed to keep pace.`], [`Obtain a cycle-time test at ${atLeast(r.throughputPerHour)}/h from the supplier.`, ...candidate.assessment.conditions]);
  }
  const published = publishedThroughput(candidate.match, r.application)!;
  const conditions = [...candidate.assessment.conditions];
  // Today's requirement is mandatory; later scenarios and a missing peak stay visible conditions.
  if (analysis.peakPerHour === undefined) conditions.push("Confirm peak demand: cycle time has been checked against typical demand only.");
  if (analysis.highestPerHour !== undefined && !meets(published, analysis.highestPerHour)) conditions.push(`It lists ${rate(published)}/h, below the projected ${atLeast(analysis.highestPerHour)}/h: agree an expansion path.`);
  if (control) conditions.push(CONTROL_RULE);
  const status = candidate.assessment.verdict === "feasible" && !conditions.length ? "pass" : "conditional";
  return gate("technical", status, [`${candidate.match.solution.name} meets the checkable mandatory requirements${analysis.peakPerHour === undefined ? " at typical demand" : " at today's peak"}.`], conditions);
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
    const why = finance.status === "completed" ? finance.support?.processes.find((p) => p.processId === stepId)?.decision.explanation : undefined;
    // The portfolio verdict speaks for this step only when nothing else was submitted.
    if (mine.length === result.evaluations.length && (result.overallVerdict === "reject" || result.overallVerdict === "defer")) {
      return { ...fail("financial", result.overallVerdict, `Finance engine verdict: ${result.overallVerdict}.`), findings: [`Finance engine verdict: ${result.overallVerdict}.`, ...(why ? [why] : [])] };
    }
    if (selection?.strategy) {
      const first = selection.strategy.stages[0]!;
      return gate("financial", "conditional", [why ?? `Recommended by the finance engine: ${selection.strategy.name}.`], [...(placeholder ? ["Re-run underwriting on the live finance engine."] : []), ...first.advanceConditions.map((c) => `Before switching: ${c.description}`)]);
    }
    const evaluation = selection?.evaluation;
    if (!evaluation) {
      const allReject = mine.every((e) => e.verdict === "reject");
      return fail("financial", allReject ? "reject" : "defer", why ?? "No option passes the finance engine's verdict and hard risk gates.", [...new Set(mine.flatMap((e) => e.riskGates.filter((g) => g.status === "fail" && g.hard).map((g) => `${g.name}: ${g.explanation}`)))].slice(0, 6));
    }
    const warnings = evaluation.riskGates.filter((g) => g.status !== "pass" && !(g.status === "not_evaluated" && !g.hard)).map((g) => `${g.name}: ${g.explanation}`);
    const pilot = evaluation.verdict === "pilot" || result.overallVerdict === "pilot";
    const conditions = [...(placeholder ? ["Re-run underwriting on the live finance engine."] : []), ...warnings];
    return gate("financial", pilot || placeholder || warnings.length ? "conditional" : "pass", [why ?? `Finance engine verdict for the preferred option: ${evaluation.verdict}.`], conditions);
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

/**
 * The finance engine's own order, restricted to this step. Single contracts and staged strategies
 * both count; anything ranked below "do nothing" is not permissible.
 */
export function select(matching: Matching, finance: FinanceInput, stepId: string | undefined): Selection | undefined {
  const first = matching.candidates[0];
  const fallback = first && { candidate: first };
  if (finance.status !== "completed") return fallback;
  const { result } = finance;
  const candidateOf = (candidateId: string) => matching.candidates.find((c) => candidateId === candidateIdFor(stepId ?? "", c.match.solution.id));
  for (const entry of [...result.ranking].sort((a, b) => a.rank - b.rank)) {
    if (entry.refType === "do_nothing") break;
    if (entry.refType === "strategy") {
      const strategy = result.strategies.find((s) => s.strategyId === entry.refId);
      const candidate = strategy && candidateOf(strategy.candidateId);
      if (strategy && candidate) return { candidate, strategy };
    } else {
      const evaluation = result.evaluations.find((e) => e.evaluationId === entry.refId);
      const candidate = evaluation && candidateOf(evaluation.candidateId);
      if (candidate && evaluation.status === "evaluated" && (evaluation.verdict === "proceed" || evaluation.verdict === "pilot") && !evaluation.riskGates.some((g) => g.hard && g.status === "fail")) return { candidate, evaluation };
    }
  }
  // Nothing permissible: show the best-ranked technical option without an acquisition model.
  return fallback;
}

export function evaluateGates(profile: Profile, analysis: Analysis, matching: Matching, finance: FinanceInput): { gates: Gate[]; selection?: Selection } {
  const selection = select(matching, finance, analysis.focusStepId);
  return { gates: [necessity(profile, analysis), value(profile, analysis), technical(matching, selection, analysis, Boolean(profile.steps.find((s) => s.id === analysis.focusStepId && isControlStep(s)))), financial(finance, selection, analysis.focusStepId), readiness(profile)], selection };
}

export function decide(gates: Gate[]): Decision {
  const consequences = new Set(gates.filter((g) => g.status === "fail").map((g) => g.consequence));
  for (const severity of ["reject", "redesign", "defer"] as const) if (consequences.has(severity)) return severity;
  if (gates.some((g) => g.status === "unknown")) return "defer";
  return gates.some((g) => g.status === "conditional") ? "pilot" : "proceed";
}
