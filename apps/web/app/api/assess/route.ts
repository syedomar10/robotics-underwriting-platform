import { Assessment, toProfile } from "../../../src/domain/legacy";
import { runRecommendation } from "../../../src/domain/pipeline";
import { apiError, readJson } from "../../../src/http";

export async function POST(request: Request) {
  const body = await readJson(request, Assessment);
  if (body instanceof Response) return body;
  try {
    const outcome = await runRecommendation(toProfile(body));
    return Response.json({ ...outcome, result: outcome.finance.status === "completed" ? outcome.finance.result : undefined });
  } catch (error) {
    console.error(error);
    return apiError(500, "internal", "Assessment failed");
  }
}
