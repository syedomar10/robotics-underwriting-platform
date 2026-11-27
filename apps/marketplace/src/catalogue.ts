/** Team 1 owns this. Replace the JSON files with a real data store; keep the contract. */
import { CommercialOffer, RobotSolution, Supplier, type SolutionMatch } from "@robo/contracts";
import { searchCatalogue, type Catalogue } from "@robo/contracts/mocks";
import offers from "../data/offers.json";
import solutions from "../data/solutions.json";
import suppliers from "../data/suppliers.json";

export const catalogue: Catalogue = {
  suppliers: Supplier.array().parse(suppliers),
  solutions: RobotSolution.array().parse(solutions),
  offers: CommercialOffer.array().parse(offers),
};

/** Starts with the reference search from the contracts package. Swap in your own ranking here. */
export const search: typeof searchCatalogue = (request) => searchCatalogue(request, catalogue);

export function getSolutionDetail(id: string): SolutionMatch | undefined {
  const solution = catalogue.solutions.find((s) => s.id === id);
  const supplier = solution && catalogue.suppliers.find((s) => s.id === solution.supplierId);
  if (!solution || !supplier) return undefined;
  return { solution, supplier, offers: catalogue.offers.filter((o) => o.solutionId === id), unverifiedConstraints: [] };
}
