/** Keeps the original /api/assess shape working (used by the shared smoke script). */
import { Application, CurrencyCode } from "@robo/contracts";
import { z } from "zod";
import { emptyProfile, type Fact, type Profile } from "../discovery/profile";

const Range = z.object({ low: z.number().min(0), mode: z.number().min(0), high: z.number().min(0) });
export const Assessment = z.object({
  company: z.object({ name: z.string(), industry: z.string(), country: z.string().length(2) }),
  financialProfile: z.object({ currency: CurrencyCode, availableCapital: z.number().optional(), investmentHorizonMonths: z.number().int().positive(), riskTolerance: z.enum(["low", "medium", "high"]) }),
  processes: z.array(z.object({ name: z.string().min(1), application: Application, unitName: z.string(), monthlyDemand: Range, shiftsPerDay: z.number(), hoursPerShift: z.number(), operatingDaysPerYear: z.number(), operatorsPerShift: z.number(), loadedLabourCostPerHour: z.number(), itemWeightKg: z.number().optional(), availableAreaM2: z.number().optional() })).min(1),
});

export function toProfile(a: z.infer<typeof Assessment>): Profile {
  const p = emptyProfile();
  const put = (target: Record<string, Fact>, values: Record<string, Fact["value"] | undefined>) => {
    for (const [k, value] of Object.entries(values)) if (value !== undefined) target[k] = { value, origin: "answered" };
  };
  const first = a.processes[0]!;
  put(p.facts, {
    "company.name": a.company.name, "company.industry": a.company.industry, "company.country": a.company.country,
    "finance.currency": a.financialProfile.currency, "finance.availableCapital": a.financialProfile.availableCapital, "finance.horizonMonths": a.financialProfile.investmentHorizonMonths, "finance.riskTolerance": a.financialProfile.riskTolerance,
    "line.unitName": first.unitName, "line.monthlyDemand": first.monthlyDemand.mode, "line.monthlyDemandLow": first.monthlyDemand.low, "line.monthlyDemandHigh": first.monthlyDemand.high,
    "line.shiftsPerDay": first.shiftsPerDay, "line.hoursPerShift": first.hoursPerShift, "line.operatingDaysPerYear": first.operatingDaysPerYear, "line.labourCostPerHour": first.loadedLabourCostPerHour,
    "site.itemWeightKg": first.itemWeightKg, "site.availableAreaM2": first.availableAreaM2,
  });
  p.steps = a.processes.slice(0, 15).map((x, i) => {
    const facts: Record<string, Fact> = {};
    put(facts, { application: x.application, operatorsPerShift: x.operatorsPerShift });
    return { id: `s${i + 1}`, name: x.name, facts };
  });
  return p;
}
