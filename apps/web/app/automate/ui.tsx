export const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <section className={`rounded-2xl border border-slate-200 bg-white p-5 ${className}`}>{children}</section>;

export const Eyebrow = ({ children }: { children: React.ReactNode }) => <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500">{children}</h3>;

export function Button({ variant = "primary", className = "", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) {
  const style = variant === "primary" ? "bg-ink text-white hover:bg-slate-700 px-5 py-2.5" : "border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-sm";
  return <button type="button" {...props} className={`rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${style} ${className}`} />;
}

const TONES = { good: "bg-emerald-100 text-emerald-900", warn: "bg-amber-100 text-amber-900", bad: "bg-rose-100 text-rose-900", mute: "bg-slate-100 text-slate-600" };
export const Badge = ({ tone = "mute", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) => <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;

export const pretty = (value: unknown) => (typeof value === "boolean" ? (value ? "Yes" : "No") : typeof value === "number" ? value.toLocaleString("en-GB") : String(value).replace(/_/g, " "));

export const List = ({ items, empty }: { items: string[]; empty?: string }) =>
  items.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{items.map((i, n) => <li key={n}>{i}</li>)}</ul> : empty ? <p className="mt-2 text-sm text-slate-500">{empty}</p> : null;

export async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.error ? [json.error.message, ...(json.error.details ?? [])].join(" · ") : `Request failed (${response.status})`);
  return json as T;
}
