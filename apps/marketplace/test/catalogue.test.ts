import { CommercialOffer, RobotSolution, SCHEMA_VERSION, SolutionSearchRequest, type SolutionSearchRequest as Req } from "@robo/contracts";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { catalogue, getView, offers, products, search, views } from "../src/catalogue";
import { offerLine } from "../src/format";
import { cheapestListed, listedCost } from "../src/lib/cost";
import { evaluateFit, parseRequirements, rankFit } from "../src/lib/fit";
import { applyFilters, facetsFor, parseFilterState } from "../src/lib/filters";
import { buildPassport } from "../src/lib/passport";
import { interpretQuery } from "../src/lib/query";
import { getParameter, parameters, standards, taxonomy } from "../src/model/registry";
import { createRfq, simulateResponses } from "../src/rfq";

const req = (over: Partial<Req> & { constraints?: Req["constraints"] }): Req =>
  SolutionSearchRequest.parse({ schemaVersion: SCHEMA_VERSION, applications: ["palletizing"], constraints: {}, ...over });

describe("catalogue integrity", () => {
  it("keeps the reference-scenario ids stable", () => {
    for (const id of ["sol-demo-pal-cobot", "sol-demo-pal-industrial", "sol-demo-amr", "sol-demo-tending", "sol-ur20", "sol-cell-ur20-palletizing"]) expect(getView(id)).toBeDefined();
  });
  it("has at least 60 listings with unique ids", () => {
    expect(products.length).toBeGreaterThanOrEqual(60);
    expect(new Set(products.map((p) => p.id)).size).toBe(products.length);
  });
  it("derives valid contract records for every product and offer", () => {
    for (const s of catalogue.solutions) expect(() => RobotSolution.parse(s)).not.toThrow();
    for (const o of offers) expect(() => CommercialOffer.parse(o)).not.toThrow();
  });
  it("resolves every reference", () => {
    for (const o of offers) {
      expect(products.some((p) => p.id === o.solutionId)).toBe(true);
      expect(catalogue.suppliers.some((s) => s.id === o.supplierId)).toBe(true);
    }
    for (const p of products) expect(catalogue.suppliers.some((s) => s.id === p.supplierId)).toBe(true);
  });
  it("uses only registered parameters, categories and applications", () => {
    for (const p of products) {
      expect(taxonomy.categories.some((c) => c.id === p.category)).toBe(true);
      for (const a of p.applications) expect(taxonomy.applications.some((x) => x.id === a)).toBe(true);
      for (const k of Object.keys(p.specs)) expect(getParameter(k), `${p.id}.${k}`).toBeDefined();
    }
    expect(new Set(parameters.map((x) => x.key)).size).toBe(parameters.length);
    expect(standards.length).toBeGreaterThan(5);
  });
  it("never lets real products carry priced offers or claim verification it does not have", () => {
    for (const v of views.filter((x) => !x.demo)) {
      expect(v.offers.every((o) => o.charges.length === 0)).toBe(true);
      expect(Object.values(v.specs).every((s) => s.status !== "independently_verified")).toBe(true);
    }
  });
  it("labels priced offers as demo and keeps unpriced offers empty", () => {
    for (const o of offers) {
      if (o.charges.length > 0) expect(o.isDemoData).toBe(true);
      if (o.priceStatus === "on_request") expect(o.charges).toHaveLength(0);
    }
  });
  it("covers all four acquisition models and all three listing classes", () => {
    expect(new Set(offers.map((o) => o.acquisitionModel))).toEqual(new Set(["purchase", "lease", "rental", "raas"]));
    expect(new Set(products.map((p) => p.listingClass))).toEqual(new Set(["complete_solution", "configurable_solution", "component"]));
  });
  it("lists manufacturers named in the brief", () => {
    const names = catalogue.suppliers.map((s) => s.name).join(" ");
    for (const n of ["Universal Robots", "ABB", "FANUC", "KUKA", "Yaskawa", "Doosan", "Kawasaki", "OMRON", "MiR"]) expect(names).toContain(n);
  });
});

