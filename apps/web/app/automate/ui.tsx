import { BUTTON_CLASS, SIZE_CLASS, StatusBadge, cn, type Status } from "../../src/design";

/** Journey card: dense glass so chat, facts and tables stay readable. Same props as before. */
export const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <section className={cn("surface-glass-dense pad-comfortable", className)}>{children}</section>;

export const Eyebrow = ({ children }: { children: React.ReactNode }) => <h3 className="type-eyebrow">{children}</h3>;

/** Button keeps its default type="button" and every native attribute; only the look comes from the design system. */
export function Button({ variant = "primary", className = "", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) {
  const style = variant === "primary" ? cn(BUTTON_CLASS.primary, SIZE_CLASS.md) : cn(BUTTON_CLASS.secondary, SIZE_CLASS.sm);
  return <button type="button" {...props} className={cn(style, className)} />;
}

const TONES: Record<"good" | "warn" | "bad" | "mute", Status> = { good: "verified", warn: "warning", bad: "error", mute: "unavailable" };
export const Badge = ({ tone = "mute", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) => <StatusBadge status={TONES[tone]}>{children}</StatusBadge>;

export const pretty = (value: unknown) => (typeof value === "boolean" ? (value ? "Yes" : "No") : typeof value === "number" ? value.toLocaleString("en-GB") : String(value).replace(/_/g, " "));

export const List = ({ items, empty }: { items: string[]; empty?: string }) =>
  items.length ? <ul className="prose-list mt-2 text-sm">{items.map((i, n) => <li key={n}>{i}</li>)}</ul> : empty ? <p className="mt-2 text-sm text-fg-muted">{empty}</p> : null;

export async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.error ? [json.error.message, ...(json.error.details ?? [])].join(" · ") : `Request failed (${response.status})`);
  return json as T;
}
