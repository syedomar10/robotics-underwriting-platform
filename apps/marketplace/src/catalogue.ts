/** Team 1 owns this. Catalogue loading, validation, detail lookup and candidate retrieval for Team 2. */
import { CommercialOffer, RobotSolution, Supplier, type SolutionMatch, type SolutionSearchRequest, type SolutionSearchResponse } from "@robo/contracts";
import { searchCatalogue, type Catalogue } from "@robo/contracts/mocks";
import { z } from "zod";
import offersRef from "../data/offers.json";
import offersReal from "../data/offers.real.json";
import solutionsRef from "../data/solutions.json";
import solutionsReal from "../data/solutions.real.json";
import sourcesJson from "../data/sources.json";
import suppliersRef from "../data/suppliers.json";
import suppliersReal from "../data/suppliers.real.json";

export const SourceRef = z.object({
  solutionId: z.string(),
  kind: z.enum(["manufacturer_public_data", "illustrative_configuration", "reference_scenario"]),
  status: z.enum(["pending_verification", "verified", "illustrative"]),
  site: z.url().optional(),
  lookup: z.string().optional(),
  note: z.string(),
});
export type SourceRef = z.infer<typeof SourceRef>;

export const catalogue: Catalogue = {
  suppliers: Supplier.array().parse([...suppliersRef, ...suppliersReal]),
  solutions: RobotSolution.array().parse([...solutionsRef, ...solutionsReal]),
  offers: CommercialOffer.array().parse([...offersRef, ...offersReal]),
};
export const sources: SourceRef[] = SourceRef.array().parse(sourcesJson);

export const getSource = (solutionId: string) => sources.find((s) => s.solutionId === solutionId);
export const getSupplier = (id: string) => catalogue.suppliers.find((s) => s.id === id);

export function getSolutionDetail(id: string): SolutionMatch | undefined {
  const solution = catalogue.solutions.find((s) => s.id === id);
  const supplier = solution && getSupplier(solution.supplierId);
  if (!solution || !supplier) return undefined;
  return { solution, supplier, offers: catalogue.offers.filter((o) => o.solutionId === id), unverifiedConstraints: [] };
}

/**
 * Candidate retrieval for the intelligence module.
 * Hard constraints are enforced by the reference filter (violation excludes, unknown is flagged, never guessed).
 * Ranking is ours: fewer unknowns, deployable cells, priced offers, then closest fit. Feasibility stays with Team 2.
 */
export function search(request: SolutionSearchRequest): SolutionSearchResponse {
  const all = searchCatalogue({ ...request, limit: 50 }, catalogue);
  const c = request.constraints;
  const score = (m: SolutionMatch) => {
    let s = -10 * m.unverifiedConstraints.length;
    if (m.solution.isCompleteCell) s += 5;
    if (m.offers.some((o) => o.priceStatus !== "on_request")) s += 3;
    if (request.acquisitionModels?.some((a) => m.offers.some((o) => o.acquisitionModel === a))) s += 2;
    const payload = m.solution.capabilities.payloadKg;
    if (c.minPayloadKg && payload) s -= Math.min(Math.log2(payload / c.minPayloadKg), 4);
    return s;
  };
  const ranked = all.matches
    .map((m) => ({ m, s: score(m) }))
    .sort((a, b) => b.s - a.s || a.m.solution.id.localeCompare(b.m.solution.id))
    .map((x) => x.m);
  return { ...all, matches: ranked.slice(0, request.limit ?? 10) };
}
