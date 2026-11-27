/**
 * Counterfactuals for a serial line: line output = the lowest good-output capacity of any step,
 * shipped volume = the smaller of that output and demand. Nothing here involves money.
 * An effect is only calculated from a figure the customer or a supplier gave; otherwise we
 * state the capacity an option would have to reach.
 */
import { bool, num, str, type Profile, type Step } from "../discovery/profile";
import { availableHoursPerYear, type Analysis, type StepAnalysis } from "./analysis";
import { publishedThroughput, type Matching } from "./filtering";

export type InterventionType = "maintain" | "extra_hours" | "eliminate" | "simplify" | "conventional" | "robot";
/** calculated = from given figures; ceiling = best case only; needs_data = effect unknown; ruled_out = does not apply. */
export type Evidence = "calculated" | "ceiling" | "needs_data" | "ruled_out";

export interface Intervention {
  id: string;
  type: InterventionType;
  stepId?: string;
  title: string;
  evidence: Evidence;
  /** Good units per hour the whole line could deliver with this option. */
  lineCapacity?: number;
  meetsDemand: "yes" | "typical_only" | "no" | "unknown";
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

const round = (v: number) => Math.round(v);

export interface Context {
  profile: Profile;
  analysis: Analysis;
  /** Marketplace result per step that was matched. */
  matchings: Record<string, Matching | undefined>;
}

/** Steps worth matching: the diagnosed focus and, if different, the customer's own choice. */
export function stepsToCompare(analysis: Analysis): string[] {
  return [...new Set([analysis.focusStepId, analysis.constraint?.shortfall ? analysis.constraint.stepId : undefined, analysis.requestedStepId].filter((x): x is string => Boolean(x)))];
}

export function compareInterventions({ profile, analysis, matchings }: Context): Intervention[] {
  const { steps, requiredPerHour: required, peakPerHour: peak } = analysis;
  if (!steps.length) return [];
  const hoursPerYear = availableHoursPerYear(profile);
  const allMeasured = steps.every((s) => s.capacityPerHour !== undefined);
  const unit = str(profile.facts, "line.unitName") ?? "units";

  /** Line capacity with one step changed (a number) or removed (null). */
  const line = (stepId?: string, capacity?: number | null) => {
    if (!allMeasured) return {};
    const rest = steps
      .filter((s) => !(s.id === stepId && capacity === null))
      .map((s) => ({ name: s.name, capacity: s.id === stepId && typeof capacity === "number" ? capacity : s.capacityPerHour! }))
      .sort((a, b) => a.capacity - b.capacity);
    return rest[0] ? { lineCapacity: rest[0].capacity, nextConstraint: rest[0].name } : {};
  };
  const demandEffect = (lineCapacity: number | undefined): Pick<Intervention, "meetsDemand" | "unmetUnitsPerMonth"> => {
    if (lineCapacity === undefined || required === undefined || !hoursPerYear) return { meetsDemand: "unknown" };
    const unmet = Math.max(0, ((required - lineCapacity) * hoursPerYear) / 12);
    return { meetsDemand: lineCapacity + 0.05 >= (peak ?? required) ? "yes" : lineCapacity + 0.05 >= required ? "typical_only" : "no", unmetUnitsPerMonth: round(unmet) };
  };

  const base = line();
  const out: Intervention[] = [];
  const add = (i: Omit<Intervention, "meetsDemand" | "needs" | "underwrite" | "underwriteReason"> & Partial<Intervention>) =>
    out.push({ ...demandEffect(i.evidence === "calculated" || i.evidence === "ceiling" ? i.lineCapacity : undefined), needs: [], underwrite: false, underwriteReason: "Operational change: the finance contract covers equipment offers only", ...i });

  add({
    id: "maintain", type: "maintain", title: "Keep the process as it is", ...base,
    evidence: allMeasured ? "calculated" : "needs_data",
    detail: !allMeasured ? "Not every step has a measured capacity." : required === undefined ? "Demand or operating time is missing." : base.lineCapacity! >= required ? "The line already keeps pace with typical demand." : `“${base.nextConstraint}” caps the line below demand.`,
    needs: allMeasured ? [] : ["Units per hour at every step"],
    underwriteReason: "The finance engine uses this as its baseline",
  });

  const bottleneck = steps.find((s) => s.id === analysis.constraint?.stepId);
  const short = bottleneck && required !== undefined && bottleneck.capacityPerHour! < (peak ?? required);
  const rawOf = (id: string): Step => profile.steps.find((s) => s.id === id)!;
  const target = (peak ?? required) === undefined ? undefined : Math.ceil(peak ?? required!);

  if (bottleneck && short && hoursPerYear && base.lineCapacity !== undefined && required !== undefined && required > base.lineCapacity) {
    const hoursPerDay = num(profile.facts, "line.shiftsPerDay")! * num(profile.facts, "line.hoursPerShift")!;
    const days = num(profile.facts, "line.operatingDaysPerYear")!;
    const extraPerDay = (required / base.lineCapacity - 1) * hoursPerDay;
    const fits = hoursPerDay + extraPerDay <= 24;
    add({
      id: "extra-hours", type: "extra_hours", title: "Run longer hours", stepId: bottleneck.id, ...base, evidence: "calculated",
      meetsDemand: fits ? "typical_only" : "no", unmetUnitsPerMonth: fits ? 0 : demandEffect(base.lineCapacity).unmetUnitsPerMonth,
      detail: `Needs about ${round((extraPerDay * days) / 12)} extra line hours per month (${extraPerDay.toFixed(1)} h per operating day)${fits ? "" : ", which does not fit into 24 hours"}. Overtime cost and staffing are not assessed here.`,
    });
  }

  if (bottleneck) {
    const raw = rawOf(bottleneck.id);
    const necessary = str(raw.facts, "necessary");
    if (necessary === "yes") {
      add({ id: "eliminate", type: "eliminate", stepId: bottleneck.id, title: `Eliminate “${bottleneck.name}”`, evidence: "ruled_out", detail: "You confirmed the step is truly required." });
    } else {
      const without = line(bottleneck.id, null);
      add({
        id: "eliminate", type: "eliminate", stepId: bottleneck.id, title: `Eliminate “${bottleneck.name}”`, ...without,
        evidence: without.lineCapacity === undefined ? "needs_data" : necessary === "no" ? "calculated" : "ceiling",
        operatorHoursAtStake: bottleneck.operatorHoursPerYear,
        detail: necessary === "no" ? "You said the step is not truly required." : "Only if a trial shows the step is not required.",
        needs: necessary === "no" ? [] : ["Proof that the step can go without harming quality or compliance"],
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
      add({ id: "simplify", type: "simplify", stepId: bottleneck.id, title, ...line(bottleneck.id, improved), evidence: allMeasured ? "calculated" : "needs_data", detail: `Uses your expected ${improved} ${unit}/h after the fix. Verify it in a trial.` });
    } else if (downtime !== undefined && downtime > 0 && bottleneck.capacityPerHour) {
      const ceiling = Math.round((bottleneck.capacityPerHour / (1 - downtime)) * 10) / 10;
      add({ id: "simplify", type: "simplify", stepId: bottleneck.id, title, ...line(bottleneck.id, ceiling), evidence: allMeasured ? "ceiling" : "needs_data", detail: `Best case if all ${Math.round(downtime * 100)} % stoppage time were recovered: ${ceiling} ${unit}/h at this step.`, needs: ["A trial showing how much stoppage time can really be recovered"] });
    } else {
      const gain = target && bottleneck.capacityPerHour ? Math.ceil((target / bottleneck.capacityPerHour - 1) * 100) : undefined;
      add({ id: "simplify", type: "simplify", stepId: bottleneck.id, title, evidence: "needs_data", detail: target ? `To remove the shortfall it must reach ${target} ${unit}/h${gain && gain > 0 ? ` (+${gain} %)` : ""}.` : "The target rate is unknown.", needs: ["Share of time the step stands still, or the capacity expected after the fix"] });
    }

    const conventional = str(raw.facts, "conventionalAlternative");
    if (conventional) {
      const capacity = num(raw.facts, "conventionalCapacityPerHour");
      add({
        id: "conventional", type: "conventional", stepId: bottleneck.id, title: `Conventional equipment: ${conventional}`,
        ...(capacity !== undefined ? line(bottleneck.id, capacity) : {}),
        evidence: capacity !== undefined && allMeasured ? "calculated" : "needs_data",
        detail: capacity !== undefined ? `Uses your figure of ${capacity} ${unit}/h.` : `A quote must show at least ${target ?? "the required"} ${unit}/h.`,
        needs: capacity !== undefined ? ["A written quote"] : ["Capacity and a quote from an equipment supplier"],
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
    // The strongest published rate among the shortlisted options.
    const best = candidates.map((c) => ({ c, rate: publishedThroughput(c.match, matching.requirements.application) })).filter((x) => x.rate !== undefined).sort((x, y) => y.rate! - x.rate!)[0];
    const effect = best ? line(stepId, best.rate!) : {};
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
          ? `${best.c.match.solution.name} lists ${best.rate} ${unit}/h${noGain ? ", which does not raise line output" : effect.lineCapacity !== undefined ? `; the line would reach ${effect.lineCapacity} ${unit}/h, then limited by “${effect.nextConstraint}”` : ""}. ${candidates.length} option(s) pass the checks.`
          : `${candidates.length} option(s) pass the checkable requirements, but none publishes a throughput for this task.`,
      needs: best || otherLimits ? [] : [`A supplier cycle-time test at ${target ?? "the required"} ${unit}/h`],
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
  if (constraint && str(constraint.facts, "necessary") === "no") return has("eliminate");
  return has("simplify") ?? has("conventional") ?? (constraint ? has(`robot-${constraint.id}`) : undefined);
}
