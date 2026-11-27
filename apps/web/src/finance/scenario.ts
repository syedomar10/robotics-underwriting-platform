/**
 * Turns slider changes into a modified UnderwritingRequest. Only operational inputs are derived
 * here; every monetary result comes back from the finance engine. Unchanged variables leave the
 * request untouched, so the original assessment is reproduced exactly.
 */
import type { Estimate } from "@robo/contracts";
import type { FinanceRequest, OperatingContext } from "./types";

export interface Variables {
  shiftsPerDay: number;
  hoursPerShift: number;
  daysPerMonth: number;
  monthlyDemand: number;
  demandGrowth: number;
  labourCost: number;
  operators: number;
  cashShare: number;
  /** Unplanned downtime beyond what the savings estimate assumes. */
  downtime: number;
  utilisation: number;
  integrationCost: number;
  goLive: number;
  ramp: number;
  securedMonths: number | null;
  renewalProbability: number | null;
  /** Hypothetical change to recurring supplier fees and to supplier one-time charges. */
  feeChange: number;
  setupChange: number;
}

export interface Derived { label: string; from: string; to: string; because: string }

export function baselineVariables(request: FinanceRequest, context: OperatingContext): Variables {
  const p = request.processes[0]!;
  const a = request.candidates[0]!.assumptions;
  return {
    shiftsPerDay: p.shiftsPerDay,
    hoursPerShift: p.hoursPerShift,
    daysPerMonth: p.operatingDaysPerYear / 12,
    monthlyDemand: p.monthlyDemandUnits.mode,
    demandGrowth: p.annualDemandGrowth?.mode ?? 0,
    labourCost: p.loadedLabourCostPerHour.mode,
    operators: p.operatorsPerShift.mode,
    cashShare: context.cashShare,
    downtime: 0,
    utilisation: a.utilisation.mode,
    integrationCost: a.customerOneTimeCost?.mode ?? 0,
    goLive: a.monthsToGoLive.mode,
    ramp: a.rampUpMonths.mode,
    securedMonths: p.demandSecuredMonths ?? null,
    renewalProbability: p.orderRenewalProbability ?? null,
    feeChange: 0,
    setupChange: 0,
  };
}

export const changedKeys = (base: Variables, vars: Variables) => (Object.keys(base) as (keyof Variables)[]).filter((k) => base[k] !== vars[k]);

const scheduledHours = (v: Variables) => v.shiftsPerDay * v.hoursPerShift * v.daysPerMonth;

/** Hours of manual work there actually is: running longer than demand requires saves nothing extra. */
function workHours(v: Variables, base: Variables, manualCapacity: number | undefined) {
  const scheduled = scheduledHours(v);
  // Without the manual rate the workload is unknown, so extra hours are not assumed to add savings.
  return manualCapacity ? Math.min(scheduled, v.monthlyDemand / manualCapacity) : Math.min(scheduled, scheduledHours(base));
}

const scale = (e: Estimate, f: number, note: string, max = Infinity): Estimate => ({ ...e, low: Math.min(max, e.low * f), mode: Math.min(max, e.mode * f), high: Math.min(max, e.high * f), source: "model_estimate", note });
const shift = (e: Estimate, delta: number, note: string): Estimate => ({ ...e, low: Math.max(0, e.low + delta), mode: Math.max(0, e.mode + delta), high: Math.max(0, e.high + delta), source: "customer_provided", note });
const exact = (v: number, unit: string): Estimate => ({ low: v, mode: v, high: v, unit, source: "customer_provided", confidence: "low", note: "Scenario value" });
const num = (v: number) => (Math.round(v * 10) / 10).toLocaleString("en-GB");
const pct = (v: number) => `${Math.round(v * 1000) / 10} %`;

