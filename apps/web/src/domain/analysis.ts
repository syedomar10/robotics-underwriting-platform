/**
 * Theory of Constraints plus the five-step engineering algorithm, deterministic on purpose:
 * the same facts always give the same diagnosis, and every finding can be traced.
 */
import { bool, findStep, num, str, type Profile, type Step } from "../discovery/profile";
import { CONTROL_RULE, isControlStep } from "./controls";
import { assessCapacity, availableHoursPerYear, isShort, missingDemand, percent, projected, rate, readDemand, scenarios, share, type Coverage, type Demand, type Scenario } from "./demand";

export { availableHoursPerYear, percent } from "./demand";

export interface StepAnalysis {
  id: string;
  name: string;
  /** Good units per hour, unrounded. */
  capacityPerHour?: number;
  /** Required rate divided by capacity, for a typical month. Above 1 = cannot keep up. */
  load?: number;
  peakLoad?: number;
  /** Projected peak (or typical, if no peak given) at the end of the horizon. */
  futureLoad?: number;
  outlook: Coverage;
  operatorHoursPerYear?: number;
  signals: string[];
  assumptions: string[];
}

export type PrincipleStatus = "passed" | "action" | "open" | "blocked";
export interface Principle { number: 1 | 2 | 3 | 4 | 5; title: string; status: PrincipleStatus; finding: string; ask?: string }

export interface Analysis {
  goal: string | undefined;
  demand: Demand;
  scenarios: Scenario[];
  requiredPerHour?: number;
  /** Only when a peak month was given. */
  peakPerHour?: number;
  /** What equipment must cover today: peak if known, otherwise typical. */
  designPerHour?: number;
  /** The highest rate in any scenario. */
  highestPerHour?: number;
  /** The line as a whole, judged on its slowest measured step. */
  outlook: Coverage & { breakEvenGrowth?: number };
  steps: StepAnalysis[];
  constraint?: { stepId: string; certain: boolean; shortfall: boolean };
  requestedStepId?: string;
  recommendedStepId?: string;
  focusStepId?: string;
  challenge?: { title: string; reasons: string[] };
  /** Set when the evidence supports the customer's own choice. */
  validation?: { title: string; reasons: string[] };
  principles: Principle[];
}

function analyseStep(profile: Profile, step: Step, demand: Demand): StepAnalysis {
  const facts = step.facts;
  const assumptions: string[] = [];
  let capacity = num(facts, "capacityPerHour");
  const cycle = num(facts, "cycleTimeSec");
  if (!capacity && cycle) {
    const stations = num(facts, "stations");
    capacity = (3600 / cycle) * (stations ?? 1);
    if (!stations) assumptions.push("Capacity assumes one station, since the number was not given");
    const downtime = num(facts, "downtimeShare");
    if (downtime) {
      capacity *= 1 - downtime;
      assumptions.push("Capacity derived from cycle time, reduced by the stated stoppage time");
    } else assumptions.push("Capacity derived from cycle time without stoppages");
  }
  const quality = num(facts, "defectRate");
  if (capacity && quality) {
    capacity *= 1 - quality;
    assumptions.push("Good output is capacity less defects, assuming the stated capacity counts defective units");
  }
  const operators = num(facts, "operatorsPerShift");
  const hours = availableHoursPerYear(profile);
  const signals: string[] = [];
  if (str(facts, "problem")) signals.push(str(facts, "problem")!);
  if (bool(facts, "staffingDifficulty")) signals.push("Hard to staff");
  if (bool(facts, "safetyConcern")) signals.push("Safety or ergonomic concern");
  if (quality) signals.push(`${share(quality)} defects`);
  const measured = capacity || undefined;
  const against = (v: number | undefined) => (measured && v !== undefined ? v / measured : undefined);
  const design = demand.peak ?? demand.typical;
  return {
    id: step.id,
    name: step.name,
    capacityPerHour: measured,
    load: against(demand.typical),
    peakLoad: against(demand.peak),
    futureLoad: against(demand.growth !== undefined && demand.horizonMonths && design !== undefined ? projected(design, demand.growth, demand.horizonMonths) : undefined),
    outlook: assessCapacity(measured, demand),
    operatorHoursPerYear: operators !== undefined && hours ? operators * hours : undefined,
    signals,
    assumptions,
  };
}

/** Relevance of a step for goals other than throughput. */
function humanValue(step: Step, a: StepAnalysis, goal: string | undefined): number {
  const safety = bool(step.facts, "safetyConcern") ? 1 : 0;
  const staffing = bool(step.facts, "staffingDifficulty") ? 1 : 0;
  const defects = num(step.facts, "defectRate") ?? 0;
  const operators = num(step.facts, "operatorsPerShift") ?? 0;
  if (goal === "safety") return safety * 1000 + operators;
  if (goal === "quality") return defects * 1000 + (str(step.facts, "problem") ? 1 : 0);
  return operators * 10 + staffing * 8 + safety * 5 + (isShort(a.outlook.status) ? 3 : 0);
}

