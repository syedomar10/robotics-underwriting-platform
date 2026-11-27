/**
 * Turns the data files into (1) rich Products for the UI and (2) contract records for the API.
 * To add a manufacturer: create data/products/<name>.json and add one import and one line to PRODUCT_FILES.
 */
import { CommercialOffer, RobotSolution, Supplier } from "@robo/contracts";
import { z } from "zod";
import offersIllustrative from "../../data/offers.illustrative.json";
import offersRef from "../../data/offers.json";
import offersReal from "../../data/offers.real.json";
import abb from "../../data/products/abb.json";
import cells from "../../data/products/illustrative-cells.json";
import doosan from "../../data/products/doosan.json";
import fanuc from "../../data/products/fanuc.json";
import staubli from "../../data/products/staubli.json";
import techman from "../../data/products/techman.json";
import epson from "../../data/products/epson.json";
import enrichmentJson from "../../data/enrichment.json";
import kuka from "../../data/products/kuka.json";
import others from "../../data/products/others.json";
import universalRobots from "../../data/products/universal-robots.json";
import yaskawa from "../../data/products/yaskawa.json";
import solutionsRef from "../../data/solutions.json";
import suppliersRef from "../../data/suppliers.json";
import suppliersReal from "../../data/suppliers.real.json";
import { getApplication, getCategory } from "./registry";
import imagesJson from "../../data/images.json";
import { Doc, ImageRegistry, ProductFile, ProductFiles, RawProduct, SpecStatus, type Product, type ProductImage, type SpecEntry } from "./schema";

const imageRegistry = ImageRegistry.parse(imagesJson);
/** Per-product additions kept apart from the core records: official page, safety features, service, tooling, dimensions. */
const enrichment = z.record(z.string(), RawProduct.partial()).parse(enrichmentJson);
function imagesFor(id: string): ProductImage[] {
  return imageRegistry.assignments.flatMap((a) => {
    const img = a.products.includes(id) ? imageRegistry.images.find((i) => i.id === a.image) : undefined;
    return img ? [{ ...img, scope: a.scope, role: a.role, caption: a.caption }] : [];
  });
}
/** Hero first; an exact-model image always beats a representative one. */
const heroOf = (list: ProductImage[]) => list.filter((i) => i.role === "hero").sort((a, b) => Number(b.scope === "model") - Number(a.scope === "model"))[0];

/** Register new product files here. */
const PRODUCT_FILES: unknown[] = [universalRobots, fanuc, abb, kuka, yaskawa, doosan, staubli, techman, epson, others, cells];

const ARM_EXCLUDED = ["End-of-arm tooling (gripper)", "Safety equipment and guarding", "Integration and programming", "Installation and commissioning", "Operator training"];
const ARM_REQUIREMENTS = ["End-of-arm tooling (not included)", "Mounting base or pedestal", "Application programming and peripherals interface", "Risk assessment of the complete application"];
const AMR_EXCLUDED = ["Top module or load handling", "Fleet and mission software", "Site mapping and integration", "Safety assessment of the complete application", "Operator training"];
const AMR_REQUIREMENTS = ["Floor and aisle conditions suitable for the vehicle", "Integration with lifts, doors or conveyors where used", "Wi-Fi coverage for fleet communication", "Risk assessment of the complete application"];

function defaultsFor(category: string, listingClass: string, included: string[] | undefined) {
  const arm = getCategory(category)?.arm ?? false;
  const mobile = category === "amr" || category === "agv";
  if (listingClass === "component" && mobile) return { composition: { included: included ?? ["Mobile platform"], excluded: AMR_EXCLUDED }, requirements: AMR_REQUIREMENTS };
  if (listingClass === "component" && arm) return { composition: { included: included ?? ["Robot arm", "Controller"], excluded: ARM_EXCLUDED }, requirements: ARM_REQUIREMENTS };
  return { composition: { included: included ?? [], excluded: [] }, requirements: [] };
}

const SAFETY_DEFAULT: Record<string, string[]> = {
  cobot: ["Collaborative operation depends on the complete application (tool, workpiece, speed), not on the robot alone. A risk assessment is required."],
  industrial_robot: ["Operation normally requires safeguarding such as fencing, interlocks or area scanners, chosen by risk assessment."],
  amr: ["Safety of the complete vehicle with its load and route must be assessed. Applicable standards include driverless-truck safety requirements."],
};

