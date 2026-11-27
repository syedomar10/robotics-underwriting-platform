import { describe, expect, it } from "vitest";
import request from "../fixtures/underwriting-request.example.json";
import search from "../fixtures/search-request.example.json";
import { Estimate, SolutionSearchRequest, SolutionSearchResponse, UnderwritingRequest, UnderwritingResult, buildAssessUrl } from "../src";
import { demoCatalogue, mockUnderwrite, searchCatalogue } from "../src/mocks";

describe("fixtures honour the contracts", () => {
  it("has referential integrity in the demo catalogue", () => {
    const solutions = new Map(demoCatalogue.solutions.map((s) => [s.id, s]));
    for (const offer of demoCatalogue.offers) expect(solutions.get(offer.solutionId)?.supplierId).toBe(offer.supplierId);
  });

  it("searches with hard constraints", () => {
    const response = SolutionSearchResponse.parse(searchCatalogue(SolutionSearchRequest.parse(search)));
    expect(response.matches.map((m) => m.solution.id)).toEqual(["sol-demo-pal-cobot"]);
  });

  it("round-trips the underwriting example through the mock", () => {
    const parsed = UnderwritingRequest.parse(request);
    const result = UnderwritingResult.parse(mockUnderwrite(parsed));
    expect(result.engine.mode).toBe("stub");
    expect(result.evaluations).toHaveLength(parsed.candidates[0]!.offers.length);
  });

  it("reports insufficient data for unpriced offers", () => {
    const parsed = UnderwritingRequest.parse(request);
    parsed.candidates[0]!.offers = [demoCatalogue.offers.find((o) => o.priceStatus === "on_request")!];
    const result = UnderwritingResult.parse(mockUnderwrite(parsed));
    expect(result.status).toBe("insufficient_data");
  });

  it("rejects unordered estimates", () => {
    expect(Estimate.safeParse({ low: 2, mode: 1, high: 3, unit: "h", source: "measured", confidence: "high" }).success).toBe(false);
  });

  it("builds the marketplace handoff link", () => {
    expect(buildAssessUrl("http://localhost:3000", { solutionId: "s1", offerId: "o1" })).toBe("http://localhost:3000/assess?solutionId=s1&offerId=o1");
  });
});
