/** Everything discovery can learn. One catalogue drives extraction, verification, questions and the UI. */
import { Application } from "@robo/contracts";

export type FieldType = "text" | "number" | "fraction" | "bool" | "enum";
export type Group = "Company" | "Objective" | "Production" | "Site" | "Finance" | "Step";

export interface FieldDef {
  key: string;
  group: Group;
  type: FieldType;
  label: string;
  unit?: string;
  question: string;
  why: string;
  options?: readonly string[];
  min?: number;
  max?: number;
}

const f = (group: Group, key: string, type: FieldType, label: string, question: string, why: string, extra: Partial<FieldDef> = {}): FieldDef => ({ key, group, type, label, question, why, min: 0, ...extra });

export const GLOBAL_FIELDS: FieldDef[] = [
  f("Company", "company.name", "text", "Company", "What is your company called?", "It goes on the supplier brief."),
  f("Company", "company.industry", "text", "Industry", "What industry are you in?", "Hygiene, safety and integration rules depend on it."),
  f("Company", "company.country", "text", "Country (ISO code)", "Which country is the site in?", "Only suppliers serving your region count."),
  f("Company", "company.employees", "number", "Employees", "Roughly how many people work there?", "Indicates available engineering support."),
  f("Objective", "goal.primary", "enum", "Main objective", "What matters most: more output, less manual labour, better quality, safety, or lower cost?", "The right step to change depends on the goal.", { options: ["throughput", "labour", "quality", "safety", "cost"] }),
  f("Objective", "goal.requestedStep", "text", "Wants to automate", "Is there a step you already plan to automate?", "We test that assumption against the bottleneck."),
  f("Production", "line.unitName", "text", "Unit", "What do you count output in (cases, parts, pallets)?", "All rates use this unit."),
  f("Production", "line.monthlyDemand", "number", "Monthly demand", "How many units per month do you need to deliver, typically?", "Sets the pace the line must hold."),
  f("Production", "line.monthlyDemandLow", "number", "Demand, weak month", "What is demand in a weak month?", "Downside risk depends on it."),
  f("Production", "line.monthlyDemandHigh", "number", "Demand, peak month", "What is demand in a peak month?", "Equipment must survive the peak."),
  f("Production", "line.annualDemandGrowth", "fraction", "Demand growth per year", "How do you expect demand to change per year, for example +5 % or -3 % (0 if flat)?", "A line that copes today may not cope within the planning horizon.", { min: -0.9, max: 2 }),
  f("Production", "line.shiftsPerDay", "number", "Shifts per day", "How many shifts do you run per day?", "Defines available time.", { max: 4 }),
  f("Production", "line.hoursPerShift", "number", "Hours per shift", "How many hours is a shift?", "Defines available time.", { max: 12 }),
  f("Production", "line.operatingDaysPerYear", "number", "Operating days per year", "How many days per year does the line run?", "Defines available time.", { min: 1, max: 366 }),
  f("Production", "line.labourCostPerHour", "number", "Loaded labour cost per hour", "What does one operator hour cost you, fully loaded?", "The finance engine needs it."),
  f("Production", "line.demandSecuredMonths", "number", "Demand secured (months)", "For how many months is this demand contractually secured?", "Long commitments beyond it carry risk."),
  f("Site", "site.itemWeightKg", "number", "Heaviest item (kg)", "How heavy is the heaviest item to be handled, in kg?", "Mandatory for choosing robot payload."),
  f("Site", "site.availableAreaM2", "number", "Available area (m²)", "How much floor area is free at that step, in m²?", "Excludes cells that do not fit."),
  f("Site", "site.existingMachinery", "text", "Existing machinery", "What machines and conveyors surround this step?", "Determines integration effort."),
  f("Site", "site.constraints", "text", "Technical constraints", "Any constraints: washdown, temperature, ceiling height, hygiene?", "Can rule out equipment."),
  f("Site", "site.internalOwner", "bool", "Internal project owner", "Is there a named person who will own this project internally?", "Unowned automation projects stall."),
  f("Site", "site.consistentProduct", "bool", "Consistent product presentation", "Do items arrive at the step in a consistent position and format?", "Inconsistent input defeats most robots."),
  f("Site", "site.powerAvailable", "bool", "Power supply ready", "Is suitable power (typically 400 V) available at the location?", "Basic installation condition."),
  f("Site", "site.staffInformed", "bool", "Team involved", "Have the operators and their representatives been involved?", "Needed before deployment."),
  f("Site", "site.preparationCost", "number", "Site preparation cost", "What would site preparation cost on your side (power, floor, guarding), outside any supplier offer?", "A hidden one-time cost can overturn the investment case."),
  f("Finance", "finance.currency", "enum", "Currency", "Which currency do you plan in?", "No conversion is applied.", { options: ["EUR", "USD", "GBP", "CHF"] }),
  f("Finance", "finance.availableCapital", "number", "Capital available", "How much capital could you deploy for this?", "Limits which acquisition models are possible."),
  f("Finance", "finance.currentCash", "number", "Current cash", "What is your current cash position? (Never shared with suppliers.)", "Liquidity test."),
  f("Finance", "finance.minCashReserve", "number", "Minimum cash reserve", "What cash reserve must never be breached?", "Liquidity floor."),
  f("Finance", "finance.maxUpfrontSpend", "number", "Maximum upfront spend", "What is the most you would pay upfront?", "Capital commitment limit."),
  f("Finance", "finance.monthlyOperatingBudget", "number", "Monthly operating budget", "What monthly operating budget could cover fees and service?", "Limits rental and RaaS."),
  f("Finance", "finance.horizonMonths", "number", "Planning horizon (months)", "Over how many months should the investment be judged?", "The evaluation period.", { min: 1, max: 240 }),
  f("Finance", "finance.maxPaybackMonths", "number", "Maximum payback (months)", "Within how many months must it pay back?", "Your own risk limit.", { min: 1 }),
  f("Finance", "finance.maxDownsideLoss", "number", "Largest acceptable bad-case loss", "In a bad case, what is the largest loss you could accept?", "Decides which contracts are permissible."),
  f("Finance", "finance.maxCommitmentMonths", "number", "Longest contract you would sign (months)", "What is the longest contract commitment you would accept, in months?", "A hard limit on lock-in."),
  f("Finance", "finance.annualDiscountRate", "fraction", "Discount rate (per year)", "What annual return must money earn in your business (your discount rate)?", "Prices the cost of tying up money over time.", { max: 1 }),
  f("Finance", "finance.savingsType", "enum", "What saved labour hours do", "If a robot saves operator hours: does that remove cash cost (overtime, agency, hires avoided), only free capacity, or partly both?", "Only removed cost is a financial saving.", { options: ["removes_cost", "partly", "capacity_only"] }),
  f("Finance", "finance.cashSavingsShare", "fraction", "Share of saved hours that is cash", "Roughly what share of saved hours would remove real cash cost?", "Used when savings are only partly cash.", { max: 1 }),
  f("Production", "line.orderRenewalProbability", "fraction", "Chance orders continue afterwards", "After your secured orders end, how likely is it that they continue?", "Long commitments depend on it.", { max: 1 }),
  f("Finance", "finance.riskTolerance", "enum", "Risk tolerance", "How much risk can you accept: low, medium or high?", "Sets how cautious the underwriting is.", { options: ["low", "medium", "high"] }),
];

