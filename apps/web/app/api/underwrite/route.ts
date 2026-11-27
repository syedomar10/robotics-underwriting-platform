/** Scenario re-underwriting: forwards one contract-valid request to the finance engine. */
import { UnderwritingRequest } from "@robo/contracts";
import { z } from "zod";
import { UpstreamError } from "../../../src/clients/config";
import { underwrite } from "../../../src/clients/finance";
import type { FinanceRequest } from "../../../src/finance/types";
import { apiError, readJson } from "../../../src/http";

const Body = z.object({ request: z.looseObject({}) });

export async function POST(request: Request) {
  const body = await readJson(request, Body, 400_000);
  if (body instanceof Response) return body;
  const valid = UnderwritingRequest.safeParse(body.request);
  if (!valid.success) return apiError(400, "invalid_request", "The scenario is not a valid underwriting request", valid.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`));
  if (valid.data.candidates.length > 2) return apiError(400, "invalid_request", "Scenarios are limited to two solutions at a time");
  try {
    return Response.json(await underwrite(body.request as unknown as FinanceRequest, request.signal));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return apiError(502, "upstream_unavailable", error instanceof UpstreamError ? error.message : "The finance engine returned an invalid answer");
  }
}
