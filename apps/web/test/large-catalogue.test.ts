/** A catalogue larger than one search page must still be seen completely. */
import { UnderwritingRequest, type SolutionSearchRequest } from "@robo/contracts";
import { demoCatalogue, searchCatalogue, type Catalogue } from "@robo/contracts/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEMOS } from "../src/discovery/demos";
import { clearPoolCache, fetchPool } from "../src/domain/matching";
import { runRecommendation } from "../src/domain/pipeline";
import { SHORTLIST_SIZE } from "../src/domain/underwriting";

const base = demoCatalogue.solutions.find((s) => s.id === "sol-demo-pal-cobot")!;
const offers = demoCatalogue.offers.filter((o) => o.solutionId === base.id);
const copies = Array.from({ length: 120 }, (_, i) => `sol-copy-${String(i).padStart(3, "0")}`);
const big: Catalogue = {
  suppliers: demoCatalogue.suppliers,
  solutions: copies.map((id) => ({ ...base, id, name: id })),
  offers: copies.flatMap((id) => offers.map((o) => ({ ...o, id: `${o.id}-${id}`, solutionId: id }))),
};
const detail = (id: string) => {
  const solution = big.solutions.find((s) => s.id === id);
  return solution && { solution, supplier: big.suppliers.find((s) => s.id === solution.supplierId)!, offers: big.offers.filter((o) => o.solutionId === id), unverifiedConstraints: [] };
};

/** Stands in for the marketplace API, including its 50-result ceiling. */
const marketplace = async (input: string | URL | Request, init?: RequestInit) => {
  const path = new URL(String(input)).pathname.replace("/marketplace/api/v1", "");
  if (path === "/solutions/search") return Response.json(searchCatalogue(JSON.parse(String(init!.body)) as SolutionSearchRequest, big));
  if (path === "/solutions") return Response.json({ schemaVersion: "1.0", solutions: big.solutions });
  const found = detail(decodeURIComponent(path.replace("/solutions/", "")));
  return found ? Response.json(found) : Response.json({}, { status: 404 });
};

beforeAll(() => {
  vi.stubEnv("MARKETPLACE_MODE", "http");
  vi.stubGlobal("fetch", marketplace);
  clearPoolCache();
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  clearPoolCache();
});

describe("large catalogue", () => {
  it("loads every solution beyond the first search page", async () => {
    const pool = await fetchPool();
    expect(new Set(pool.map((m) => m.solution.id)).size).toBe(120);
  });

  it("excludes nothing merely for being past the page limit, and sends finance a shortlist", async () => {
    const out = await runRecommendation(structuredClone(DEMOS.find((d) => d.id === "right-target")!.profile));
    expect(out.matching.candidates).toHaveLength(120);
    expect(out.matching.excluded).toEqual([]);
    expect(UnderwritingRequest.parse(out.request).candidates).toHaveLength(SHORTLIST_SIZE);
    expect(out.assumptions.join(" ")).toContain(`${SHORTLIST_SIZE} of 120`);
    expect(out.recommendation.decision).toBe("pilot");
  });
});
