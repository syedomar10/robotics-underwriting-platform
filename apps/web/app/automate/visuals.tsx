"use client";

import type { SolutionMatch } from "@robo/contracts";
import { useState } from "react";
import type { Decision, Gate, GateStatus } from "../../src/domain/gates";
import { rate, type Scenario } from "../../src/domain/demand";
import type { Intervention } from "../../src/domain/interventions";
import { MODEL_NAME } from "../../src/domain/labels";
import type { StageKind } from "../../src/domain/plan";
import { Badge, pretty } from "./ui";

const ICONS: Record<StageKind | "check" | "warn" | "cross" | "unknown", string> = {
  fix: "M14 6a4 4 0 0 0-5 5l-6 6 3 3 6-6a4 4 0 0 0 5-5l-3 3-3-1-1-3z",
  measure: "M3 17 17 3l4 4L7 21zM8 12l2 2M11 9l2 2M14 6l2 2",
  decide: "M12 3v18M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z",
  quote: "M5 3h10l4 4v14H5zM15 3v4h4M8 12h8M8 16h8",
  validate: "M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm4.5 10.5L21 21M7.5 10l2 2 3-4",
  integrate: "M4 4h7v7H4zM13 13h7v7h-7zM11 7.5h5.5V13",
  pilot: "M9 3h6M10 3v6L4 20h16L14 9V3M7 15h10",
  accept: "M12 3 4 6v6c0 5 3.5 7.5 8 9 4.5-1.5 8-4 8-9V6zM8.5 12l2.5 2.5 4.5-5",
  operate: "M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5",
  check: "M4 12.5 9.5 18 20 6.5",
  warn: "M12 6v8M12 18v.5",
  cross: "M6 6l12 12M18 6 6 18",
  unknown: "M9 9a3 3 0 1 1 4 2.8c-.8.3-1 .9-1 1.7V15M12 18.5v.2",
};

export const Icon = ({ name, className = "size-5" }: { name: keyof typeof ICONS; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICONS[name]} /></svg>
);

const LADDER: { id: Decision; label: string; meaning: string }[] = [
  { id: "reject", label: "Reject", meaning: "Do not automate" },
  { id: "redesign", label: "Redesign", meaning: "Fix the process" },
  { id: "defer", label: "Defer", meaning: "Evidence missing" },
  { id: "pilot", label: "Pilot", meaning: "Test, then commit" },
  { id: "proceed", label: "Proceed", meaning: "Commit" },
];

export function DecisionLadder({ decision }: { decision: Decision }) {
  return (
    <ol className="grid grid-cols-5 gap-1" aria-label={`Decision: ${decision}`}>
      {LADDER.map((d) => (
        <li key={d.id} aria-current={d.id === decision ? "true" : undefined} className={`rounded-lg px-1 py-2 text-center ${d.id === decision ? "bg-signal text-ink shadow-lg" : "bg-white/10 text-white/50"}`}>
          <span className="block text-xs font-bold sm:text-sm">{d.label}</span>
          <span className="hidden text-[11px] sm:block">{d.meaning}</span>
        </li>
      ))}
    </ol>
  );
}

const GATE: Record<GateStatus, { icon: "check" | "warn" | "cross" | "unknown"; ring: string; text: string }> = {
  pass: { icon: "check", ring: "bg-emerald-600 text-white", text: "Pass" },
  conditional: { icon: "warn", ring: "bg-amber-400 text-ink", text: "Conditional" },
  fail: { icon: "cross", ring: "bg-rose-600 text-white", text: "Fail" },
  unknown: { icon: "unknown", ring: "bg-slate-300 text-ink", text: "Unknown" },
};

export function GateStrip({ gates }: { gates: Gate[] }) {
  return (
    <ol className="grid gap-3 md:grid-cols-5">
      {gates.map((g) => (
        <li key={g.id} className="relative rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-3 md:flex-col md:items-start">
            <span className={`grid size-10 shrink-0 place-items-center rounded-full ${GATE[g.status].ring}`}><Icon name={GATE[g.status].icon} /></span>
            <div>
              <h3 className="text-sm font-bold leading-tight">{g.title}</h3>
              <p className="text-xs font-semibold text-slate-500">{GATE[g.status].text}{g.placeholder ? " · placeholder" : ""}</p>
            </div>
          </div>
          <details className="mt-2 text-xs text-slate-600">
            <summary className="cursor-pointer font-medium">Why</summary>
            <ul className="mt-1 space-y-1">{g.findings.map((f) => <li key={f}>{f}</li>)}</ul>
          </details>
        </li>
      ))}
    </ol>
  );
}

