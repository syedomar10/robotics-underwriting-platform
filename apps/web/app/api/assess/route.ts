import { UpstreamError } from "../../../src/clients/config";
import { Assessment } from "../../../src/domain/intake";
import { runAssessment } from "../../../src/domain/pipeline";

export async function POST(request: Request) {
  const parsed = Assessment.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: { code: "invalid_request", message: "Please check your inputs", details: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) } }, { status: 400 });
  }
  try {
    return Response.json(await runAssessment(parsed.data));
  } catch (error) {
    console.error(error);
    const upstream = error instanceof UpstreamError;
    return Response.json({ error: { code: upstream ? "upstream_unavailable" : "internal", message: upstream ? error.message : "Assessment failed" } }, { status: upstream ? 502 : 500 });
  }
}
