/**
 * Catalogue validation. Run: npm run catalogue:validate   (add --online to also check source URLs)
 * Errors fail the run (exit 1). Warnings are data gaps that need a human decision.
 * The same checks run in the test suite (test/catalogue-quality.test.ts), so CI catches regressions.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CommercialOffer } from "@robo/contracts";
import { offers, products, suppliers, views } from "../src/catalogue";
import { offerBasis, offerSource } from "../src/model/commercial";
import { directory } from "../src/model/directory";
import { parameters, supplierTypes } from "../src/model/registry";

export interface Finding { level: "error" | "warn"; check: string; subject: string; message: string }

const root = join(__dirname, "..");
const imageDir = join(root, "public", "images", "robots");

/** Reads width and height from PNG or JPEG headers, so no image library is required. */
export function imageSize(file: string): { width: number; height: number } | undefined {
  const b = readFileSync(file);
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1] ?? 0;
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  return undefined;
}

const MIN_IMAGE_WIDTH = 640;
const BOUNDS: Record<string, [number, number]> = { payloadKg: [0.1, 3000], reachMm: [100, 6000], repeatabilityMm: [0.001, 1], axes: [3, 9], robotMassKg: [1, 5000], tcpSpeedMs: [0.1, 30], maxPowerKw: [0.01, 50], noiseDb: [30, 100], wristTorqueNm: [1, 2000], speedMs: [0.1, 5] };

export function validate(): Finding[] {
  const f: Finding[] = [];
  const add = (level: Finding["level"], check: string, subject: string, message: string) => f.push({ level, check, subject, message });

  // 1. identity
  const ids = new Set<string>();
  const models = new Map<string, string>();
  for (const p of products) {
    if (ids.has(p.id)) add("error", "identity", p.id, "duplicate product id");
    ids.add(p.id);
    const key = `${p.supplierId}|${p.name.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim()}`;
    const other = models.get(key);
    if (other) add("error", "duplicate", p.id, `same supplier and model name as ${other}`);
    models.set(key, p.id);
  }

  // 2. relationships
  for (const p of products) if (!suppliers.some((s) => s.id === p.supplierId)) add("error", "relationship", p.id, `unknown supplier ${p.supplierId}`);
  for (const o of offers) {
    if (!products.some((p) => p.id === o.solutionId)) add("error", "relationship", o.id, `offer for unknown product ${o.solutionId}`);
    const p = products.find((x) => x.id === o.solutionId);
    if (p && p.supplierId !== o.supplierId && !suppliers.some((s) => s.id === o.supplierId)) add("error", "relationship", o.id, `unknown offer supplier ${o.supplierId}`);
  }
  for (const p of products) if (p.successor && !products.some((x) => x.id === p.successor)) add("error", "relationship", p.id, `unknown successor ${p.successor}`);

  // 3. images
  const hashes = new Map<string, string[]>();
  for (const v of views) {
    const real = !v.demo && v.category !== "complete_cell" && v.category !== "palletising_system";
    if (!v.image) { if (real) add("warn", "image", v.id, "no image"); continue; }
    const file = join(imageDir, v.image.file);
    if (!existsSync(file)) { add("error", "image", v.id, `file missing: ${v.image.file}`); continue; }
    const size = imageSize(file);
    if (!size) add("error", "image", v.id, `cannot read image dimensions: ${v.image.file}`);
    else if (size.width < MIN_IMAGE_WIDTH) add("warn", "image", v.id, `low resolution ${size.width}x${size.height}`);
    if (statSync(file).size > 1_500_000) add("warn", "image", v.id, "image larger than 1.5 MB");
    if (!v.image.sourceUrl) add("error", "image", v.id, "missing source URL");
    if (!v.image.retrievedOn) add("error", "image", v.id, "missing retrieval date");
    if (!v.image.originalUrl) add("warn", "image", v.id, "missing original file URL");
    if (v.image.rights === "terms_unverified") add("error", "image", v.id, "image stored without confirmed usage terms")
    if (v.image.rights === "demo_use_only") add("warn", "image", v.id, "official image used for demonstration only; written permission needed before public use")
    if (v.image.scope === "family") add("warn", "image", v.id, "image shows a related model, not this exact one");
    const h = createHash("sha1").update(readFileSync(file)).digest("hex");
    hashes.set(h, [...(hashes.get(h) ?? []), v.id]);
  }
  for (const [, who] of hashes) {
    const exact = who.filter((id) => views.find((v) => v.id === id)?.image?.scope === "model");
    if (exact.length > 1) add("error", "image", exact.join(", "), "one image file is claimed as the exact photo of several models");
  }

  // 4. units and plausibility
  for (const v of views.filter((x) => !x.demo)) {
    for (const [key, spec] of Object.entries(v.specs)) {
      const def = parameters.find((p) => p.key === key);
      if (!def) { add("error", "units", v.id, `unregistered parameter ${key}`); continue; }
      if (def.kind === "number" && typeof spec.value !== "number") add("error", "units", v.id, `${key} must be numeric`);
      if (typeof spec.value === "number") {
        const b = BOUNDS[key];
        if (spec.value <= 0) add("error", "units", v.id, `${key} must be positive, got ${spec.value}`);
        else if (b && (spec.value < b[0] || spec.value > b[1])) add("warn", "units", v.id, `${key}=${spec.value} outside plausible range ${b[0]}–${b[1]} ${def.unit}`);
      }
      if (key === "ipRating" && typeof spec.value === "string" && !/^IP\d\d/.test(spec.value)) add("error", "units", v.id, `ipRating not an IP code: ${spec.value}`);
    }
  }

  // 5. sources
  for (const v of views.filter((x) => !x.demo)) {
    const declared = Object.values(v.specs).some((s) => s.status === "manufacturer_declared" || s.status === "independently_verified");
    const ds = v.sources.find((s) => s.kind === "manufacturer_datasheet");
    if (declared && (!ds?.url || !ds.accessed)) add("error", "source", v.id, "verified specs without datasheet URL and access date");
    if (!declared) add("warn", "source", v.id, "no spec is confirmed against a datasheet");
    if (!v.officialPageUrl) add("warn", "source", v.id, "no official product page recorded");
    for (const s of v.sources) for (const u of [s.url, s.site]) if (u) try { new URL(u); } catch { add("error", "source", v.id, `invalid URL ${u}`); }
  }

  // 6. missing technical information (required fields for the category)
  for (const v of views.filter((x) => !x.demo)) {
    const missing = parameters.filter((p) => p.requiredFor.includes(v.category) && !v.specs[p.key]).map((p) => p.key);
    if (missing.length) add("warn", "missing", v.id, `required fields not published here: ${missing.join(", ")}`);
  }

  // 7. commercial schema compatibility
  for (const o of offers) {
    const parsed = CommercialOffer.safeParse(o);
    if (!parsed.success) add("error", "commercial", o.id, parsed.error.issues.map((i) => i.message).join("; "));
    for (const c of o.charges) if (c.amount.currency !== o.currency) add("error", "commercial", o.id, `charge "${c.label}" currency differs from offer currency`);
    if (o.priceStatus === "on_request" && o.charges.length) add("error", "commercial", o.id, "on_request offer must have no charges");
    const basis = offerBasis(o);
    if ((basis === "published" || basis === "supplier_confirmed") && !offerSource(o)) add("error", "commercial", o.id, `${basis} offer needs a source URL in data/offer-meta.json`);
    if (basis === "illustrative" && !o.isDemoData) add("error", "commercial", o.id, "illustrative offers must set isDemoData");
    if (o.isDemoData && o.priceStatus === "list") add("error", "commercial", o.id, "an illustrative offer must not claim list-price status")
    const p = products.find((x) => x.id === o.solutionId);
    if (p && !p.demo && o.charges.length && !o.isDemoData) add("warn", "commercial", o.id, "priced offer on a real product is not marked illustrative: confirm it is a published or quoted price");
  }

  // 8. supplier directory
  for (const [id, e] of Object.entries(directory)) {
    const s = suppliers.find((x) => x.id === id);
    if (!s) { add("error", "relationship", id, "directory entry without a supplier record"); continue; }
    if (s.isDemoData) add("error", "relationship", id, "directory entries must describe real companies");
    for (const m of e.supports) {
      const mf = suppliers.find((x) => x.id === m);
      if (!mf) add("error", "relationship", id, `supports unknown manufacturer ${m}`);
      else if (supplierTypes.bySupplier[m] !== "manufacturer") add("error", "relationship", id, `${m} is not a manufacturer`);
    }
    if (supplierTypes.bySupplier[id] !== e.type) add("error", "relationship", id, `type differs from supplier-types registry (${supplierTypes.bySupplier[id]} vs ${e.type})`);
  }
  for (const s of suppliers.filter((x) => !x.isDemoData)) if (!supplierTypes.bySupplier[s.id]) add("error", "relationship", s.id, "supplier has no type in data/registry/supplier-types.json");
  for (const s of suppliers.filter((x) => !x.isDemoData && x.country === "EU")) add("warn", "relationship", s.id, "country not confirmed (placeholder EU)");
  for (const s of suppliers.filter((x) => supplierTypes.bySupplier[x.id] !== "manufacturer" && !x.isDemoData && !directory[x.id])) add("warn", "relationship", s.id, "non-manufacturer without a directory entry")
  return f;
}

