/** Operational estimates handed to the finance engine. No money is calculated here. */
import type { DataGap, Estimate, OperatingAssumptions, RobotSolution } from "@robo/contracts";
import type { Opportunity } from "./opportunities";

const estimate = (low: number, mode: number, high: number, unit: string, source: Estimate["source"], note?: string): Estimate => ({ low, mode, high, unit, source, confidence: "low", note });
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function estimateOperatingAssumptions(opportunity: Opportunity, solution: RobotSolution, candidateId: string): { assumptions: OperatingAssumptions; dataGaps: DataGap[] } {
  const { process, annualOperatorHours } = opportunity;
  const hoursPerMonth = annualOperatorHours / 12;
  const availableHoursPerMonth = (process.shiftsPerDay * process.hoursPerShift * process.operatingDaysPerYear) / 12;
  const capacity = solution.capabilities.throughputPerHour?.[process.application];
  const use = (demand: number) => clamp(demand / ((capacity ?? 1) * availableHoursPerMonth));
  const lead = solution.deploymentLeadTimeWeeks ?? { min: 8, max: 26 };
  const months = (weeks: number) => Math.round((weeks / 4.345) * 10) / 10;

  const dataGaps: DataGap[] = [
    { field: `candidates.${candidateId}.assumptions.labourHoursSavedPerMonth`, reason: "Screening default (50-85 % of operator hours); confirm with a task study", impact: "material" },
    { field: `candidates.${candidateId}.assumptions.customerOneTimeCost`, reason: "Site preparation cost not yet collected", impact: "material" },
  ];
  if (capacity === undefined) dataGaps.push({ field: `candidates.${candidateId}.solution.capabilities.throughputPerHour`, reason: "Capacity unknown, utilisation cannot be estimated", impact: "blocking" });

  return {
    assumptions: {
      labourHoursSavedPerMonth: estimate(hoursPerMonth * 0.5, hoursPerMonth * 0.7, hoursPerMonth * 0.85, "h/month", "default_assumption"),
      utilisation: capacity === undefined
        ? estimate(0, 0.5, 1, "fraction", "default_assumption", "Capacity unknown")
        : estimate(use(process.monthlyDemand.low), use(process.monthlyDemand.mode), use(process.monthlyDemand.high), "fraction", "model_estimate", "Demand / nominal capacity"),
      rampUpMonths: estimate(1, 2, 4, "months", "default_assumption"),
      monthsToGoLive: estimate(months(lead.min), months((lead.min + lead.max) / 2), months(lead.max), "months", solution.deploymentLeadTimeWeeks ? "supplier_datasheet" : "default_assumption"),
    },
    dataGaps,
  };
}
