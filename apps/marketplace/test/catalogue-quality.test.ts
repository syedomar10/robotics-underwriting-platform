import { describe, expect, it } from "vitest";
import { imageSize, validate } from "../scripts/validate-catalogue";
import { getView, offers, products, suppliers, views } from "../src/catalogue";
import { OFFER_BASIS, offerBasis } from "../src/model/commercial";
import { deliveryPartnersFor, directory } from "../src/model/directory";
import { join } from "node:path";

describe("catalogue validation (same checks as npm run catalogue:validate)", () => {
  const findings = validate();
  it("has no errors", () => {
    expect(findings.filter((f) => f.level === "error").map((f) => `${f.check} ${f.subject}: ${f.message}`)).toEqual([]);
  });
  it("reports missing images, source pages and fields as warnings instead of hiding them", () => {
    expect(findings.some((f) => f.check === "image" && f.message === "no image")).toBe(true);
    expect(findings.some((f) => f.check === "missing")).toBe(true);
  });
  it("reads image dimensions from local files", () => {
    const size = imageSize(join(__dirname, "..", "public", "images", "robots", "ur5e.jpg"));
    expect(size?.width).toBeGreaterThanOrEqual(1000);
  });
});

describe("manufacturers and products", () => {
  it("covers the manufacturers named in the brief as separate suppliers", () => {
    const names = suppliers.map((s) => s.name).join(" | ");
    for (const n of ["Universal Robots", "ABB", "KUKA", "FANUC", "Yaskawa", "Doosan", "Techman", "OMRON", "Kawasaki", "Epson"]) expect(names).toContain(n);
  });
  it("lists Techman cobots under Techman, with the built-in camera recorded as a datasheet fact", () => {
    for (const id of ["sol-techman-tm5-700", "sol-techman-tm12", "sol-techman-tm14"]) {
      const v = getView(id)!;
      expect(v.supplier.name).toBe("Techman Robot");
      expect(v.specs.integratedVision?.value).toBe(true);
      expect(v.specs.integratedVision?.status).toBe("manufacturer_declared");
    }
    expect(products.some((p) => p.id.startsWith("sol-omron-tm"))).toBe(false);
  });
  it("never invents application throughput or cycle times for real products", () => {
    for (const v of views.filter((x) => !x.demo)) {
      expect(Object.keys(v.throughput), v.id).toHaveLength(0);
      expect(v.specs.cycleTimeS, v.id).toBeUndefined();
      expect(v.specs.throughputPerHour, v.id).toBeUndefined();
    }
  });
  it("records official product pages for a substantial set and flags the rest", () => {
    expect(views.filter((v) => !v.demo && v.officialPageUrl).length).toBeGreaterThanOrEqual(30);
    expect(views.filter((v) => !v.demo && !v.officialPageUrl).length).toBeGreaterThan(0);
  });
  it("stores only images with a recorded licence and source", () => {
    for (const v of views.filter((x) => x.image)) {
      expect(["open_license", "manufacturer_media", "demo_use_only"], v.id).toContain(v.image!.rights);
      if (v.image!.rights === "demo_use_only") expect(v.image!.rightsNote, v.id).toBeTruthy();
      expect(v.image!.sourceUrl).toMatch(/^https:\/\//);
    }
  });
});

describe("official product images", () => {
  const exact = views.filter((v) => !v.demo && v.image?.scope === "model");
  it("shows an exact-model image for at least 25 real products", () => {
    expect(exact.length).toBeGreaterThanOrEqual(25);
  });
  it("keeps the image-to-model association one to one for exact images", () => {
    const seen = new Map<string, string>();
    for (const v of exact) { expect(seen.get(v.image!.file), v.id).toBeUndefined(); seen.set(v.image!.file, v.id); }
  });
  it("flags every official-site image as demo use only and records where it came from", () => {
    for (const v of views.filter((x) => x.image?.rights === "demo_use_only")) {
      expect(v.image!.originalUrl, v.id).toMatch(/^https:\/\//);
      expect(v.image!.retrievedOn, v.id).toBe("2026-11-27");
    }
  });
  it("adds application photographs to the gallery of some products", () => {
    expect(views.some((v) => v.gallery.length > 0 && v.gallery.every((g) => g.scope === "model"))).toBe(true);
  });
  it("covers the demo-priority applications with exact images", () => {
    for (const app of ["palletizing", "packaging", "quality_inspection"]) expect(exact.some((v) => v.applications.includes(app)), app).toBe(true);
  });
});

describe("commercial record types are independent of product authenticity", () => {
  it("classifies every offer", () => {
    for (const o of offers) expect(Object.keys(OFFER_BASIS)).toContain(offerBasis(o));
  });
  it("labels demo prices illustrative even on real products, and unpriced offers as request quotation", () => {
    const real = views.filter((v) => !v.demo);
    const illustrativeOnReal = real.flatMap((v) => v.offers).filter((o) => offerBasis(o) === "illustrative");
    for (const o of real.flatMap((v) => v.offers).filter((o) => o.charges.length === 0)) expect(offerBasis(o)).toBe("request_quotation");
    for (const o of illustrativeOnReal) expect(o.isDemoData).toBe(true);
  });
  it("never lets an illustrative offer claim list-price status", () => {
    for (const o of offers.filter((x) => x.isDemoData)) expect(o.priceStatus).not.toBe("list");
  });
});

describe("supplier directory", () => {
  it("keeps distributors, integrators, partners and financiers distinct from manufacturers", () => {
    const types = new Set(Object.values(directory).map((e) => e.type));
    for (const t of ["system_integrator", "distributor", "authorized_partner", "financing_provider"]) expect(types.has(t as never)).toBe(true);
  });
  it("links partners to manufacturers they are reported to work with, with a public source", () => {
    const ur = deliveryPartnersFor("sup-universal-robots", ["palletizing"]);
    expect(ur.length).toBeGreaterThan(2);
    for (const { entry } of ur) expect(entry.sources.length).toBeGreaterThan(0);
    const abb = deliveryPartnersFor("sup-abb-robotics", ["palletizing"]).map((p) => p.id);
    expect(abb).toContain("sup-ett-verpackungstechnik");
    expect(deliveryPartnersFor("sup-abb-robotics", ["welding"]).map((p) => p.id)).not.toContain("sup-ett-verpackungstechnik");
  });
  it("does not describe directory companies as partners of this platform", () => {
    for (const e of Object.values(directory)) expect(JSON.stringify(e).toLowerCase()).not.toContain("our partner");
  });
});
