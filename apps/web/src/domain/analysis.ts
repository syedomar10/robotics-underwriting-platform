/**
 * Theory of Constraints plus the five-step engineering algorithm, deterministic on purpose:
 * the same facts always give the same diagnosis, and every finding can be traced.
 */
import { bool, findStep, num, str, type Profile, type Step } from "../discovery/profile";

export interface StepAnalysis {
  id: string;
  name: string;
  capacityPerHour?: number;
  /** Required rate divided by capacity. Above 1 = cannot keep up. */
  load?: number;
  operatorHoursPerYear?: number;
  signals: string[];
  assumptions: string[];
}

export type PrincipleStatus = "passed" | "action" | "open" | "blocked";
export interface Principle { number: 1 | 2 | 3 | 4 | 5; title: string; status: PrincipleStatus; finding: string; ask?: string }

export interface Analysis {
  goal: string | undefined;
  requiredPerHour?: number;
  peakPerHour?: number;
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

export const availableHoursPerYear = (p: Profile): number | undefined => {
  const s = num(p.facts, "line.shiftsPerDay");
  const h = num(p.facts, "line.hoursPerShift");
  const d = num(p.facts, "line.operatingDaysPerYear");
  return s && h && d ? s * h * d : undefined;
};

const round = (v: number) => Math.round(v * 10) / 10;
export const percent = (v: number) => `${Math.round(v * 100)} %`;

function analyseStep(profile: Profile, step: Step, required: number | undefined): StepAnalysis {
  const facts = step.facts;
  const assumptions: string[] = [];
  let capacity = num(facts, "capacityPerHour");
  const cycle = num(facts, "cycleTimeSec");
  if (!capacity && cycle) {
    const stations = num(facts, "stations");
    capacity = (3600 / cycle) * (stations ?? 1);
    if (!stations) assumptions.push("Capacity assumes one station, since the number was not given");
    assumptions.push("Capacity derived from cycle time without stoppages");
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
  const defects = num(facts, "defectRate");
  if (defects) signals.push(`${round(defects * 100)} % defects`);
  return {
    id: step.id,
    name: step.name,
    capacityPerHour: capacity ? round(capacity) : undefined,
    load: capacity && required ? required / capacity : undefined,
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
  return operators * 10 + staffing * 8 + safety * 5 + (a.load && a.load > 1 ? 3 : 0);
}

export function analyze(profile: Profile, focusOverride?: string): Analysis {
  const demand = num(profile.facts, "line.monthlyDemand");
  const peak = num(profile.facts, "line.monthlyDemandHigh") ?? demand;
  const hours = availableHoursPerYear(profile);
  const requiredPerHour = demand && hours ? (demand * 12) / hours : undefined;
  const peakPerHour = peak && hours ? (peak * 12) / hours : undefined;
  const goal = str(profile.facts, "goal.primary");
  const steps = profile.steps.map((s) => analyseStep(profile, s, requiredPerHour));

  // Constraint: highest load, or lowest capacity when demand is not yet known.
  const measured = steps.filter((s) => s.capacityPerHour !== undefined).sort((a, b) => a.capacityPerHour! - b.capacityPerHour!);
  const bottleneck = measured.length >= 1 ? measured[0] : undefined;
  const constraint = bottleneck && {
    stepId: bottleneck.id,
    certain: measured.length === steps.length && steps.length > 1,
    shortfall: (bottleneck.load ?? 0) > 1,
  };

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
        reasons.push(`“${better.name}” runs at ${percent(better.load)} load, “${wanted.name}” at ${percent(wanted.load)}.`);
      } else {
        reasons.push(`“${better.name}” manages ${better.capacityPerHour}/h, the lowest measured capacity.`);
      }
      reasons.push(`Speeding up “${wanted.name}” would not ship one more unit while “${better.name}” limits the line.`);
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
      validation = { title: "Your choice holds up", reasons: [`“${wanted.name}” is ${constraint.certain ? "the measured" : "the likely"} constraint at ${percent(wanted.load!)} load, so relieving it raises line output.`] };
    } else if (!throughputLed) {
      validation = { title: "Your choice holds up", reasons: [`For your objective (${goal}), “${wanted.name}” has the most at stake.`] };
    }
  }