function toSpecs(raw: RawProduct, status: SpecStatus): Record<string, SpecEntry> {
  const out: Record<string, SpecEntry> = {};
  const verified = (key: string) => raw.verified === "all" || (Array.isArray(raw.verified) && raw.verified.includes(key));
  for (const [key, spec] of Object.entries(raw.specs)) {
    const own = typeof spec === "object" && !Array.isArray(spec) ? spec : undefined;
    const base: SpecStatus = verified(key) ? "manufacturer_declared" : status;
    out[key] = own ? { key, value: own.v, status: own.status ?? base, note: own.note } : { key, value: spec as SpecEntry["value"], status: base };
  }
  return out;
}

function buildProduct(file: ProductFile, raw: RawProduct): Product {
  const demo = !!file.demo;
  const status: SpecStatus = demo ? "illustrative_demo" : (file.specStatus ?? "pending_verification");
  const d = defaultsFor(raw.category, raw.listingClass, raw.composition?.included);
  const documents: Doc[] =
    raw.documents ??
    (demo
      ? [
          { kind: "datasheet", title: "Package description (illustrative)", status: "illustrative_demo" },
          { kind: "declaration", title: "Declaration of Conformity (illustrative package)", status: "illustrative_demo" },
          { kind: "operating_instructions", title: "Operating instructions", status: "illustrative_demo" },
          { kind: "risk_assessment_info", title: "Risk assessment information", status: "illustrative_demo" },
        ]
      : [
          { kind: "datasheet", title: raw.datasheet ?? "Manufacturer datasheet", status: raw.datasheet ? "public_manufacturer_data" : "not_documented", url: raw.datasheetUrl },
          { kind: "declaration", title: "Declaration of Conformity or Incorporation", status: "not_documented" },
          { kind: "operating_instructions", title: "Operating instructions (German)", status: "not_documented" },
          { kind: "risk_assessment_info", title: "Risk assessment information", status: "not_documented" },
        ]);
  return {
    id: raw.id,
    supplierId: file.supplierId,
    name: raw.name,
    category: raw.category,
    listingClass: raw.listingClass,
    summary: raw.summary,
    applications: raw.applications,
    maturity: raw.maturity ?? "proven",
    demo,
    specs: toSpecs(raw, status),
    throughput: raw.throughput ?? {},
    composition: raw.composition ?? d.composition,
    integrationRequirements: raw.integrationRequirements ?? d.requirements,
    safetyNotes: raw.safetyNotes ?? SAFETY_DEFAULT[raw.category] ?? [],
    leadTimeWeeks: raw.leadTimeWeeks,
    sources: raw.sources ?? (raw.datasheet ? [{ kind: "manufacturer_datasheet", title: raw.datasheet, site: file.site, url: raw.datasheetUrl, revision: raw.revision, accessed: raw.datasheetUrl ? file.accessed : undefined }] : file.note ? [{ kind: "marketplace_note", title: file.note }] : []),
    lifecycle: raw.lifecycle ?? "active",
    successor: raw.successor,
    image: heroOf(imagesFor(raw.id)),
    gallery: imagesFor(raw.id).filter((i) => i.scope === "model" && i !== heroOf(imagesFor(raw.id))),
    officialPageUrl: raw.officialPageUrl,
    safetyFeatures: raw.safetyFeatures ?? [],
    compatibleTooling: raw.compatibleTooling ?? [],
    service: raw.service ?? [],
    dimensions: raw.dimensions,
    documents,
    standards: raw.standards ?? [],
    basedOn: raw.basedOn,
    related: raw.related ?? [],
    updatedAt: raw.updatedAt ?? "2026-11-27",
  };
}

