import type { ApiError } from "@robo/contracts";

export function apiError(status: number, code: ApiError["error"]["code"], message: string, details?: string[]) {
  return Response.json({ error: { code, message, details } } satisfies ApiError, { status });
}