async function online(f: Finding[]) {
  const urls = new Set<string>();
  for (const v of views) for (const s of v.sources) if (s.url) urls.add(s.url);
  for (const v of views) if (v.officialPageUrl) urls.add(v.officialPageUrl);
  for (const u of urls) {
    try {
      const r = await fetch(u, { method: "GET", headers: { "user-agent": "marketplace-catalogue-check/1.0" }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) f.push({ level: "warn", check: "link", subject: u, message: `HTTP ${r.status}` });
    } catch (e) {
      f.push({ level: "warn", check: "link", subject: u, message: `unreachable: ${(e as Error).message}` });
    }
  }
}

if (process.argv[1]?.includes("validate-catalogue")) {
  (async () => {
    const findings = validate();
    if (process.argv.includes("--online")) await online(findings);
    const by = (l: Finding["level"]) => findings.filter((x) => x.level === l);
    const group = new Map<string, Finding[]>();
    for (const x of findings) group.set(`${x.level}:${x.check}`, [...(group.get(`${x.level}:${x.check}`) ?? []), x]);
    const real = views.filter((v) => !v.demo);
    console.log(`Catalogue: ${products.length} listings (${real.length} real, ${products.length - real.length} illustrative), ${suppliers.length} suppliers, ${offers.length} offers`);
    console.log(`Images: ${views.filter((v) => v.image?.scope === "model").length} exact-model, ${views.filter((v) => v.image?.scope === "family").length} representative, ${real.filter((v) => !v.image).length} real products without image`);
    for (const [k, list] of [...group].sort()) {
      console.log(`\n${k} (${list.length})`);
      for (const x of list.slice(0, Number(process.env.SHOW || 6))) console.log(`  - ${x.subject}: ${x.message}`);
      if (list.length > Number(process.env.SHOW || 6)) console.log(`  ... ${list.length - Number(process.env.SHOW || 6)} more`);
    }
    console.log(`\n${by("error").length} errors, ${by("warn").length} warnings`);
    process.exit(by("error").length ? 1 : 0);
  })();
}
