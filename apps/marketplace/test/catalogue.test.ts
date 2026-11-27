import { SCHEMA_VERSION, SolutionSearchRequest, type SolutionSearchRequest as Req } from "@robo/contracts";
import { describe, expect, it } from "vitest";
import { catalogue, search, sources } from "../src/catalogue";
import { discover, parseFilters } from "../src/discovery";
import { offerLine } from "../src/format";
import { createRfq } from "../src/rfq";

const req = (over: Partial<Req> & { constraints?: Req["constraints"] }): Req =>
  SolutionSearchRequest.parse({ schemaVersion: SCHEMA_VERSION, applications: ["palletizing"], constraints: {}, ...over });

describe("catalogue integrity", () => {
  it("keeps the reference-scenario ids stable", () => {
    for (const id of ["sol-demo-pal-cobot", "sol-demo-pal-industrial", "sol-demo-amr", "sol-demo-tending"]) expect(catalogue.solutions.some((s) => s.id === id)).toBe(true);
  });
  it("has unique ids and resolvable references", () => {
    const ids = catalogue.solutions.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const o of catalogue.offers) {
      expect(catalogue.solutions.some((s) => s.id === o.solutionId)).toBe(true);
      expect(catalogue.suppliers.some((s) => s.id === o.supplierId)).toBe(true);
    }
  });
  it("records a source for every solution", () => {
    for (const s of catalogue.solutions) expect(sources.some((x) => x.solutionId === s.id)).toBe(true);
  });
  it("labels every priced offer as demo and keeps unpriced offers empty", () => {
    for (const o of catalogue.offers) {
      if (o.charges.length > 0) expect(o.isDemoData).toBe(true);
      if (o.priceStatus === "on_request") expect(o.charges).toHaveLength(0);
    }
  });
  it("covers all four acquisition models", () => {
    expect(new Set(catalogue.offers.map((o) => o.acquisitionModel))).toEqual(new Set(["purchase", "lease", "rental", "raas"]));
  });
});

describe("candidate retrieval", () => {
  it("excludes a product that violates a hard constraint", () => {
    const ids = search(req({ constraints: { minPayloadKg: 15 } })).matches.map((m) => m.solution.id);
    expect(ids).not.toContain("sol-ur10e");
    expect(ids).toContain("sol-ur20");
  });
  it("flags unknown specs instead of dropping or guessing", () => {
    const m = search(req({ constraints: { minThroughputPerHour: 300 } })).matches.find((x) => x.solution.id === "sol-ur20");
    expect(m?.unverifiedConstraints).toContain("minThroughputPerHour");
  });
  it("ranks fully verified complete cells ahead of components with unknowns", () => {
    const ms = search(req({ constraints: { minPayloadKg: 15, minThroughputPerHour: 300 } })).matches;
    expect(ms[0]?.solution.isCompleteCell).toBe(true);
    expect(ms[0]?.unverifiedConstraints).toEqual([]);
  });
  it("is deterministic", () => {
    const r = req({ constraints: { minPayloadKg: 5 } });
    expect(search(r).matches.map((m) => m.solution.id)).toEqual(search(r).matches.map((m) => m.solution.id));
  });
  it("respects limit and reports total", () => {
    const r = search(req({ limit: 2 }));
    expect(r.matches).toHaveLength(2);
    expect(r.totalMatches).toBeGreaterThan(2);
  });
});

describe("ui discovery", () => {
  it("filters by text and type", () => {
    expect(discover(parseFilters({ q: "fanuc" })).length).toBeGreaterThan(0);
    expect(discover(parseFilters({ type: "cell" })).every((r) => r.match.solution.isCompleteCell)).toBe(true);
  });
  it("hides unknowns in strict mode", () => {
    const loose = discover(parseFilters({ minThroughput: "300" })).length;
    const strict = discover(parseFilters({ minThroughput: "300", strict: "1" })).length;
    expect(strict).toBeLessThan(loose);
  });
});

describe("card offer lines", () => {
  it("never presents a lease upfront as the product price", () => {
    const lines = catalogue.offers.filter((o) => o.solutionId === "sol-demo-pal-cobot").map(offerLine);
    expect(lines.some((l) => l.startsWith("Purchase:"))).toBe(true);
    expect(lines.some((l) => l.startsWith("Lease:") && l.includes("/month"))).toBe(true);
    expect(offerLine(catalogue.offers.find((o) => o.id === "off-ur20-buy")!)).toBe("Purchase: price on request");
  });
});

describe("simulated rfq", () => {
  it("records a simulated inquiry and rejects a foreign offer", () => {
    const ok = createRfq({ solutionId: "sol-cell-ur20-palletizing", offerId: "off-cell-ur20-lease", companyName: "X", contactName: "Y", email: "a@b.de", quantity: 1 });
    expect("simulated" in ok && ok.simulated).toBe(true);
    expect("error" in createRfq({ solutionId: "sol-cell-ur20-palletizing", offerId: "off-ur20-buy", companyName: "X", contactName: "Y", email: "a@b.de", quantity: 1 })).toBe(true);
  });
});
