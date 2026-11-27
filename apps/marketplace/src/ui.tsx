/** Presentational components shared by the marketplace pages. */
import Link from "next/link";
import type { ProductView } from "./catalogue";
import { dcsOf } from "./lib/filters";
import { formatValue } from "./lib/specs";
import { ACQ_LABEL, type Tone } from "./model/labels";
import { applicationLabel, categoryLabel, getParameter, listingClassLabel } from "./model/registry";
import { offerLine } from "./format";
import { buildAssessUrl, type CommercialOffer } from "@robo/contracts";
import { robotImage } from "./lib/assets";
import { OFFER_BASIS, offerBasis } from "./model/commercial";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";

const TONES: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 border-slate-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  green: "bg-emerald-50 text-emerald-800 border-emerald-200",
  blue: "bg-sky-50 text-sky-800 border-sky-200",
};

export function Badge({ tone = "slate", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded border px-1.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

export function ClassBadge({ v }: { v: Pick<ProductView, "listingClass"> }) {
  const tone: Tone = v.listingClass === "complete_solution" ? "green" : v.listingClass === "configurable_solution" ? "blue" : "amber";
  return <Badge tone={tone}>{listingClassLabel(v.listingClass)}</Badge>;
}

export function DataBadge({ v }: { v: Pick<ProductView, "demo" | "specs"> }) {
  if (v.demo) return <Badge tone="amber">Illustrative demo data</Badge>;
  const all = Object.values(v.specs);
  const checked = all.filter((s) => s.status === "manufacturer_declared" || s.status === "independently_verified").length;
  if (checked === 0) return <Badge tone="blue">Public specs, pending verification</Badge>;
  return checked === all.length ? <Badge tone="green">Checked against datasheet</Badge> : <Badge tone="blue">{checked} of {all.length} specs checked</Badge>;
}

/** Schematic icon, not a product image: avoids reusing manufacturer artwork. */
export function RobotGlyph({ category, className = "h-24 w-full" }: { category: string; className?: string }) {
  const common = { className: `${className} text-slate-400`, fill: "none", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (category === "amr" || category === "agv") {
    return (
      <svg viewBox="0 0 120 80" {...common}>
        <rect x="18" y="34" width="84" height="26" rx="5" />
        <circle cx="38" cy="66" r="6" />
        <circle cx="82" cy="66" r="6" />
        <path d="M34 34 v-10 h52 v10" />
      </svg>
    );
  }
  const cell = category === "complete_cell" || category === "palletising_system";
  return (
    <svg viewBox="0 0 120 80" {...common}>
      {cell ? <rect x="8" y="10" width="104" height="62" rx="4" strokeDasharray="6 5" /> : null}
      <rect x="40" y="62" width="40" height="8" rx="2" />
      <path d="M60 62 V44 L82 26 L100 34" />
      <circle cx="60" cy="44" r="4" />
      <circle cx="82" cy="26" r="4" />
      <path d="M100 34 v10 M94 44 h12" />
    </svg>
  );
}

/** How trustworthy the prices are, independent of whether the product is real. */
export function CommercialStatus({ offers }: { offers: CommercialOffer[] }) {
  const bases = [...new Set(offers.map(offerBasis))];
  const shown = bases.filter((b) => b !== "request_quotation" || bases.length === 1);
  return (
    <>
      {shown.map((b) => <Badge key={b} tone={OFFER_BASIS[b].tone}>{OFFER_BASIS[b].label}</Badge>)}
    </>
  );
}

export function LifecycleBadge({ v }: { v: Pick<ProductView, "lifecycle"> }) {
  return v.lifecycle === "discontinued" ? <Badge tone="amber">Discontinued</Badge> : null;
}

/**
 * Product picture with its licence. Only freely licensed images are stored. Family images are labelled as
 * representative and never presented as the exact model. Products without an image show a schematic.
 */
export function ProductMedia({ v, large = false }: { v: Pick<ProductView, "image" | "category" | "name">; large?: boolean }) {
  const img = v.image;
  if (!img) {
    return (
      <figure className="m-0">
        <RobotGlyph category={v.category} className={large ? "h-44 w-full" : "h-28 w-full"} />
        <figcaption className="text-center text-[10px] text-slate-400">Schematic. No licensed photo available.</figcaption>
      </figure>
    );
  }
  return (
    <figure className="m-0">
      <div className={`flex items-center justify-center overflow-hidden rounded bg-white ${large ? "h-64" : "h-40"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={robotImage(img.file)} alt={img.scope === "model" ? img.alt : `${img.alt} (representative image)`} loading="lazy" className="max-h-full max-w-full object-contain" />
      </div>
      <figcaption className="mt-1 text-[10px] leading-tight text-slate-400">
        {img.scope === "family" ? <span className="text-amber-700">Representative image. </span> : null}
        {large && img.caption ? <>{img.caption} </> : null}
        {img.rights === "demo_use_only" ? (
          <a href={img.sourceUrl} target="_blank" rel="noreferrer" className="underline">© {img.credit}, official product image</a>
        ) : (
          <a href={img.sourceUrl} target="_blank" rel="noreferrer" className="underline">{img.credit}, {img.license}</a>
        )}
        {img.rights === "demo_use_only" ? <span className="text-amber-700"> · Demo use only</span> : null}
      </figcaption>
    </figure>
  );
}

/** Extra exact-model and application photographs below the hero image. */
export function ImageGallery({ images }: { images: NonNullable<ProductView["gallery"]> }) {
  if (!images.length) return null;
  return (
    <ul className="mt-3 grid grid-cols-3 gap-2">
      {images.map((g) => (
        <li key={g.id}>
          <a href={robotImage(g.file)} target="_blank" rel="noreferrer" title={g.caption ?? g.alt}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={robotImage(g.file)} alt={g.alt} loading="lazy" className="h-16 w-full rounded border border-slate-200 object-cover" />
          </a>
          <p className="mt-0.5 text-[10px] leading-tight text-slate-400">{g.caption ?? ""}</p>
        </li>
      ))}
    </ul>
  );
}

export const Section = ({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) => (
  <section id={id} className="scroll-mt-16 rounded-lg border border-slate-200 bg-white p-5">
    <h2 className="mb-3 text-base font-semibold">{title}</h2>
    {children}
  </section>
);

export const BackLink = ({ href = "/explore", label = "← Catalogue" }: { href?: string; label?: string }) => (
  <Link href={href} className="text-sm text-slate-500 hover:text-slate-900">{label}</Link>
);

function SpecMini({ v, keys }: { v: ProductView; keys: string[] }) {
  return (
    <dl className="grid grid-cols-3 gap-2 text-xs">
      {keys.map((k) => {
        const def = getParameter(k);
        const e = v.specs[k];
        if (!def) return null;
        return (
          <div key={k}>
            <dt className="truncate text-slate-500">{def.label.en}</dt>
            <dd className={e ? "text-sm font-semibold" : "text-sm text-slate-400"}>{e ? formatValue(def, e.value) : "n/p"}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Spec keys shown on a card depend on the product category, so AMRs do not show wrist torque or reach. */
const CARD_SPECS: Record<string, string[]> = {
  industrial_robot: ["payloadKg", "reachMm", "repeatabilityMm"],
  cobot: ["payloadKg", "reachMm", "repeatabilityMm"],
  mobile_manipulator: ["payloadKg", "reachMm", "repeatabilityMm"],
  complete_cell: ["payloadKg", "reachMm", "footprintM2"],
  palletising_system: ["payloadKg", "reachMm", "footprintM2"],
  amr: ["payloadKg", "speedMs", "ipRating"],
  agv: ["payloadKg", "speedMs", "ipRating"],
};

export function ProductCard({ v, unknown = [], selectable = false }: { v: ProductView; unknown?: string[]; selectable?: boolean }) {
  const throughput = Object.entries(v.throughput);
  return (
    <li className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-1 flex items-start justify-between gap-2">
        {selectable ? (
          <label className="flex items-center gap-1.5 text-xs text-slate-500">
            <input type="checkbox" name="ids" value={v.id} /> Compare
          </label>
        ) : <span />}
        <ClassBadge v={v} />
      </div>
      <ProductMedia v={v} />
      <p className="mt-1 text-xs uppercase tracking-wide text-slate-500">{v.supplier.name}</p>
      <Link href={`/solutions/${v.id}`} className="font-semibold leading-snug hover:underline">{v.name}</Link>
      <p className="mt-0.5 text-xs text-slate-500">{categoryLabel(v.category)}{v.applications[0] ? <> · Primary application: <b className="font-medium text-slate-700">{applicationLabel(v.applications[0])}</b></> : null}</p>
      <p className="mt-1 line-clamp-2 text-sm text-slate-600">{v.summary}</p>
      <div className="mt-3"><SpecMini v={v} keys={CARD_SPECS[v.category] ?? ["payloadKg", "reachMm"]} /></div>
      {throughput.length ? <p className="mt-2 text-xs text-slate-600">Throughput: {throughput.map(([a, n]) => `${n}/h ${applicationLabel(a).toLowerCase()}`).join(", ")}</p> : null}
      <p className="mt-2 text-xs text-slate-500">{v.applications.slice(0, 4).map(applicationLabel).join(" · ")}{v.applications.length > 4 ? " …" : ""}</p>
      {unknown.length ? <p className="mt-2 text-xs text-amber-700">Cannot be checked (unpublished): {unknown.join(", ")}</p> : null}
      <p className="mt-3 text-xs font-medium text-slate-500">Acquisition options</p>
      <ul className="space-y-0.5 text-xs text-slate-700">{v.offers.map((o) => <li key={o.id}>{offerLine(o)}</li>)}</ul>
      <div className="mt-2 flex flex-wrap gap-1"><CommercialStatus offers={v.offers} /></div>
      {v.offers.some((o) => o.charges.length > 0) ? <p className="mt-1 text-xs text-slate-500">Prices excl. VAT. Upfront is not total cost.</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <LifecycleBadge v={v} />
        <DataBadge v={v} />
        <Badge tone={dcsOf(v) >= 70 ? "green" : "slate"}>Documentation {dcsOf(v)}%</Badge>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <Link href={`/solutions/${v.id}`} className="rounded border border-slate-300 px-3 py-2 text-center font-medium hover:bg-slate-50">View details</Link>
        <a href={buildAssessUrl(webUrl, { solutionId: v.id })} className="rounded bg-slate-900 px-3 py-2 text-center font-medium text-white hover:bg-slate-700">Evaluate investment</a>
      </div>
    </li>
  );
}

export { ACQ_LABEL };