function fit(i: Intervention): { text: string; tone: "good" | "warn" | "bad" | "mute" } {
  // Longer days leave the hourly bar where it is, so the badge must say what the hours buy.
  if (i.type === "extra_hours") {
    if (i.meetsDemand === "all") return { text: "! Extra hours could cover every scenario", tone: "warn" };
    if (i.meetsDemand === "until_month") return { text: `! Extra hours suffice only before month ${i.exceededFromMonth}`, tone: "warn" };
    if (i.meetsDemand === "today" || i.meetsDemand === "typical_unverified") return { text: "! Extra hours could cover the demand given", tone: "warn" };
    return { text: "✕ Even a 24 h day falls short", tone: "bad" };
  }
  switch (i.meetsDemand) {
    case "all": return { text: "✓ Covers typical, peak and projected", tone: "good" };
    case "until_month": return { text: `! Covers today, short from month ${i.exceededFromMonth}`, tone: "warn" };
    case "today": return { text: "! Covers today's peak; growth not given", tone: "warn" };
    case "typical_unverified": return { text: "! Typical only; peak not given", tone: "warn" };
    case "typical_only": return { text: "✕ Misses peak demand", tone: "bad" };
    case "no": return { text: "✕ Falls short", tone: "bad" };
    default: return { text: "? Effect unknown", tone: "mute" };
  }
}

const MARKER: Record<Scenario["id"], string> = {
  typical: "border-solid border-rose-600",
  peak: "border-dashed border-rose-600",
  future: "border-solid border-violet-700",
  future_peak: "border-dashed border-violet-700",
};

