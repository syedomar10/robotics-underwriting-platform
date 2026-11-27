/** Writes language-neutral JSON Schema (draft 2020-12) for non-TypeScript services. */
import { writeFileSync } from "node:fs";
import { z } from "zod";
import * as c from "../src/index";

const targets = {
  Supplier: c.Supplier,
  RobotSolution: c.RobotSolution,
  CommercialOffer: c.CommercialOffer,
  SolutionSearchRequest: c.SolutionSearchRequest,
  SolutionSearchResponse: c.SolutionSearchResponse,
  SolutionListResponse: c.SolutionListResponse,
  UnderwritingRequest: c.UnderwritingRequest,
  UnderwritingResult: c.UnderwritingResult,
  ApiError: c.ApiError,
  HealthResponse: c.HealthResponse,
};

for (const [name, schema] of Object.entries(targets)) {
  // io:"input" keeps objects open, so additive minor versions do not break older consumers.
  const json = z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" });
  writeFileSync(new URL(`../schema/${name}.schema.json`, import.meta.url), JSON.stringify({ title: name, ...json }, null, 2) + "\n");
}
console.log(`Generated ${Object.keys(targets).length} schemas`);
