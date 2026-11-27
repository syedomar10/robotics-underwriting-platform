import { fetchPool } from "../../../src/domain/matching";
import { apiError } from "../../../src/http";

export const dynamic = "force-dynamic";

/** The marketplace's listings, passed through for instant what-if checks in the browser. */
export async function GET() {
  try {
    return Response.json({ matches: await fetchPool() });
  } catch (error) {
    console.error(error);
    return apiError(502, "upstream_unavailable", "The marketplace is unavailable");
  }
}
