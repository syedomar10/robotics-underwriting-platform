/**
 * Uncertainty register. Impact is not scored: it is tested. For each input we re-run the
 * deterministic assessment with other plausible values and record what flips.
 * blocking: no valid assessment without it. decision_changing: a plausible value alters the
 * outcome, or it feeds a financial gate only the finance engine can test. low: nothing we
 * tested changes.
 */
import type { HandoffParams, SolutionMatch, UnderwritingResult } from "@robo/contracts";
import { GLOBAL_FIELDS, STEP_FIELDS, globalField, stepField, type FieldDef } from "../discovery/fields";
import { num, type Fact, type Profile, type Step } from "../discovery/profile";
import { analyze, type Analysis } from "./analysis";
import { isControlStep } from "./controls";
import { atLeast, type CapacityStatus } from "./demand";
import { filterPool, isPriced, publishedThroughput, toRequirements, GRIPPER_PAYLOAD_FACTOR, type Matching } from "./filtering";
import { decide, evaluateGates, type Decision, type Gate } from "./gates";
import { stepForSolution } from "./preselection";

export type Impact = "blocking" | "decision_changing" | "low";
export type State = "confirmed" | "assumption" | "unknown";
export type Effort = "ask" | "measure" | "verify";

export interface RegisterItem {
  id: string;
  /** Field to answer, when the item can be answered directly. */
  field?: { key: string; stepId?: string };
  label: string;
  state: State;
  value?: string;
  impact: Impact;
  /** What flips, or why it matters. */
  effects: string[];
  effort: Effort;
  howToGet: string;
}

export interface Register {
  items: RegisterItem[];
  /** The few things to obtain next, most decisive and cheapest first. */
  next: RegisterItem[];
  blocking: number;
}

const EFFORT_TEXT: Record<Effort, string> = { ask: "Answer from what you know", measure: "Measure on the shop floor", verify: "Trial, test or written quote" };
const EFFORT_BY_KEY: Record<string, Effort> = {
  capacityPerHour: "measure", cycleTimeSec: "measure", defectRate: "measure", downtimeShare: "measure", "site.itemWeightKg": "measure", "site.availableAreaM2": "measure",
  necessary: "verify", improvementTried: "verify", "site.consistentProduct": "verify", "site.preparationCost": "verify", labourSavedShare: "verify",
};
/** Inputs that feed financial gates or cash flows. Only the finance engine can test their effect. */
const FINANCE_FED: Record<string, string> = {
  "finance.availableCapital": "Feeds the finance engine's capital commitment gate",
  "finance.currentCash": "Feeds the finance engine's liquidity gate",
  "finance.minCashReserve": "Sets the liquidity floor the finance engine tests",
  "line.demandSecuredMonths": "Determines how long a commitment is safe",
  "site.preparationCost": "A one-time cost outside offers that the finance engine would include",
  "line.annualDemandGrowth": "Drives the future volumes the finance engine values",
};
const OUTLOOK: Record<CapacityStatus, string> = { short_now: "short today", short_peak: "short at peak", short_future: "short in the future", covered: "covered", unverified: "not established", unknown: "unknown" };

interface Options { focusStepId?: string; preselected?: HandoffParams; finance?: UnderwritingResult }

interface Snapshot { decision: Decision; focus?: string; shortlist: string[]; gates: Gate[]; matching: Matching; analysis: Analysis }

/** The operational outcome, with the financial gate left out because we never recompute it. */
function snapshot(profile: Profile, pool: SolutionMatch[], options: Options): Snapshot {
  const chosen = options.preselected && pool.find((m) => m.solution.id === options.preselected!.solutionId);
  const focus = options.focusStepId ?? (chosen ? stepForSolution(profile, chosen.solution.applications) : undefined);
  const analysis = analyze(profile, focus);
  const step = profile.steps.find((s) => s.id === analysis.focusStepId);
  const matching = filterPool(toRequirements(profile, analysis), chosen ? [chosen] : pool, { stepIsOther: step?.facts.application?.value === "other" });
  const gates = evaluateGates(profile, analysis, matching, { status: "skipped", missing: [] }).gates.filter((g) => g.id !== "financial");
  return { decision: decide(gates), focus: step?.name, shortlist: matching.candidates.map((c) => c.match.solution.name).sort(), gates, matching, analysis };
}

