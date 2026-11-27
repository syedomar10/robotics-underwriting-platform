import { SolutionListResponse, SolutionMatch, SolutionSearchResponse, type SolutionSearchRequest } from "@robo/contracts";
import { demoCatalogue, searchCatalogue } from "@robo/contracts/mocks";
import { getJson, mode, postJson } from "./config";

const base = () => `${process.env.MARKETPLACE_URL ?? "http://localhost:3001"}/marketplace/api/v1`;

export async function searchSolutions(request: SolutionSearchRequest): Promise<SolutionSearchResponse> {
  if (mode("MARKETPLACE_MODE") === "mock") return searchCatalogue(request);
  return SolutionSearchResponse.parse(await postJson("Marketplace", `${base()}/solutions/search`, request));
}

export async function getSolution(id: string): Promise<SolutionMatch | undefined> {
  if (mode("MARKETPLACE_MODE") === "mock") {
    const solution = demoCatalogue.solutions.find((s) => s.id === id);
    const supplier = solution && demoCatalogue.suppliers.find((s) => s.id === solution.supplierId);
    return solution && supplier ? { solution, supplier, offers: demoCatalogue.offers.filter((o) => o.solutionId === id), unverifiedConstraints: [] } : undefined;
  }
  const { status, body } = await getJson("Marketplace", `${base()}/solutions/${encodeURIComponent(id)}`);
  return status === 404 ? undefined : SolutionMatch.parse(body);
}

export async function listSolutionIds(): Promise<string[]> {
  if (mode("MARKETPLACE_MODE") === "mock") return demoCatalogue.solutions.map((s) => s.id);
  const { body } = await getJson("Marketplace", `${base()}/solutions`);
  return SolutionListResponse.parse(body).solutions.map((s) => s.id);
}
