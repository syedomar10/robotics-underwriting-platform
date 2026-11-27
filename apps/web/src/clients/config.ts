export type Mode = "mock" | "http";

export function mode(name: "MARKETPLACE_MODE" | "FINANCE_MODE"): Mode {
  // Both teams have delivered: live services unless a mock is asked for.
  const value = process.env[name] ?? "http";
  if (value !== "mock" && value !== "http") throw new Error(`${name} must be "mock" or "http", got "${value}"`);
  return value;
}

export class UpstreamError extends Error {}

/** No silent fallback to mocks: a failing live service must be visible. */
export async function postJson(service: string, url: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000), cache: "no-store" });
  } catch (cause) {
    throw new UpstreamError(`${service} is unreachable`, { cause });
  }
  if (!response.ok) throw new UpstreamError(`${service} returned HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
  return response.json();
}

export async function getJson(service: string, url: string): Promise<{ status: number; body: unknown }> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!response.ok && response.status !== 404) throw new UpstreamError(`${service} returned HTTP ${response.status}`);
    return { status: response.status, body: await response.json() };
  } catch (cause) {
    if (cause instanceof UpstreamError) throw cause;
    throw new UpstreamError(`${service} is unreachable`, { cause });
  }
}
