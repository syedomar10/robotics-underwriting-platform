import { HandoffParams } from "@robo/contracts";
import { z } from "zod";
import { Profile } from "../../../src/discovery/profile";
import { runRecommendation } from "../../../src/domain/pipeline";
import { apiError, readJson } from "../../../src/http";

const Body = z.object({ profile: Profile, focusStepId: z.string().optional(), preselected: HandoffParams.optional() });

export async function POST(request: Request) {
  const body = await readJson(request, Body);
  if (body instanceof Response) return body;
  try {
    return Response.json(await runRecommendation(body.profile, body));
  } catch (error) {
    console.error(error);
    return apiError(500, "internal", "The assessment failed");
  }
}
