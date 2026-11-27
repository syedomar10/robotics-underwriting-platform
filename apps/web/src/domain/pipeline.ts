import type { Candidate, DataGap, SolutionMatch, UnderwritingRequest, UnderwritingResult } from "@robo/contracts";
import { underwrite } from "../clients/finance";
import { getSolution, searchSolutions } from "../clients/marketplace";
import { estimateOperatingAssumptions } from "./assumptions";
import { assessFeasibility } from "./feasibility";
import type { Assessment } from "./intake";
import { toSearchRequest } from "./matching";
import { rankOpportunities } from "./opportunities";
import { recommend, type Recommendation } from "./recommendation";
import { buildUnderwritingRequest } from "./underwriting-request";

export interface AssessmentOutcome {
  recommendation: Recommendation;
  request?: UnderwritingRequest;
  result?: UnderwritingResult;
}

export async function runAssessment(assessment: Assessment): Promise<AssessmentOutcome> {
  const opportunities = rankOpportunities(assessment.processes);
  const candidates: Candidate[] = [];
  const dataGaps: DataGap[] = [];
  const rejected: string[] = [];

  for (const opportunity of opportunities) {
    let matches: SolutionMatch[];
    const { preselected } = assessment;
    if (preselected) {
      const match = await getSolution(preselected.solutionId);
      matches = match && match.solution.applications.includes(opportunity.process.application) ? [match] : [];
      if (!matches.length) rejected.push(`Selected solution does not apply to "${opportunity.process.name}"`);
    } else {
      matches = (await searchSolutions(toSearchRequest(opportunity, assessment.company.country))).matches;
    }

    for (const match of matches) {
      const technicalAssessment = assessFeasibility(opportunity, match);
      if (technicalAssessment.verdict === "infeasible") {
        rejected.push(`${match.solution.name}: ${technicalAssessment.conditions.join("; ")}`);
        continue;
      }
      if (!match.offers.length) {
        dataGaps.push({ field: `solutions.${match.solution.id}.offers`, reason: `No offer available for ${match.solution.name}`, impact: "material" });
        continue;
      }
      const candidateId = `cand-${opportunity.processId}-${match.solution.id}`;
      const estimated = estimateOperatingAssumptions(opportunity, match.solution, candidateId);
      dataGaps.push(...estimated.dataGaps);
      candidates.push({ candidateId, processId: opportunity.processId, solution: match.solution, offers: match.offers, assumptions: estimated.assumptions, technicalAssessment });
    }
  }

  if (!candidates.length) return { recommendation: recommend([], undefined, dataGaps, rejected) };

  const request = buildUnderwritingRequest(assessment, opportunities, candidates, dataGaps, { requestId: `req-${crypto.randomUUID()}`, projectId: `prj-${crypto.randomUUID()}` });
  const result = await underwrite(request);
  return { recommendation: recommend(candidates, result, dataGaps, rejected), request, result };
}
