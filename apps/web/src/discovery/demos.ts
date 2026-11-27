/** Fictitious companies for demonstration. Every fact is marked origin "demo". */
import type { Fact, Profile } from "./profile";

const facts = (values: Record<string, Fact["value"]>): Record<string, Fact> => Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value, origin: "demo" as const }]));

const finance = { "finance.currency": "EUR", "finance.availableCapital": 150000, "finance.currentCash": 420000, "finance.minCashReserve": 200000, "finance.maxUpfrontSpend": 110000, "finance.monthlyOperatingBudget": 6000, "finance.horizonMonths": 60, "finance.maxPaybackMonths": 36, "finance.riskTolerance": "low" };
const site = { "site.itemWeightKg": 12, "site.availableAreaM2": 20, "site.existingMachinery": "Filler, belt conveyor, manual stretch wrapper", "site.internalOwner": true, "site.consistentProduct": true, "site.powerAvailable": true, "site.staffInformed": true };
const line = { "line.unitName": "cases", "line.shiftsPerDay": 2, "line.hoursPerShift": 8, "line.operatingDaysPerYear": 250, "line.labourCostPerHour": 31, "line.demandSecuredMonths": 18 };

export const DEMOS: { id: string; title: string; story: string; profile: Profile }[] = [
  {
    id: "wrong-target",
    title: "“We need a palletising robot”",
    story: "The customer wants a palletiser. The bottleneck is somewhere else.",
    profile: {
      skipped: [],
      facts: facts({ "company.name": "Muster Foods (fictitious)", "company.industry": "Food manufacturing", "company.country": "DE", "goal.primary": "throughput", "goal.requestedStep": "Palletising", "line.monthlyDemand": 110000, "line.monthlyDemandLow": 95000, "line.monthlyDemandHigh": 120000, ...line, ...site, ...finance }),
      steps: [
        { id: "s1", name: "Filling", facts: facts({ capacityPerHour: 600, operatorsPerShift: 1, necessary: "yes" }) },
        { id: "s2", name: "Case packing", facts: facts({ capacityPerHour: 300, operatorsPerShift: 3, necessary: "yes", requirementOwner: "Retail customer packing spec", improvementTried: "no", improvementIdea: "Pre-erected cases and a standard packing station layout", application: "packaging", problem: "Queue builds up before packing every shift" }) },
        { id: "s3", name: "Palletising", facts: facts({ capacityPerHour: 500, operatorsPerShift: 2, necessary: "yes", requirementOwner: "Logistics lead", improvementTried: "yes", application: "palletizing", safetyConcern: true }) },
      ],
    },
  },
  {
    id: "right-target",
    title: "End-of-line is falling behind",
    story: "Palletising really is the constraint and has earned automation.",
    profile: {
      skipped: [],
      facts: facts({ "company.name": "Beispiel Packaging (fictitious)", "company.industry": "Packaging", "company.country": "DE", "goal.primary": "throughput", "goal.requestedStep": "Palletising", "line.monthlyDemand": 100000, "line.monthlyDemandLow": 85000, "line.monthlyDemandHigh": 110000, ...line, ...site, ...finance }),
      steps: [
        { id: "s1", name: "Filling", facts: facts({ capacityPerHour: 600, operatorsPerShift: 1, necessary: "yes" }) },
        { id: "s2", name: "Case packing", facts: facts({ capacityPerHour: 420, operatorsPerShift: 2, necessary: "yes" }) },
        { id: "s3", name: "Palletising", facts: facts({ capacityPerHour: 280, operatorsPerShift: 2, necessary: "yes", requirementOwner: "Logistics lead", improvementTried: "yes", application: "palletizing", staffingDifficulty: true, safetyConcern: true, problem: "Manual lifting; late shift often short-staffed" }) },
      ],
    },
  },
];
