/** Packages operational data and offers for the finance engine. No money is calculated here. */
import { SCHEMA_VERSION, UnderwritingRequest, type Candidate, type DataGap, type Estimate, type OperatingAssumptions } from "@robo/contracts";
import { num, str, type Profile } from "../discovery/profile";
import type { FinanceRequest, OperatingContext } from "../finance/types";
import type { Analysis } from "./analysis";
import { isPriced, type Matching, type Shortlisted } from "./filtering";

/** Screening defaults. Sent with source "default_assumption" and listed to the customer. */
export const DEFAULTS = {
  labourShare: [0.5, 0.7, 0.85],
  rampUpMonths: [1, 2, 4],
  leadWeeks: { min: 8, max: 26 },
} as const;

export type Preparation =
  | { ok: true; request: FinanceRequest; contexts: Record<string, OperatingContext>; assumptions: string[] }
  | { ok: false; missing: string[]; assumptions: string[] };

const estimate = (low: number, mode: number, high: number, unit: string, source: Estimate["source"], note?: string): Estimate => {
  const [a, b, c] = [low, mode, high].sort((x, y) => x - y) as [number, number, number];
  return { low: a, mode: b, high: c, unit, source, confidence: "low", note };
};
const stated = (v: number, unit: string): Estimate => ({ low: v, mode: v, high: v, unit, source: "customer_provided", confidence: "medium" });

export const candidateIdFor = (stepId: string, solutionId: string) => `cand-${stepId}-${solutionId}`;

/** Options per step sent to the finance engine. The rest stay visible in the marketplace match. */
export const SHORTLIST_SIZE = 5;
/** Fixed so that scenarios differ because assumptions differ, not because of sampling noise. */
export const SEED = 7;
export const RUNS = 10000;

/** How much of a saved operator hour removes cash cost. Unknown stays unknown (undefined). */
export function cashShare(profile: Profile): number | undefined {
  const kind = str(profile.facts, "finance.savingsType");
  if (kind === "removes_cost") return 1;
  if (kind === "capacity_only") return 0;
  return num(profile.facts, "finance.cashSavingsShare");
}

export interface Target { stepId: string; matching: Matching }

/**
 * The first target is the focus step and must be complete. Further targets (for example the
 * customer's own choice) are added when their data allows, so the engine can compare them.
 */
