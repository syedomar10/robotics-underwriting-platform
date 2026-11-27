import { SolutionSearchRequest } from "@robo/contracts";
import { search } from "../../../../../src/catalogue";
import { apiError } from "../../../../../src/http";

export async function POST(request: Request) {
  const parsed = SolutionSearchRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(400, "invalid_request", "Invalid search request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  return Response.json(search(parsed.data));
}