function flips(base: Snapshot, other: Snapshot): string[] {
  const out: string[] = [];
  if (other.focus !== base.focus) out.push(`the step to act on moves from “${base.focus}” to “${other.focus}”`);
  if (other.decision !== base.decision) out.push(`the operational decision changes from ${base.decision} to ${other.decision}`);
  const gained = other.shortlist.filter((s) => !base.shortlist.includes(s));
  const lost = base.shortlist.filter((s) => !other.shortlist.includes(s));
  if (other.focus === base.focus) {
    const before = base.analysis.outlook.status;
    const after = other.analysis.outlook.status;
    if (before !== after && before !== "unverified" && before !== "unknown") out.push(`the capacity outlook changes from ${OUTLOOK[before]} to ${OUTLOOK[after]}`);
    if (lost.length) out.push(lost.length === 1 ? `${lost[0]} no longer fits` : `${lost.length} solutions no longer fit`);
    if (gained.length) out.push(gained.length === 1 ? `${gained[0]} becomes eligible` : `${gained.length} more solutions become eligible`);
    for (const g of other.gates) {
      const before = base.gates.find((x) => x.id === g.id)!.status;
      if (g.status !== before && (g.status === "fail" || before === "fail")) out.push(`${g.title} turns from ${before} to ${g.status}`);
    }
  }
  return out;
}

const show = (def: FieldDef, v: Fact["value"]) => (def.type === "fraction" && typeof v === "number" ? `${Math.round(v * 1000) / 10} %` : fmt(v));
const fmt = (v: unknown) => (typeof v === "boolean" ? (v ? "yes" : "no") : typeof v === "number" ? v.toLocaleString("en-GB") : String(v).replace(/_/g, " "));

function withValue(profile: Profile, key: string, stepId: string | undefined, value: Fact["value"]): Profile {
  const next = structuredClone(profile);
  const facts = stepId ? next.steps.find((s) => s.id === stepId)!.facts : next.facts;
  facts[key] = { value, origin: "edited" };
  return next;
}

/** Plausible alternatives for one input. These test ranges are ours and are shown with each finding. */
function alternatives(profile: Profile, def: FieldDef, step: Step | undefined, base: Snapshot): Fact["value"][] {
  const facts = step ? step.facts : profile.facts;
  const known = facts[def.key]?.value;
  if (typeof known === "number") {
    const around = (d: number) => [Math.round(known * (1 - d) * 100) / 100, Math.round(known * (1 + d) * 100) / 100];
    if (def.key === "line.monthlyDemand") return [num(profile.facts, "line.monthlyDemandLow") ?? around(0.2)[0]!, num(profile.facts, "line.monthlyDemandHigh") ?? around(0.2)[1]!];
    if (def.key === "capacityPerHour") return around(0.15);
    if (def.key === "line.annualDemandGrowth") return [Math.round((known - 0.05) * 1000) / 1000, Math.round((known + 0.05) * 1000) / 1000];
    if (def.key === "site.itemWeightKg" || def.key === "site.availableAreaM2") return around(0.25);
    return [];
  }
  if (known !== undefined) return [];
  if (def.type === "bool") return [true, false];
  if (def.type === "enum" && ["necessary", "improvementTried", "goal.primary"].includes(def.key)) return (def.options ?? []).filter((o) => o !== "unsure");
  if (def.key === "line.annualDemandGrowth") return [0, 0.1];
  const typical = num(profile.facts, "line.monthlyDemand");
  if (def.key === "line.monthlyDemandHigh" && typical) return [typical, Math.round(typical * 1.2)];
  if (def.key === "site.availableAreaM2") {
    const sizes = base.matching.candidates.map((c) => c.match.solution.capabilities.footprintM2).filter((x): x is number => x !== undefined);
    return sizes.length ? [Math.min(...sizes) - 0.5, Math.max(...sizes)] : [];
  }
  return [];
}

