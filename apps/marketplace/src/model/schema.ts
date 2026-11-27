/**
 * Marketplace-local product model. The shared contract (`@robo/contracts`) is a narrower view of this:
 * `build.ts` derives contract records from it, so richer data never leaks into, or changes, the contract.
 * To add a parameter: add a row to data/registry/parameters.json. To add a product: add a record to a
 * file in data/products and register the file in build.ts. Filters, tables, comparison and the
 * documentation score pick both up from the registries.
 */
import { z } from "zod";

export const SpecStatus = z.enum(["manufacturer_declared", "independently_verified", "estimated", "pending_verification", "not_provided", "not_applicable", "illustrative_demo"]);
export type SpecStatus = z.infer<typeof SpecStatus>;

export const DocStatus = z.enum(["manufacturer_verified", "provider_verified", "public_manufacturer_data", "marketplace_estimate", "verification_pending", "not_documented", "illustrative_demo"]);
export type DocStatus = z.infer<typeof DocStatus>;

export const ListingClass = z.enum(["complete_solution", "configurable_solution", "component"]);
export type ListingClass = z.infer<typeof ListingClass>;

const Scalar = z.union([z.number(), z.string(), z.boolean(), z.array(z.string())]);
export type SpecScalar = z.infer<typeof Scalar>;

/** A spec is a plain value, or an object when it needs its own status or note. */
export const RawSpec = z.union([Scalar, z.object({ v: Scalar, status: SpecStatus.optional(), note: z.string().optional() })]);

export const SourceKind = z.enum(["manufacturer_datasheet", "manufacturer_page", "standard_listing", "marketplace_note"]);
export const Source = z.object({
  kind: SourceKind,
  title: z.string(),
  site: z.url().optional(),
  url: z.url().optional(),
  accessed: z.iso.date().optional(),
  revision: z.string().optional(),
});
export type Source = z.infer<typeof Source>;

export const DocKind = z.enum(["datasheet", "declaration", "operating_instructions", "risk_assessment_info"]);
export const Doc = z.object({ kind: DocKind, title: z.string(), status: DocStatus, url: z.url().optional(), language: z.string().optional() });
export type Doc = z.infer<typeof Doc>;

/** One product as written in data/products/*.json. Optional fields are filled by category defaults in build.ts. */
export const RawProduct = z.object({
  id: z.string().regex(/^[A-Za-z0-9._:-]+$/).max(128),
  name: z.string(),
  category: z.string(),
  listingClass: ListingClass,
  summary: z.string(),
  applications: z.array(z.string()).min(1),
  specs: z.record(z.string(), RawSpec),
  throughput: z.record(z.string(), z.number().positive()).optional(),
  composition: z.object({ included: z.array(z.string()), excluded: z.array(z.string()) }).optional(),
  integrationRequirements: z.array(z.string()).optional(),
  safetyNotes: z.array(z.string()).optional(),
  leadTimeWeeks: z.object({ min: z.number().int().min(0), max: z.number().int().min(0) }).optional(),
  maturity: z.enum(["prototype", "early_adopter", "proven"]).optional(),
  /** Title of the manufacturer datasheet the specs were taken from. */
  datasheet: z.string().optional(),
  /** Direct link to that datasheet and its revision, when the manufacturer publishes one. */
  datasheetUrl: z.url().optional(),
  /** Official manufacturer product page. */
  officialPageUrl: z.url().optional(),
  /** Safety features the manufacturer states, as short factual phrases. */
  safetyFeatures: z.array(z.string()).optional(),
  /** Tooling and accessories the manufacturer names as compatible. Empty = not published here. */
  compatibleTooling: z.array(z.string()).optional(),
  /** Maintenance and service information the manufacturer publishes. */
  service: z.array(z.string()).optional(),
  /** Physical dimensions as published, kept as text with their basis. */
  dimensions: z.string().optional(),
  revision: z.string().optional(),
  /** Spec keys confirmed against the cited datasheet (status becomes manufacturer_declared), or "all". */
  verified: z.union([z.literal("all"), z.array(z.string())]).optional(),
  lifecycle: z.enum(["active", "discontinued"]).optional(),
  successor: z.string().optional(),
  sources: z.array(Source).optional(),
  documents: z.array(Doc).optional(),
  standards: z.array(z.object({ standardId: z.string(), status: DocStatus })).optional(),
  /** Real product this illustrative package is built around. */
  basedOn: z.string().optional(),
  related: z.array(z.string()).optional(),
  updatedAt: z.iso.date().optional(),
});
export type RawProduct = z.infer<typeof RawProduct>;

