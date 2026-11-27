/** Fictitious companies for demonstration. Every fact is marked origin "demo". */
import type { Fact, Profile } from "./profile";

const facts = (values: Record<string, Fact["value"]>): Record<string, Fact> => Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value, origin: "demo" as const }]));

const finance = { "finance.currency": "EUR", "finance.availableCapital": 150000, "finance.currentCash": 420000, "finance.minCashReserve": 200000, "finance.maxUpfrontSpend": 110000, "finance.monthlyOperatingBudget": 6000, "finance.horizonMonths": 60, "finance.maxPaybackMonths": 36, "finance.riskTolerance": "low", "finance.annualDiscountRate": 0.08, "finance.savingsType": "removes_cost" };
const site = { "site.itemWeightKg": 12, "site.availableAreaM2": 20, "site.existingMachinery": "Filler, belt conveyor, manual stretch wrapper", "site.internalOwner": true, "site.consistentProduct": true, "site.powerAvailable": true, "site.staffInformed": true };
const line = { "line.unitName": "cases", "line.shiftsPerDay": 2, "line.hoursPerShift": 8, "line.operatingDaysPerYear": 250, "line.labourCostPerHour": 31, "line.demandSecuredMonths": 18, "line.orderRenewalProbability": 0.7 };

export const DEMOS: { id: string; title: string; story: string; profile: Profile }[] = [
  {
    id: "wrong-target",
    title: "“Automate our packaging”",
    story: "They want to automate packaging. Quality inspection is what limits the line.",
    profile: {
      skipped: [],
      facts: facts({ "company.name": "Muster Foods (fictitious)", "company.industry": "Food manufacturing", "company.country": "DE", "goal.primary": "throughput", "goal.requestedStep": "Packaging", "line.monthlyDemand": 108000, "line.monthlyDemandLow": 98000, "line.monthlyDemandHigh": 112000, "line.annualDemandGrowth": 0.02, ...line, ...site, ...finance }),
      steps: [
        { id: "s1", name: "Filling", facts: facts({ capacityPerHour: 600, operatorsPerShift: 1, necessary: "yes", application: "other" }) },
        { id: "s2", name: "Quality inspection", facts: facts({ capacityPerHour: 300, operatorsPerShift: 2, necessary: "yes", requirementOwner: "Quality manager", improvementTried: "no", improvementIdea: "Fix lighting and inspect at the filler outfeed", downtimeShare: 0.12, conventionalAlternative: "Inline vision check", application: "quality_inspection", problem: "Queue builds up before inspection every shift" }) },
        { id: "s3", name: "Packaging", facts: facts({ capacityPerHour: 500, operatorsPerShift: 3, necessary: "yes", requirementOwner: "Logistics lead", improvementTried: "yes", application: "packaging", staffingDifficulty: true }) },
      ],
    },
  },
  {
    id: "right-target",
    title: "End-of-line is falling behind",
    story: "Palletising really is the constraint and has earned automation.",
    profile: {
      skipped: [],
      facts: facts({ "company.name": "Beispiel Packaging (fictitious)", "company.industry": "Packaging", "company.country": "DE", "goal.primary": "throughput", "goal.requestedStep": "Palletising", "line.monthlyDemand": 100000, "line.monthlyDemandLow": 95000, "line.monthlyDemandHigh": 108000, "line.annualDemandGrowth": 0.03, ...line, ...site, ...finance }),
      steps: [
        { id: "s1", name: "Filling", facts: facts({ capacityPerHour: 600, operatorsPerShift: 1, necessary: "yes" }) },
        { id: "s2", name: "Case packing", facts: facts({ capacityPerHour: 420, operatorsPerShift: 2, necessary: "yes" }) },
        { id: "s3", name: "Palletising", facts: facts({ capacityPerHour: 250, operatorsPerShift: 2, necessary: "yes", requirementOwner: "Logistics lead", improvementTried: "yes", application: "palletizing", staffingDifficulty: true, safetyConcern: true, problem: "Manual lifting; late shift often short-staffed" }) },
      ],
    },
  },
];

/** Limits that bind: the most valuable contract is not one the company may sign. */
const tight: Profile = structuredClone(DEMOS[1]!.profile);
for (const [key, value] of Object.entries({ "finance.availableCapital": 90000, "finance.currentCash": 380000, "finance.minCashReserve": 300000, "finance.maxUpfrontSpend": 60000, "finance.maxDownsideLoss": 40000, "line.demandSecuredMonths": 9, "line.orderRenewalProbability": 0.65 })) tight.facts[key] = { value, origin: "demo" };
DEMOS.push({ id: "tight-cash", title: "Tight cash, uncertain orders", story: "The most valuable contract breaks the company's cash limits.", profile: tight });

/** The same case with decisive facts missing. */
const incomplete: Profile = structuredClone(DEMOS[1]!.profile);
delete incomplete.facts["site.itemWeightKg"];
delete incomplete.facts["site.consistentProduct"];
DEMOS.push({ id: "missing-fact", title: "One number is missing", story: "Looks promising, but a decisive fact is unknown.", profile: incomplete });
