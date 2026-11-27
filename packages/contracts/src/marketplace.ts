/** Producer: Team 1 (marketplace). Consumers: Team 2, Team 3 (via offer snapshots). */
import { z } from "zod";
import { CurrencyCode, Id, IsoDate, Money, SchemaVersion } from "./common";

export const Application = z.enum([
  "palletizing",
  "depalletizing",
  "pick_and_place",
  "packaging",
  "machine_tending",
  "welding",
  "assembly",
  "dispensing",
  "surface_finishing",
  "quality_inspection",
  "intralogistics",
]);

export const SolutionKind = z.enum(["industrial_arm", "cobot", "amr", "agv", "robotic_cell", "other"]);
export const AcquisitionModel = z.enum(["purchase", "lease", "rental", "raas"]);

export const Supplier = z.object({
  id: Id,
  name: z.string(),
  country: z.string().length(2),
  website: z.url().optional(),
  serviceRegions: z.array(z.string().length(2)),
  isDemoData: z.boolean(),
});

/** Omit what the supplier does not publish. Never fill a spec with a guess. */
export const Capabilities = z.object({
  payloadKg: z.number().positive().optional(),
  reachMm: z.number().positive().optional(),
  repeatabilityMm: z.number().positive().optional(),
  /** Nominal throughput per application, in units (picks, parts, cases) per hour. */
  throughputPerHour: z.partialRecord(Application, z.number().positive()).optional(),
  footprintM2: z.number().positive().optional(),
  ipRating: z.string().optional(),
  operatingTempC: z.object({ min: z.number(), max: z.number() }).optional(),
  collaborative: z.boolean().optional(),
  powerKw: z.number().positive().optional(),
});

export const RobotSolution = z.object({
  id: Id,
  supplierId: Id,
  name: z.string(),
  kind: SolutionKind,
  /** true = complete cell including tooling, safety and controls; false = component needing integration. */
  isCompleteCell: z.boolean(),
  summary: z.string(),
  applications: z.array(Application).min(1),
  capabilities: Capabilities,
  integrationRequirements: z.array(z.string()),
  includedComponents: z.array(z.string()),
  deploymentLeadTimeWeeks: z.object({ min: z.number().int().min(0), max: z.number().int().min(0) }).optional(),
  maturity: z.enum(["prototype", "early_adopter", "proven"]),
  datasheetUrl: z.url().optional(),
  isDemoData: z.boolean(),
  updatedAt: IsoDate,
});

export const ChargeCategory = z.enum([
  "equipment",
  "tooling",
  "integration",
  "installation",
  "training",
  "software",
  "maintenance",
  "service_fee",
  "usage_fee",
  "deposit",
  "decommissioning",
  "other",
]);

/**
 * One cash item of an offer. All acquisition models are expressed as a list of charges,
 * so the finance engine builds cash flows without model-specific parsing.
 * Amounts are positive = paid by the customer. A refundable deposit sets refundable=true.
 */
export const Charge = z.object({
  category: ChargeCategory,
  label: z.string(),
  timing: z.enum(["one_time", "monthly", "annual", "per_unit", "per_operating_hour", "end_of_term"]),
  amount: Money,
  /** Months after contract signature (month 0). */
  startMonth: z.number().int().min(0).optional(),
  endMonth: z.number().int().min(0).optional(),
  annualEscalation: z.number().min(-1).max(1).optional(),
  /** Units or operating hours per month included before a usage charge applies. */
  includedQuantityPerMonth: z.number().min(0).optional(),
  refundable: z.boolean().optional(),
});

export const CommercialOffer = z.object({
  id: Id,
  solutionId: Id,
  supplierId: Id,
  acquisitionModel: AcquisitionModel,
  /** "on_request": charges may be empty. "indicative": budgetary, not binding. */
  priceStatus: z.enum(["quoted", "list", "indicative", "on_request"]),
  currency: CurrencyCode,
  charges: z.array(Charge),
  terms: z.object({
    /** Contract length. Omit for outright purchase. */
    termMonths: z.number().int().positive().optional(),
    /** Months the customer cannot exit without penalty. */
    minCommitmentMonths: z.number().int().min(0),
    noticePeriodMonths: z.number().int().min(0).optional(),
    earlyTerminationFee: Money.optional(),
    renewable: z.boolean().optional(),
    buyoutOption: z
      .object({
        availableFromMonth: z.number().int().min(0),
        price: Money,
        /** Share of fees already paid that is credited against the price. */
        feeCreditFraction: z.number().min(0).max(1).optional(),
      })
      .optional(),
    /** Expected resale value for owned equipment, as stated by the supplier. */
    residualValue: z.object({ afterMonths: z.number().int().positive(), value: Money }).optional(),
  }),
  includedServices: z.array(z.enum(["maintenance", "spare_parts", "software_updates", "integration", "training", "remote_support", "onsite_support", "insurance"])),
  exclusions: z.array(z.string()),
  region: z.array(z.string().length(2)),
  validUntil: IsoDate.optional(),
  isDemoData: z.boolean(),
});

// ---- API ----

/** POST /api/v1/solutions/search */
export const SolutionSearchRequest = z.object({
  schemaVersion: SchemaVersion,
  applications: z.array(Application).min(1),
  /** Hard constraints. A solution that violates one is excluded; one with unknown data is returned and flagged. */
  constraints: z.object({
    minPayloadKg: z.number().positive().optional(),
    minReachMm: z.number().positive().optional(),
    minThroughputPerHour: z.number().positive().optional(),
    maxFootprintM2: z.number().positive().optional(),
    collaborativeRequired: z.boolean().optional(),
    ambientTempC: z.object({ min: z.number(), max: z.number() }).optional(),
  }),
  acquisitionModels: z.array(AcquisitionModel).optional(),
  region: z.string().length(2).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export const SolutionMatch = z.object({
  solution: RobotSolution,
  supplier: Supplier,
  offers: z.array(CommercialOffer),
  /** Constraints that could not be checked because the data is missing. */
  unverifiedConstraints: z.array(z.string()),
});

export const SolutionSearchResponse = z.object({
  schemaVersion: SchemaVersion,
  matches: z.array(SolutionMatch),
  totalMatches: z.number().int().min(0),
});

/** GET /api/v1/solutions */
export const SolutionListResponse = z.object({
  schemaVersion: SchemaVersion,
  solutions: z.array(RobotSolution),
});

export type Application = z.infer<typeof Application>;
export type AcquisitionModel = z.infer<typeof AcquisitionModel>;
export type Supplier = z.infer<typeof Supplier>;
export type RobotSolution = z.infer<typeof RobotSolution>;
export type Charge = z.infer<typeof Charge>;
export type CommercialOffer = z.infer<typeof CommercialOffer>;
export type SolutionSearchRequest = z.infer<typeof SolutionSearchRequest>;
export type SolutionMatch = z.infer<typeof SolutionMatch>;
export type SolutionSearchResponse = z.infer<typeof SolutionSearchResponse>;
export type SolutionListResponse = z.infer<typeof SolutionListResponse>;
