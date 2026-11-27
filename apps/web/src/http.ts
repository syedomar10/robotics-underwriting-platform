import type { ApiError } from "@robo/contracts";
import type { z } from "zod";

export function apiError(status: number, code: ApiError["error"]["code"], message: string, details?: string[]) {
  return Response.json({ error: { code, message, details } } satisfies ApiError, { status });
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>, maxLength = 100_000): Promise<T | Response> {
  const text = await request.text();
  if (text.length > maxLength) return apiError(400, "invalid_request", "Request is too large");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return apiError(400, "invalid_request", "Body is not valid JSON");
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? parsed.data : apiError(400, "invalid_request", "Please check your inputs", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
}
