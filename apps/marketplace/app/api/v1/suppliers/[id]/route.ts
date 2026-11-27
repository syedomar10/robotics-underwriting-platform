import { catalogue } from "../../../../../src/catalogue";
import { apiError } from "../../../../../src/http";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supplier = catalogue.suppliers.find((s) => s.id === id);
  return supplier ? Response.json(supplier) : apiError(404, "not_found", "Unknown supplier");
}
