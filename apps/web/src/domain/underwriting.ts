/** Packages operational data and offers for the finance engine. No money is calculated here. */
import { SCHEMA_VERSION, UnderwritingRequest, type Candidate, type DataGap, type Estimate, type OperatingAssumptions } from "@robo/contracts";
import { num, str, type Profile } from "../discovery/profile";
import type { Analysis } from "./analysis";
import type { Matching, Shortlisted } from "./matching";

/** Screening defaults. Sent with source "default_assumption" and listed to the customer. */
export const DEFAULTS = {
  labourShare: [0.5, 0.7, 0.85],
  rampUpMonths: [1, 2, 4],
  leadWeeks: { min: 8, max: 26 },
} as const;

export type Preparation =
  | { ok: true; request: UnderwritingRequest; assumptions: string[] }
  | { ok: false; missing: string[]; assumptions: string[] };

const estimate = (low: number, mode: number, high: number, unit: string, source: Estimate["source"], note?: string): Estimate => {
  const [a, b, c] = [low, mode, high].sort((x, y) => x - y) as [number, number, number];
  return { low: a, mode: b, high: c, unit, source, confidence: "low", note };
};
const stated = (v: number, unit: string): Estimate => ({ low: v, mode: v, high: v, unit, source: "customer_provided", confidence: "medium" });

