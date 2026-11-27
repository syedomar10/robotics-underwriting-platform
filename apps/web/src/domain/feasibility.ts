import type { SolutionMatch, TechnicalAssessment } from "@robo/contracts";
import { atLeast, meets, rate } from "./demand";
import type { Requirements } from "./matching";

/** Deterministic and conservative: missing data never counts as a pass. */
export function assessFeasibility(r: Requirements, match: SolutionMatch): TechnicalAssessment {
  const { solution } = match;
  const caps = solution.capabilities;
  const failures: string[] = [];
  const unknown = [...match.unverifiedConstraints.map((c) => c.replace(/^(min|max)/, "").toLowerCase())];
  const risks: TechnicalAssessment["risks"] = [];

  const application = r.application;
  if (application && !solution.applications.includes(application)) failures.push(`Not designed for ${application.replace(/_/g, " ")}`);

  const capacity = application ? caps.throughputPerHour?.[application] : undefined;
  if (r.throughputPerHour === undefined) unknown.push("required throughput");
  else if (capacity === undefined) unknown.push("solution throughput");
  else if (!meets(capacity, r.throughputPerHour)) failures.push(`Capacity ${rate(capacity)}/h is below the required ${atLeast(r.throughputPerHour)}/h`);

  if (r.needsPayload) {
    if (r.payloadKg === undefined) unknown.push("item weight");
    else if (caps.payloadKg === undefined) unknown.push("solution payload");
    else if (caps.payloadKg < r.payloadKg) failures.push(`Payload ${caps.payloadKg} kg is below the required ${r.payloadKg} kg`);
  }
  if (r.areaM2 !== undefined) {
    if (caps.footprintM2 === undefined) unknown.push("footprint");
    else if (caps.footprintM2 > r.areaM2) failures.push(`Footprint ${caps.footprintM2} m² exceeds the available ${r.areaM2} m²`);
  }

  if (!solution.isCompleteCell) risks.push({ category: "integration", description: "Component only: tooling, safety and controls need an integrator", severity: "high" });
  if (solution.maturity !== "proven") risks.push({ category: "supplier", description: `Solution maturity is “${solution.maturity.replace(/_/g, " ")}”`, severity: "medium" });
  if (caps.collaborative === false) risks.push({ category: "safety", description: "Needs a fenced area and a machinery safety assessment", severity: "medium" });

  if (failures.length) return { verdict: "infeasible", confidence: "medium", conditions: failures, risks };
  const conditions = solution.integrationRequirements.map((x) => `Confirm on site: ${x}`);
  if (unknown.length) conditions.unshift(`Verify: ${[...new Set(unknown)].join(", ")}`);
  return {
    verdict: unknown.length ? "uncertain" : conditions.length ? "feasible_with_conditions" : "feasible",
    confidence: unknown.length ? "low" : "medium",
    conditions,
    risks,
  };
}
