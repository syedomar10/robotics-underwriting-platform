/** Marketplace-local, SIMULATED supplier inquiry. Not part of the shared contract. */
import { createRfq, RfqInput } from "../../../../src/rfq";
import { apiError } from "../../../../src/http";

export async function POST(request: Request) {
  const parsed = RfqInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError(400, "invalid_request", "Invalid inquiry", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  const rfq = createRfq(parsed.data);
  if ("error" in rfq) return apiError(404, "not_found", rfq.error);
  return Response.json(rfq, { status: 201 });
}