describe("robot arm coverage and research quality", () => {
  const arms = views.filter((v) => !v.demo && (v.category === "industrial_robot" || v.category === "cobot"));
  it("lists at least 50 real robot arms", () => {
    expect(arms.length).toBeGreaterThanOrEqual(50);
  });
  it("cites an official datasheet URL and access date for every manufacturer-declared spec", () => {
    for (const v of arms) {
      const declared = Object.values(v.specs).filter((s) => s.status === "manufacturer_declared");
      if (!declared.length) continue;
      const src = v.sources.find((s) => s.kind === "manufacturer_datasheet");
      expect(src?.url, v.id).toBeTruthy();
      expect(src?.accessed, v.id).toBeTruthy();
    }
  });
  it("matches values read from the official datasheets", () => {
    const val = (id: string, key: string) => getView(id)?.specs[key]?.value;
    expect(val("sol-ur10e", "robotMassKg")).toBe(33.3);
    expect(val("sol-ur10e", "tcpSpeedMs")).toBe(4);
    expect(val("sol-ur20", "ipRating")).toBe("IP65");
    expect(val("sol-ur20", "repeatabilityMm")).toBe(0.1);
    expect(val("sol-ur30", "toolFlange")).toBe("EN ISO 9409-1-80-6-M8");
    expect(val("sol-staubli-tx2-60", "robotMassKg")).toBe(52.2);
    expect(val("sol-staubli-tx2-90xl", "reachMm")).toBe(1450);
    expect(val("sol-fanuc-crx30ia", "wristTorqueNm")).toBe(115);
    expect(val("sol-abb-irb1200-5", "repeatabilityMm")).toBe(0.025);
    expect(val("sol-yaskawa-gp8", "robotMassKg")).toBe(35);
    expect(val("sol-doosan-h2017", "reachMm")).toBe(1700);
  });
  it("flags the discontinued CRX-25iA and points to a listed successor", () => {
    const v = getView("sol-fanuc-crx25ia")!;
    expect(v.lifecycle).toBe("discontinued");
    expect(getView(v.successor!)).toBeDefined();
    expect(applyFilters(parseFilterState({ cat: "cobot", app: "palletizing" })).slice(-1)[0]?.view.lifecycle).toBe("discontinued");
  });
  it("assigns only existing, licensed images and labels family images as representative", () => {
    for (const v of views.filter((x) => x.image)) {
      const img = v.image!;
      expect(img.license.length).toBeGreaterThan(0);
      expect(img.credit.length).toBeGreaterThan(0);
      expect(existsSync(join(__dirname, "..", "public", "images", "robots", img.file)), img.file).toBe(true);
      if (img.scope === "family") expect(img.caption, v.id).toBeTruthy();
    }
    expect(views.filter((v) => v.image).length).toBeGreaterThan(20);
  });
  it("covers extended technical parameters for verified arms", () => {
    const ur = getView("sol-ur5e")!;
    for (const k of ["tcpSpeedMs", "maxPowerKw", "noiseDb", "mountingOptions", "baseFootprint", "protocols", "operatingTempC"]) expect(ur.specs[k], k).toBeDefined();
  });
});