export function prepareUnderwriting(profile: Profile, analysis: Analysis, targets: Target[], ids: { requestId: string; projectId: string; preselected: boolean }): Preparation {
  const g = profile.facts;
  const [focus] = targets;
  const step = profile.steps.find((s) => s.id === focus?.stepId);
  const need = {
    "monthly demand": num(g, "line.monthlyDemand"),
    "shifts per day": num(g, "line.shiftsPerDay"),
    "hours per shift": num(g, "line.hoursPerShift"),
    "operating days per year": num(g, "line.operatingDaysPerYear"),
    [`operators per shift at ${step?.name ?? "the focus step"}`]: step ? num(step.facts, "operatorsPerShift") : undefined,
    "labour cost per hour": num(g, "line.labourCostPerHour"),
    currency: str(g, "finance.currency"),
    "planning horizon": num(g, "finance.horizonMonths"),
    "risk tolerance": str(g, "finance.riskTolerance"),
    country: focus?.matching.requirements.region,
  };
  const missing = Object.entries(need).filter(([, v]) => v === undefined).map(([k]) => k);
  const currency = str(g, "finance.currency");
  const usable = targets.flatMap((t) => {
    const s = profile.steps.find((x) => x.id === t.stepId);
    if (!s || !t.matching.requirements.application || num(s.facts, "operatorsPerShift") === undefined) return [];
    const eligible = t.matching.candidates
      .map((c) => ({ ...c, offers: c.match.offers.filter((o) => !currency || o.currency === currency) }))
      .filter((c) => c.offers.length > 0);
    // Priced options first, otherwise keeping the technical and marketplace ranking.
    const options = [...eligible].sort((a, b) => Number(!isPriced(a.match)) - Number(!isPriced(b.match))).slice(0, SHORTLIST_SIZE);
    return options.length ? [{ step: s, application: t.matching.requirements.application, options, eligible: eligible.length }] : [];
  });
  if (!usable.some((u) => u.step.id === step?.id)) missing.push("a technically suitable solution with an offer in your currency");
  if (missing.length || !step) return { ok: false, missing, assumptions: [] };

  const v = (k: string) => num(g, k)!;
  const hoursPerMonth = (v("line.shiftsPerDay") * v("line.hoursPerShift") * v("line.operatingDaysPerYear")) / 12;
  const demand = v("line.monthlyDemand");
  const low = num(g, "line.monthlyDemandLow");
  const high = num(g, "line.monthlyDemandHigh");
  const unit = str(g, "line.unitName") ?? "units";
  const siteCost = num(g, "site.preparationCost");
  const cash = cashShare(profile);
  const contexts: Record<string, OperatingContext> = {};

  const dataGaps: DataGap[] = [];
  const assumptions = [`Ramp-up: ${DEFAULTS.rampUpMonths.join(" / ")} months`, "Utilisation: demand divided by the solution's nominal capacity"];
  if (siteCost === undefined) dataGaps.push({ field: "candidates.assumptions.customerOneTimeCost", reason: "Site preparation cost not yet known", impact: "material" });
  const growth = g["line.annualDemandGrowth"]?.value;
  if (typeof growth !== "number") dataGaps.push({ field: "processes.annualDemandGrowth", reason: "Demand growth not given; future volumes are untested", impact: "material" });
  if (low === undefined || high === undefined) dataGaps.push({ field: "processes.monthlyDemandUnits", reason: "No demand range given; downside demand is untested", impact: "material" });

  const candidates: Candidate[] = [];
  const processes: unknown[] = [];
  for (const { step: s, application, options, eligible } of usable) {
    if (eligible > options.length) assumptions.push(`Shortlist at “${s.name}”: ${options.length} of ${eligible} technically eligible solutions sent, priced ones first`);
    const operators = num(s.facts, "operatorsPerShift")!;
    const share = num(s.facts, "labourSavedShare");
    if (share === undefined) {
      assumptions.push(`Labour hours saved at “${s.name}”: ${DEFAULTS.labourShare.map((x) => `${x * 100} %`).join(" / ")} of operator hours (low / likely / high)`);
      dataGaps.push({ field: `candidates.${s.id}.assumptions.labourHoursSavedPerMonth`, reason: `Share of operator hours saved at “${s.name}” is a screening default; confirm with a task study`, impact: "material" });
    }
    if (analysis.constraint && s.id !== analysis.constraint.stepId) {
      const limit = analysis.steps.find((x) => x.id === analysis.constraint!.stepId)?.name;
      dataGaps.push({ field: `processes.${s.id}`, reason: `“${s.name}” is not the line constraint (“${limit}” is): value no throughput gain here, only labour effects`, impact: "material" });
    }
    const [a, b, c] = DEFAULTS.labourShare;
    const labour = operators * hoursPerMonth;
    for (const option of options) {
      const solution = option.match.solution;
      const capacity = solution.capabilities.throughputPerHour?.[application];
      const use = (d: number) => (capacity ? Math.min(1, d / (capacity * hoursPerMonth)) : 0.5);
      const lead = solution.deploymentLeadTimeWeeks ?? DEFAULTS.leadWeeks;
      const months = (w: number) => Math.round((w / 4.345) * 10) / 10;
      const gross = share === undefined ? { low: labour * a, mode: labour * b, high: labour * c } : { low: labour * share, mode: labour * share, high: labour * share };
      contexts[candidateIdFor(s.id, solution.id)] = { grossHoursSaved: gross, cashShare: cash ?? 1, manualCapacityPerHour: analysis.steps.find((x) => x.id === s.id)?.capacityPerHour, robotCapacityPerHour: capacity };
      const real = cash ?? 1;
      const operating: OperatingAssumptions = {
        labourHoursSavedPerMonth: share === undefined
          ? estimate(gross.low * real, gross.mode * real, gross.high * real, "h/month", "default_assumption")
          : { ...stated(gross.mode * real, "h/month"), confidence: "low" },
        utilisation: capacity
          ? estimate(use(low ?? demand), use(demand), use(high ?? demand), "fraction", "model_estimate", "Demand / nominal capacity")
          : estimate(0, 0.5, 1, "fraction", "default_assumption", "Capacity not published"),
        rampUpMonths: estimate(...DEFAULTS.rampUpMonths, "months", "default_assumption"),
        monthsToGoLive: estimate(months(lead.min), months((lead.min + lead.max) / 2), months(lead.max), "months", solution.deploymentLeadTimeWeeks ? "supplier_datasheet" : "default_assumption"),
        achievableThroughputPerHour: capacity ? { ...stated(capacity, `${unit}/h`), source: "supplier_datasheet" } : undefined,
        customerOneTimeCost: siteCost === undefined ? undefined : stated(siteCost, currency!),
      };
      candidates.push({ candidateId: candidateIdFor(s.id, solution.id), processId: s.id, solution, offers: option.offers, assumptions: operating, technicalAssessment: option.assessment });
    }
    const capacity = analysis.steps.find((x) => x.id === s.id)?.capacityPerHour;
    const defects = num(s.facts, "defectRate");
    const optionalMonths = num(g, "line.demandSecuredMonths");
    processes.push({
      processId: s.id,
      name: s.name,
      application,
      unitName: unit,
      monthlyDemandUnits: { ...estimate(low ?? demand, demand, high ?? demand, `${unit}/month`, "customer_provided", low === undefined && high === undefined ? "Single figure, no range given" : undefined), confidence: low !== undefined && high !== undefined ? "medium" : "low" },
      annualDemandGrowth: typeof growth === "number" ? stated(growth, "fraction/year") : undefined,
      demandSecuredMonths: optionalMonths === undefined ? undefined : Math.round(optionalMonths),
      shiftsPerDay: v("line.shiftsPerDay"),
      hoursPerShift: v("line.hoursPerShift"),
      operatingDaysPerYear: Math.round(v("line.operatingDaysPerYear")),
      operatorsPerShift: stated(operators, "FTE"),
      loadedLabourCostPerHour: stated(v("line.labourCostPerHour"), `${currency}/h`),
      currentThroughputPerHour: capacity ? stated(capacity, `${unit}/h`) : undefined,
      scrapRate: defects === undefined ? undefined : stated(defects, "fraction"),
    });
  }

  const optionalInt = (k: string) => (num(g, k) === undefined ? undefined : Math.round(num(g, k)!));
  const employees = optionalInt("company.employees");

  const parsed = UnderwritingRequest.safeParse({
    schemaVersion: SCHEMA_VERSION,
    requestId: ids.requestId,
    projectId: ids.projectId,
    createdAt: new Date().toISOString(),
    journey: ids.preselected ? "marketplace_direct" : "guided_assessment",
    // The finance engine does not need the company's identity, so none is invented when absent.
    company: { name: str(g, "company.name") ?? "Not disclosed", industry: str(g, "company.industry") ?? "Not disclosed", country: focus!.matching.requirements.region, employeeCount: employees || undefined },
    financialProfile: {
      currency,
      availableCapital: num(g, "finance.availableCapital"),
      minCashReserve: num(g, "finance.minCashReserve"),
      currentCash: num(g, "finance.currentCash"),
      maxUpfrontSpend: num(g, "finance.maxUpfrontSpend"),
      monthlyOperatingBudget: num(g, "finance.monthlyOperatingBudget"),
      annualDiscountRate: num(g, "finance.annualDiscountRate"),
      investmentHorizonMonths: optionalInt("finance.horizonMonths"),
      maxPaybackMonths: optionalInt("finance.maxPaybackMonths") || undefined,
      riskTolerance: str(g, "finance.riskTolerance"),
    },
    processes,
    candidates,
    dataGaps,
    // Counteroffers and reverse DCF are computed per solution in the financial terminal.
    options: { monteCarloRuns: RUNS, seed: SEED, includeSwitchingStrategies: true, includeReverseDcf: false },
  });
  if (!parsed.success) return { ok: false, missing: parsed.error.issues.map((i) => `valid value for ${i.path.join(".")}`), assumptions };

  // Optional inputs the engine reads beyond contract v1.0; sent only when the customer gave them.
  const request: FinanceRequest = parsed.data;
  const loss = num(g, "finance.maxDownsideLoss");
  const commitment = optionalInt("finance.maxCommitmentMonths");
  if (loss !== undefined) request.financialProfile.maxDownsideLoss = loss;
  if (commitment !== undefined) request.financialProfile.maxCommitmentMonths = commitment;
  const renewal = num(g, "line.orderRenewalProbability");
  if (renewal !== undefined) for (const p of request.processes) p.orderRenewalProbability = renewal;
  if (cash === undefined) assumptions.push("Saved operator hours are treated as cash savings until you say otherwise");
  return { ok: true, request, contexts, assumptions };
}
