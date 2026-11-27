import { z } from "zod";

/** Major.minor of the wire contract. Bump minor for additive changes, major for breaking ones. */
export const SCHEMA_VERSION = "1.0";
export const SchemaVersion = z.string().regex(/^1\.\d+$/);

export const Id = z.string().min(1).max(128).regex(/^[A-Za-z0-9._:-]+$/);
export const IsoDateTime = z.iso.datetime({ offset: true });
export const IsoDate = z.iso.date();
export const CurrencyCode = z.string().regex(/^[A-Z]{3}$/);
/** Fractions, never percentages: 0.85 means 85 %. */
export const Fraction = z.number().min(0).max(1);

export const Money = z.object({ amount: z.number(), currency: CurrencyCode });

export const DataSource = z.enum([
  "measured",
  "customer_provided",
  "supplier_quote",
  "supplier_datasheet",
  "benchmark",
  "model_estimate",
  "default_assumption",
]);
export const Confidence = z.enum(["low", "medium", "high"]);

/**
 * Every uncertain number crossing a team boundary uses this shape (three-point estimate).
 * Known exactly: low = mode = high. Unknown: omit the field and add a DataGap instead of guessing.
 */
export const Estimate = z
  .object({
    low: z.number(),
    mode: z.number(),
    high: z.number(),
    unit: z.string().min(1),
    source: DataSource,
    confidence: Confidence,
    note: z.string().optional(),
  })
  .refine((e) => e.low <= e.mode && e.mode <= e.high, { message: "Estimate requires low <= mode <= high" });

export const DataGap = z.object({
  /** Dot path of the missing or weak input, e.g. "processes.p1.annualDemandUnits". */
  field: z.string(),
  reason: z.string(),
  impact: z.enum(["blocking", "material", "minor"]),
});

export const ApiError = z.object({
  error: z.object({
    code: z.enum(["invalid_request", "not_found", "unsupported_schema_version", "upstream_unavailable", "internal"]),
    message: z.string(),
    details: z.array(z.string()).optional(),
  }),
});

export const HealthResponse = z.object({
  status: z.literal("ok"),
  service: z.string(),
  version: z.string(),
  schemaVersion: SchemaVersion,
});

export type Money = z.infer<typeof Money>;
export type DataSource = z.infer<typeof DataSource>;
export type Confidence = z.infer<typeof Confidence>;
export type Estimate = z.infer<typeof Estimate>;
export type DataGap = z.infer<typeof DataGap>;
export type ApiError = z.infer<typeof ApiError>;
export type HealthResponse = z.infer<typeof HealthResponse>;
