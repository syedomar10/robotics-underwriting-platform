/**
 * Team 2 -> Team 3 (UnderwritingRequest) and Team 3 -> Team 2 (UnderwritingResult).
 * Conventions are documented in docs/INTERFACES.md and are part of the contract.
 */
import { z } from "zod";
import { Confidence, CurrencyCode, DataGap, Estimate, Fraction, Id, IsoDateTime, SchemaVersion } from "./common";
import { AcquisitionModel, Application, CommercialOffer, RobotSolution } from "./marketplace";

// ───────────────────────── Request ─────────────────────────

export const FinancialProfile = z.object({
  currency: CurrencyCode,
  /** Cash that may be deployed into this programme. */
  availableCapital: z.number().min(0).optional(),
  /** Liquidity floor that must never be breached. */
  minCashReserve: z.number().min(0).optional(),
  currentCash: z.number().min(0).optional(),
  maxUpfrontSpend: z.number().min(0).optional(),
  monthlyOperatingBudget: z.number().min(0).optional(),
  /** Annual fraction. Omit if unknown: the finance engine picks and reports its own. */
  annualDiscountRate: Fraction.optional(),
  taxRate: Fraction.optional(),
  investmentHorizonMonths: z.number().int().min(1).max(240),
  maxPaybackMonths: z.number().int().positive().optional(),
  riskTolerance: z.enum(["low", "medium", "high"]),
});

export const ProcessBaseline = z.object({
  processId: Id,
  name: z.string(),
  application: Application,
  /** Demand per month in `unitName`. */
  monthlyDemandUnits: Estimate,
  unitName: z.string(),
  /** Expected yearly change of demand, fraction (-0.1 = shrinking 10 %). */
  annualDemandGrowth: Estimate.optional(),
  /** Months for which demand is contractually secured. */
  demandSecuredMonths: z.number().int().min(0).optional(),
  shiftsPerDay: z.number().min(0).max(4),
  hoursPerShift: z.number().positive().max(12),
  operatingDaysPerYear: z.number().int().min(1).max(366),
  operatorsPerShift: Estimate,
  /** Fully loaded cost per operator hour in the request currency. */
  loadedLabourCostPerHour: Estimate,
  annualLabourCostGrowth: Estimate.optional(),
  currentThroughputPerHour: Estimate.optional(),
  scrapRate: Estimate.optional(),
  /** Gross margin per unit; needed to value throughput gains. */
  contributionMarginPerUnit: Estimate.optional(),
  /** Other yearly cost of running the process today (overtime premium, agency fees, injuries ...). */
  otherAnnualCost: Estimate.optional(),
});

/** Operational effect of deploying one solution on one process. Estimated by Team 2. */
export const OperatingAssumptions = z.object({
  labourHoursSavedPerMonth: Estimate,
  /** Share of available time the robot is productively used. */
  utilisation: Estimate,
  rampUpMonths: Estimate,
  monthsToGoLive: Estimate,
  technicalAvailability: Estimate.optional(),
  achievableThroughputPerHour: Estimate.optional(),
  scrapRateAfter: Estimate.optional(),
  /** Customer-side one-time cost NOT contained in the offer charges. */
  customerOneTimeCost: Estimate.optional(),
  /** Customer-side recurring cost NOT contained in the offer charges. */
  customerMonthlyCost: Estimate.optional(),
  /** Probability the deployment fails acceptance and is abandoned. */
  deploymentFailureProbability: Estimate.optional(),
});

export const TechnicalAssessment = z.object({
  verdict: z.enum(["feasible", "feasible_with_conditions", "uncertain", "infeasible"]),
  confidence: Confidence,
  conditions: z.array(z.string()),
  risks: z.array(z.object({ category: z.enum(["technical", "operational", "integration", "implementation", "safety", "supplier"]), description: z.string(), severity: z.enum(["low", "medium", "high"]) })),
});

export const Candidate = z.object({
  candidateId: Id,
  processId: Id,
  /** Snapshots, so a result can always be reproduced from the request alone. */
  solution: RobotSolution,
  offers: z.array(CommercialOffer).min(1),
  assumptions: OperatingAssumptions,
  technicalAssessment: TechnicalAssessment,
});

export const UnderwritingRequest = z.object({
  schemaVersion: SchemaVersion,
  requestId: Id,
  projectId: Id,
  createdAt: IsoDateTime,
  journey: z.enum(["marketplace_direct", "guided_assessment"]),
  company: z.object({
    name: z.string(),
    industry: z.string(),
    country: z.string().length(2),
    employeeCount: z.number().int().positive().optional(),
  }),
  financialProfile: FinancialProfile,
  processes: z.array(ProcessBaseline).min(1),
  candidates: z.array(Candidate).min(1),
  dataGaps: z.array(DataGap),
  options: z.object({
    monteCarloRuns: z.number().int().min(100).max(100000).optional(),
    seed: z.number().int().optional(),
    includeSwitchingStrategies: z.boolean(),
    includeReverseDcf: z.boolean(),
  }),
});

// ───────────────────────── Result ─────────────────────────

export const Distribution = z.object({ p5: z.number(), p50: z.number(), p95: z.number(), mean: z.number() });

export const FinancialMetrics = z.object({
  /** Incremental to the status quo, discounted, request currency. */
  npv: Distribution,
  /** Fraction over the horizon: 0.4 = 40 %. */
  roi: Distribution,
  /** Total cost of ownership over the horizon, positive number. */
  tco: Distribution,
  /** null = does not pay back within the horizon at that percentile. */
  paybackMonths: z.object({ p5: z.number().nullable(), p50: z.number().nullable(), p95: z.number().nullable() }),
});

