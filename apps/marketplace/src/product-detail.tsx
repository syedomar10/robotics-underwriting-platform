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
import { Callout, FIELD, LiquidAnchor, LiquidButton, LiquidLink, MOTION, cn } from "./design";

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
  if (!v) return <p className="p-6 text-critical">Unknown solution.</p>;
  const passport = buildPassport(v);
  const standards = standardsProfile(v);
  const years = Math.min(pos(searchParams.years) ?? 5, 10);
  const units = pos(searchParams.units);
  const priced = v.offers.filter((o) => o.charges.length > 0);
  const supplierListings = views.filter((x) => x.supplierId === v.supplierId && x.id !== v.id);
  const complete = v.listingClass === "complete_solution";
  const partners = deliveryPartnersFor(v.supplierId, v.applications);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:gap-8">
      <div className="min-w-0 space-y-5">
        <nav className="surface-glass-dense scroll-x sticky top-[var(--sticky-offset)] z-[var(--z-sticky)] flex gap-1 rounded-full p-1.5 text-sm" aria-label="Sections">
          {NAV.map(([anchor, text]) => <a key={anchor} href={`#${anchor}`} className="nav-link min-h-8 px-3 text-[0.8rem]">{text}</a>)}
        </nav>

        <section id="overview" className={cn("surface-glass radius-panel scroll-mt-28 grid gap-6 p-5 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] sm:p-7", MOTION.enter)}>
          <div className="hidden sm:block"><ProductMedia v={v} large /><ImageGallery images={v.gallery} /></div>
          <div className="min-w-0">
            <p className="type-eyebrow">{v.supplier.name}{v.supplier.isDemoData ? " · fictitious" : ""}</p>
            <h1 className="type-title mt-2">{v.name}</h1>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <ClassBadge v={v} /> <LifecycleBadge v={v} /> <Badge>{categoryLabel(v.category)}</Badge> <Badge>{label(v.maturity)}</Badge> <DataBadge v={v} />
              <Badge tone={passport.score >= 70 ? "green" : "slate"}>Documentation {passport.score}%</Badge>
            </div>
            <p className="mt-4 max-w-2xl text-[0.95rem] leading-relaxed text-fg-secondary">{v.summary}</p>
            {v.basedOn ? <p className="mt-2 text-sm text-fg-muted">Built around <Link className="underline" href={`/solutions/${v.basedOn}`}>{getView(v.basedOn)?.name ?? v.basedOn}</Link>. The package itself is illustrative.</p> : null}
            <p className="type-meta num mt-3">Updated {v.updatedAt}</p>
          </div>
        </section>

        {v.lifecycle === "discontinued" ? (
          <Callout tone="warning"><p>
            <b>Discontinued.</b> The manufacturer no longer offers this model{v.successor && getView(v.successor) ? <>; it is succeeded by <Link className="underline" href={`/solutions/${v.successor}`}>{getView(v.successor)?.name}</Link></> : ""}. Check availability, spare parts and support before specifying it.
          </p></Callout>
        ) : null}

        {!complete ? (
          <Callout tone="warning"><p>
            <b>{listingClassLabel(v.listingClass)}.</b>{" "}
            {v.listingClass === "component"
              ? "This is a component, not a deployable automation solution. Tooling, safety equipment, integration, installation and training are separate costs and work. Do not compare its price with a complete cell."
              : "Scope depends on your machine, part and layout. The provider quotes after a requirements review, so prices cannot be compared with fixed packages."}
          </p></Callout>
        ) : null}

        <Section id="specs" title="Technical specifications">
          <div className="grid gap-5 md:grid-cols-2">
            {specGroups(v).map(({ group, rows }) => (
              <div key={group}>
                <h3 className="type-eyebrow mb-2">{GROUP_LABEL[group] ?? group}</h3>
                <dl>
                  {rows.map(({ def, entry, text }) => (
                    <div key={def.key} className="spec-row">
                      <dt className="text-fg-muted">{def.label.en}</dt>
                      <dd className="num text-right">
                        {text ? <span className="font-medium text-fg">{text}</span> : <span className="italic text-fg-muted">Not provided</span>}
                        {entry ? <span className="block text-[11px] text-fg-muted">{SPEC_STATUS[entry.status].label}{entry.note ? ` · ${entry.note}` : ""}</span> : null}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-fg-muted">&quot;Not provided&quot; means unknown, never zero. Pose repeatability and accuracy are separate parameters. {v.listingClass === "component" ? "Robot-level figures do not describe cell performance such as throughput." : ""}</p>
        </Section>

        <Section id="applications" title="Application suitability">
          <ul className="space-y-2 text-sm">
            {v.applications.map((a) => (
              <li key={a}>
                <b>{applicationLabel(a)}</b>
                <span className="text-fg-secondary">: {getApplication(a)?.description.en ?? ""}</span>
                {v.throughput[a] ? <span className="text-fg-muted"> Listed throughput {v.throughput[a]} / h{v.demo ? " (illustrative)" : ""}.</span> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-fg-muted">Typical tasks per application category. Confirm with the supplier what this product supports for your process.</p>
        </Section>

        <Section id="composition" title="System composition and integration">
          <div className="grid gap-4 md:grid-cols-2 text-sm">
            <div>
              <h3 className="type-eyebrow mb-2">Included</h3>
              <ul className="prose-list">{v.composition.included.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
            <div>
              <h3 className="type-eyebrow mb-2">Not included</h3>
              {v.composition.excluded.length ? <ul className="prose-list">{v.composition.excluded.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-fg-muted">No exclusions recorded.</p>}
            </div>
          </div>
          <h3 className="type-eyebrow mb-2 mt-6">Installation and integration considerations</h3>
          <ul className="prose-list text-sm">{v.integrationRequirements.map((x) => <li key={x}>{x}</li>)}</ul>
          {v.leadTimeWeeks ? <p className="mt-2 text-sm text-fg-secondary">Lead time {v.leadTimeWeeks.min} to {v.leadTimeWeeks.max} weeks{v.demo ? " (illustrative)" : ""}.</p> : null}
        </Section>

        <Section id="commercial" title="Acquisition models, pricing and cost">
          <p className="mb-3 text-xs text-fg-muted">Prices excl. VAT. Status shown on every offer: quoted, list, indicative or on request. {v.offers.some((o) => o.isDemoData) ? "Offers on this page are illustrative demonstration data, not supplier quotations." : ""}</p>
          <div className="space-y-4">
            <OfferComparison offers={v.offers} />
            {v.offers.map((o) => <OfferCard key={o.id} offer={o} solutionId={v.id} />)}
          </div>

          <div id="cost" className="surface-editorial mt-6 p-5 sm:p-6">
            <h3 className="type-h3">Listed-charge cost over a horizon</h3>
            <p className="mt-1 text-xs leading-relaxed text-fg-secondary">Adds up the charges each offer lists. It is not total cost of ownership, not discounted, and does not include savings, energy, downtime or financing effects. Net present value, payback and risk are calculated by the finance engine in the assessment.</p>
            <form className="mt-4 flex flex-wrap items-end gap-3 text-sm">
              <label className="field-label">Horizon (years)<input name="years" type="number" min="1" max="10" defaultValue={years} className={cn(FIELD, "w-28")} /></label>
              <label className="field-label">Units per month (for usage fees)<input name="units" type="number" min="0" defaultValue={units} className={cn(FIELD, "w-48")} /></label>
              <LiquidButton variant="primary" size="sm">Recalculate</LiquidButton>
            </form>
            {priced.length === 0 ? <p className="mt-3 text-sm text-fg-secondary">No priced offer, so no cost can be shown. Request a quote.</p> : (
              <div className="scroll-x mt-4">
                <table className="data-table min-w-[560px]">
                  <thead><tr><th>Model</th><th>One-time</th><th>Recurring</th><th>Usage</th><th>Listed total</th><th>Per month</th>{units ? <th>Per unit</th> : null}</tr></thead>
                  <tbody>
                    {priced.map((o) => {
                      const c = listedCost(o, { years, unitsPerMonth: units });
                      return (
                        <tr key={o.id}>
                          <td className="font-medium">{MODEL_LABEL[o.acquisitionModel]}</td>
                          <td>{money(c.oneTime, o.currency)}</td>
                          <td>{money(c.recurring, o.currency)}</td>
                          <td>{c.usage === null ? "needs volume" : money(c.usage, o.currency)}</td>
                          <td className="font-semibold">{money(c.total, o.currency)}</td>
                          <td>{money(c.monthlyEquivalent, o.currency)}</td>
                          {units ? <td>{c.costPerUnit !== undefined ? money(c.costPerUnit, o.currency) : "n/a"}</td> : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <ul className="mt-2 prose-list text-xs text-fg-muted">
                  {[...new Set(priced.flatMap((o) => listedCost(o, { years, unitsPerMonth: units }).notes.map((n) => `${MODEL_LABEL[o.acquisitionModel]}: ${n}`)))].map((n) => <li key={n}>{n}</li>)}
                </ul>
              </div>
            )}
          </div>
        </Section>

        <Section id="standards" title="Standards, documentation and Automation Passport">
          <div className="grid gap-4 md:grid-cols-[180px_1fr]">
            <div className="surface-sunken self-start p-5 text-center">
              <p className="type-eyebrow">Documentation completeness</p>
              <p className="num mt-2 text-5xl font-semibold tracking-tight">{passport.score}%</p>
              <p className="mt-1 text-xs text-fg-muted">{passport.verified} verified of {passport.applicable} applicable required fields. {passport.provided} provided.</p>
            </div>
            <div>
              <ul className="space-y-1 text-sm">
                {passport.fields.filter((f) => f.applicable).map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 border-b border-line py-1.5 last:border-b-0">
                    <span>{f.label}</span>
                    <Badge tone={f.verified ? "green" : f.provided ? "blue" : "slate"}>{f.provided || f.verified ? f.statusLabel : "Missing"}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="mt-2 text-xs text-fg-muted">DCS = verified applicable required fields / applicable required fields. It measures documentation only and does not indicate legal conformity or safety. Non-applicable fields are excluded.</p>

          <h3 className="type-eyebrow mb-2 mt-7">Documents</h3>
          <ul className="text-sm">
            {v.documents.map((d) => (
              <li key={d.kind} className="flex items-center justify-between gap-2 border-b border-line py-1.5 last:border-b-0"><span>{d.title}</span><Badge tone={DOC_STATUS[d.status].tone}>{DOC_STATUS[d.status].label}</Badge></li>
            ))}
          </ul>

          <h3 className="type-eyebrow mb-2 mt-7">Standards that commonly apply to this product class</h3>
          <div className="scroll-x surface-sunken">
            <table className="data-table min-w-[560px]">
              <thead><tr><th>Standard</th><th>Edition</th><th>Declared for this product</th></tr></thead>
              <tbody>
                {standards.map(({ standard, declaration }) => (
                  <tr key={standard.id}>
                    <td><b className="text-fg">{standard.identifier}</b><br /><span className="text-xs text-fg-muted">{standard.title}</span></td>
                    <td className="text-xs">{standard.edition}<br /><span className="text-fg-muted">DIN EN adoption: {standard.dinEnAdoption.replaceAll("_", " ")}</span></td>
                    <td><Badge tone={DOC_STATUS[declaration].tone}>{DOC_STATUS[declaration].label}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-fg-muted">{standardsNote} Applicability is indicative for the product class and is decided by the integrator&apos;s risk assessment. {regulation.title}: {regulation.note}</p>
        </Section>

        <Section id="safety" title="Safety, cybersecurity and data">
          {v.safetyFeatures.length ? (
            <>
              <h3 className="type-eyebrow mb-2">Safety features stated by the manufacturer</h3>
              <ul className="prose-list mb-4 text-sm">{v.safetyFeatures.map((n) => <li key={n}>{n}</li>)}</ul>
            </>
          ) : <p className="mb-3 text-sm text-fg-muted">Safety features: not collected for this listing. Requires supplier validation.</p>}
          <ul className="prose-list text-sm">{(v.safetyNotes.length ? v.safetyNotes : ["No product-specific safety notes recorded."]).map((n) => <li key={n}>{n}</li>)}</ul>
          <p className="mt-3 text-sm text-fg-secondary">Cybersecurity and data information (remote access, update policy, cloud dependency, data ownership) is <b>not documented</b> for this listing. Ask the supplier, and consider IEC 62443 for connected systems.</p>
          <p className="mt-2 text-xs text-fg-muted">This site is a documentation and decision-support tool. It does not certify machinery, replace a professional risk assessment or guarantee legal conformity.</p>
        </Section>

        <Section id="supplier" title="Supplier and service">
          <p className="text-sm"><b>{v.supplier.name}</b> <Badge>{SUPPLIER_TYPE_LABEL[v.supplierType] ?? v.supplierType}</Badge> {v.supplier.isDemoData ? <Badge tone="amber">Fictitious</Badge> : null}</p>
          <p className="mt-1 text-sm text-fg-secondary">Country: {v.supplier.country}. Listed service regions: {v.supplier.serviceRegions.join(", ")} (marketplace record, to be confirmed with the supplier).</p>
          {v.supplier.website ? <p className="text-sm"><a className="underline" href={v.supplier.website} target="_blank" rel="noreferrer">{v.supplier.website}</a></p> : null}
          <p className="mt-2 text-sm text-fg-muted">German-speaking support, spare-parts availability and service levels are not documented for this listing.</p>
          {supplierListings.length ? <p className="mt-2 text-sm">Other listings: {supplierListings.slice(0, 6).map((x, i) => <span key={x.id}>{i ? ", " : ""}<Link className="underline" href={`/solutions/${x.id}`}>{x.name}</Link></span>)}</p> : null}
          <h3 className="type-eyebrow mb-2 mt-6">Official documents</h3>
          <ul className="space-y-1.5 text-sm text-fg-secondary">
            <li>Product page: {v.officialPageUrl ? <a className="underline text-fg" href={v.officialPageUrl} target="_blank" rel="noreferrer">{new URL(v.officialPageUrl).host}</a> : <span className="text-fg-muted">not recorded. Requires supplier validation.</span>}</li>
            <li>Datasheet: {v.sources.find((s) => s.kind === "manufacturer_datasheet")?.url ? <a className="underline text-fg" href={v.sources.find((s) => s.kind === "manufacturer_datasheet")?.url} target="_blank" rel="noreferrer">{v.sources.find((s) => s.kind === "manufacturer_datasheet")?.title}</a> : <span className="text-fg-muted">no direct link recorded</span>}</li>
            <li>Compatible tooling and accessories: {v.compatibleTooling.length ? v.compatibleTooling.join(", ") : <span className="text-fg-muted">not collected. Requires supplier validation.</span>}</li>
            <li>Maintenance and service: {v.service.length ? v.service.join("; ") : <span className="text-fg-muted">not collected. Requires supplier validation.</span>}</li>
          </ul>
          <h3 className="type-eyebrow mb-2 mt-6">Sources</h3>
          {v.sources.length === 0 ? <p className="text-sm text-fg-muted">No source recorded.</p> : (
            <ul className="space-y-1 text-sm">
              {v.sources.map((s) => (
                <li key={s.title}>{s.title}{s.site ? <> · <a className="underline" href={s.site} target="_blank" rel="noreferrer">{new URL(s.site).host}</a></> : null}{s.url ? <> · <a className="underline" href={s.url} target="_blank" rel="noreferrer">document</a></> : null}{s.accessed ? ` · accessed ${s.accessed}` : " · access date not recorded"}</li>
              ))}
            </ul>
          )}
        </Section>

        {partners.length ? (
          <Section id="partners" title="Delivery partners named in public sources">
            <p className="mb-3 text-xs text-fg-muted">{directoryNote}</p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {partners.map(({ id, entry }) => (
                <li key={id} className="surface-solid space-y-1 p-4 text-sm">
                  <b>{getSupplier(id)?.name ?? id}</b> <Badge>{SUPPLIER_TYPE_LABEL[entry.type] ?? entry.type}</Badge>
                  <p className="text-xs text-fg-muted">{entry.city !== "unknown" ? `${entry.city}, ` : ""}{entry.coverage.join(", ")}</p>
                  <p className="mt-1 text-xs text-fg-secondary">{entry.capabilities[0]}</p>
                  {entry.applications.length ? <p className="text-xs text-fg-muted">Applications: {entry.applications.map(applicationLabel).join(", ")}</p> : null}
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

      <aside className="space-y-4 self-start lg:sticky lg:top-[var(--sticky-offset)]">
        <div className={cn("surface-glass space-y-2.5 p-5", MOTION.enterDelayed)}>
          <p className="type-eyebrow">Next step</p>
          <h2 className="type-h3">Investment decision</h2>
          <LiquidAnchor variant="primary" block href={buildAssessUrl(webUrl, { solutionId: v.id })}>Compare acquisition models</LiquidAnchor>
          <p className="text-xs leading-relaxed text-fg-muted">Sends this solution and all of its offers to the financial assessment, where purchase, lease, rental and RaaS are evaluated.</p>
          <LiquidLink variant="secondary" block href={`/rfq?solutionId=${v.id}`}>Request quote</LiquidLink>
          <LiquidLink variant="secondary" block href={`/compare?ids=${v.id}`}>Add to comparison</LiquidLink>
          <LiquidLink variant="secondary" block href={`/match?solutionId=${v.id}`}>Check fit with my factory</LiquidLink>
        </div>
      </aside>
    </div>
  );
}
