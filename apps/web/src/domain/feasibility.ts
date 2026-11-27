import type { SolutionMatch, TechnicalAssessment } from "@robo/contracts";
import { GRIPPER_PAYLOAD_FACTOR } from "./matching";
import type { Opportunity } from "./opportunities";

/** Rule-based first version. Deliberately conservative: missing data never counts as a pass. */
export function assessFeasibility({ process, requiredThroughputPerHour }: Opportunity, match: SolutionMatch): TechnicalAssessment {
  const { solution } = match;
  const caps = solution.capabilities;
  const conditions: string[] = [];
  const risks: TechnicalAssessment["risks"] = [];
  const failures: string[] = [];

  if (!solution.applications.includes(process.application)) failures.push(`Not designed for ${process.application}`);
  const capacity = caps.throughputPerHour?.[process.application];
  if (capacity !== undefined && capacity < requiredThroughputPerHour) failures.push(`Capacity ${capacity}/h is below the required ${Math.ceil(requiredThroughputPerHour)}/h`);
  const payload = process.itemWeightKg === undefined ? undefined : process.itemWeightKg * GRIPPER_PAYLOAD_FACTOR;
  if (payload !== undefined && caps.payloadKg !== undefined && caps.payloadKg < payload) failures.push(`Payload ${caps.payloadKg} kg is below ${payload} kg`);
  if (process.availableAreaM2 !== undefined && caps.footprintM2 !== undefined && caps.footprintM2 > process.availableAreaM2) failures.push("Does not fit the available area");

  const unknown = [...match.unverifiedConstraints];
  if (capacity === undefined) unknown.push("throughput capacity");
  if (process.itemWeightKg === undefined) unknown.push("item weight");
  if (unknown.length) conditions.push(`Verify: ${[...new Set(unknown)].join(", ")}`);

  conditions.push(...solution.integrationRequirements.map((r) => `Confirm on site: ${r}`));
  if (!solution.isCompleteCell) risks.push({ category: "integration", description: "Component only: tooling, safety and controls need an integrator", severity: "high" });
  if (solution.maturity !== "proven") risks.push({ category: "supplier", description: `Solution maturity: ${solution.maturity}`, severity: "medium" });

  if (failures.length) {
    return { verdict: "infeasible", confidence: "medium", conditions: failures, risks };
  }
  return {
    verdict: unknown.length ? "uncertain" : conditions.length ? "feasible_with_conditions" : "feasible",
    confidence: unknown.length ? "low" : "medium",
    conditions,
    risks,
  };
}
