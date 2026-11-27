/** Small presentational components shared by the marketplace pages. */
import Link from "next/link";
import type { CommercialOffer, RobotSolution } from "@robo/contracts";
import { MODEL_LABEL, PRICE_STATUS_LABEL, label } from "./format";
import { getSource } from "./catalogue";

export function Badge({ tone = "slate", children }: { tone?: "slate" | "amber" | "green" | "blue"; children: React.ReactNode }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700 border-slate-200",
    amber: "bg-amber-50 text-amber-800 border-amber-200",
    green: "bg-emerald-50 text-emerald-800 border-emerald-200",
    blue: "bg-sky-50 text-sky-800 border-sky-200",
  };
  return <span className={`inline-block rounded border px-1.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function ConfigBadge({ solution }: { solution: RobotSolution }) {
  return solution.isCompleteCell ? <Badge tone="green">Complete cell</Badge> : <Badge tone="amber">Component: needs integration</Badge>;
}

export function DataStatusBadge({ solution }: { solution: RobotSolution }) {
  const s = getSource(solution.id);
  if (!s || s.status === "illustrative") return <Badge tone="amber">Illustrative demo data</Badge>;
  if (s.status === "pending_verification") return <Badge tone="blue">Public specs, verification pending</Badge>;
  return <Badge tone="green">Verified specs</Badge>;
}

export function OfferBadge({ offer }: { offer: CommercialOffer }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Badge>{MODEL_LABEL[offer.acquisitionModel]}</Badge>
      {offer.priceStatus === "on_request" ? <Badge>{PRICE_STATUS_LABEL.on_request}</Badge> : null}
    </span>
  );
}

/** Schematic icon, not a product image: avoids reusing manufacturer artwork. */
export function RobotGlyph({ kind }: { kind: RobotSolution["kind"] }) {
  return (
    <svg viewBox="0 0 120 80" className="h-24 w-full text-slate-400" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {kind === "robotic_cell" ? <rect x="8" y="10" width="104" height="62" rx="4" strokeDasharray="6 5" /> : null}
      <rect x="40" y="62" width="40" height="8" rx="2" />
      <path d="M60 62 V44 L82 26 L100 34" />
      <circle cx="60" cy="44" r="4" />
      <circle cx="82" cy="26" r="4" />
      <path d="M100 34 v10 M94 44 h12" />
    </svg>
  );
}

export function Spec({ name, value }: { name: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-100 py-1 text-sm">
      <dt className="text-slate-500">{name}</dt>
      <dd className={value === undefined || value === null ? "text-slate-400" : "font-medium"}>{value ?? "Not published"}</dd>
    </div>
  );
}

export const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-lg border border-slate-200 bg-white p-5">
    <h2 className="mb-3 text-base font-semibold">{title}</h2>
    {children}
  </section>
);

export const appLabel = (a: string) => label(a);

export function SpecSummary({ s }: { s: RobotSolution }) {
  const c = s.capabilities;
  const rows: [string, string | undefined][] = [
    ["Payload", c.payloadKg !== undefined ? `${c.payloadKg} kg` : undefined],
    ["Reach", c.reachMm !== undefined ? `${c.reachMm} mm` : undefined],
    ["Repeatability", c.repeatabilityMm !== undefined ? `±${c.repeatabilityMm} mm` : undefined],
  ];
  return (
    <dl className="grid grid-cols-3 gap-2 text-xs">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="text-slate-500">{k}</dt>
          <dd className={v ? "text-sm font-semibold" : "text-sm text-slate-400"}>{v ?? "n/p"}</dd>
        </div>
      ))}
    </dl>
  );
}

export const BackLink = () => <Link href="/" className="text-sm text-slate-500 hover:text-slate-900">← Catalogue</Link>;