export function analyze(profile: Profile, focusOverride?: string): Analysis {
  const demand = readDemand(profile);
  const list = scenarios(demand);
  const goal = str(profile.facts, "goal.primary");
  const steps = profile.steps.map((s) => analyseStep(profile, s, demand));

  // Constraint: lowest good-output capacity, which also carries the highest load.
  const measured = steps.filter((s) => s.capacityPerHour !== undefined).sort((a, b) => a.capacityPerHour! - b.capacityPerHour!);
  const bottleneck = measured[0];
  const allMeasured = measured.length === steps.length && steps.length > 0;
  const coverage = assessCapacity(bottleneck?.capacityPerHour, demand, allMeasured);
  const design = demand.peak ?? demand.typical;
  const breakEvenGrowth =
    demand.growth === undefined && demand.horizonMonths && bottleneck && design !== undefined && bottleneck.capacityPerHour! > design
      ? Math.pow(bottleneck.capacityPerHour! / design, 12 / demand.horizonMonths) - 1
      : undefined;
  const constraint = bottleneck && { stepId: bottleneck.id, certain: allMeasured && steps.length > 1, shortfall: isShort(coverage.status) };

  const requestedName = str(profile.facts, "goal.requestedStep");
  const requested = requestedName ? findStep(profile, requestedName) : undefined;

  const throughputLed = goal === undefined || goal === "throughput";
  let recommended: string | undefined;
  if (throughputLed && constraint) recommended = constraint.stepId;
  else {
    const ranked = profile.steps
      .map((s, i) => ({ id: s.id, value: humanValue(s, steps[i]!, goal) }))
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value);
    // A tie goes to the customer's own choice.
    const top = ranked[0];
    recommended = top && ranked.some((r) => r.id === requested?.id && r.value === top.value) ? requested!.id : top?.id;
  }

  const focusStepId = (focusOverride && steps.some((s) => s.id === focusOverride) ? focusOverride : undefined) ?? recommended ?? requested?.id ?? steps[0]?.id;
  const byId = (id: string | undefined) => steps.find((s) => s.id === id);

  let challenge: Analysis["challenge"];
  const wanted = byId(requested?.id);
  const better = byId(recommended);
  if (wanted && better && wanted.id !== better.id) {
    const reasons: string[] = [];
    if (throughputLed) {
      if (better.load !== undefined && wanted.load !== undefined) {
        const loads = (s: StepAnalysis) => `${percent(s.load!)} at typical demand${s.peakLoad !== undefined ? ` and ${percent(s.peakLoad)} at peak` : ""}`;
        reasons.push(`“${better.name}” runs at ${loads(better)}; “${wanted.name}” at ${loads(wanted)}.`);
      } else {
        reasons.push(`“${better.name}” manages ${rate(better.capacityPerHour!)}/h, the lowest measured capacity.`);
      }
      reasons.push(`Speeding up “${wanted.name}” would not raise line output while “${better.name}” is the slowest step.`);
      if (!constraint?.certain) reasons.push("This is provisional: not every step has a measured capacity yet.");
    } else {
      reasons.push(`For your objective (${goal}), “${better.name}” shows more at stake than “${wanted.name}”.`);
      if (better.signals.length) reasons.push(`Evidence at “${better.name}”: ${better.signals.join("; ")}.`);
    }
    challenge = { title: `You may be about to automate the wrong step`, reasons };
  }

  let validation: Analysis["validation"];
  if (wanted && better && wanted.id === better.id) {
    if (throughputLed && constraint?.shortfall) {
      const when = coverage.status === "short_now" ? "already at typical demand" : coverage.status === "short_peak" ? "at peak demand" : `from about month ${coverage.shortFromMonth}`;
      validation = { title: "Your choice holds up", reasons: [`“${wanted.name}” is ${constraint.certain ? "the measured" : "the likely"} constraint and falls short ${when}.`] };
    } else if (!throughputLed) {
      validation = { title: "Your choice holds up", reasons: [`For your objective (${goal}), “${wanted.name}” has the most at stake.`] };
    }
  }

  return {
    goal, demand, scenarios: list, validation,
    requiredPerHour: demand.typical,
    peakPerHour: demand.peak,
    designPerHour: design,
    highestPerHour: list.length ? Math.max(...list.map((s) => s.requiredPerHour)) : undefined,
    outlook: { ...coverage, breakEvenGrowth },
    steps, constraint,
    requestedStepId: requested?.id, recommendedStepId: recommended, focusStepId, challenge,
    principles: fiveSteps(profile, steps, focusStepId, demand),
  };
}

