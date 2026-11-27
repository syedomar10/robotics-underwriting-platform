/** Full product view, used by the product page and by the quick-view window. Sections are anchored, not tabbed, so they work in both. */
import Link from "next/link";
import { buildAssessUrl } from "@robo/contracts";
import { getSupplier, getView, relatedViews, views } from "./catalogue";
import { MODEL_LABEL, label, money } from "./format";
import { listedCost } from "./lib/cost";
import { buildPassport, standardsProfile } from "./lib/passport";
import type { SearchParams } from "./lib/filters";
import { GROUP_LABEL, specGroups } from "./lib/specs";
import { DOC_STATUS, SPEC_STATUS, SUPPLIER_TYPE_LABEL } from "./model/labels";
import { applicationLabel, categoryLabel, getApplication, listingClassLabel, regulation, standardsNote } from "./model/registry";
import { OfferCard, OfferComparison } from "./offers";
import { deliveryPartnersFor, directoryNote } from "./model/directory";
import { Badge, ClassBadge, DataBadge, ImageGallery, LifecycleBadge, ProductCard, ProductMedia, Section } from "./ui";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";

const NAV = [
  ["overview", "Overview"],
  ["specs", "Specifications"],
  ["applications", "Applications"],
  ["composition", "Composition"],
  ["commercial", "Offers and cost"],
  ["standards", "Standards and documentation"],
  ["safety", "Safety and security"],
  ["supplier", "Supplier"],
  ["partners", "Delivery partners"],
  ["related", "Related"],
] as const;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const pos = (v: string | string[] | undefined) => {
  const n = Number(first(v));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function ProductDetail({ id, searchParams = {} }: { id: string; searchParams?: SearchParams }) {
  const v = getView(id);
  if (!v) return <p className="p-6 text-red-700">Unknown solution.</p>;
  const passport = buildPassport(v);
  const standards = standardsProfile(v);
  const years = Math.min(pos(searchParams.years) ?? 5, 10);
  const units = pos(searchParams.units);
  const priced = v.offers.filter((o) => o.charges.length > 0);
  const supplierListings = views.filter((x) => x.supplierId === v.supplierId && x.id !== v.id);
  const complete = v.listingClass === "complete_solution";
  const partners = deliveryPartnersFor(v.supplierId, v.applications);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-5">
        <nav className="sticky top-0 z-10 -mx-1 flex gap-3 overflow-x-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" aria-label="Sections">
          {NAV.map(([anchor, text]) => <a key={anchor} href={`#${anchor}`} className="whitespace-nowrap text-slate-600 hover:text-slate-900">{text}</a>)}
        </nav>

        <section id="overview" className="scroll-mt-16 flex gap-5 rounded-lg border border-slate-200 bg-white p-5">
          <div className="hidden w-64 shrink-0 sm:block"><ProductMedia v={v} large /><ImageGallery images={v.gallery} /></div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">{v.supplier.name}{v.supplier.isDemoData ? " · fictitious" : ""}</p>
            <h1 className="text-2xl font-semibold tracking-tight">{v.name}</h1>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <ClassBadge v={v} /> <LifecycleBadge v={v} /> <Badge>{categoryLabel(v.category)}</Badge> <Badge>{label(v.maturity)}</Badge> <DataBadge v={v} />
              <Badge tone={passport.score >= 70 ? "green" : "slate"}>Documentation {passport.score}%</Badge>
            </div>
            <p className="mt-3 text-sm text-slate-700">{v.summary}</p>
            {v.basedOn ? <p className="mt-2 text-sm text-slate-500">Built around <Link className="underline" href={`/solutions/${v.basedOn}`}>{getView(v.basedOn)?.name ?? v.basedOn}</Link>. The package itself is illustrative.</p> : null}
            <p className="mt-2 text-xs text-slate-400">Updated {v.updatedAt}</p>
          </div>
        </section>

        {v.lifecycle === "discontinued" ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <b>Discontinued.</b> The manufacturer no longer offers this model{v.successor && getView(v.successor) ? <>; it is succeeded by <Link className="underline" href={`/solutions/${v.successor}`}>{getView(v.successor)?.name}</Link></> : ""}. Check availability, spare parts and support before specifying it.
          </p>
        ) : null}

        {!complete ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <b>{listingClassLabel(v.listingClass)}.</b>{" "}
            {v.listingClass === "component"
              ? "This is a component, not a deployable automation solution. Tooling, safety equipment, integration, installation and training are separate costs and work. Do not compare its price with a complete cell."
              : "Scope depends on your machine, part and layout. The provider quotes after a requirements review, so prices cannot be compared with fixed packages."}
          </p>
        ) : null}

        <Section id="specs" title="Technical specifications">
          <div className="grid gap-5 md:grid-cols-2">
            {specGroups(v).map(({ group, rows }) => (
              <div key={group}>
                <h3 className="mb-1 text-sm font-semibold text-slate-700">{GROUP_LABEL[group] ?? group}</h3>
                <dl>
                  {rows.map(({ def, entry, text }) => (
                    <div key={def.key} className="flex items-start justify-between gap-3 border-b border-slate-100 py-1 text-sm">
                      <dt className="text-slate-500">{def.label.en}</dt>
                      <dd className="text-right">
                        {text ? <span className="font-medium">{text}</span> : <span className="text-slate-400">Not provided</span>}
                        {entry ? <span className="block text-[11px] text-slate-400">{SPEC_STATUS[entry.status].label}{entry.note ? ` · ${entry.note}` : ""}</span> : null}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">&quot;Not provided&quot; means unknown, never zero. Pose repeatability and accuracy are separate parameters. {v.listingClass === "component" ? "Robot-level figures do not describe cell performance such as throughput." : ""}</p>
        </Section>

        <Section id="applications" title="Application suitability">
          <ul className="space-y-2 text-sm">
            {v.applications.map((a) => (
              <li key={a}>
                <b>{applicationLabel(a)}</b>
                <span className="text-slate-600">: {getApplication(a)?.description.en ?? ""}</span>
                {v.throughput[a] ? <span className="text-slate-500"> Listed throughput {v.throughput[a]} / h{v.demo ? " (illustrative)" : ""}.</span> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Typical tasks per application category. Confirm with the supplier what this product supports for your process.</p>
        </Section>

        <Section id="composition" title="System composition and integration">
          <div className="grid gap-4 md:grid-cols-2 text-sm">
            <div>
              <h3 className="mb-1 font-semibold">Included</h3>
              <ul className="list-inside list-disc">{v.composition.included.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
            <div>
              <h3 className="mb-1 font-semibold">Not included</h3>
              {v.composition.excluded.length ? <ul className="list-inside list-disc">{v.composition.excluded.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-slate-500">No exclusions recorded.</p>}
            </div>
          </div>
          <h3 className="mb-1 mt-4 text-sm font-semibold">Installation and integration considerations</h3>
          <ul className="list-inside list-disc text-sm">{v.integrationRequirements.map((x) => <li key={x}>{x}</li>)}</ul>
          {v.leadTimeWeeks ? <p className="mt-2 text-sm text-slate-600">Lead time {v.leadTimeWeeks.min} to {v.leadTimeWeeks.max} weeks{v.demo ? " (illustrative)" : ""}.</p> : null}
        </Section>

        <Section id="commercial" title="Acquisition models, pricing and cost">
          <p className="mb-3 text-xs text-slate-500">Prices excl. VAT. Status shown on every offer: quoted, list, indicative or on request. {v.offers.some((o) => o.isDemoData) ? "Offers on this page are illustrative demonstration data, not supplier quotations." : ""}</p>
          <div className="space-y-4">
            <OfferComparison offers={v.offers} />
            {v.offers.map((o) => <OfferCard key={o.id} offer={o} solutionId={v.id} />)}
          </div>

          <div id="cost" className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <h3 className="font-semibold">Listed-charge cost over a horizon</h3>
            <p className="text-xs text-slate-600">Adds up the charges each offer lists. It is not total cost of ownership, not discounted, and does not include savings, energy, downtime or financing effects. Net present value, payback and risk are calculated by the finance engine in the assessment.</p>
            <form className="mt-3 flex flex-wrap items-end gap-3 text-sm">
              <label>Horizon (years)<input name="years" type="number" min="1" max="10" defaultValue={years} className="mt-0.5 block w-24 rounded border border-slate-300 px-2 py-1" /></label>
              <label>Units per month (for usage fees)<input name="units" type="number" min="0" defaultValue={units} className="mt-0.5 block w-40 rounded border border-slate-300 px-2 py-1" /></label>
              <button className="rounded bg-slate-900 px-3 py-1.5 text-white">Recalculate</button>
            </form>
            {priced.length === 0 ? <p className="mt-3 text-sm text-slate-600">No priced offer, so no cost can be shown. Request a quote.</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead><tr className="border-b border-slate-200 text-left text-slate-500"><th className="py-1 pr-2">Model</th><th className="px-2">One-time</th><th className="px-2">Recurring</th><th className="px-2">Usage</th><th className="px-2">Listed total</th><th className="px-2">Per month</th>{units ? <th className="px-2">Per unit</th> : null}</tr></thead>
                  <tbody>
                    {priced.map((o) => {
                      const c = listedCost(o, { years, unitsPerMonth: units });
                      return (
                        <tr key={o.id} className="border-b border-slate-100 align-top">
                          <td className="py-1 pr-2">{MODEL_LABEL[o.acquisitionModel]}</td>
                          <td className="px-2">{money(c.oneTime, o.currency)}</td>
                          <td className="px-2">{money(c.recurring, o.currency)}</td>
                          <td className="px-2">{c.usage === null ? "needs volume" : money(c.usage, o.currency)}</td>
                          <td className="px-2 font-medium">{money(c.total, o.currency)}</td>
                          <td className="px-2">{money(c.monthlyEquivalent, o.currency)}</td>
                          {units ? <td className="px-2">{c.costPerUnit !== undefined ? money(c.costPerUnit, o.currency) : "n/a"}</td> : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <ul className="mt-2 list-inside list-disc text-xs text-slate-500">
                  {[...new Set(priced.flatMap((o) => listedCost(o, { years, unitsPerMonth: units }).notes.map((n) => `${MODEL_LABEL[o.acquisitionModel]}: ${n}`)))].map((n) => <li key={n}>{n}</li>)}
                </ul>
              </div>
            )}
          </div>
        </Section>

        <Section id="standards" title="Standards, documentation and Automation Passport">
          <div className="grid gap-4 md:grid-cols-[180px_1fr]">
            <div className="rounded-lg border border-slate-200 p-4 text-center">
              <p className="text-xs uppercase text-slate-500">Documentation completeness</p>
              <p className="text-4xl font-semibold">{passport.score}%</p>
              <p className="mt-1 text-xs text-slate-500">{passport.verified} verified of {passport.applicable} applicable required fields. {passport.provided} provided.</p>
            </div>
            <div>
              <ul className="space-y-1 text-sm">
                {passport.fields.filter((f) => f.applicable).map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-0.5">
                    <span>{f.label}</span>
                    <Badge tone={f.verified ? "green" : f.provided ? "blue" : "slate"}>{f.provided || f.verified ? f.statusLabel : "Missing"}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-500">DCS = verified applicable required fields / applicable required fields. It measures documentation only and does not indicate legal conformity or safety. Non-applicable fields are excluded.</p>

          <h3 className="mb-1 mt-5 text-sm font-semibold">Documents</h3>
          <ul className="space-y-1 text-sm">
            {v.documents.map((d) => (
              <li key={d.kind} className="flex items-center justify-between gap-2"><span>{d.title}</span><Badge tone={DOC_STATUS[d.status].tone}>{DOC_STATUS[d.status].label}</Badge></li>
            ))}
          </ul>

          <h3 className="mb-1 mt-5 text-sm font-semibold">Standards that commonly apply to this product class</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-slate-200 text-left text-slate-500"><th className="py-1 pr-2">Standard</th><th className="px-2">Edition</th><th className="px-2">Declared for this product</th></tr></thead>
              <tbody>
                {standards.map(({ standard, declaration }) => (
                  <tr key={standard.id} className="border-b border-slate-100 align-top">
                    <td className="py-1 pr-2"><b>{standard.identifier}</b><br /><span className="text-xs text-slate-500">{standard.title}</span></td>
                    <td className="px-2 text-xs">{standard.edition}<br /><span className="text-slate-400">DIN EN adoption: {standard.dinEnAdoption.replaceAll("_", " ")}</span></td>
                    <td className="px-2"><Badge tone={DOC_STATUS[declaration].tone}>{DOC_STATUS[declaration].label}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">{standardsNote} Applicability is indicative for the product class and is decided by the integrator&apos;s risk assessment. {regulation.title}: {regulation.note}</p>
        </Section>

        <Section id="safety" title="Safety, cybersecurity and data">
          {v.safetyFeatures.length ? (
            <>
              <h3 className="mb-1 text-sm font-semibold">Safety features stated by the manufacturer</h3>
              <ul className="mb-3 list-inside list-disc text-sm">{v.safetyFeatures.map((n) => <li key={n}>{n}</li>)}</ul>
            </>
          ) : <p className="mb-2 text-sm text-slate-500">Safety features: not collected for this listing. Requires supplier validation.</p>}
          <ul className="list-inside list-disc text-sm">{(v.safetyNotes.length ? v.safetyNotes : ["No product-specific safety notes recorded."]).map((n) => <li key={n}>{n}</li>)}</ul>
          <p className="mt-3 text-sm text-slate-600">Cybersecurity and data information (remote access, update policy, cloud dependency, data ownership) is <b>not documented</b> for this listing. Ask the supplier, and consider IEC 62443 for connected systems.</p>
          <p className="mt-2 text-xs text-slate-500">This site is a documentation and decision-support tool. It does not certify machinery, replace a professional risk assessment or guarantee legal conformity.</p>
        </Section>

        <Section id="supplier" title="Supplier and service">
          <p className="text-sm"><b>{v.supplier.name}</b> <Badge>{SUPPLIER_TYPE_LABEL[v.supplierType] ?? v.supplierType}</Badge> {v.supplier.isDemoData ? <Badge tone="amber">Fictitious</Badge> : null}</p>
          <p className="mt-1 text-sm text-slate-600">Country: {v.supplier.country}. Listed service regions: {v.supplier.serviceRegions.join(", ")} (marketplace record, to be confirmed with the supplier).</p>
          {v.supplier.website ? <p className="text-sm"><a className="underline" href={v.supplier.website} target="_blank" rel="noreferrer">{v.supplier.website}</a></p> : null}
          <p className="mt-2 text-sm text-slate-500">German-speaking support, spare-parts availability and service levels are not documented for this listing.</p>
          {supplierListings.length ? <p className="mt-2 text-sm">Other listings: {supplierListings.slice(0, 6).map((x, i) => <span key={x.id}>{i ? ", " : ""}<Link className="underline" href={`/solutions/${x.id}`}>{x.name}</Link></span>)}</p> : null}
          <h3 className="mb-1 mt-4 text-sm font-semibold">Official documents</h3>
          <ul className="space-y-1 text-sm">
            <li>Product page: {v.officialPageUrl ? <a className="underline" href={v.officialPageUrl} target="_blank" rel="noreferrer">{new URL(v.officialPageUrl).host}</a> : <span className="text-slate-500">not recorded. Requires supplier validation.</span>}</li>
            <li>Datasheet: {v.sources.find((s) => s.kind === "manufacturer_datasheet")?.url ? <a className="underline" href={v.sources.find((s) => s.kind === "manufacturer_datasheet")?.url} target="_blank" rel="noreferrer">{v.sources.find((s) => s.kind === "manufacturer_datasheet")?.title}</a> : <span className="text-slate-500">no direct link recorded</span>}</li>
            <li>Compatible tooling and accessories: {v.compatibleTooling.length ? v.compatibleTooling.join(", ") : <span className="text-slate-500">not collected. Requires supplier validation.</span>}</li>
            <li>Maintenance and service: {v.service.length ? v.service.join("; ") : <span className="text-slate-500">not collected. Requires supplier validation.</span>}</li>
          </ul>
          <h3 className="mb-1 mt-4 text-sm font-semibold">Sources</h3>
          {v.sources.length === 0 ? <p className="text-sm text-slate-500">No source recorded.</p> : (
            <ul className="space-y-1 text-sm">
              {v.sources.map((s) => (
                <li key={s.title}>{s.title}{s.site ? <> · <a className="underline" href={s.site} target="_blank" rel="noreferrer">{new URL(s.site).host}</a></> : null}{s.url ? <> · <a className="underline" href={s.url} target="_blank" rel="noreferrer">document</a></> : null}{s.accessed ? ` · accessed ${s.accessed}` : " · access date not recorded"}</li>
              ))}
            </ul>
          )}
        </Section>

        {partners.length ? (
          <Section id="partners" title="Delivery partners named in public sources">
            <p className="mb-3 text-xs text-slate-500">{directoryNote}</p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {partners.map(({ id, entry }) => (
                <li key={id} className="rounded border border-slate-200 p-3 text-sm">
                  <b>{getSupplier(id)?.name ?? id}</b> <Badge>{SUPPLIER_TYPE_LABEL[entry.type] ?? entry.type}</Badge>
                  <p className="text-xs text-slate-500">{entry.city !== "unknown" ? `${entry.city}, ` : ""}{entry.coverage.join(", ")}</p>
                  <p className="mt-1 text-xs text-slate-700">{entry.capabilities[0]}</p>
                  {entry.applications.length ? <p className="text-xs text-slate-500">Applications: {entry.applications.map(applicationLabel).join(", ")}</p> : null}
                  <p className="mt-1 text-xs"><a className="underline" href={entry.sources[0]?.url} target="_blank" rel="noreferrer">Source</a> · <Link className="underline" href={`/rfq?solutionId=${v.id}`}>Ask for a quotation</Link></p>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        <Section id="related" title="Related products">
          <ul className="grid gap-4 sm:grid-cols-2">{relatedViews(v).map((r) => <ProductCard key={r.id} v={r} />)}</ul>
        </Section>
      </div>

      <aside className="space-y-4 self-start lg:sticky lg:top-14">
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Investment decision</h2>
          <a className="block rounded bg-slate-900 px-3 py-2 text-center text-sm text-white" href={buildAssessUrl(webUrl, { solutionId: v.id })}>Compare acquisition models</a>
          <p className="text-xs text-slate-500">Sends this solution and all of its offers to the financial assessment, where purchase, lease, rental and RaaS are evaluated.</p>
          <Link className="block rounded border border-slate-300 px-3 py-2 text-center text-sm" href={`/rfq?solutionId=${v.id}`}>Request quote</Link>
          <Link className="block rounded border border-slate-300 px-3 py-2 text-center text-sm" href={`/compare?ids=${v.id}`}>Add to comparison</Link>
          <Link className="block rounded border border-slate-300 px-3 py-2 text-center text-sm" href={`/match?solutionId=${v.id}`}>Check fit with my factory</Link>
        </div>
      </aside>
    </div>
  );
}
