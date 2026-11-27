import { SCHEMA_VERSION } from "@robo/contracts";
import { getAdapter } from "../../../src/ai/adapter";
import { mode } from "../../../src/clients/config";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok", service: "web", version: "0.2.0", schemaVersion: SCHEMA_VERSION, modes: { marketplace: mode("MARKETPLACE_MODE"), finance: mode("FINANCE_MODE") }, ai: getAdapter()?.model ?? null });
}