function fiveSteps(profile: Profile, steps: StepAnalysis[], focusId: string | undefined, demand: Demand): Principle[] {
  const step = profile.steps.find((s) => s.id === focusId);
  const a = steps.find((s) => s.id === focusId);
  if (!step || !a) return [];
  const owner = str(step.facts, "requirementOwner");
  const necessary = str(step.facts, "necessary");
  const tried = str(step.facts, "improvementTried");
  const idea = str(step.facts, "improvementIdea");
  const control = isControlStep(step);

  const question: Principle = owner
    ? { number: 1, title: "Question the requirement", status: "passed", finding: `“${step.name}” is required by: ${owner}.` }
    : { number: 1, title: "Question the requirement", status: "open", finding: "Nobody is named as owning this requirement.", ask: `Name who requires “${step.name}” and why.` };

  // The requirement and the manual way of meeting it are judged separately.
  let eliminate: Principle;
  if (control) {
    eliminate = necessary === "yes"
      ? { number: 2, title: "Eliminate", status: "passed", finding: `The control requirement stays. Only the way “${step.name}” is carried out may change, after validation.` }
      : { number: 2, title: "Eliminate", status: "open", finding: necessary === "no" ? "Marked not required, but this is a control activity: it stays until its owner formally withdraws the requirement." : "This is a control activity. Its requirement has not been confirmed.", ask: CONTROL_RULE };
  } else {
    eliminate = necessary === "no"
      ? { number: 2, title: "Eliminate", status: "action", finding: `You said the requirement behind “${step.name}” is not needed. Confirm it in writing, then remove the work instead of automating it.` }
      : necessary === "yes"
        ? { number: 2, title: "Eliminate", status: "passed", finding: "The requirement is confirmed." }
        : { number: 2, title: "Eliminate", status: "open", finding: "Not yet established that the requirement must be met by this step.", ask: "Trace it to a customer, legal or process need, and ask whether it is already met elsewhere." };
  }

  const validate = control ? " Validate any change before it replaces the current control." : "";
  const simplify: Principle =
    tried === "yes" || tried === "not_possible"
      ? { number: 3, title: "Simplify and optimise", status: "passed", finding: tried === "yes" ? "Non-automation improvements have been made." : "You judge that no simpler fix exists." }
      : tried === "no"
        ? { number: 3, title: "Simplify and optimise", status: "action", finding: idea ? `Do the simpler fix first: ${idea}.` : "No improvement without automation has been tried. Do that first.", ask: `Standardise the work, reduce changeovers, fix layout and input presentation, then measure again.${validate}` }
        : { number: 3, title: "Simplify and optimise", status: "open", finding: idea ? `A possible simpler fix is known: ${idea}.` : "Unknown whether simpler fixes were tried.", ask: "Confirm what has been tried without a robot." };

  const accelerate = pace(a, demand, tried === "yes" || tried === "not_possible");

  const earlier = [question, eliminate, simplify, accelerate];
  const status: PrincipleStatus = earlier.some((p) => p.status === "action") ? "blocked" : earlier.some((p) => p.status === "open") ? "open" : "passed";
  const automate: Principle = {
    number: 5, title: "Automate last", status,
    finding: status === "passed" ? `“${step.name}” has earned automation.` : status === "blocked" ? "Not yet: complete the actions above before buying equipment." : "Possible, once the open questions are answered.",
  };
  return [...earlier, automate];
}

/** The cycle-time test. Meeting typical demand alone never passes it. */
function pace(a: StepAnalysis, demand: Demand, improved: boolean): Principle {
  const base = { number: 4 as const, title: "Accelerate cycle time" };
  const { status, shortFromMonth } = a.outlook;
  const capacity = a.capacityPerHour;
  if (status === "unknown" || capacity === undefined || demand.typical === undefined) {
    return { ...base, status: "open", finding: "Demand or capacity is missing, so the pace gap is unknown.", ask: "Measure units per hour at this step and monthly demand." };
  }
  const gap = (need: number) => `needs ${rate(need)}/h, delivers ${rate(capacity)}/h`;
  const recover = "Record stoppages for a week and recover lost minutes before adding equipment.";
  if (status === "short_now" || status === "short_peak") {
    const finding = status === "short_now"
      ? `Falls short of typical demand: ${gap(demand.typical)}${demand.peak !== undefined ? ` (peak needs ${rate(demand.peak)}/h)` : ""}.`
      : `Covers typical demand but not the peak: ${gap(demand.peak!)}.`;
    return { ...base, status: improved ? "passed" : "action", finding, ask: recover };
  }
  if (status === "short_future") {
    return { ...base, status: "open", finding: `Covers today's demand, but projected demand exceeds ${rate(capacity)}/h from about month ${shortFromMonth}.`, ask: "Confirm the growth forecast and decide how late capacity can be added." };
  }
  if (status === "unverified") {
    return { ...base, status: "open", finding: `Covers typical demand (${percent(a.load!)} load), but ${missingDemand(demand).join(" and ")} ${missingDemand(demand).length > 1 ? "are" : "is"} not given, so it cannot be said to keep pace.`, ask: "Provide the peak month and the expected yearly change in demand." };
  }
  return { ...base, status: "passed", finding: `Covers typical, peak and projected demand; highest load ${percent(Math.max(a.load!, a.peakLoad ?? 0, a.futureLoad ?? 0))}.` };
}