export function applyScenario(base: FinanceRequest, context: OperatingContext, vars: Variables): { request: FinanceRequest; derived: Derived[]; warnings: string[] } {
  const from = baselineVariables(base, context);
  const changed = new Set(changedKeys(from, vars));
  const warnings: string[] = [];
  const robotLimit = context.robotCapacityPerHour && context.robotCapacityPerHour * scheduledHours(vars);
  if (robotLimit && vars.monthlyDemand > robotLimit + 1e-6) warnings.push(`The robot can produce about ${num(Math.floor(robotLimit))} units a month in this schedule, less than the demand of ${num(vars.monthlyDemand)}. Lost sales are not valued: no margin per unit was given.`);
  if (vars.shiftsPerDay * vars.hoursPerShift > 24) warnings.push("The schedule exceeds 24 hours a day.");
  if (!changed.size) return { request: base, derived: [], warnings };
  const request = structuredClone(base);
  const p = request.processes[0]!;
  const candidate = request.candidates[0]!;
  const a = candidate.assumptions;
  const derived: Derived[] = [];
  const has = (...keys: (keyof Variables)[]) => keys.some((k) => changed.has(k));

  if (has("shiftsPerDay")) p.shiftsPerDay = vars.shiftsPerDay;
  if (has("hoursPerShift")) p.hoursPerShift = vars.hoursPerShift;
  if (has("daysPerMonth")) p.operatingDaysPerYear = Math.min(366, Math.max(1, Math.round(vars.daysPerMonth * 12)));
  if (has("monthlyDemand")) p.monthlyDemandUnits = from.monthlyDemand ? scale(p.monthlyDemandUnits, vars.monthlyDemand / from.monthlyDemand, "Scenario demand") : exact(vars.monthlyDemand, p.monthlyDemandUnits.unit);
  if (has("demandGrowth")) p.annualDemandGrowth = exact(vars.demandGrowth, "fraction/year");
  if (has("labourCost")) p.loadedLabourCostPerHour = from.labourCost ? scale(p.loadedLabourCostPerHour, vars.labourCost / from.labourCost, "Scenario labour cost") : exact(vars.labourCost, p.loadedLabourCostPerHour.unit);
  if (has("operators")) p.operatorsPerShift = exact(vars.operators, "FTE");
  if (has("securedMonths")) {
    if (vars.securedMonths === null) delete p.demandSecuredMonths;
    else p.demandSecuredMonths = Math.round(vars.securedMonths);
  }
  if (has("renewalProbability")) {
    if (vars.renewalProbability === null) delete p.orderRenewalProbability;
    else p.orderRenewalProbability = vars.renewalProbability;
  }

  // Labour hours that turn into cash, re-derived from workload, staffing, realisation and downtime.
  if (has("shiftsPerDay", "hoursPerShift", "daysPerMonth", "monthlyDemand", "operators", "cashShare", "downtime")) {
    const baseWork = workHours(from, from, context.manualCapacityPerHour);
    const work = baseWork ? workHours(vars, from, context.manualCapacityPerHour) / baseWork : 1;
    const staff = from.operators ? vars.operators / from.operators : 1;
    const factor = work * staff * vars.cashShare * (1 - vars.downtime);
    const cap = vars.operators * scheduledHours(vars);
    const g = context.grossHoursSaved;
    const before = a.labourHoursSavedPerMonth.mode;
    a.labourHoursSavedPerMonth = { ...a.labourHoursSavedPerMonth, low: Math.min(cap, g.low * factor), mode: Math.min(cap, g.mode * factor), high: Math.min(cap, g.high * factor), source: "model_estimate", note: "Re-derived for the scenario" };
    derived.push({ label: "Cash-relevant labour hours saved per month", from: num(before), to: num(a.labourHoursSavedPerMonth.mode), because: work === 1 && has("shiftsPerDay", "hoursPerShift", "daysPerMonth") ? "Demand, not scheduled time, limits the work: extra hours add no savings" : "Workload × operators × realisable share × uptime" });
  }
  if (has("utilisation")) a.utilisation = exact(Math.min(1, vars.utilisation), "fraction");
  else if (has("shiftsPerDay", "hoursPerShift", "daysPerMonth", "monthlyDemand") && context.robotCapacityPerHour && scheduledHours(vars) > 0) {
    const factor = (vars.monthlyDemand / scheduledHours(vars)) / (from.monthlyDemand / scheduledHours(from));
    const before = a.utilisation.mode;
    a.utilisation = scale(a.utilisation, factor, "Demand / nominal robot capacity", 1);
    derived.push({ label: "Robot utilisation", from: pct(before), to: pct(a.utilisation.mode), because: "Same robot capacity, new demand per scheduled hour" });
  }
  if (has("integrationCost")) a.customerOneTimeCost = exact(vars.integrationCost, request.financialProfile.currency);
  if (has("goLive")) a.monthsToGoLive = shift(a.monthsToGoLive, vars.goLive - from.goLive, "Scenario go-live");
  if (has("ramp")) a.rampUpMonths = shift(a.rampUpMonths, vars.ramp - from.ramp, "Scenario ramp-up");

  if (has("feeChange", "setupChange")) {
    candidate.offers = candidate.offers.map((offer) => ({
      ...offer,
      priceStatus: offer.priceStatus === "on_request" ? offer.priceStatus : "indicative",
      charges: offer.charges.map((c) => {
        const recurring = c.category === "service_fee" || c.category === "usage_fee";
        const setup = c.timing === "one_time" && (c.category === "integration" || c.category === "installation" || c.category === "training");
        const f = recurring ? 1 + vars.feeChange : setup ? 1 + vars.setupChange : 1;
        return f === 1 ? c : { ...c, amount: { ...c.amount, amount: Math.round(c.amount.amount * f * 100) / 100 } };
      }),
    }));
  }
  return { request, derived, warnings };
}

/** A hypothetical firm term and monthly fee for one offer, to be re-checked by the engine. */
export function withTerms(request: FinanceRequest, offerId: string, terms: { minCommitmentMonths: number; monthlyFee: number }): FinanceRequest {
  const next = structuredClone(request);
  for (const offer of next.candidates[0]!.offers) {
    if (offer.id !== offerId) continue;
    const fees = offer.charges.filter((c) => c.timing === "monthly" && (c.category === "service_fee" || c.category === "usage_fee"));
    const total = fees.reduce((sum, c) => sum + c.amount.amount, 0);
    if (total > 0) for (const c of fees) c.amount.amount = Math.round(((c.amount.amount * terms.monthlyFee) / total) * 100) / 100;
    offer.terms.minCommitmentMonths = Math.max(0, Math.round(terms.minCommitmentMonths));
    offer.priceStatus = "indicative";
  }
  return next;
}

/** The part of a multi-option request that concerns one solution. */
export function singleCandidate(request: FinanceRequest, candidateId: string, reverse: boolean): FinanceRequest {
  const candidate = request.candidates.find((c) => c.candidateId === candidateId) ?? request.candidates[0]!;
  return {
    ...request,
    candidates: [candidate],
    processes: request.processes.filter((p) => p.processId === candidate.processId),
    options: { ...request.options, includeSwitchingStrategies: true, includeReverseDcf: reverse },
  };
}