export function prepareUnderwriting(profile: Profile, analysis: Analysis, matching: Matching, ids: { requestId: string; projectId: string; preselected: boolean }): Preparation {
  const g = profile.facts;
  const step = profile.steps.find((s) => s.id === analysis.focusStepId);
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
    country: matching.requirements.region,
  };
  const missing = Object.entries(need).filter(([, v]) => v === undefined).map(([k]) => k);
  const currency = str(g, "finance.currency");
  const usable = matching.candidates
    .map((c) => ({ ...c, offers: c.match.offers.filter((o) => !currency || o.currency === currency) }))
    .filter((c) => c.offers.length > 0);
  if (!usable.length) missing.push("a technically suitable solution with an offer in your currency");
  if (missing.length || !step || !matching.requirements.application) return { ok: false, missing, assumptions: [] };

  const v = (k: string) => num(g, k)!;
  const hoursPerMonth = (v("line.shiftsPerDay") * v("line.hoursPerShift") * v("line.operatingDaysPerYear")) / 12;
  const operators = num(step.facts, "operatorsPerShift")!;
  const demand = v("line.monthlyDemand");
  const low = num(g, "line.monthlyDemandLow");
  const high = num(g, "line.monthlyDemandHigh");
  const unit = str(g, "line.unitName") ?? "units";
  const application = matching.requirements.application;

  const dataGaps: DataGap[] = [
    { field: "candidates.assumptions.labourHoursSavedPerMonth", reason: "Share of operator hours saved is a screening default; confirm with a task study", impact: "material" },
    { field: "candidates.assumptions.customerOneTimeCost", reason: "Site preparation cost not yet known", impact: "material" },
  ];
  if (low === undefined || high === undefined) dataGaps.push({ field: "processes.monthlyDemandUnits", reason: "No demand range given; downside demand is untested", impact: "material" });

  const assumptions = [
    `Labour hours saved: ${DEFAULTS.labourShare.map((s) => `${s * 100} %`).join(" / ")} of operator hours at “${step.name}” (low / likely / high)`,
    `Ramp-up: ${DEFAULTS.rampUpMonths.join(" / ")} months`,
    "Utilisation: demand divided by the solution's nominal capacity",
  ];

  const candidates: Candidate[] = usable.map((c: Shortlisted & { offers: Candidate["offers"] }) => {
    const solution = c.match.solution;
    const capacity = solution.capabilities.throughputPerHour?.[application];
    const use = (d: number) => (capacity ? Math.min(1, d / (capacity * hoursPerMonth)) : 0.5);
    const lead = solution.deploymentLeadTimeWeeks ?? DEFAULTS.leadWeeks;
    const months = (w: number) => Math.round((w / 4.345) * 10) / 10;
    const labour = operators * hoursPerMonth;
    const [a, b, d] = DEFAULTS.labourShare;
    const operating: OperatingAssumptions = {
      labourHoursSavedPerMonth: estimate(labour * a, labour * b, labour * d, "h/month", "default_assumption"),
      utilisation: capacity
        ? estimate(use(low ?? demand), use(demand), use(high ?? demand), "fraction", "model_estimate", "Demand / nominal capacity")
        : estimate(0, 0.5, 1, "fraction", "default_assumption", "Capacity not published"),
      rampUpMonths: estimate(...DEFAULTS.rampUpMonths, "months", "default_assumption"),
      monthsToGoLive: estimate(months(lead.min), months((lead.min + lead.max) / 2), months(lead.max), "months", solution.deploymentLeadTimeWeeks ? "supplier_datasheet" : "default_assumption"),
      achievableThroughputPerHour: capacity ? { ...stated(capacity, `${unit}/h`), source: "supplier_datasheet" } : undefined,
    };
    return { candidateId: `cand-${step.id}-${solution.id}`, processId: step.id, solution, offers: c.offers, assumptions: operating, technicalAssessment: c.assessment };
  });

  const capacity = analysis.steps.find((s) => s.id === step.id)?.capacityPerHour;
  const defects = num(step.facts, "defectRate");
  const optionalInt = (k: string) => (num(g, k) === undefined ? undefined : Math.round(num(g, k)!));
  const employees = optionalInt("company.employees");

  const parsed = UnderwritingRequest.safeParse({
    schemaVersion: SCHEMA_VERSION,
    requestId: ids.requestId,
    projectId: ids.projectId,
    createdAt: new Date().toISOString(),
    journey: ids.preselected ? "marketplace_direct" : "guided_assessment",
    // The finance engine does not need the company's identity, so none is invented when absent.
    company: { name: str(g, "company.name") ?? "Not disclosed", industry: str(g, "company.industry") ?? "Not disclosed", country: matching.requirements.region, employeeCount: employees || undefined },
    financialProfile: {
      currency,
      availableCapital: num(g, "finance.availableCapital"),
      minCashReserve: num(g, "finance.minCashReserve"),
      currentCash: num(g, "finance.currentCash"),
      maxUpfrontSpend: num(g, "finance.maxUpfrontSpend"),
      monthlyOperatingBudget: num(g, "finance.monthlyOperatingBudget"),
      investmentHorizonMonths: optionalInt("finance.horizonMonths"),
      maxPaybackMonths: optionalInt("finance.maxPaybackMonths") || undefined,
      riskTolerance: str(g, "finance.riskTolerance"),
    },
    processes: [{
      processId: step.id,
      name: step.name,
      application,
      unitName: unit,
      monthlyDemandUnits: { ...estimate(low ?? demand, demand, high ?? demand, `${unit}/month`, "customer_provided", low === undefined && high === undefined ? "Single figure, no range given" : undefined), confidence: low !== undefined && high !== undefined ? "medium" : "low" },
      demandSecuredMonths: optionalInt("line.demandSecuredMonths"),
      shiftsPerDay: v("line.shiftsPerDay"),
      hoursPerShift: v("line.hoursPerShift"),
      operatingDaysPerYear: Math.round(v("line.operatingDaysPerYear")),
      operatorsPerShift: stated(operators, "FTE"),
      loadedLabourCostPerHour: stated(v("line.labourCostPerHour"), `${currency}/h`),
      currentThroughputPerHour: capacity ? stated(capacity, `${unit}/h`) : undefined,
      scrapRate: defects === undefined ? undefined : stated(defects, "fraction"),
    }],
    candidates,
    dataGaps,
    options: { monteCarloRuns: 10000, includeSwitchingStrategies: true, includeReverseDcf: true },
  });

  return parsed.success
    ? { ok: true, request: parsed.data, assumptions }
    : { ok: false, missing: parsed.error.issues.map((i) => `valid value for ${i.path.join(".")}`), assumptions };
}
