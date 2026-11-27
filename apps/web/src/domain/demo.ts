import type { Assessment } from "./intake";

export const demoAssessment: Assessment = {
  company: { name: "Demo Food Packaging GmbH (fictitious)", industry: "food_manufacturing", country: "DE", employeeCount: 120 },
  financialProfile: { currency: "EUR", availableCapital: 150000, minCashReserve: 200000, currentCash: 420000, maxUpfrontSpend: 110000, monthlyOperatingBudget: 6000, investmentHorizonMonths: 60, maxPaybackMonths: 36, riskTolerance: "low" },
  processes: [
    {
      name: "End-of-line case palletizing", application: "palletizing", unitName: "cases",
      monthlyDemand: { low: 70000, mode: 90000, high: 100000 },
      shiftsPerDay: 2, hoursPerShift: 8, operatingDaysPerYear: 250, operatorsPerShift: 2, loadedLabourCostPerHour: 31,
      itemWeightKg: 12, availableAreaM2: 20, demandSecuredMonths: 18, bottleneck: "Hard to staff the late shift",
    },
  ],
};
