/** Pure, deterministic filtering of marketplace results. Usable on server and client. */
import { Application, type SolutionMatch, type TechnicalAssessment } from "@robo/contracts";
import { bool, num, str, type Profile } from "../discovery/profile";
import type { Analysis } from "./analysis";
import { atLeast } from "./demand";
import { assessFeasibility } from "./feasibility";

/** Allowance for gripper weight on top of the item. An engineering default, shown to the customer. */
export const GRIPPER_PAYLOAD_FACTOR = 1.5;
const HANDLING: Application[] = ["palletizing", "depalletizing", "pick_and_place", "packaging", "machine_tending", "assembly", "intralogistics"];

export interface Requirements {
  stepName?: string;
  application?: Application;
  payloadKg?: number;
  throughputPerHour?: number;
  areaM2?: number;
  region?: string;
  needsPayload: boolean;
  items: { label: string; value: string; mandatory: boolean; basis: string }[];
}

export interface Shortlisted {
  match: SolutionMatch;
  assessment: TechnicalAssessment;
  /** What the marketplace data says about who integrates it. */
  integration: "included" | "separately_priced" | "not_offered";
  supplierNotes: string[];
}

export interface Matching {
  status: "matched" | "all_excluded" | "no_coverage" | "no_category" | "unknown_task" | "unavailable";
  message: string;
  requirements: Requirements;
  candidates: Shortlisted[];
  excluded: { solutionName: string; supplierName: string; reasons: string[] }[];
}

export function toRequirements(profile: Profile, analysis: Analysis, stepId = analysis.focusStepId): Requirements {
  const step = profile.steps.find((s) => s.id === stepId);
  const raw = step ? str(step.facts, "application") : undefined;
  const parsed = Application.safeParse(raw);
  const application = parsed.success ? parsed.data : undefined;
  const weight = num(profile.facts, "site.itemWeightKg");
  const region = str(profile.facts, "company.country")?.toUpperCase();
  const unit = str(profile.facts, "line.unitName") ?? "units";
  const r: Requirements = {
    stepName: step?.name,
    application,
    payloadKg: weight ? weight * GRIPPER_PAYLOAD_FACTOR : undefined,
    throughputPerHour: analysis.designPerHour,
    areaM2: num(profile.facts, "site.availableAreaM2"),
    region: region && /^[A-Z]{2}$/.test(region) ? region : undefined,
    needsPayload: application ? HANDLING.includes(application) : false,
    items: [],
  };
  const add = (label: string, value: string | undefined, mandatory: boolean, basis: string) => r.items.push({ label, value: value ?? "To be confirmed", mandatory, basis });
  add("Application", application?.replace(/_/g, " ") ?? (raw === "other" ? "No standard robot category" : undefined), true, `Task at “${step?.name ?? "?"}”`);
  if (r.needsPayload) add("Payload", r.payloadKg ? `at least ${r.payloadKg} kg` : undefined, true, weight ? `${weight} kg item × ${GRIPPER_PAYLOAD_FACTOR} gripper allowance (our engineering default)` : "Item weight not given");
  add("Throughput", r.throughputPerHour ? `at least ${atLeast(r.throughputPerHour)} ${unit}/h` : undefined, true, analysis.peakPerHour === undefined ? "Typical monthly demand only: peak not given" : "Peak monthly demand spread over scheduled hours");
  add("Footprint", r.areaM2 ? `at most ${r.areaM2} m²` : undefined, Boolean(r.areaM2), "Free floor area");
  add("Region", r.region, Boolean(r.region), "Supplier must serve the site");
  const constraints = str(profile.facts, "site.constraints");
  if (constraints) add("Site constraints", constraints, true, "Stated by you; supplier must confirm");
  const machinery = str(profile.facts, "site.existingMachinery");
  if (machinery) add("Interfaces", machinery, false, "Existing equipment to integrate with");
  if (bool(profile.facts, "site.consistentProduct") === false) add("Input handling", "Inconsistent product presentation", true, "Stated by you");
  return r;
}

