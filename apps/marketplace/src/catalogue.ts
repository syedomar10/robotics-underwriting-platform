/**
 * Team 1 owns this. Public facade of the catalogue: contract records for the API, rich products for the UI,
 * and candidate retrieval for Team 2. Keep the exported names stable; Team 2 and the API routes depend on them.
 */
import type { CommercialOffer, RobotSolution, Supplier, SolutionMatch, SolutionSearchRequest, SolutionSearchResponse } from "@robo/contracts";
import { searchCatalogue, type Catalogue } from "@robo/contracts/mocks";
import { offers, products, suppliers, toSolution } from "./model/build";
import { supplierTypes } from "./model/registry";
import type { Product } from "./model/schema";

export { products, suppliers, offers };

/** Contract view: what other teams receive. */
export const catalogue: Catalogue = { suppliers, solutions: products.map(toSolution), offers };

export interface ProductView extends Product {
  supplier: Supplier;
  supplierType: string;
  offers: CommercialOffer[];
  solution: RobotSolution;
}

export const getSupplier = (id: string) => suppliers.find((s) => s.id === id);

export const views: ProductView[] = products.flatMap((p) => {
  const supplier = getSupplier(p.supplierId);
  const solution = catalogue.solutions.find((s) => s.id === p.id);
  if (!supplier || !solution) return [];
  return [{ ...p, supplier, supplierType: supplierTypes.bySupplier[supplier.id] ?? "manufacturer", offers: offers.filter((o) => o.solutionId === p.id), solution }];
});

export const getView = (id: string) => views.find((v) => v.id === id);

export function relatedViews(v: ProductView, limit = 4): ProductView[] {
  const explicit = v.related.map(getView).filter((x): x is ProductView => !!x);
  const similar = views
    .filter((x) => x.id !== v.id && !explicit.includes(x) && x.applications.some((a) => v.applications.includes(a)))
    .sort((a, b) => Number(b.category === v.category) - Number(a.category === v.category) || a.name.localeCompare(b.name));
  return [...explicit, ...similar].slice(0, limit);
}

export function getSolutionDetail(id: string): SolutionMatch | undefined {
  const v = getView(id);
  return v ? { solution: v.solution, supplier: v.supplier, offers: v.offers, unverifiedConstraints: [] } : undefined;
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