/** Line output per option against the pace each demand scenario requires. One measure, one axis. */
export function InterventionChart({ interventions, scenarios, unit, recommended }: { interventions: Intervention[]; scenarios: Scenario[]; unit: string; recommended?: string }) {
  const shown = interventions.filter((i) => i.evidence !== "ruled_out");
  const ruledOut = interventions.filter((i) => i.evidence === "ruled_out");
  const max = Math.max(0, ...scenarios.map((s) => s.requiredPerHour), ...shown.map((i) => i.lineCapacity ?? 0)) * 1.08 || 1;
  const at = (v: number) => `${Math.min(100, (100 * v) / max)}%`;
  return (
    <div>
      {scenarios.length > 0 && (
        <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {scenarios.map((s) => <span key={s.id}><span className={`mr-1 inline-block h-3 w-0 border-l-2 align-middle ${MARKER[s.id]}`} />{s.label}: {rate(s.requiredPerHour)} {unit}/h</span>)}
          <span>Bars show good output of the whole line per scheduled hour</span>
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        {shown.map((i) => {
          const pick = i.id === recommended;
          const badge = fit(i);
          return (
            <li key={i.id} className={`grid gap-2 py-3 lg:grid-cols-[18rem_1fr] ${pick ? "-mx-3 rounded-xl bg-signal/25 px-3" : ""}`}>
              <div>
                <p className="text-sm font-semibold">{i.title}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {pick && <Badge tone="good">★ Recommended</Badge>}
                  <Badge tone={badge.tone}>{badge.text}</Badge>
                  {i.evidence === "ceiling" && <Badge>Best case</Badge>}
                  {i.underwrite && <Badge>→ Finance engine</Badge>}
                </div>
              </div>
              <div>
                <div className="relative h-6" title={i.lineCapacity !== undefined ? `${i.title}: ${rate(i.lineCapacity)} ${unit}/h` : `${i.title}: not yet quantifiable`}>
                  {i.lineCapacity !== undefined ? (
                    <div className={`absolute inset-y-1 left-0 rounded-r ${pick ? "bg-ink" : "bg-slate-400"} ${i.evidence === "ceiling" ? "opacity-60" : ""}`} style={{ width: at(i.lineCapacity) }} />
                  ) : (
                    <div className="absolute inset-y-1 left-0 w-full rounded border border-dashed border-slate-300" />
                  )}
                  {i.lineCapacity !== undefined && scenarios.map((s) => <span key={s.id} className={`absolute inset-y-0 border-l-2 ${MARKER[s.id]}`} style={{ left: at(s.requiredPerHour) }} />)}
                </div>
                <p className="text-xs text-slate-600">{i.lineCapacity !== undefined && <b className="text-ink">{rate(i.lineCapacity)} {unit}/h. </b>}{i.detail}</p>
                {i.needs.length > 0 && <p className="text-xs text-amber-800">Needs: {i.needs.join("; ")}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {ruledOut.length > 0 && (
        <details className="mt-2 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium">Ruled out ({ruledOut.length})</summary>
          <ul className="mt-1 list-disc pl-5">{ruledOut.map((i) => <li key={i.id}><b>{i.title}:</b> {i.detail}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

/** Schematic drawing, not a product photo. */
function Glyph({ cell }: { cell: boolean }) {
  return (
    <svg viewBox="0 0 120 70" className="h-20 w-full text-slate-500" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {cell && <rect x="10" y="6" width="100" height="60" rx="6" strokeDasharray="5 5" strokeWidth="2" />}
      <path d="M42 60h34M59 60V43L80 24l20 8v10M94 42h12" />
      <circle cx="59" cy="43" r="4" fill="var(--color-signal)" />
      <circle cx="80" cy="24" r="4" fill="var(--color-signal)" />
    </svg>
  );
}

interface CardProps { match: SolutionMatch; role?: "selected" | "alternative" | "later"; notes?: string[]; /** Chosen by the customer in the marketplace. */ selectedOfferId?: string; /** Ranked first by the finance engine. */ preferredOfferId?: string }

/** The marketplace publishes one picture per solution under this path. */
export const productImage = (solutionId: string) => `/marketplace/images/products/${encodeURIComponent(solutionId)}.webp`;

/** The schematic stays until a picture has actually loaded. Credits live on the listing. */
function Picture({ id, name, cell }: { id: string; name: string; cell: boolean }) {
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  // A cached or already failed image may settle before React attaches the handlers.
  const settle = (img: HTMLImageElement | null) => {
    if (img?.complete && state === "loading") setState(img.naturalWidth ? "ready" : "missing");
  };
  const ready = state === "ready";
  return (
    <figure>
      <div className="relative flex h-44 items-center">
        {!ready && <Glyph cell={cell} />}
        {state !== "missing" && <img ref={settle} src={productImage(id)} alt={name} loading="lazy" onLoad={() => setState("ready")} onError={() => setState("missing")} className={`absolute inset-0 size-full object-contain pt-2 ${ready ? "" : "opacity-0"}`} />}
      </div>
      {ready && <figcaption className="pb-1 text-center text-[10px] text-slate-500">Marketplace picture, may be an illustration · credits on the listing</figcaption>}
    </figure>
  );
}

export function ProductCard({ match, role, notes = [], selectedOfferId, preferredOfferId }: CardProps) {
  const own = (id?: string) => (offers.some((o) => o.id === id) ? id : undefined);
  const { solution: s, supplier, offers } = match;
  const c = s.capabilities;
  const rate = c.throughputPerHour ? Math.max(...Object.values(c.throughputPerHour).filter((v): v is number => v !== undefined)) : undefined;
  const specs: [string, string | undefined][] = [
    ["Payload", c.payloadKg !== undefined ? `${c.payloadKg} kg` : undefined],
    ["Reach", c.reachMm !== undefined ? `${c.reachMm} mm` : undefined],
    ["Throughput", rate !== undefined ? `${rate}/h` : undefined],
    ["Footprint", c.footprintM2 !== undefined ? `${c.footprintM2} m²` : undefined],
    ["Lead time", s.deploymentLeadTimeWeeks ? `${s.deploymentLeadTimeWeeks.min}–${s.deploymentLeadTimeWeeks.max} wk` : undefined],
  ];
  const href = `/marketplace/solutions/${encodeURIComponent(s.id)}`;
  return (
    <article className={`flex flex-col overflow-hidden rounded-2xl border-2 bg-white ${role === "selected" ? "border-ink shadow-lg" : "border-slate-200"}`}>
      <div className={`relative px-4 pt-3 ${role === "selected" ? "bg-signal/30" : "bg-slate-100"}`}>
        {role && <span className="absolute left-3 top-3 z-10"><Badge tone={role === "selected" ? "good" : "mute"}>{{ selected: "★ Selected", alternative: "Alternative", later: "Not recommended yet" }[role]}</Badge></span>}
        <Picture id={s.id} name={s.name} cell={s.isCompleteCell} />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="font-bold leading-tight">{s.name}</h3>
          <p className="text-sm text-slate-500">{supplier.name} · {supplier.country}</p>
          <div className="mt-1 flex flex-wrap gap-1"><Badge tone={s.isCompleteCell ? "good" : "warn"}>{s.isCompleteCell ? "Complete cell" : "Needs integration"}</Badge><Badge>{s.isDemoData ? "Illustrative data" : "Public specs, unverified"}</Badge></div>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-xs">
          {specs.map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className={v ? "font-semibold" : "text-slate-400"}>{v ?? "not published"}</dd></div>)}
        </dl>
        <ul className="space-y-1 text-sm">
          {offers.map((o) => (
            <li key={o.id}>
              <details>
                <summary className="cursor-pointer"><b>{MODEL_NAME[o.acquisitionModel]}</b> <span className="text-slate-500">· {pretty(o.priceStatus)}</span>{o.id === preferredOfferId && <> <Badge tone="good">finance engine&rsquo;s choice</Badge></>}{o.id === selectedOfferId && <> <Badge>your selection</Badge></>}</summary>
                <ul className="ml-4 mt-1 text-xs text-slate-600">
                  {o.charges.map((x) => <li key={x.label}>{x.label}: {x.amount.amount.toLocaleString("en-GB")} {x.amount.currency} ({pretty(x.timing)})</li>)}
                  {!o.charges.length && <li>Price on request</li>}
                </ul>
              </details>
            </li>
          ))}
        </ul>
        {notes.length > 0 && <details className="text-xs text-slate-600"><summary className="cursor-pointer font-medium">Check before relying on it</summary><ul className="mt-1 list-disc pl-4">{notes.map((n) => <li key={n}>{n}</li>)}</ul></details>}
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <a href={href} target="_blank" rel="noreferrer" className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-white">View in marketplace ↗</a>
          <a href={`/marketplace/rfq?solutionId=${encodeURIComponent(s.id)}${own(selectedOfferId ?? preferredOfferId) ? `&offerId=${encodeURIComponent(own(selectedOfferId ?? preferredOfferId)!)}` : ""}`} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium">Quote form (simulated) ↗</a>
        </div>
      </div>
    </article>
  );
}