describe("candidate retrieval (API for the intelligence module)", () => {
  it("excludes a product that violates a hard constraint", () => {
    const ids = search(req({ constraints: { minPayloadKg: 15 } })).matches.map((m) => m.solution.id);
    expect(ids).not.toContain("sol-ur10e");
    expect(ids).toContain("sol-ur20");
  });
  it("flags unknown specs instead of dropping or guessing", () => {
    const m = search(req({ constraints: { minThroughputPerHour: 300 }, limit: 50 })).matches.find((x) => x.solution.id === "sol-ur20");
    expect(m?.unverifiedConstraints).toContain("minThroughputPerHour");
  });
  it("ranks fully verified complete cells ahead of components with unknowns", () => {
    const ms = search(req({ constraints: { minPayloadKg: 15, minThroughputPerHour: 300 } })).matches;
    expect(ms[0]?.solution.isCompleteCell).toBe(true);
    expect(ms[0]?.unverifiedConstraints).toEqual([]);
  });
  it("serves the whole pool Team 2 requests (limit 50, all applications)", () => {
    const r = search(SolutionSearchRequest.parse({ schemaVersion: SCHEMA_VERSION, applications: ["palletizing", "machine_tending", "welding", "assembly", "pick_and_place", "packaging", "quality_inspection", "intralogistics"], constraints: {}, limit: 50 }));
    expect(r.matches.length).toBeGreaterThan(30);
  });
  it("maps extended applications onto contract values", () => {
    const amr = catalogue.solutions.find((s) => s.id === "sol-mir250");
    expect(amr?.kind).toBe("amr");
    expect(amr?.applications).toEqual(["intralogistics"]);
  });
  it("is deterministic and respects limit", () => {
    const r = req({ constraints: { minPayloadKg: 5 }, limit: 3 });
    expect(search(r).matches.map((m) => m.solution.id)).toEqual(search(r).matches.map((m) => m.solution.id));
    expect(search(r).matches).toHaveLength(3);
    expect(search(r).totalMatches).toBeGreaterThan(3);
  });
});

describe("filters adapt to category and treat unknown honestly", () => {
  it("hides wrist torque and axes for AMRs but offers payload and speed", () => {
    const keys = facetsFor(parseFilterState({ cat: "amr" })).map((f) => f.def.key);
    expect(keys).toContain("payloadKg");
    expect(keys).toContain("speedMs");
    expect(keys).not.toContain("wristTorqueNm");
    expect(keys).not.toContain("axes");
    expect(keys).not.toContain("repeatabilityMm");
  });
  it("only offers filters that have data in scope", () => {
    expect(facetsFor(parseFilterState({ cat: "cobot" })).map((f) => f.def.key)).toContain("wristTorqueNm");
    expect(facetsFor(parseFilterState({ cat: "amr" })).map((f) => f.def.key)).not.toContain("wristTorqueNm");
    expect(facetsFor(parseFilterState({ cat: "cobot" })).map((f) => f.def.key)).toEqual(expect.arrayContaining(["tcpSpeedMs", "noiseDb", "mountingOptions", "cleanroomClass", "toolFlange"]));
  });
  it("applies registry filters generically and flags unknowns", () => {
    const rows = applyFilters(parseFilterState({ f_payloadKg: "20", cat: "cobot" }));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => (r.view.specs.payloadKg?.value as number) >= 20)).toBe(true);
    const tight = applyFilters(parseFilterState({ f_wristTorqueNm: "30", cat: "cobot" }));
    expect(tight.some((r) => r.unknown.length > 0)).toBe(true);
    expect(tight.some((r) => r.view.id === "sol-fanuc-crx30ia")).toBe(true);
    expect(applyFilters(parseFilterState({ f_wristTorqueNm: "30", cat: "cobot", strict: "1" })).every((r) => r.unknown.length === 0)).toBe(true);
  });
  it("excludes products where a parameter does not apply", () => {
    expect(applyFilters(parseFilterState({ f_wristTorqueNm: "1" })).every((r) => r.view.category !== "amr")).toBe(true);
  });
  it("filters by listing class and acquisition model", () => {
    expect(applyFilters(parseFilterState({ cls: "complete_solution" })).every((r) => r.view.listingClass === "complete_solution")).toBe(true);
    expect(applyFilters(parseFilterState({ model: "raas" })).every((r) => r.view.offers.some((o) => o.acquisitionModel === "raas"))).toBe(true);
  });
  it("sorts by price with unpriced last", () => {
    const rows = applyFilters(parseFilterState({ sort: "price" }));
    expect(rows[0]?.view.offers.some((o) => o.charges.length > 0)).toBe(true);
  });
  it("interprets phrases without inventing anything", () => {
    const i = interpretQuery("cobot palletising 20 kg");
    expect(i.apps).toEqual(["palletizing"]);
    expect(i.cats).toEqual(["cobot"]);
    expect(i.minPayloadKg).toBe(20);
    const rows = applyFilters(parseFilterState({ q: "cobot palletising 20 kg" }));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.view.category === "cobot" && r.view.applications.includes("palletizing"))).toBe(true);
  });
  it("returns an empty result rather than relaxing requirements", () => {
    expect(applyFilters(parseFilterState({ cat: "amr", f_payloadKg: "5000" }))).toHaveLength(0);
  });
  it("finds products by manufacturer name", () => {
    expect(applyFilters(parseFilterState({ q: "fanuc" })).length).toBeGreaterThan(3);
  });
});

