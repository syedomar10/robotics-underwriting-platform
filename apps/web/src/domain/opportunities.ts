import type { ProcessIntake } from "./intake";

export interface Opportunity {
  processId: string;
  process: ProcessIntake;
  /** Manual effort addressed per year; the first screening signal, not a financial figure. */
  annualOperatorHours: number;
  /** Peak units per hour the solution must sustain. */
  requiredThroughputPerHour: number;
}

export function rankOpportunities(processes: ProcessIntake[]): Opportunity[] {
  return processes
    .map((process, i) => {
      const hoursPerYear = process.shiftsPerDay * process.hoursPerShift * process.operatingDaysPerYear;
      return {
        processId: `p${i + 1}`,
        process,
        annualOperatorHours: hoursPerYear * process.operatorsPerShift,
        requiredThroughputPerHour: (process.monthlyDemand.high * 12) / hoursPerYear,
      };
    })
    .sort((a, b) => b.annualOperatorHours - a.annualOperatorHours);
}
