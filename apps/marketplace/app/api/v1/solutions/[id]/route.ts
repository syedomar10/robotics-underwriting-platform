import { getSolutionDetail } from "../../../../../src/catalogue";
import { apiError } from "../../../../../src/http";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const detail = getSolutionDetail((await params).id);
  return detail ? Response.json(detail) : apiError(404, "not_found", "Unknown solution");
}
