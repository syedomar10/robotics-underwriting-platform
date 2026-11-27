import { z } from "zod";
import { getAdapter } from "../../../src/ai/adapter";
import { Profile } from "../../../src/discovery/profile";
import { discoveryTurn } from "../../../src/discovery/turn";
import { fetchPool } from "../../../src/domain/matching";
import { readJson } from "../../../src/http";

const Body = z.object({
  profile: Profile,
  message: z.string().trim().min(1).max(4000),
  asked: z.object({ key: z.string(), stepId: z.string().optional(), question: z.string().max(500), why: z.string().max(500) }).optional(),
});

export async function POST(request: Request) {
  const body = await readJson(request, Body);
  if (body instanceof Response) return body;
  // Without the marketplace the questions fall back to a fixed order.
  const pool = await fetchPool().catch(() => undefined);
  return Response.json(await discoveryTurn(body, getAdapter(), pool));
}
