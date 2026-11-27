/**
 * Mock implementations that honour the contract, so no team waits for another.
 * Demo data only. mockUnderwrite performs NO financial calculation: it copies placeholder templates.
 * The Python stub in services/finance-engine mirrors mockUnderwrite.
 */
import suppliersJson from "../fixtures/suppliers.json";
import solutionsJson from "../fixtures/solutions.json";
import offersJson from "../fixtures/offers.json";
import templates from "../fixtures/stub-evaluation-templates.json";
import { SCHEMA_VERSION } from "./common";
import { CommercialOffer, RobotSolution, SolutionSearchRequest, SolutionSearchResponse, Supplier } from "./marketplace";
import { UnderwritingRequest, UnderwritingResult, type Evaluation, type SwitchingStrategy } from "./underwriting";

export interface Catalogue {
  suppliers: Supplier[];
  solutions: RobotSolution[];
  offers: CommercialOffer[];
}

export const demoCatalogue: Catalogue = {
  suppliers: Supplier.array().parse(suppliersJson),
  solutions: RobotSolution.array().parse(solutionsJson),
  offers: CommercialOffer.array().parse(offersJson),
};

export function searchCatalogue(request: SolutionSearchRequest, catalogue: Catalogue = demoCatalogue): SolutionSearchResponse {
  const c = request.constraints;
  const matches: SolutionSearchResponse["matches"] = [];

  for (const solution of catalogue.solutions) {
    const applications = request.applications.filter((a) => solution.applications.includes(a));
    if (applications.length === 0) continue;

    const caps = solution.capabilities;
    const unverified: string[] = [];
    let violated = false;
    const check = <T>(name: string, required: T | undefined, actual: T | undefined, ok: (r: T, a: T) => boolean) => {
      if (required === undefined) return;
      if (actual === undefined) unverified.push(name);
      else if (!ok(required, actual)) violated = true;
    };
    const atLeast = (r: number, a: number) => a >= r;
    check("minPayloadKg", c.minPayloadKg, caps.payloadKg, atLeast);
    check("minReachMm", c.minReachMm, caps.reachMm, atLeast);
    const throughput = applications.map((a) => caps.throughputPerHour?.[a]).filter((v): v is number => v !== undefined);
    check("minThroughputPerHour", c.minThroughputPerHour, throughput.length ? Math.max(...throughput) : undefined, atLeast);
    check("maxFootprintM2", c.maxFootprintM2, caps.footprintM2, (r, a) => a <= r);
    if (c.collaborativeRequired) check("collaborativeRequired", true, caps.collaborative, (_r, a) => a === true);
    check("ambientTempC", c.ambientTempC, caps.operatingTempC, (r, a) => a.min <= r.min && a.max >= r.max);
    if (violated) continue;

    const supplier = catalogue.suppliers.find((s) => s.id === solution.supplierId);
    if (!supplier) continue;
    if (request.region && !supplier.serviceRegions.includes(request.region)) continue;

    const offers = catalogue.offers.filter(
      (o) =>
        o.solutionId === solution.id &&
        (!request.acquisitionModels || request.acquisitionModels.includes(o.acquisitionModel)) &&
        (!request.region || o.region.includes(request.region)),
    );
    matches.push({ solution, supplier, offers, unverifiedConstraints: unverified });
  }

  return { schemaVersion: SCHEMA_VERSION, matches: matches.slice(0, request.limit ?? 10), totalMatches: matches.length };
}

export function mockUnderwrite(request: UnderwritingRequest): UnderwritingResult {
  const evaluations: Evaluation[] = request.candidates.flatMap((candidate) =>
    candidate.offers.map((offer): Evaluation => {
      const base = {
        evaluationId: `eval-${candidate.candidateId}-${offer.id}`,
        candidateId: candidate.candidateId,
        offerId: offer.id,
        acquisitionModel: offer.acquisitionModel,
      };
      if (offer.priceStatus === "on_request" || offer.charges.length === 0) {
        return { ...base, status: "insufficient_data", verdict: "insufficient_data", riskGates: [], monthlyCumulativeCashFlow: [], reverseDcf: [], sensitivities: [], explanation: "STUB: offer has no prices." };
      }
      const template = templates[offer.acquisitionModel] as unknown as Omit<Evaluation, keyof typeof base | "status" | "explanation">;
      return { ...base, ...structuredClone(template), status: "evaluated", explanation: "STUB: placeholder numbers, not derived from your data." };
    }),
  );

  const evaluated = evaluations.filter((e) => e.status === "evaluated");

  const strategies: SwitchingStrategy[] = !request.options.includeSwitchingStrategies
    ? []
    : request.candidates.flatMap((candidate) => {
        const flexible = candidate.offers.find((o) => (o.acquisitionModel === "raas" || o.acquisitionModel === "rental") && o.charges.length > 0);
        const owned = candidate.offers.find((o) => o.acquisitionModel === "purchase" && o.charges.length > 0);
        if (!flexible || !owned) return [];
        return [
          {
            strategyId: `strat-${candidate.candidateId}`,
            candidateId: candidate.candidateId,
            name: "Pilot flexibly, then buy",
            stages: [
              {
                order: 1, label: "Pilot", offerId: flexible.id, acquisitionModel: flexible.acquisitionModel, startMonth: 0, durationMonths: 12, capitalCommitted: 31000,
                advanceConditions: [{ metric: "utilisation", operator: ">=" as const, value: 0.6, unit: "fraction", description: "STUB threshold" }],
                exitConditions: [{ metric: "utilisation", operator: "<" as const, value: 0.4, unit: "fraction", description: "STUB threshold" }],
                reunderwriteAtMonth: 9,
              },
              { order: 2, label: "Scale", offerId: owned.id, acquisitionModel: owned.acquisitionModel, startMonth: 12, durationMonths: null, capitalCommitted: 103000, advanceConditions: [], exitConditions: [], reunderwriteAtMonth: null },
            ],
            explanation: "STUB: illustrative strategy, not optimised.",
          },
        ];
      });

  const ranked = [...evaluated].sort((a, b) => (a.risk?.probabilityOfRegret ?? 1) - (b.risk?.probabilityOfRegret ?? 1));

  return {
    schemaVersion: SCHEMA_VERSION,
    resultId: `res-${request.requestId}`,
    requestId: request.requestId,
    projectId: request.projectId,
    createdAt: new Date().toISOString(),
    status: evaluated.length === 0 ? "insufficient_data" : evaluated.length < evaluations.length ? "partial" : "completed",
    engine: { name: "stub", version: "0.0.0", mode: "stub", monteCarloRuns: 0, seed: null },
    currency: request.financialProfile.currency,
    horizonMonths: request.financialProfile.investmentHorizonMonths,
    annualDiscountRateUsed: request.financialProfile.annualDiscountRate ?? 0.1,
    evaluations,
    strategies,
    ranking: ranked.map((e, i) => ({ rank: i + 1, refType: "evaluation" as const, refId: e.evaluationId, rationale: "STUB ordering" })),
    overallVerdict: evaluated.length === 0 ? "insufficient_data" : strategies.length ? "pilot" : "defer",
    assumptionsApplied: [],
    dataRequests: evaluated.length === 0 ? [{ field: "candidates.offers.charges", reason: "No priced offer available", impact: "blocking" }] : [],
    warnings: ["STUB ENGINE: all financial figures are placeholders."],
  };
}
