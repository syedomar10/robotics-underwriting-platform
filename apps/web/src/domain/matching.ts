/** Queries the marketplace through the agreed interface. We hold no catalogue of our own. */
import { Application, SCHEMA_VERSION, type HandoffParams, type SolutionMatch, type SolutionSearchRequest } from "@robo/contracts";
import { getSolution, searchSolutions } from "../clients/marketplace";
import { str, type Profile } from "../discovery/profile";
import type { Analysis } from "./analysis";
import { filterPool, toRequirements, type Matching } from "./filtering";

export type { Matching, Requirements, Shortlisted } from "./filtering";

/** Everything the marketplace lists, for what-if checks that must not trigger a query each. */
export async function fetchPool(): Promise<SolutionMatch[]> {
  return (await searchSolutions({ schemaVersion: SCHEMA_VERSION, applications: [...Application.options], constraints: {}, limit: 50 })).matches;
}

export async function runMatching(profile: Profile, analysis: Analysis, preselected?: HandoffParams, stepId = analysis.focusStepId): Promise<Matching> {
  const requirements = toRequirements(profile, analysis, stepId);
  const step = profile.steps.find((s) => s.id === stepId);
  const stepIsOther = step ? str(step.facts, "application") === "other" : false;
  if (!requirements.application) return filterPool(requirements, [], { stepIsOther });

  const query: SolutionSearchRequest = {
    schemaVersion: SCHEMA_VERSION,
    applications: [requirements.application],
    constraints: { minPayloadKg: requirements.needsPayload ? requirements.payloadKg : undefined, minThroughputPerHour: requirements.throughputPerHour, maxFootprintM2: requirements.areaM2 },
    region: requirements.region,
    limit: 50,
  };
  const failed = (status: Matching["status"], message: string): Matching => ({ status, message, requirements, candidates: [], excluded: [] });
  try {
    if (preselected) {
      const chosen = await getSolution(preselected.solutionId);
      if (!chosen) return failed("all_excluded", "The selected solution is not in the marketplace.");
      const result = filterPool(requirements, [chosen], { stepIsOther });
      if (!result.candidates.length && !result.excluded.length) {
        return { ...failed("all_excluded", "The selected solution is not built for this step."), excluded: [{ solutionName: chosen.solution.name, supplierName: chosen.supplier.name, reasons: [`Not designed for ${requirements.application.replace(/_/g, " ")}`] }] };
      }
      return result;
    }
    // The second, unconstrained query only serves to explain why options were excluded.
    const [passing, all] = await Promise.all([searchSolutions(query), searchSolutions({ ...query, constraints: {}, region: undefined })]);
    const passed = new Set(passing.matches.map((m) => m.solution.id));
    const pool = [...passing.matches, ...all.matches.filter((m) => !passed.has(m.solution.id))];
    return filterPool(requirements, pool, { stepIsOther, passed });
  } catch (error) {
    return failed("unavailable", `Marketplace unavailable: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}
