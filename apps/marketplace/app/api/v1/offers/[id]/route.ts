import { catalogue } from "../../../../../src/catalogue";
import { apiError } from "../../../../../src/http";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const offer = catalogue.offers.find((o) => o.id === id);
  return offer ? Response.json(offer) : apiError(404, "not_found", "Unknown offer");
}
