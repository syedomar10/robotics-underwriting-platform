/**
 * Counterfactuals for a serial line: line output = the lowest good-output capacity of any step,
 * shipped volume = the smaller of that output and demand. Nothing here involves money.
 * An effect is only calculated from a figure the customer or a supplier gave; otherwise we
 * state the capacity an option would have to reach.
 */
import { num, str, type Profile, type Step } from "../discovery/profile";
import type { Analysis, StepAnalysis } from "./analysis";
import { CONTROL_RULE, CONTROL_VALIDATION, isControlStep } from "./controls";
import { assessCapacity, atLeast, availableHoursPerYear, isShort, missingDemand, rate, share } from "./demand";
import { publishedThroughput, type Matching } from "./filtering";

export type InterventionType = "maintain" | "extra_hours" | "eliminate" | "simplify" | "conventional" | "robot";
/** calculated = from given figures; ceiling = best case only; needs_data = effect unknown; ruled_out = does not apply. */
export type Evidence = "calculated" | "ceiling" | "needs_data" | "ruled_out";
/** The furthest demand scenario an option is shown to cover. */
export type DemandFit = "all" | "until_month" | "today" | "typical_unverified" | "typical_only" | "no" | "unknown";

export interface Intervention {
  id: string;
  type: InterventionType;
  stepId?: string;
  title: string;
  evidence: Evidence;
  /** Good units per hour the whole line could deliver with this option, unrounded. */
  lineCapacity?: number;
  meetsDemand: DemandFit;
  /** First month in which projected demand exceeds this option. */
  exceededFromMonth?: number;
  /** Typical month today. */
  unmetUnitsPerMonth?: number;
  /** Step that limits the line afterwards. */
  nextConstraint?: string;
  /** Operator hours per year at the step this option touches (not a saving). */
  operatorHoursAtStake?: number;
  detail: string;
  needs: string[];
  /** Sent to the finance engine for economic evaluation. */
  underwrite: boolean;
  underwriteReason: string;
}

export interface Context {
  profile: Profile;
  analysis: Analysis;
  /** Marketplace result per step that was matched. */
  matchings: Record<string, Matching | undefined>;
  /** The solution the decision selected, so the chart shows its rate and not a faster alternative's. */
  selected?: { stepId: string; solutionId: string };
}

/** Steps worth matching: the diagnosed focus and, if different, the customer's own choice. */
export function stepsToCompare(analysis: Analysis): string[] {
  return [...new Set([analysis.focusStepId, analysis.constraint?.shortfall ? analysis.constraint.stepId : undefined, analysis.requestedStepId].filter((x): x is string => Boolean(x)))];
}

