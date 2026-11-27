import { SCHEMA_VERSION, type SolutionSearchRequest } from "@robo/contracts";
import type { Opportunity } from "./opportunities";

/** Allowance for gripper weight on top of the item. Engineering default to be refined. */
export const GRIPPER_PAYLOAD_FACTOR = 1.5;

export function toSearchRequest({ process, requiredThroughputPerHour }: Opportunity, country: string): SolutionSearchRequest {
  return {
    schemaVersion: SCHEMA_VERSION,
    applications: [process.application],
    constraints: {
      minPayloadKg: process.itemWeightKg === undefined ? undefined : process.itemWeightKg * GRIPPER_PAYLOAD_FACTOR,
      minThroughputPerHour: requiredThroughputPerHour,
      maxFootprintM2: process.availableAreaM2,
    },
    region: country,
    limit: 5,
  };
}