function describeSupplier(match: SolutionMatch, requirements: Requirements): Pick<Shortlisted, "integration" | "supplierNotes"> {
  const included = match.offers.some((o) => o.includedServices.includes("integration"));
  const priced = match.offers.some((o) => o.charges.some((c) => c.category === "integration" || c.category === "installation"));
  const integration = included ? "included" : priced ? "separately_priced" : "not_offered";
  const notes: string[] = [];
  if (integration === "not_offered") notes.push("No offer covers integration: a system integrator must be engaged.");
  if (!match.solution.isCompleteCell) notes.push("Component, not a complete cell: tooling, safety and controls are extra.");
  if (!requirements.region) notes.push("Regional coverage unchecked: country unknown.");
  if (match.solution.isDemoData) notes.push("Illustrative configuration: specifications are demonstration data.");
  else notes.push("Manufacturer specifications are not independently verified: check the current datasheet.");
  if (match.offers.length && match.offers.every((o) => o.priceStatus === "on_request")) notes.push("Price on request.");
  else if (match.offers.some((o) => o.isDemoData)) notes.push("Prices are illustrative, not supplier offers.");
  return { integration, supplierNotes: notes };
}

export const isPriced = (match: SolutionMatch) => match.offers.some((o) => o.priceStatus !== "on_request" && o.charges.length > 0);
export const publishedThroughput = (match: SolutionMatch, application: Application | undefined) => (application ? match.solution.capabilities.throughputPerHour?.[application] : undefined);

/** `passed` lists ids that survived the marketplace's own mandatory filters, when it was asked. */
export function filterPool(requirements: Requirements, pool: SolutionMatch[], options: { stepName?: string; stepIsOther?: boolean; passed?: Set<string> } = {}): Matching {
  const empty = (status: Matching["status"], message: string): Matching => ({ status, message, requirements, candidates: [], excluded: [] });
  const application = requirements.application;
  if (!application) {
    return options.stepIsOther
      ? empty("no_category", `“${requirements.stepName}” has no standard robot category. A system integrator or a non-robot solution is needed.`)
      : empty("unknown_task", "The task type of this step is not yet known.");
  }
  const result: Matching = { status: "matched", message: "", requirements, candidates: [], excluded: [] };
  for (const match of pool) {
    if (!match.solution.applications.includes(application)) continue;
    const assessment = assessFeasibility(requirements, match);
    const reasons = assessment.verdict === "infeasible" ? [...assessment.conditions] : [];
    if (requirements.region && !match.supplier.serviceRegions.includes(requirements.region)) reasons.push(`Supplier does not serve ${requirements.region}`);
    if (!reasons.length && options.passed && !options.passed.has(match.solution.id)) reasons.push("Excluded by the marketplace's mandatory filters");
    if (reasons.length) result.excluded.push({ solutionName: match.solution.name, supplierName: match.supplier.name, reasons });
    else result.candidates.push({ match, assessment, ...describeSupplier(match, requirements) });
  }
  const order = { feasible: 0, feasible_with_conditions: 1, uncertain: 2, infeasible: 3 };
  const rank = (c: Shortlisted) => [order[c.assessment.verdict], c.match.solution.isCompleteCell ? 0 : 1, isPriced(c.match) ? 0 : 1] as const;
  result.candidates.sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1] || rank(a)[2] - rank(b)[2]);

  if (!result.candidates.length) {
    result.status = result.excluded.length ? "all_excluded" : "no_coverage";
    result.message = result.excluded.length ? "Every listed solution violates a mandatory requirement." : `The marketplace lists nothing for ${application.replace(/_/g, " ")} yet.`;
  } else result.message = `${result.candidates.length} solution(s) pass every mandatory requirement that can be checked.`;
  return result;
}
