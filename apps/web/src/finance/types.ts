/**
 * Team 3's engine reads a few optional inputs and returns a `decisionSupport` block that are not
 * yet in the v1.0 contract (services/finance-engine/app/model/inputs.py). They are typed here
 * until a shared/ v1.1 change adopts them.
 */
import type { UnderwritingRequest, UnderwritingResult } from "@robo/contracts";
import { z } from "zod";

export type FinanceRequest = Omit<UnderwritingRequest, "financialProfile" | "processes"> & {
  financialProfile: UnderwritingRequest["financialProfile"] & { maxDownsideLoss?: number; maxCommitmentMonths?: number };
  processes: (UnderwritingRequest["processes"][number] & { orderRenewalProbability?: number })[];
};

/** Operating facts behind a candidate's estimates, needed to re-derive them in a scenario. */
export interface OperatingContext {
  /** Operator hours a robot is estimated to save, before asking how much is real cash. */
  grossHoursSaved: { low: number; mode: number; high: number };
  /** Share of saved hours that removes cash cost. 1 when the customer has not said. */
  cashShare: number;
  manualCapacityPerHour?: number;
  robotCapacityPerHour?: number;
}

const text = z.string();
const maybe = z.number().nullable();
const OptionRef = z.object({ ref: text, name: text });
const Verified = z.object({ expectedNpv: z.number(), probabilityNegativeNpv: z.number(), expectedShortfall95: z.number(), peakCashExposure: z.number() });

export const ProcessSupport = z.object({
  processId: text,
  decision: z.object({ economicallyPreferred: text.nullable(), economicallyPreferredName: text, approved: text.nullable(), approvedName: text, objective: text, explanation: text, runnerUp: text.optional(), valueGapToRunnerUp: z.number().optional() }),
  scenarios: z.array(OptionRef.extend({ npvBase: z.number(), npvDownside: z.number(), npvEarlyOrderLoss: z.number() })),
  thresholds: z.object({
    secureMonths: z.number().optional(), renewalProbabilityUsed: z.number().optional(), renewalProbabilityIsDefault: z.boolean().optional(),
    perOption: z.array(OptionRef.extend({ minRenewalProbabilityToBeatManual: maybe })).optional(),
    crossovers: z.array(z.object({ renewalProbability: z.number(), meaning: text })).optional(),
  }),
  decisionSensitivity: z.array(z.object({ driver: text, key: text, flipsDecision: z.boolean(), changesGateOutcome: z.boolean(), maxNpvSwing: z.number() })),
  reliability: z.array(z.object({ savingsRealised: z.number(), approved: text.nullable(), approvedName: text })),
  valueOfFlexibility: z.object({ strategy: text, strategyName: text, strategyPermissible: z.boolean(), expectedNpvStrategy: z.number(), bestStaticExpectedNpv: z.number(), bestPermissibleStaticExpectedNpv: z.number(), valueVsBestStatic: z.number(), valueVsBestPermissibleStatic: z.number(), meaning: text }).nullable(),
  counteroffers: z.array(z.object({
    ref: text, offerId: text,
    blockers: z.array(z.object({ gateId: text, name: text, observed: maybe, threshold: maybe, unit: text, explanation: text })),
    frontier: z.array(z.object({ firmTermMonths: z.number(), maxMonthlyFee: maybe })),
    packages: z.array(z.object({ name: text, rationale: text, changes: z.array(z.object({ term: text, from: text, to: text })), mods: z.record(text, z.number().nullable()), verified: Verified })),
    note: text,
    /** Each term's limit with everything else held fixed. */
    currentOfferTable: z.array(z.object({ term: text, offered: maybe, limit: maybe, unit: text, direction: text, consequence: text })),
  })),
  supplierBriefs: z.array(z.object({ offerId: text, subject: text, shareable: z.array(text), optionalDisclosures: z.array(z.object({ label: text })), note: text })),
  unitEconomics: z.array(OptionRef.extend({
    unitName: text, basis: text, currency: text,
    manual: z.object({ labourCostPerShift: z.number(), costPerPaidLabourHour: z.number(), costPerProductiveLineHour: maybe, costPerGoodUnit: maybe, monthlyLabourCost: z.number() }),
    automated: z.object({ remainingPaidLabourHoursPerMonth: z.number(), operatingCostPerMonth: z.number(), operatingCostPerGoodUnit: maybe, allInCostPerMonth: z.number(), allInCostPerGoodUnit: maybe }),
  })),
});
export const DecisionSupport = z.object({ processes: z.array(ProcessSupport) });

export type ProcessSupport = z.infer<typeof ProcessSupport>;
export type DecisionSupport = z.infer<typeof DecisionSupport>;

/** One engine response. Everything shown together must come from the same one. */
export interface Underwriting { result: UnderwritingResult; support?: DecisionSupport }