/** Wraps a record from the shared reference scenario so it appears in the same catalogue. */
function fromContract(s: RobotSolution): Product {
  const kindToCategory: Record<string, string> = { industrial_arm: "industrial_robot", cobot: "cobot", amr: "amr", agv: "agv", robotic_cell: "complete_cell", other: "complete_cell" };
  const c = s.capabilities;
  const specs: Record<string, SpecEntry> = {};
  const set = (key: string, value: SpecEntry["value"] | undefined) => value !== undefined && (specs[key] = { key, value, status: "illustrative_demo" });
  set("payloadKg", c.payloadKg);
  set("reachMm", c.reachMm);
  set("repeatabilityMm", c.repeatabilityMm);
  set("footprintM2", c.footprintM2);
  set("ipRating", c.ipRating);
  set("collaborative", c.collaborative);
  const demoDoc = (kind: Doc["kind"], title: string): Doc => ({ kind, title, status: "illustrative_demo" });
  return {
    id: s.id,
    supplierId: s.supplierId,
    name: s.name,
    category: kindToCategory[s.kind] ?? "complete_cell",
    listingClass: s.isCompleteCell ? "complete_solution" : "component",
    summary: s.summary,
    applications: s.applications,
    maturity: s.maturity,
    demo: true,
    specs,
    throughput: Object.fromEntries(Object.entries(c.throughputPerHour ?? {}).filter((e): e is [string, number] => e[1] !== undefined)),
    composition: { included: s.includedComponents, excluded: [] },
    integrationRequirements: s.integrationRequirements,
    safetyNotes: [],
    leadTimeWeeks: s.deploymentLeadTimeWeeks,
    lifecycle: "active",
    image: heroOf(imagesFor(s.id)),
    gallery: [],
    safetyFeatures: [],
    compatibleTooling: [],
    service: [],
    sources: [{ kind: "marketplace_note", title: "Shared fictitious reference scenario used by all three teams." }],
    documents: [demoDoc("datasheet", "Reference scenario description"), demoDoc("declaration", "Declaration (illustrative)"), demoDoc("operating_instructions", "Operating instructions"), demoDoc("risk_assessment_info", "Risk assessment information")],
    standards: [],
    related: [],
    updatedAt: s.updatedAt,
  };
}

export const suppliers = Supplier.array().parse([...suppliersRef, ...suppliersReal]);

export const products: Product[] = [
  ...RobotSolution.array().parse(solutionsRef).map(fromContract),
  ...PRODUCT_FILES.flatMap((raw) => {
    const parsed = ProductFiles.parse(raw);
    return ("groups" in parsed ? parsed.groups : [ProductFile.parse(parsed)]).flatMap((file) => file.products.map((p) => buildProduct(file, { ...p, ...(enrichment[p.id] ?? {}) })));
  }),
];

const explicitOffers = CommercialOffer.array().parse([...offersRef, ...offersReal, ...offersIllustrative]);

/** Products without any explicit offer get a "price on request" purchase offer so every listing has a commercial path. */
const requestOffers: CommercialOffer[] = products
  .filter((p) => !explicitOffers.some((o) => o.solutionId === p.id))
  .map((p) => ({
    id: `off-${p.id.replace(/^sol-/, "")}-buy`,
    solutionId: p.id,
    supplierId: p.supplierId,
    acquisitionModel: "purchase" as const,
    priceStatus: "on_request" as const,
    currency: "EUR",
    charges: [],
    terms: { minCommitmentMonths: 0 },
    includedServices: [],
    exclusions: p.composition.excluded,
    region: ["DE", "AT", "CH"],
    isDemoData: true,
  }));

export const offers: CommercialOffer[] = [...explicitOffers, ...requestOffers];

export function toSolution(p: Product): RobotSolution {
  const num = (k: string) => {
    const v = p.specs[k]?.value;
    return typeof v === "number" && v > 0 ? v : undefined;
  };
  const str = (k: string) => (typeof p.specs[k]?.value === "string" ? (p.specs[k]?.value as string) : undefined);
  const bool = (k: string) => (typeof p.specs[k]?.value === "boolean" ? (p.specs[k]?.value as boolean) : undefined);
  const contractApp = (id: string) => getApplication(id)?.contract ?? id;
  const throughput: Record<string, number> = {};
  for (const [app, n] of Object.entries(p.throughput)) throughput[contractApp(app)] = Math.max(throughput[contractApp(app)] ?? 0, n);
  const datasheetUrl = p.sources.find((s) => s.kind === "manufacturer_datasheet" && s.url)?.url;
  return RobotSolution.parse({
    id: p.id,
    supplierId: p.supplierId,
    name: p.name,
    kind: getCategory(p.category)?.contractKind ?? "other",
    isCompleteCell: p.listingClass === "complete_solution",
    summary: p.summary,
    applications: [...new Set(p.applications.map(contractApp))],
    capabilities: {
      payloadKg: num("payloadKg"),
      reachMm: num("reachMm"),
      repeatabilityMm: num("repeatabilityMm"),
      throughputPerHour: Object.keys(throughput).length ? throughput : undefined,
      footprintM2: num("footprintM2"),
      ipRating: str("ipRating"),
      collaborative: bool("collaborative"),
    },
    integrationRequirements: p.integrationRequirements,
    includedComponents: p.composition.included,
    deploymentLeadTimeWeeks: p.leadTimeWeeks,
    maturity: p.maturity,
    datasheetUrl,
    isDemoData: p.demo,
    updatedAt: p.updatedAt,
  });
}
