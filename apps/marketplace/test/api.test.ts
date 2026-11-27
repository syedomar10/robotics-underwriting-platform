import { SolutionMatch, SolutionSearchResponse } from "@robo/contracts";
import search from "../../../packages/contracts/fixtures/search-request.example.json";
import { describe, expect, it } from "vitest";
import { POST } from "../app/api/v1/solutions/search/route";
import { catalogue, getSolutionDetail } from "../src/catalogue";

describe("marketplace contract", () => {
  it("serves detail for every solution", () => {
    for (const s of catalogue.solutions) expect(() => SolutionMatch.parse(getSolutionDetail(s.id))).not.toThrow();
  });

  it("answers a search", async () => {
    const res = await POST(new Request("http://test", { method: "POST", body: JSON.stringify(search) }));
    expect(SolutionSearchResponse.parse(await res.json()).totalMatches).toBeGreaterThan(0);
  });

  it("rejects an invalid search", async () => {
    const res = await POST(new Request("http://test", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
  });
});
