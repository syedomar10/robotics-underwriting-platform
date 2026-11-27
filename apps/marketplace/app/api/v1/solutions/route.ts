import { SCHEMA_VERSION, type SolutionListResponse } from "@robo/contracts";
import { catalogue } from "../../../../src/catalogue";

export function GET() {
  return Response.json({ schemaVersion: SCHEMA_VERSION, solutions: catalogue.solutions } satisfies SolutionListResponse);
}
