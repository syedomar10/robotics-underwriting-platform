import { SCHEMA_VERSION, type Candidate, type DataGap, type ProcessBaseline, type UnderwritingRequest } from "@robo/contracts";
import type { Assessment } from "./intake";
import type { Opportunity } from "./opportunities";

export function toBaseline({ processId, process: p }: Opportunity, currency: string): ProcessBaseline {
  const exact = (v: number, unit: string) => ({ low: v, mode: v, high: v, unit, source: "customer_provided" as const, confidence: "medium" as const });
  return {
    processId,
    name: p.name,
    application: p.application,
    unitName: p.unitName,
    monthlyDemandUnits: { ...p.monthlyDemand, unit: `${p.unitName}/month`, source: "customer_provided", confidence: "medium" },
    demandSecuredMonths: p.demandSecuredMonths,
    shiftsPerDay: p.shiftsPerDay,
    hoursPerShift: p.hoursPerShift,
    operatingDaysPerYear: p.operatingDaysPerYear,
    operatorsPerShift: exact(p.operatorsPerShift, "FTE"),
    loadedLabourCostPerHour: exact(p.loadedLabourCostPerHour, `${currency}/h`),
  };
}

export function buildUnderwritingRequest(assessment: Assessment, opportunities: Opportunity[], candidates: Candidate[], dataGaps: DataGap[], ids: { requestId: string; projectId: string }): UnderwritingRequest {
  const used = new Set(candidates.map((c) => c.processId));
  return {
    schemaVersion: SCHEMA_VERSION,
    ...ids,
    createdAt: new Date().toISOString(),
    journey: assessment.preselected ? "marketplace_direct" : "guided_assessment",
    company: assessment.company,
    financialProfile: assessment.financialProfile,
    processes: opportunities.filter((o) => used.has(o.processId)).map((o) => toBaseline(o, assessment.financialProfile.currency)),
    candidates,
    dataGaps,
    options: { monteCarloRuns: 10000, includeSwitchingStrategies: true, includeReverseDcf: true },
  };
}
