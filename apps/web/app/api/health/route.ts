import { SCHEMA_VERSION } from "@robo/contracts";
import { mode } from "../../../src/clients/config";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok", service: "web", version: "0.1.0", schemaVersion: SCHEMA_VERSION, modes: { marketplace: mode("MARKETPLACE_MODE"), finance: mode("FINANCE_MODE") } });
}