export const RiskMetrics = z.object({
  probabilityNegativeNpv: Fraction,
  /** Probability that another evaluated option, including doing nothing, would have been better. */
  probabilityOfRegret: Fraction,
  /** Mean loss in the worst 5 % of runs, positive number. */
  expectedShortfall95: z.number().min(0),
  /** Largest cumulative cash outflow, positive number (p95 case). */
  peakCashExposure: z.number().min(0),
  /** Money that cannot be recovered if the project stops at the first exit point. */
  committedCapital: z.number().min(0),
  breakEvenUtilisation: Fraction.nullable(),
});

export const RiskGate = z.object({
  gateId: Id,
  name: z.string(),
  status: z.enum(["pass", "warn", "fail", "not_evaluated"]),
  /** A failed hard gate blocks the option regardless of NPV. */
  hard: z.boolean(),
  observed: z.number().nullable(),
  threshold: z.number().nullable(),
  unit: z.string(),
  explanation: z.string(),
});

export const FinancialVerdict = z.enum(["proceed", "pilot", "defer", "reject", "insufficient_data"]);

export const Evaluation = z.object({
  evaluationId: Id,
  candidateId: Id,
  offerId: Id,
  acquisitionModel: AcquisitionModel,
  status: z.enum(["evaluated", "insufficient_data", "error"]),
  verdict: FinancialVerdict,
  /** Absent unless status = "evaluated". */
  metrics: FinancialMetrics.optional(),
  risk: RiskMetrics.optional(),
  riskGates: z.array(RiskGate),
  /** Cumulative undiscounted incremental cash flow; negative = net outflow. */
  monthlyCumulativeCashFlow: z.array(z.object({ month: z.number().int().min(0), p5: z.number(), p50: z.number(), p95: z.number() })),
  /** Reverse DCF: what each driver must at least (or at most) be for NPV = 0. */
  reverseDcf: z.array(z.object({ driver: z.string(), direction: z.enum(["at_least", "at_most"]), requiredValue: z.number().nullable(), assumedValue: z.number(), unit: z.string() })),
  sensitivities: z.array(z.object({ driver: z.string(), npvAtLow: z.number(), npvAtHigh: z.number() })),
  explanation: z.string(),
});

export const SwitchCondition = z.object({
  metric: z.string(),
  operator: z.enum([">=", "<=", ">", "<"]),
  value: z.number(),
  unit: z.string(),
  description: z.string(),
});

export const SwitchingStrategy = z.object({
  strategyId: Id,
  candidateId: Id,
  name: z.string(),
  stages: z
    .array(
      z.object({
        order: z.number().int().min(1),
        label: z.string(),
        offerId: Id,
        acquisitionModel: AcquisitionModel,
        startMonth: z.number().int().min(0),
        durationMonths: z.number().int().positive().nullable(),
        capitalCommitted: z.number().min(0),
        /** All must hold to move to the next stage. */
        advanceConditions: z.array(SwitchCondition),
        /** Any one triggers exit. */
        exitConditions: z.array(SwitchCondition),
        reunderwriteAtMonth: z.number().int().min(0).nullable(),
      }),
    )
    .min(1),
  metrics: FinancialMetrics.optional(),
  risk: RiskMetrics.optional(),
  explanation: z.string(),
});

export const UnderwritingResult = z.object({
  schemaVersion: SchemaVersion,
  resultId: Id,
  requestId: Id,
  projectId: Id,
  createdAt: IsoDateTime,
  status: z.enum(["completed", "partial", "insufficient_data", "failed"]),
  engine: z.object({
    name: z.string(),
    version: z.string(),
    /** "stub" = placeholder numbers, must be shown as such and never presented as analysis. */
    mode: z.enum(["stub", "live"]),
    monteCarloRuns: z.number().int().min(0),
    seed: z.number().int().nullable(),
  }),
  currency: CurrencyCode,
  horizonMonths: z.number().int().positive(),
  annualDiscountRateUsed: Fraction,
  evaluations: z.array(Evaluation),
  strategies: z.array(SwitchingStrategy),
  /** Best first. Reference an evaluationId or a strategyId. */
  ranking: z.array(z.object({ rank: z.number().int().min(1), refType: z.enum(["evaluation", "strategy", "do_nothing"]), refId: Id.nullable(), rationale: z.string() })),
  overallVerdict: FinancialVerdict,
  assumptionsApplied: z.array(z.object({ name: z.string(), value: z.string(), reason: z.string() })),
  dataRequests: z.array(DataGap),
  warnings: z.array(z.string()),
});

export type FinancialProfile = z.infer<typeof FinancialProfile>;
export type ProcessBaseline = z.infer<typeof ProcessBaseline>;
export type OperatingAssumptions = z.infer<typeof OperatingAssumptions>;
export type TechnicalAssessment = z.infer<typeof TechnicalAssessment>;
export type Candidate = z.infer<typeof Candidate>;
export type UnderwritingRequest = z.infer<typeof UnderwritingRequest>;
export type Evaluation = z.infer<typeof Evaluation>;
export type SwitchingStrategy = z.infer<typeof SwitchingStrategy>;
export type UnderwritingResult = z.infer<typeof UnderwritingResult>;
export type FinancialVerdict = z.infer<typeof FinancialVerdict>;