export function buildRegister(profile: Profile, pool: SolutionMatch[], options: Options = {}): Register {
  const base = snapshot(profile, pool, options);
  const analysis = analyze(profile, options.focusStepId);
  const focus = profile.steps.find((s) => s.name === base.focus);
  const throughputLed = !analysis.goal || analysis.goal === "throughput";
  const items: RegisterItem[] = [];

  const mandatory = (key: string, step: Step | undefined): string | undefined => {
    if (["line.monthlyDemand", "line.shiftsPerDay", "line.hoursPerShift", "line.operatingDaysPerYear"].includes(key)) return "Without it the required pace and the bottleneck cannot be established";
    if ((key === "line.monthlyDemandHigh" || key === "line.annualDemandGrowth") && throughputLed && base.analysis.outlook.status === "unverified") return "Typical demand is met, but without this the line cannot be said to keep pace";
    if (key === "capacityPerHour" && step && throughputLed && !step.facts.cycleTimeSec) return "Without every step's capacity the constraint cannot be located with certainty";
    if (key === "application" && step?.id === focus?.id) return "Without the task type no solution can be matched";
    if (key === "site.itemWeightKg" && base.matching.requirements.needsPayload) return "Payload is mandatory: no robot can be confirmed without it";
    if (key === "operatorsPerShift" && step?.id === focus?.id) return "Required to underwrite the investment";
    if (["line.labourCostPerHour", "finance.currency", "finance.horizonMonths", "finance.riskTolerance", "company.country"].includes(key)) return "Required to underwrite the investment";
    return undefined;
  };

  const consider = (def: FieldDef, step?: Step) => {
    const facts = step ? step.facts : profile.facts;
    const fact = facts[def.key];
    const label = step ? `${step.name}: ${def.label}` : def.label;
    const effort = EFFORT_BY_KEY[def.key] ?? "ask";
    const control = def.key === "necessary" && step !== undefined && isControlStep(step);
    const effects: string[] = [];
    for (const value of alternatives(profile, def, step, base)) {
      const changed = flips(base, snapshot(withValue(profile, def.key, step?.id, value), pool, options));
      if (changed.length) effects.push(`If it is ${show(def, value)}: ${changed.join("; ")}.`);
    }
    const missing = fact === undefined ? mandatory(def.key, step) : undefined;
    const fed = FINANCE_FED[def.key];
    const impact: Impact = missing ? "blocking" : effects.length || (fed && !fact) ? "decision_changing" : "low";
    // Unknown details that change nothing are not worth the customer's time.
    if (!fact && impact === "low") return;
    items.push({
      id: `${step?.id ?? ""}:${def.key}`, field: { key: def.key, stepId: step?.id }, label,
      state: fact ? "confirmed" : "unknown", value: fact ? show(def, fact.value) : undefined, impact,
      effects: missing ? [missing, ...effects] : effects.length ? effects : fed && !fact ? [fed] : [],
      effort, howToGet: control ? "Written confirmation from the requirement owner; the control stays in place meanwhile" : EFFORT_TEXT[effort],
    });
  };

  if (!profile.steps.length) {
    items.push({ id: "steps", label: "Production workflow", state: "unknown", impact: "blocking", effects: ["Nothing can be assessed without the process steps"], effort: "ask", howToGet: EFFORT_TEXT.ask });
  }
  for (const def of GLOBAL_FIELDS) consider(def);
  for (const step of profile.steps) {
    for (const def of STEP_FIELDS) {
      if (def.key === "cycleTimeSec" || (def.key === "capacityPerHour" && step.facts.cycleTimeSec)) continue;
      // Judgement questions only matter for the step under evaluation.
      if (step.id !== focus?.id && !["capacityPerHour", "necessary"].includes(def.key)) continue;
      consider(def, step);
    }
  }

  // Facts only a supplier can provide.
  const { matching } = base;
  const rate = matching.requirements.throughputPerHour;
  if (matching.candidates.length) {
    const unrated = matching.candidates.filter((c) => publishedThroughput(c.match, matching.requirements.application) === undefined);
    if (unrated.length) {
      const all = unrated.length === matching.candidates.length;
      items.push({ id: "cycle-time", label: `Achievable cycle time (${unrated.length} shortlisted solution(s) publish none)`, state: "unknown", impact: all ? "blocking" : "decision_changing", effects: [all ? "No shortlisted solution can be confirmed to keep pace" : "Any of these could drop out after a test"], effort: "verify", howToGet: `Ask the supplier for a cycle-time test${rate ? ` at ${atLeast(rate)}/h` : ""}` });
    }
    if (!matching.candidates.some((c) => isPriced(c.match))) {
      items.push({ id: "quote", label: "Price and contract terms", state: "unknown", impact: "blocking", effects: ["No shortlisted solution has a price, so nothing can be underwritten"], effort: "verify", howToGet: "Request written quotes for every acquisition model" });
    } else if (matching.candidates.some((c) => c.match.offers.some((o) => o.priceStatus === "indicative"))) {
      items.push({ id: "binding-quote", label: "Binding prices and integration cost", state: "assumption", value: "Indicative offers", impact: "decision_changing", effects: ["Binding terms can change which acquisition model is preferred; the finance engine must re-run"], effort: "verify", howToGet: "Request written quotes" });
    }
  }

  const assume = (id: string, label: string, value: string, why: string, impact: Impact = "low") => items.push({ id, label, state: "assumption", value, impact, effects: [why], effort: "verify", howToGet: EFFORT_TEXT.verify });
  if (matching.requirements.payloadKg) assume("gripper", "Gripper weight allowance", `${GRIPPER_PAYLOAD_FACTOR} × item weight`, "Our engineering default; the real gripper may weigh more or less");
  if (focus && !focus.facts.labourSavedShare) {
    items.push({ id: "labour-share", field: { key: "labourSavedShare", stepId: focus.id }, label: `${focus.name}: operator time a robot would save`, state: "assumption", value: "50 / 70 / 85 %", impact: "decision_changing", effects: ["Drives the labour benefit; this is our screening default, not your data"], effort: "verify", howToGet: "Task study with the operators" });
    assume("ramp-up", "Ramp-up after go-live", "1 / 2 / 4 months", "Screening default sent to the finance engine");
  }
  for (const a of analysis.steps) a.assumptions.forEach((text, i) => assume(`${a.id}-a${i}`, a.name, "Derived", text));

  // Sensitivities come from the finance engine; we only report where the sign of value flips.
  const result = options.finance;
  const evaluation = result?.evaluations.find((e) => e.status === "evaluated" && focus && e.candidateId.startsWith(`cand-${focus.id}-`) && (e.verdict === "proceed" || e.verdict === "pilot"));
  if (result && evaluation) {
    const stub = result.engine.mode === "stub" ? " (placeholder)" : "";
    for (const s of evaluation.sensitivities) {
      if (Math.sign(s.npvAtLow) === Math.sign(s.npvAtHigh)) continue;
      const threshold = evaluation.reverseDcf.find((r) => r.driver === s.driver);
      items.push({ id: `fin-${s.driver}`, label: `Finance engine${stub}: ${s.driver.replace(/_/g, " ")}`, state: "assumption", value: threshold ? `${threshold.assumedValue} assumed` : undefined, impact: "decision_changing", effects: [`Value turns from positive to negative across its tested range${threshold?.requiredValue != null ? `; it must be ${threshold.direction.replace("_", " ")} ${threshold.requiredValue} ${threshold.unit}` : ""}`], effort: "verify", howToGet: "Confirm with measured data or a pilot" });
    }
  }

  const weight: Record<Impact, number> = { blocking: 0, decision_changing: 1, low: 2 };
  const effortWeight: Record<Effort, number> = { ask: 0, measure: 1, verify: 2 };
  const stateWeight: Record<State, number> = { unknown: 0, assumption: 1, confirmed: 2 };
  const outcomeFlip = (i: RegisterItem) => (i.effects.some((e) => e.includes("decision changes")) ? 0 : 1);
  items.sort((a, b) => weight[a.impact] - weight[b.impact] || stateWeight[a.state] - stateWeight[b.state] || outcomeFlip(a) - outcomeFlip(b) || effortWeight[a.effort] - effortWeight[b.effort]);
  return { items, next: items.filter((i) => i.impact !== "low").slice(0, 4), blocking: items.filter((i) => i.impact === "blocking").length };
}

/** The question behind a register item, if the customer can answer it here. */
export const fieldDef = (item: RegisterItem) => (item.field ? (item.field.stepId ? stepField(item.field.key) : globalField(item.field.key)) : undefined);