export const ProductFile = z.object({
  supplierId: z.string(),
  site: z.url().optional(),
  demo: z.boolean().optional(),
  note: z.string().optional(),
  /** Status applied to every spec in the file unless a spec overrides it. */
  specStatus: SpecStatus.optional(),
  /** Date the cited documents were read. Applied to every datasheet source in the file. */
  accessed: z.iso.date().optional(),
  products: z.array(RawProduct),
});
export type ProductFile = z.infer<typeof ProductFile>;
export const ProductFiles = z.union([ProductFile, z.object({ groups: z.array(ProductFile) })]);

/** Image with its licence. Only freely licensed images are stored; others fall back to a schematic. */
export const ImageAsset = z.object({
  id: z.string(),
  file: z.string(),
  alt: z.string(),
  credit: z.string(),
  license: z.string(),
  licenseUrl: z.string().optional(),
  /** Page the image was taken from. */
  sourceUrl: z.url(),
  /** Direct URL of the original file, for provenance and re-download. */
  originalUrl: z.url().optional(),
  retrievedOn: z.iso.date().optional(),
  /** open_license: free licence. manufacturer_media: official manufacturer image, used under the manufacturer terms stated in rightsNote. terms_unverified: official image whose usage terms have not been confirmed. */
  rights: z.enum(["open_license", "manufacturer_media", "demo_use_only", "terms_unverified"]).default("open_license"),
  rightsNote: z.string().optional(),
});
export const ImageAssignment = z.object({
  image: z.string(),
  /** "model" = shows this exact model. "family" = shows a related product of the same range. */
  scope: z.enum(["model", "family"]),
  /** hero is the card image; others fill the gallery on the detail page. */
  role: z.enum(["hero", "application", "detail"]).default("hero"),
  caption: z.string().optional(),
  products: z.array(z.string()),
});
export const ImageRegistry = z.object({ images: z.array(ImageAsset), assignments: z.array(ImageAssignment) });
export type ProductImage = z.infer<typeof ImageAsset> & { scope: "model" | "family"; role: "hero" | "application" | "detail"; caption?: string };

export interface SpecEntry {
  key: string;
  value: SpecScalar;
  status: SpecStatus;
  note?: string;
}

export interface Product {
  id: string;
  supplierId: string;
  name: string;
  category: string;
  listingClass: ListingClass;
  summary: string;
  applications: string[];
  maturity: "prototype" | "early_adopter" | "proven";
  demo: boolean;
  specs: Record<string, SpecEntry>;
  throughput: Record<string, number>;
  composition: { included: string[]; excluded: string[] };
  integrationRequirements: string[];
  safetyNotes: string[];
  leadTimeWeeks?: { min: number; max: number };
  sources: Source[];
  documents: Doc[];
  standards: { standardId: string; status: DocStatus }[];
  lifecycle: "active" | "discontinued";
  successor?: string;
  image?: ProductImage;
  gallery: ProductImage[];
  officialPageUrl?: string;
  safetyFeatures: string[];
  compatibleTooling: string[];
  service: string[];
  dimensions?: string;
  basedOn?: string;
  related: string[];
  updatedAt: string;
}

// ---- registries ----

export const ParameterDef = z.object({
  key: z.string(),
  label: z.object({ en: z.string(), de: z.string() }),
  unit: z.string(),
  kind: z.enum(["number", "string", "boolean", "list"]),
  group: z.enum(["mechanical", "production", "electrical", "environmental", "integration"]),
  appliesTo: z.array(z.string()),
  filter: z.enum(["min", "max", "eq", "enum", "bool", "multi"]).nullable(),
  requiredFor: z.array(z.string()),
  better: z.enum(["high", "low"]).optional(),
  prefix: z.string().optional(),
  note: z.string().optional(),
  options: z.array(z.string()).optional(),
});
export type ParameterDef = z.infer<typeof ParameterDef>;

const L = z.object({ en: z.string(), de: z.string() });
export const Taxonomy = z.object({
  applications: z.array(z.object({ id: z.string(), contract: z.string(), label: L, description: L })),
  categories: z.array(z.object({ id: z.string(), contractKind: z.enum(["industrial_arm", "cobot", "amr", "agv", "robotic_cell", "other"]), label: L, arm: z.boolean() })),
  listingClasses: z.array(z.object({ id: ListingClass, label: L, description: L })),
});

export const StandardDef = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  edition: z.string(),
  scope: z.string(),
  appliesTo: z.array(z.string()),
  applicability: z.enum(["indicative", "only_if_collaborative", "to_be_assessed"]),
  dinEnAdoption: z.string(),
  harmonisation: z.string(),
  verifiedOn: z.string().nullable(),
});
export type StandardDef = z.infer<typeof StandardDef>;