export const STEP_FIELDS: FieldDef[] = [
  f("Step", "capacityPerHour", "number", "Capacity per hour", "How many units per hour can “{step}” really manage?", "Finds the bottleneck."),
  f("Step", "cycleTimeSec", "number", "Cycle time (s)", "How many seconds does one unit take at “{step}”?", "Finds the bottleneck.", { min: 0.01 }),
  f("Step", "stations", "number", "Parallel stations", "How many stations run “{step}” in parallel?", "Multiplies capacity.", { min: 1 }),
  f("Step", "operatorsPerShift", "number", "Operators per shift", "How many operators work on “{step}” per shift?", "Labour at stake."),
  f("Step", "necessary", "enum", "Truly required", "Does the product or customer truly require “{step}”? (yes / no / unsure)", "Never automate a step that should not exist.", { options: ["yes", "no", "unsure"] }),
  f("Step", "requirementOwner", "text", "Requirement owner", "Who, by name or role, requires “{step}” to be done this way?", "Requirements without an owner are often obsolete."),
  f("Step", "improvementTried", "enum", "Improved without automation", "Have you already improved “{step}” without a robot (layout, standard work, changeover, fixtures)? (yes / no / not possible)", "Simplify before automating.", { options: ["yes", "no", "not_possible"] }),
  f("Step", "improvementIdea", "text", "Known improvement", "Is there a simpler fix for “{step}” you know of but have not done?", "A cheap fix may remove the need."),
  f("Step", "application", "enum", "Task type", "Which task type is closest to “{step}”?", "Maps the step to robot categories.", { options: [...Application.options, "other"] }),
  f("Step", "problem", "text", "Pain point", "What goes wrong at “{step}” today?", "Evidence of the inefficiency."),
  f("Step", "staffingDifficulty", "bool", "Hard to staff", "Is “{step}” hard to staff?", "A real reason to automate."),
  f("Step", "safetyConcern", "bool", "Safety or ergonomic concern", "Is there a safety or ergonomic problem at “{step}”?", "A real reason to automate."),
  f("Step", "downtimeShare", "fraction", "Time lost to stoppages", "What share of scheduled time does “{step}” stand still?", "Shows how much a non-robot fix could recover.", { max: 0.95 }),
  f("Step", "improvedCapacityPerHour", "number", "Capacity after simpler fix", "What capacity per hour would you expect at “{step}” after a simpler fix?", "Compares the fix with automation."),
  f("Step", "conventionalAlternative", "text", "Non-robot equipment option", "Is there conventional (non-robot) equipment that could do “{step}”?", "A simple machine may beat a robot."),
  f("Step", "conventionalCapacityPerHour", "number", "Its capacity per hour", "What capacity per hour does that conventional equipment offer at “{step}”?", "Compares it with the alternatives."),
  f("Step", "labourSavedShare", "fraction", "Operator time a robot would save", "What share of operator time at “{step}” would a robot realistically save?", "Replaces our screening default of 50-85 %.", { max: 1 }),
  f("Step", "defectRate", "fraction", "Defect rate", "What share of units is defective at “{step}”?", "Quality loss at this step.", { max: 1 }),
];

export const globalField = (key: string) => GLOBAL_FIELDS.find((d) => d.key === key);
export const stepField = (key: string) => STEP_FIELDS.find((d) => d.key === key);

/** A recorded value as shown to the customer: fractions as percentages. */
export function formatValue(key: string, value: unknown): string {
  const def = globalField(key) ?? stepField(key);
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return def?.type === "fraction" ? `${Math.round(value * 1000) / 10} %` : value.toLocaleString("en-GB");
  return String(value).replace(/_/g, " ");
}
