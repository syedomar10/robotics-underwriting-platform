import { SCHEMA_VERSION, type HealthResponse } from "@robo/contracts";

export function GET() {
  return Response.json({ status: "ok", service: "marketplace", version: "0.1.0", schemaVersion: SCHEMA_VERSION } satisfies HealthResponse);
}
