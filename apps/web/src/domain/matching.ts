/** Opportunity -> requirements -> marketplace query -> deterministic filtering. We hold no catalogue of our own. */
import { Application, SCHEMA_VERSION, type HandoffParams, type SolutionMatch, type SolutionSearchRequest, type TechnicalAssessment } from "@robo/contracts";
import { getSolution, searchSolutions } from "../clients/marketplace";
import { bool, num, str, type Profile } from "../discovery/profile";
import type { Analysis } from "./analysis";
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

export function toRequirements(profile: Profile, analysis: Analysis): Requirements {
  const step = profile.steps.find((s) => s.id === analysis.focusStepId);
  const raw = step ? str(step.facts, "application") : undefined;
  const parsed = Application.safeParse(raw);
  const application = parsed.success ? parsed.data : undefined;
  const weight = num(profile.facts, "site.itemWeightKg");
  const region = str(profile.facts, "company.country")?.toUpperCase();
  const r: Requirements = {
    stepName: step?.name,
    application,
    payloadKg: weight ? weight * GRIPPER_PAYLOAD_FACTOR : undefined,
    throughputPerHour: analysis.peakPerHour,
    areaM2: num(profile.facts, "site.availableAreaM2"),
    region: region && /^[A-Z]{2}$/.test(region) ? region : undefined,
    needsPayload: application ? HANDLING.includes(application) : false,
    items: [],
  };
  const add = (label: string, value: string | undefined, mandatory: boolean, basis: string) => r.items.push({ label, value: value ?? "To be confirmed", mandatory, basis });
  add("Application", application?.replace(/_/g, " ") ?? (raw === "other" ? "No standard robot category" : undefined), true, `Task at “${step?.name ?? "?"}”`);
  if (r.needsPayload) add("Payload", r.payloadKg ? `at least ${r.payloadKg} kg` : undefined, true, weight ? `${weight} kg item × ${GRIPPER_PAYLOAD_FACTOR} gripper allowance (our engineering default)` : "Item weight not given");
  add("Throughput", r.throughputPerHour ? `at least ${Math.ceil(r.throughputPerHour)} ${str(profile.facts, "line.unitName") ?? "units"}/h` : undefined, true, "Peak monthly demand spread over scheduled hours");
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
  if (match.supplier.isDemoData || match.solution.isDemoData) notes.push("Demonstration data: supplier and specifications are fictitious.");
  return { integration, supplierNotes: notes };
}

export async function runMatching(profile: Profile, analysis: Analysis, preselected?: HandoffParams): Promise<Matching> {
  const requirements = toRequirements(profile, analysis);
  const empty = (status: Matching["status"], message: string): Matching => ({ status, message, requirements, candidates: [], excluded: [] });
  const step = profile.steps.find((s) => s.id === analysis.focusStepId);

  if (!requirements.application) {
    return step?.facts.application?.value === "other"
      ? empty("no_category", `“${step.name}” has no standard robot category. A system integrator or a non-robot solution is needed.`)
      : empty("unknown_task", "The task type of the focus step is not yet known.");
  }

  const query: SolutionSearchRequest = {
    schemaVersion: SCHEMA_VERSION,
    applications: [requirements.application],
    constraints: { minPayloadKg: requirements.payloadKg, minThroughputPerHour: requirements.throughputPerHour, maxFootprintM2: requirements.areaM2 },
    region: requirements.region,
    limit: 20,
  };

  let pool: SolutionMatch[];
  let constrained: Set<string>;
  try {
    if (preselected) {
      const chosen = await getSolution(preselected.solutionId);
      if (!chosen) return empty("all_excluded", "The selected solution is not in the marketplace.");
      pool = [chosen];
      constrained = new Set([chosen.solution.id]);
    } else {
      // The second, unconstrained query only serves to explain why options were excluded.
      const [passing, all] = await Promise.all([searchSolutions(query), searchSolutions({ ...query, constraints: {}, region: undefined })]);
      constrained = new Set(passing.matches.map((m) => m.solution.id));
      pool = [...passing.matches, ...all.matches.filter((m) => !constrained.has(m.solution.id))];
    }
  } catch (error) {
    return empty("unavailable", `Marketplace unavailable: ${error instanceof Error ? error.message : "unknown error"}`);
  }

  const result: Matching = { status: "matched", message: "", requirements, candidates: [], excluded: [] };
  for (const match of pool) {
    const assessment = assessFeasibility(requirements, match);
    const reasons = assessment.verdict === "infeasible" ? [...assessment.conditions] : [];
    if (requirements.region && !match.supplier.serviceRegions.includes(requirements.region)) reasons.push(`Supplier does not serve ${requirements.region}`);
    if (!reasons.length && !constrained.has(match.solution.id)) reasons.push("Excluded by the marketplace's mandatory filters");
    if (reasons.length) result.excluded.push({ solutionName: match.solution.name, supplierName: match.supplier.name, reasons });
    else result.candidates.push({ match, assessment, ...describeSupplier(match, requirements) });
  }
  const order = { feasible: 0, feasible_with_conditions: 1, uncertain: 2, infeasible: 3 };
  result.candidates.sort((a, b) => order[a.assessment.verdict] - order[b.assessment.verdict]);

  if (!result.candidates.length) {
    result.status = result.excluded.length ? "all_excluded" : "no_coverage";
    result.message = result.excluded.length
      ? "Every listed solution violates a mandatory requirement."
      : `The marketplace lists nothing for ${requirements.application.replace(/_/g, " ")} yet.`;
  } else result.message = `${result.candidates.length} solution(s) meet the mandatory requirements that can be checked.`;
  return result;
}