export function compareInterventions({ profile, analysis, matchings, selected }: Context): Intervention[] {
  const { steps, demand } = analysis;
  if (!steps.length) return [];
  const hoursPerYear = availableHoursPerYear(profile);
  const allMeasured = steps.every((s) => s.capacityPerHour !== undefined);
  const unit = str(profile.facts, "line.unitName") ?? "units";
  const per = (v: number) => `${rate(v)} ${unit}/h`;
  const rawOf = (id: string): Step => profile.steps.find((s) => s.id === id)!;
  /** Entered capacities are gross; apply the step's current defect rate as everywhere else. */
  const good = (stepId: string, gross: number) => gross * (1 - (num(rawOf(stepId).facts, "defectRate") ?? 0));

  /** Line capacity with one step changed (a number) or removed (null). */
  const line = (stepId?: string, capacity?: number | null) => {
    if (!allMeasured) return {};
    const rest = steps
      .filter((s) => !(s.id === stepId && capacity === null))
      .map((s) => ({ name: s.name, capacity: s.id === stepId && typeof capacity === "number" ? capacity : s.capacityPerHour! }))
      .sort((a, b) => a.capacity - b.capacity);
    return rest[0] ? { lineCapacity: rest[0].capacity, nextConstraint: rest[0].name } : {};
  };
  const demandEffect = (lineCapacity: number | undefined): Pick<Intervention, "meetsDemand" | "unmetUnitsPerMonth" | "exceededFromMonth"> => {
    const { status, shortFromMonth } = assessCapacity(lineCapacity, demand, allMeasured);
    if (status === "unknown" || lineCapacity === undefined || !hoursPerYear) return { meetsDemand: "unknown" };
    const unmetUnitsPerMonth = Math.round((Math.max(0, demand.typical! - lineCapacity) * hoursPerYear) / 12);
    const fit: Record<typeof status, DemandFit> = {
      short_now: "no", short_peak: "typical_only", short_future: "until_month", covered: "all",
      unverified: demand.peak === undefined ? "typical_unverified" : "today",
    };
    return { meetsDemand: fit[status], unmetUnitsPerMonth, exceededFromMonth: status === "short_future" ? shortFromMonth : undefined };
  };

  const base = line();
  const out: Intervention[] = [];
  const add = (i: Omit<Intervention, "meetsDemand" | "needs" | "underwrite" | "underwriteReason"> & Partial<Intervention>) => {
    const control = i.stepId !== undefined && i.type !== "extra_hours" && i.evidence !== "ruled_out" && isControlStep(rawOf(i.stepId));
    const needs = [...(i.needs ?? []), ...(control ? [CONTROL_VALIDATION] : [])];
    out.push({ ...demandEffect(i.evidence === "calculated" || i.evidence === "ceiling" ? i.lineCapacity : undefined), underwrite: false, underwriteReason: "Operational change: the finance contract covers equipment offers only", ...i, needs: [...new Set(needs)] });
  };

  const constraintName = base.nextConstraint;
  const baseline: Record<string, string> = {
    short_now: `“${constraintName}” caps the line below typical demand.`,
    short_peak: `Covers typical demand, but “${constraintName}” caps the line below peak demand.`,
    short_future: `Covers today's demand; “${constraintName}” is exceeded from about month ${analysis.outlook.shortFromMonth}.`,
    unverified: `Covers typical demand. ${missingDemand(demand).join(" and ")} not given, so this does not show the line keeps pace.`,
    covered: "Covers typical, peak and projected demand.",
    unknown: "Demand or operating time is missing.",
  };
  add({
    id: "maintain", type: "maintain", title: "Keep the process as it is", ...base,
    evidence: allMeasured ? "calculated" : "needs_data",
    detail: allMeasured ? baseline[analysis.outlook.status]! : "Not every step has a measured capacity.",
    needs: allMeasured ? [] : ["Units per hour at every step"],
    underwriteReason: "The finance engine uses this as its baseline",
  });

  const bottleneck = steps.find((s) => s.id === analysis.constraint?.stepId);
  const target = analysis.designPerHour;
  const highest = analysis.highestPerHour;
  const targetText = target === undefined ? undefined
    : `${atLeast(target)} ${unit}/h for ${demand.peak === undefined ? "typical demand (peak not given)" : "today's peak"}${highest !== undefined && atLeast(highest) > atLeast(target) ? ` and ${atLeast(highest)} ${unit}/h for projected demand` : ""}`;

  if (bottleneck && hoursPerYear && base.lineCapacity !== undefined && highest !== undefined && isShort(analysis.outlook.status)) {
    const hoursPerDay = num(profile.facts, "line.shiftsPerDay")! * num(profile.facts, "line.hoursPerShift")!;
    const needed = analysis.scenarios
      .map((s) => ({ s, extra: (s.requiredPerHour / base.lineCapacity! - 1) * hoursPerDay }))
      .filter((x) => x.extra > 1e-9);
    // Longer days raise what the line ships per scheduled hour, up to round-the-clock running.
    const stretched = demandEffect((base.lineCapacity * 24) / hoursPerDay);
    add({
      id: "extra-hours", type: "extra_hours", title: "Run longer hours", stepId: bottleneck.id, ...base, evidence: "calculated", ...stretched,
      detail: `Output per scheduled hour is unchanged. Extra hours per operating day: ${needed.map((x) => `${atLeast(x.extra * 10) / 10} h for ${x.s.label.toLowerCase()}${hoursPerDay + x.extra > 24 + 1e-9 ? " (more than a 24 h day allows)" : ""}`).join("; ")}. Staffing and overtime cost are not assessed here.`,
      needs: ["Staff and agreement for the extra hours"],
    });
  }

  if (bottleneck) {
    const raw = rawOf(bottleneck.id);
    const control = isControlStep(raw);
    const necessary = str(raw.facts, "necessary");
    if (control) {
      add({
        id: "eliminate", type: "eliminate", stepId: bottleneck.id, title: `Meet the requirement behind “${bottleneck.name}” another way`, evidence: "needs_data", operatorHoursAtStake: bottleneck.operatorHoursPerYear,
        detail: `${necessary === "no" ? "Marked not required, but a control is not removed on that basis. " : "The requirement stays; only the manual implementation could change. "}${CONTROL_RULE}`,
        needs: ["A method that demonstrably meets the same requirement"],
      });
    } else if (necessary === "yes") {
      add({ id: "eliminate", type: "eliminate", stepId: bottleneck.id, title: `Remove the work at “${bottleneck.name}”`, evidence: "ruled_out", detail: "The requirement is confirmed. Other ways of meeting it are covered by the simplify, conventional and robot options." });
    } else {
      const without = line(bottleneck.id, null);
      add({
        id: "eliminate", type: "eliminate", stepId: bottleneck.id, title: `Remove the work at “${bottleneck.name}”`, ...without,
        evidence: without.lineCapacity === undefined ? "needs_data" : necessary === "no" ? "calculated" : "ceiling",
        operatorHoursAtStake: bottleneck.operatorHoursPerYear,
        detail: necessary === "no" ? "You said the underlying requirement is not needed." : "Applies only if the underlying requirement is shown to lapse or to be met elsewhere.",
        needs: ["Written confirmation from the requirement owner that it can lapse or is met elsewhere"],
      });
    }

    const tried = str(raw.facts, "improvementTried");
    const idea = str(raw.facts, "improvementIdea");
    const improved = num(raw.facts, "improvedCapacityPerHour");
    const downtime = num(raw.facts, "downtimeShare");
    const title = idea ? `Simplify: ${idea}` : `Simplify “${bottleneck.name}” without a robot`;
    if (tried === "yes" || tried === "not_possible") {
      add({ id: "simplify", type: "simplify", stepId: bottleneck.id, title, evidence: "ruled_out", detail: tried === "yes" ? "You already improved this step without automation." : "You judge that no simpler fix exists." });
    } else if (improved !== undefined) {
      const capacity = good(bottleneck.id, improved);
      add({ id: "simplify", type: "simplify", stepId: bottleneck.id, title, ...line(bottleneck.id, capacity), evidence: allMeasured ? "calculated" : "needs_data", detail: `Uses your expected ${per(improved)} after the fix${capacity < improved ? `, ${per(capacity)} good output at today's defect rate` : ""}. Verify it in a trial.` });
    } else if (downtime && bottleneck.capacityPerHour) {
      const ceiling = bottleneck.capacityPerHour / (1 - downtime);
      const gain = Math.round((ceiling / bottleneck.capacityPerHour - 1) * 1000) / 10;
      add({ id: "simplify", type: "simplify", stepId: bottleneck.id, title, ...line(bottleneck.id, ceiling), evidence: allMeasured ? "ceiling" : "needs_data", detail: `Best case if all ${share(downtime)} stoppage time were recovered: ${per(ceiling)} at this step, up ${gain} % from ${per(bottleneck.capacityPerHour)}.`, needs: ["A trial showing how much stoppage time can really be recovered"] });
    } else {
      const gain = target !== undefined && bottleneck.capacityPerHour ? Math.ceil((target / bottleneck.capacityPerHour - 1) * 100 - 1e-6) : undefined;
      add({ id: "simplify", type: "simplify", stepId: bottleneck.id, title, evidence: "needs_data", detail: targetText ? `It must reach ${targetText}${gain && gain > 0 ? ` (at least +${gain} % for the first)` : ""}.` : "The target rate is unknown.", needs: ["Share of time the step stands still, or the capacity expected after the fix"] });
    }

    const conventional = str(raw.facts, "conventionalAlternative");
    if (conventional) {
      const gross = num(raw.facts, "conventionalCapacityPerHour");
      add({
        id: "conventional", type: "conventional", stepId: bottleneck.id, title: `Conventional equipment: ${conventional}`,
        ...(gross !== undefined ? line(bottleneck.id, good(bottleneck.id, gross)) : {}),
        evidence: gross !== undefined && allMeasured ? "calculated" : "needs_data",
        detail: gross !== undefined ? `Uses your figure of ${per(gross)}.` : targetText ? `A quote must show at least ${targetText}.` : "The target rate is unknown.",
        needs: gross !== undefined ? ["A written quote"] : ["Capacity and a quote from an equipment supplier"],
      });
    }
  }

  // Robot options: at the constraint, and at the customer's own choice if that differs.
  for (const stepId of stepsToCompare(analysis)) {
    const a: StepAnalysis | undefined = steps.find((s) => s.id === stepId);
    const matching = matchings[stepId];
    if (!a || !matching) continue;
    const asked = stepId === analysis.requestedStepId;
    const title = `Robot at “${a.name}”${asked ? " (your request)" : ""}`;
    const candidates = matching.candidates;
    const otherLimits = allMeasured && bottleneck && stepId !== bottleneck.id;
    const noOutput = `No extra output while “${bottleneck?.name}” limits the line. Any benefit is labour, safety or quality, judged separately.`;
    if (!candidates.length) {
      // A step that does not limit the line adds no output whatever the marketplace lists.
      add({ id: `robot-${stepId}`, type: "robot", stepId, title, ...(otherLimits ? base : {}), evidence: otherLimits ? "calculated" : matching.status === "unknown_task" || matching.status === "unavailable" ? "needs_data" : "ruled_out", detail: otherLimits ? `${noOutput} ${matching.message}` : matching.message, operatorHoursAtStake: a.operatorHoursPerYear, underwriteReason: "No technically suitable offer to evaluate" });
      continue;
    }
    // The selected solution once there is one; before that, the strongest published rate.
    const chosen = selected?.stepId === stepId ? candidates.find((c) => c.match.solution.id === selected.solutionId) : undefined;
    const best = (chosen ? [chosen] : candidates).map((c) => ({ c, rate: publishedThroughput(c.match, matching.requirements.application) })).filter((x) => x.rate !== undefined).sort((x, y) => y.rate! - x.rate!)[0];
    const effect = best ? line(stepId, good(stepId, best.rate!)) : {};
    const labour = a.operatorHoursPerYear !== undefined;
    const noGain = effect.lineCapacity !== undefined && base.lineCapacity !== undefined && effect.lineCapacity <= base.lineCapacity;
    const underwritable = labour && candidates.some((c) => c.match.offers.length > 0);
    add({
      id: `robot-${stepId}`, type: "robot", stepId, title,
      ...(otherLimits ? base : effect),
      evidence: otherLimits ? "calculated" : best && allMeasured ? "calculated" : "needs_data",
      operatorHoursAtStake: a.operatorHoursPerYear,
      detail: otherLimits
        ? noOutput
        : best
          ? `${chosen ? "Selected: " : "Fastest listed: "}${best.c.match.solution.name} lists ${per(best.rate!)}${noGain ? ", which does not raise line output" : effect.lineCapacity !== undefined ? `; the line would reach ${per(effect.lineCapacity)}, then limited by “${effect.nextConstraint}”` : ""}. ${candidates.length} option(s) pass the checks.`
          : `${candidates.length} option(s) pass the checkable requirements, but none publishes a throughput for this task.`,
      needs: best || otherLimits ? [] : [`A supplier cycle-time test at ${targetText ?? "the required rate"}`],
      underwrite: underwritable,
      underwriteReason: !labour ? "Operators at this step are unknown" : underwritable ? (otherLimits ? "Labour effect only: sent so the finance engine can judge it on its own" : "Equipment offers exist for the step that limits the line") : "No offer to evaluate",
    });
  }
  return out;
}

/** Which intervention the decision points to. Undefined means the evidence does not yet allow a choice. */
export function recommendedIntervention(profile: Profile, analysis: Analysis, interventions: Intervention[], decision: "proceed" | "pilot" | "redesign" | "defer" | "reject"): string | undefined {
  const has = (id: string) => interventions.find((i) => i.id === id && i.evidence !== "ruled_out")?.id;
  if (decision === "reject") return "maintain";
  if (decision === "proceed" || decision === "pilot") return has(`robot-${analysis.focusStepId}`);
  if (decision === "defer") return undefined;
  const constraint = profile.steps.find((s) => s.id === analysis.constraint?.stepId);
  if (constraint && !isControlStep(constraint) && str(constraint.facts, "necessary") === "no") return has("eliminate");
  return has("simplify") ?? has("conventional") ?? (constraint ? has(`robot-${constraint.id}`) : undefined);
}
