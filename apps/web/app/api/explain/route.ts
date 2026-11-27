import { HandoffParams } from "@robo/contracts";
import { z } from "zod";
import { getAdapter } from "../../../src/ai/adapter";
import { explain } from "../../../src/ai/explain";
import { Profile } from "../../../src/discovery/profile";
import { runRecommendation } from "../../../src/domain/pipeline";
import { apiError, readJson } from "../../../src/http";

const Body = z.object({ profile: Profile, focusStepId: z.string().optional(), preselected: HandoffParams.optional() });

export async function POST(request: Request) {
  const body = await readJson(request, Body);
  if (body instanceof Response) return body;
  const adapter = getAdapter();
  if (!adapter) return apiError(502, "upstream_unavailable", "No AI model is connected");
  try {
    // Recomputed on the server, so the commentary cannot be steered by a tampered client payload.
    return Response.json(await explain(await runRecommendation(body.profile, body), adapter));
  } catch (error) {
    console.error(error);
    return apiError(502, "upstream_unavailable", "AI commentary is unavailable right now");
  }
}