describe("listed-charge cost", () => {
  const lease = offers.find((o) => o.id === "off-cell-ur20-lease")!;
  const purchase = offers.find((o) => o.id === "off-cell-ur20-buy")!;
  const raas = offers.find((o) => o.id === "off-cell-ur20-raas")!;
  const rental = offers.find((o) => o.id === "off-cell-ur20-rental")!;
  it("sums purchase charges and annual service over the horizon", () => {
    const c = listedCost(purchase, { years: 5 });
    expect(c.oneTime).toBe(89500);
    expect(c.recurring).toBe(4800 * 4);
    expect(c.total).toBe(89500 + 19200);
    expect(c.residualValue).toBe(15000);
  });
  it("counts lease payments inside the term and warns when the term is shorter than the horizon", () => {
    const c = listedCost(lease, { years: 5 });
    expect(c.recurring).toBe(1980 * 48 + 4800 * 4);
    expect(listedCost(rental, { years: 5 }).notes.join(" ")).toContain("shorter than");
  });
  it("excludes refundable deposits from the total", () => {
    const c = listedCost(rental, { years: 1 });
    expect(c.refundableDeposit).toBe(6000);
    expect(c.oneTime).toBe(14500);
  });
  it("keeps usage fees unknown until a volume is given", () => {
    expect(listedCost(raas, { years: 3 }).usage).toBeNull();
    expect(listedCost(raas, { years: 3, unitsPerMonth: 20000 }).usage).toBe(0);
    expect(listedCost(raas, { years: 3, unitsPerMonth: 40000 }).usage).toBeCloseTo(10000 * 0.012 * 36, 5);
  });
  it("does not call a short-term offer the cheapest over the horizon", () => {
    const all = offers.filter((o) => o.solutionId === "sol-cell-ur20-palletizing");
    expect(cheapestListed(all, 5)).toBe(listedCost(purchase, { years: 5 }).total);
    expect(cheapestListed(all, 1)).toBeLessThan(listedCost(purchase, { years: 1 }).total);
  });
  it("reports unpriced offers as unpriced", () => {
    const c = listedCost(offers.find((o) => o.id === "off-ur20-buy")!, { years: 5 });
    expect(c.priced).toBe(false);
    expect(c.total).toBe(0);
  });
});

