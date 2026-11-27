/** Queries the marketplace through the agreed interface. We hold no catalogue of our own. */
import { Application, SCHEMA_VERSION, type HandoffParams, type SolutionMatch, type SolutionSearchRequest } from "@robo/contracts";
import { getSolution, listSolutionIds, searchSolutions } from "../clients/marketplace";
import { str, type Profile } from "../discovery/profile";
import type { Analysis } from "./analysis";
import { filterPool, toRequirements, type Matching } from "./filtering";

export type { Matching, Requirements, Shortlisted } from "./filtering";

/** The contract's maximum page size for a search. */
const SEARCH_LIMIT = 50;
const DETAIL_BATCH = 10;
const POOL_TTL_MS = 30_000;
let cached: { at: number; pool: Promise<SolutionMatch[]> } | undefined;

/**
 * Searches return at most 50 results and have no paging, so anything beyond the first page is
 * fetched one by one through the list and detail endpoints.
 */
async function loadPool(): Promise<SolutionMatch[]> {
  const first = await searchSolutions({ schemaVersion: SCHEMA_VERSION, applications: [...Application.options], constraints: {}, limit: SEARCH_LIMIT });
  if (first.totalMatches <= first.matches.length) return first.matches;
  const seen = new Set(first.matches.map((m) => m.solution.id));
  const rest = (await listSolutionIds()).filter((id) => !seen.has(id));
  const pool = [...first.matches];
  for (let i = 0; i < rest.length; i += DETAIL_BATCH) {
    const batch = await Promise.all(rest.slice(i, i + DETAIL_BATCH).map(getSolution));
    pool.push(...batch.filter((m) => m !== undefined));
  }
  return pool;
}

/** Everything the marketplace lists, kept briefly so each chat turn does not reload it. */
export function fetchPool(): Promise<SolutionMatch[]> {
  if (!cached || Date.now() - cached.at > POOL_TTL_MS) {
    const pool = loadPool();
    cached = { at: Date.now(), pool };
    pool.catch(() => (cached = undefined));
  }
  return cached.pool;
}

export const clearPoolCache = () => (cached = undefined);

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
    limit: SEARCH_LIMIT,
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
    // The marketplace ranks what passes; the full listing explains what was excluded.
    const [passing, all] = await Promise.all([searchSolutions(query), fetchPool()]);
    const ranked = new Set(passing.matches.map((m) => m.solution.id));
    const pool = [...passing.matches, ...all.filter((m) => !ranked.has(m.solution.id))];
    // A truncated result cannot prove that an unlisted solution failed the filters.
    const complete = passing.totalMatches <= passing.matches.length;
    return filterPool(requirements, pool, { stepIsOther, passed: complete ? ranked : undefined });
  } catch (error) {
    return failed("unavailable", `Marketplace unavailable: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}