  return {
    goal, validation, requiredPerHour: requiredPerHour && round(requiredPerHour), peakPerHour: peakPerHour && round(peakPerHour), steps, constraint,
    requestedStepId: requested?.id, recommendedStepId: recommended, focusStepId, challenge,
    principles: fiveSteps(profile, steps, focusStepId, requiredPerHour),
  };
}

function fiveSteps(profile: Profile, steps: StepAnalysis[], focusId: string | undefined, required: number | undefined): Principle[] {
  const step = profile.steps.find((s) => s.id === focusId);
  const a = steps.find((s) => s.id === focusId);
  if (!step || !a) return [];
  const owner = str(step.facts, "requirementOwner");
  const necessary = str(step.facts, "necessary");
  const tried = str(step.facts, "improvementTried");
  const idea = str(step.facts, "improvementIdea");

  const question: Principle = owner
    ? { number: 1, title: "Question the requirement", status: "passed", finding: `“${step.name}” is required by: ${owner}.` }
    : { number: 1, title: "Question the requirement", status: "open", finding: "Nobody is named as owning this requirement.", ask: `Name who requires “${step.name}” and why.` };

  const eliminate: Principle =
    necessary === "no"
      ? { number: 2, title: "Eliminate", status: "action", finding: `You said “${step.name}” is not truly required. Remove it instead of automating it.` }
      : necessary === "yes"
        ? { number: 2, title: "Eliminate", status: "passed", finding: "The step is confirmed as necessary." }
        : { number: 2, title: "Eliminate", status: "open", finding: "Not yet established that the step must exist.", ask: `Trial a day without “${step.name}” or trace it to a customer or legal need.` };

  const simplify: Principle =
    tried === "yes" || tried === "not_possible"
      ? { number: 3, title: "Simplify and optimise", status: "passed", finding: tried === "yes" ? "Non-automation improvements have been made." : "You judge that no simpler fix exists." }
      : tried === "no"
        ? { number: 3, title: "Simplify and optimise", status: "action", finding: idea ? `Do the simpler fix first: ${idea}.` : "No improvement without automation has been tried. Do that first.", ask: "Standardise the work, reduce changeovers, fix layout and input presentation, then measure again." }
        : { number: 3, title: "Simplify and optimise", status: "open", finding: idea ? `A possible simpler fix is known: ${idea}.` : "Unknown whether simpler fixes were tried.", ask: "Confirm what has been tried without a robot." };

  let accelerate: Principle;
  if (a.load === undefined || required === undefined) {
    accelerate = { number: 4, title: "Accelerate cycle time", status: "open", finding: "Demand or capacity is missing, so the pace gap is unknown.", ask: "Measure units per hour at this step and monthly demand." };
  } else if (a.load > 1) {
    const gap = round(required - a.capacityPerHour!);
    accelerate = { number: 4, title: "Accelerate cycle time", status: tried === "yes" || tried === "not_possible" ? "passed" : "action", finding: `Short by ${gap} units/h: needs ${round(required)}/h, delivers ${a.capacityPerHour}/h.`, ask: "Record stoppages for a week and recover lost minutes before adding equipment." };
  } else {
    accelerate = { number: 4, title: "Accelerate cycle time", status: "passed", finding: `Keeps pace at ${percent(a.load)} load. Speed is not the problem here.` };
  }

  const earlier = [question, eliminate, simplify, accelerate];
  const status: PrincipleStatus = earlier.some((p) => p.status === "action") ? "blocked" : earlier.some((p) => p.status === "open") ? "open" : "passed";
  const automate: Principle = {
    number: 5, title: "Automate last", status,
    finding: status === "passed" ? `“${step.name}” has earned automation.` : status === "blocked" ? "Not yet: complete the actions above before buying equipment." : "Possible, once the open questions are answered.",
  };
  return [...earlier, automate];
}
