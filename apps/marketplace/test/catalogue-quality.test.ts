import { describe, expect, it } from "vitest";
import { imageSize, validate } from "../scripts/validate-catalogue";
import { getView, offers, products, suppliers, views } from "../src/catalogue";
import { OFFER_BASIS, offerBasis } from "../src/model/commercial";
import { deliveryPartnersFor, directory } from "../src/model/directory";
import { readdirSync, readFileSync } from "node:fs";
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
  it("stores only openly licensed images, each with author, licence and source", () => {
    for (const v of views.filter((x) => x.image)) {
      for (const img of [v.image!, ...v.gallery]) {
        expect(img.rights, v.id).toBe("open_license");
        expect(img.credit, v.id).toBeTruthy();
        expect(img.license, v.id).toBeTruthy();
        expect(img.sourceUrl, v.id).toMatch(/^https:\/\//);
      }
    }
  });
});

describe("public image policy", () => {
  const dir = join(__dirname, "..", "public", "images", "robots");
  const registry: { images: { file: string; rights: string }[] } = JSON.parse(readFileSync(join(__dirname, "..", "data", "images.json"), "utf8"));
  it("ships no image file that is missing from the registry", () => {
    expect(readdirSync(dir).sort()).toEqual(registry.images.map((i) => i.file).sort());
  });
  it("registers no restricted or unverified image", () => {
    for (const i of registry.images) expect(i.rights, i.file).toBe("open_license");
  });
  it("keeps the image-to-model association one to one for exact images", () => {
    const seen = new Map<string, string>();
    for (const v of views.filter((x) => !x.demo && x.image?.scope === "model")) {
      expect(seen.get(v.image!.file), v.id).toBeUndefined();
      seen.set(v.image!.file, v.id);
    }
  });
  it("leaves products without a licensed photograph to the schematic placeholder", () => {
    expect(views.some((v) => !v.demo && !v.image)).toBe(true);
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