describe("fit check", () => {
  const ur20 = getView("sol-ur20")!;
  const cell = getView("sol-cell-ur20-palletizing")!;
  it("marks a missed requirement as not compatible and explains it", () => {
    const r = evaluateFit(ur20, parseRequirements({ r_payload: "30" }));
    expect(r.overall).toBe("not_compatible");
    expect(r.fails.join(" ")).toContain("Payload");
  });
  it("is inconclusive, not positive, when data is missing", () => {
    const r = evaluateFit(ur20, parseRequirements({ r_payload: "10", r_area: "10", r_protocols: "PROFINET" }));
    expect(r.overall).toBe("unavailable");
    expect(r.unknown.length).toBeGreaterThan(0);
  });
  it("never reports a bare component as simply compatible", () => {
    expect(evaluateFit(ur20, parseRequirements({ r_payload: "10", r_reach: "1000" })).overall).toBe("engineering_required");
  });
  it("treats an unverifiable throughput requirement on a component as inconclusive", () => {
    const r = evaluateFit(ur20, parseRequirements({ r_app: "palletizing", r_payload: "10", r_throughput: "300" }));
    expect(r.overall).toBe("unavailable");
    expect(r.unknown.join(" ")).toContain("Throughput");
  });
  it("checks cell throughput against the listed figure", () => {
    expect(evaluateFit(cell, parseRequirements({ r_app: "palletizing", r_throughput: "300" })).dimensions.find((d) => d.id === "production")?.verdict).toBe("compatible");
    expect(evaluateFit(cell, parseRequirements({ r_app: "palletizing", r_throughput: "500" })).dimensions.find((d) => d.id === "production")?.verdict).toBe("not_compatible");
  });
  it("ranks products with no failed requirement first", () => {
    const ranked = rankFit(views.map((v) => evaluateFit(v, parseRequirements({ r_app: "palletizing", r_payload: "15", r_throughput: "300" }))));
    const firstFail = ranked.findIndex((x) => x.overall === "not_compatible");
    expect(ranked.slice(0, firstFail).every((x) => x.overall !== "not_compatible")).toBe(true);
  });
});

describe("documentation passport", () => {
  it("scores verified applicable fields only and never claims more than is verified", () => {
    for (const v of views) {
      const p = buildPassport(v);
      expect(p.score).toBeGreaterThanOrEqual(0);
      expect(p.score).toBeLessThanOrEqual(100);
      expect(p.verified).toBeLessThanOrEqual(p.provided);
    }
    expect(buildPassport(getView("sol-fanuc-m10id12")!).score).toBe(0);
  });
  it("rewards specs confirmed against a cited datasheet, but never reaches 100% without declarations", () => {
    const p = buildPassport(getView("sol-ur10e")!);
    expect(p.score).toBeGreaterThan(0);
    expect(p.score).toBeLessThan(100);
    expect(p.fields.find((f) => f.id === "declaration")?.verified).toBe(false);
  });
  it("excludes non-applicable parameters from the denominator", () => {
    const amr = buildPassport(getView("sol-mir250")!);
    expect(amr.fields.some((f) => f.id === "repeatabilityMm")).toBe(false);
  });
});

describe("card offer lines", () => {
  it("never presents a lease upfront as the product price", () => {
    const lines = offers.filter((o) => o.solutionId === "sol-demo-pal-cobot").map(offerLine);
    expect(lines.some((l) => l.startsWith("Purchase:"))).toBe(true);
    expect(lines.some((l) => l.startsWith("Lease:") && l.includes("/month"))).toBe(true);
    expect(offerLine(offers.find((o) => o.id === "off-ur20-buy")!)).toBe("Purchase: price on request");
  });
});

describe("simulated rfq", () => {
  it("records a multi-product request and generates labelled illustrative responses", () => {
    const rfq = createRfq({ solutionId: "sol-cell-ur20-palletizing", alsoSolutionIds: ["sol-ur20"], offerId: "off-cell-ur20-lease", companyName: "X", contactName: "Y", email: "a@b.de", quantity: 1 });
    expect("simulated" in rfq && rfq.simulated).toBe(true);
    if (!("simulated" in rfq)) return;
    const res = simulateResponses(rfq);
    expect(res.map((r) => r.status)).toEqual(["illustrative_quotation", "awaiting_supplier"]);
    expect(res[0]?.note).toContain("Illustrative");
  });
  it("rejects a foreign offer and unknown products", () => {
    expect("error" in createRfq({ solutionId: "sol-cell-ur20-palletizing", offerId: "off-ur20-buy", companyName: "X", contactName: "Y", email: "a@b.de", quantity: 1 })).toBe(true);
    expect("error" in createRfq({ solutionId: "nope", companyName: "X", contactName: "Y", email: "a@b.de", quantity: 1 })).toBe(true);
  });
});
