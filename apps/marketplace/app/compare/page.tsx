import Link from "next/link";
import { buildAssessUrl } from "@robo/contracts";
import { getView, type ProductView } from "../../src/catalogue";
import { MODEL_LABEL, label, money } from "../../src/format";
import { cheapestListed, coversHorizon, listedCost, purchasePrice } from "../../src/lib/cost";
import { buildPassport } from "../../src/lib/passport";
import type { SearchParams } from "../../src/lib/filters";
import { bestThroughput, formatValue } from "../../src/lib/specs";
import { SPEC_STATUS } from "../../src/model/labels";
import { appliesTo, categoryLabel, listingClassLabel, parameters } from "../../src/model/registry";
import { BackLink, ClassBadge } from "../../src/ui";
import { Callout, EmptyState, FIELD, LiquidAnchor, LiquidButton, LiquidLink, MOTION, SectionHeader, SurfacePanel, cn } from "../../src/design";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";
const MODELS = ["purchase", "lease", "rental", "raas"] as const;
export const metadata = { title: "Compare | Robotics Marketplace" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Returns the id of a single best item, or undefined when data is insufficient or tied. */
function winner(items: ProductView[], values: (number | undefined)[], better: "high" | "low"): string | undefined {
  const known = values.map((v, i) => ({ v, i })).filter((x): x is { v: number; i: number } => x.v !== undefined);
  if (known.length < 2) return undefined;
  const best = better === "high" ? Math.max(...known.map((k) => k.v)) : Math.min(...known.map((k) => k.v));
  const at = known.filter((k) => k.v === best);
  return at.length === 1 && at[0] ? items[at[0].i]?.id : undefined;
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const raw = sp.ids;
  const ids = [...new Set((Array.isArray(raw) ? raw : [raw ?? ""]).flatMap((x) => x.split(",")).filter(Boolean))].slice(0, 4);
  const items = ids.map(getView).filter((v): v is ProductView => !!v);
  const years = Math.min(Math.max(Number(first(sp.years)) || 5, 1), 10);
  const sameClass = new Set(items.map((i) => i.listingClass)).size === 1;
  const th = "min-w-[13rem] align-top";

  const specRows = parameters.filter((p) => items.some((i) => appliesTo(p, i.category)));
  const idsQs = items.map((i) => `ids=${i.id}`).join("&");

  const winners: { label: string; id?: string; why?: string }[] = [];
  if (items.length >= 2) {
    const reason = !sameClass ? "Products differ in scope (component vs complete solution), so no winner is shown." : undefined;
    const mk = (name: string, vals: (number | undefined)[], better: "high" | "low") => {
      if (reason) return winners.push({ label: name, why: reason });
      const w = winner(items, vals, better);
      winners.push({ label: name, id: w, why: w ? undefined : "Not enough comparable data, or a tie." });
    };
    mk("Lowest initial investment", items.map((i) => purchasePrice(i.offers) ?? undefined), "low");
    mk(`Lowest ${years}-year listed cost`, items.map((i) => cheapestListed(i.offers, years)), "low");
    mk("Highest documentation completeness", items.map((i) => buildPassport(i).score), "high");
    mk("Most flexible acquisition model (shortest commitment)", items.map((i) => { const m = i.offers.filter((o) => o.charges.length).map((o) => o.terms.minCommitmentMonths); return m.length ? Math.min(...m) : undefined; }), "low");
  }

  return (
    <main className="space-y-8">
      <BackLink />
      <SectionHeader
        as="h1"
        size="h1"
        className={MOTION.enter}
        eyebrow={<span className="num">Decision workspace · {items.length} of 4 selected</span>}
        title="Compare solutions"
        actions={items.length >= 2 ? (
          <form className="surface-glass-dense flex items-end gap-2 rounded-full py-1.5 pl-4 pr-1.5 text-sm">
            {items.map((i) => <input key={i.id} type="hidden" name="ids" value={i.id} />)}
            <label className="flex items-center gap-2 text-fg-secondary">Cost horizon (years)<input name="years" type="number" min="1" max="10" defaultValue={years} className={cn(FIELD, "num w-20 min-h-9 py-1")} /></label>
            <LiquidButton variant="primary" size="sm">Update</LiquidButton>
          </form>
        ) : null}
      />

      {items.length < 2 ? (
        <EmptyState>
          Select two to four products in the <Link className="underline text-fg" href="/explore">catalogue</Link>. {items.length === 1 ? `One product selected so far: ${items[0]?.name}.` : ""}
        </EmptyState>
      ) : (
        <>
          {!sameClass ? (
            <Callout tone="warning">
              These listings differ in scope: {[...new Set(items.map((i) => listingClassLabel(i.listingClass)))].join(", ")}. A component price and a complete solution price describe different things, so winners are not shown and prices should be read as non-equivalent.
            </Callout>
          ) : null}

          <div className="surface-glass-dense overflow-auto p-0 max-h-[calc(100vh-var(--nav-height)-2rem)] [scrollbar-width:thin]">
            <table className="data-table min-w-[760px]">
              <caption className="sr-only">Side-by-side comparison of the selected solutions</caption>
              <thead className="sticky top-0 z-[2]">
                <tr>
                  <th className="sticky-col w-52 bg-elevated"><span className="sr-only">Attribute</span></th>
                  {items.map((i) => (
                    <th key={i.id} scope="col" className={cn(th, "bg-elevated pb-4 pt-4")}>
                      <p className="type-eyebrow font-normal">{i.supplier.name}</p>
                      <Link className="mt-1 block text-[0.95rem] font-semibold leading-snug text-fg hover:text-accent" href={`/solutions/${i.id}`}>{i.name}</Link>
                      <div className="mt-2 flex flex-wrap gap-1"><ClassBadge v={i} /></div>
                      <Link className="btn btn-ghost btn-sm -ml-3 mt-1 min-h-7 text-xs font-normal" href={`/compare?${items.filter((x) => x.id !== i.id).map((x) => `ids=${x.id}`).join("&")}`}>Remove<span className="sr-only"> {i.name}</span></Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="group-row"><td colSpan={items.length + 1}>A. Technical</td></tr>
                <tr><th scope="row" className="sticky-col font-normal text-fg-muted">Category</th>{items.map((i) => <td key={i.id}>{categoryLabel(i.category)}</td>)}</tr>
                {specRows.map((p) => {
                  const values = items.map((i) => (!appliesTo(p, i.category) ? undefined : p.key === "throughputPerHour" ? bestThroughput(i) : i.specs[p.key]?.value));
                  const nums = values.map((v) => (typeof v === "number" ? v : undefined));
                  const best = p.better && sameClass ? winner(items, nums, p.better) : undefined;
                  return (
                    <tr key={p.key}>
                      <th scope="row" className="sticky-col font-normal text-fg-muted">{p.label.en}</th>
                      {items.map((i, idx) => {
                        const v = values[idx];
                        const na = !appliesTo(p, i.category);
                        const status = i.specs[p.key]?.status;
                        return (
                          <td key={i.id} className={`num ${v === undefined ? "text-fg-muted" : "text-fg"} ${best === i.id ? "bg-positive-subtle font-semibold text-positive" : ""}`}>
                            {na ? "Not applicable" : v === undefined ? "Not provided" : formatValue(p, v)}
                            {best === i.id ? <span className="ml-1.5 text-xs" aria-hidden="true">▲</span> : null}{best === i.id ? <span className="sr-only"> (best in this row)</span> : null}
                            {!na && status && v !== undefined ? <span className="block text-[11px] font-normal text-fg-muted">{SPEC_STATUS[status].label}</span> : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

                <tr className="group-row"><td colSpan={items.length + 1}>B. Financial (listed charges, excl. VAT, illustrative where marked)</td></tr>
                {MODELS.map((m) => (
                  <tr key={m}>
                    <th scope="row" className="sticky-col font-normal text-fg-muted">{MODEL_LABEL[m]}</th>
                    {items.map((i) => {
                      const o = i.offers.find((x) => x.acquisitionModel === m);
                      if (!o) return <td key={i.id} className="text-fg-muted">No offer</td>;
                      if (!o.charges.length) return <td key={i.id} className="text-fg-muted">Price on request</td>;
                      const c = listedCost(o, { years });
                      return (
                        <td key={i.id} className="text-xs text-fg-secondary">
                          <b className="text-sm">{money(c.total, o.currency)}</b> {coversHorizon(o, years) ? `over ${years} y` : `for the ${o.terms.termMonths}-month term only`}<br />
                          {money(c.oneTime, o.currency)} one-time{c.recurring ? `, ${money(c.recurring, o.currency)} recurring` : ""}{c.usage === null ? ", plus usage fee (volume unknown)" : c.usage ? `, ${money(c.usage, o.currency)} usage` : ""}
                          {o.isDemoData ? <span className="block text-warning">Illustrative</span> : null}
                          {!coversHorizon(o, years) ? <span className="block text-fg-muted">Costs after the term are not listed</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}

                <tr className="group-row"><td colSpan={items.length + 1}>C. Contractual</td></tr>
                {MODELS.map((m) => (
                  <tr key={m}>
                    <th scope="row" className="sticky-col font-normal text-fg-muted">{MODEL_LABEL[m]} terms</th>
                    {items.map((i) => {
                      const o = i.offers.find((x) => x.acquisitionModel === m && x.charges.length > 0);
                      if (!o) return <td key={i.id} className="text-fg-muted">n/a</td>;
                      const t = o.terms;
                      return (
                        <td key={i.id} className="text-xs text-fg-secondary">
                          {t.termMonths ? `${t.termMonths} mo term` : "Ownership"}; min {t.minCommitmentMonths} mo{t.noticePeriodMonths !== undefined ? `; ${t.noticePeriodMonths} mo notice` : ""}<br />
                          Termination fee: {t.earlyTerminationFee ? money(t.earlyTerminationFee.amount, o.currency) : "none stated"}<br />
                          Purchase option: {t.buyoutOption ? `${money(t.buyoutOption.price.amount, o.currency)} from month ${t.buyoutOption.availableFromMonth}` : "none"}<br />
                          Included: {o.includedServices.length ? o.includedServices.map(label).join(", ") : "none"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr><th scope="row" className="sticky-col font-normal text-fg-muted">Relocation, data ownership</th>{items.map((i) => <td key={i.id} className="text-fg-muted">Not documented</td>)}</tr>

                <tr className="group-row"><td colSpan={items.length + 1}>D. Risk indicators (from available data only)</td></tr>
                {[
                  ["Documentation completeness", (i: ProductView) => `${buildPassport(i).score}% (${buildPassport(i).provided} of ${buildPassport(i).applicable} required fields provided)`],
                  ["Maturity", (i: ProductView) => label(i.maturity)],
                  ["Specs pending verification", (i: ProductView) => `${Object.values(i.specs).filter((s) => !SPEC_STATUS[s.status].verified).length} of ${Object.keys(i.specs).length}`],
                  ["Pricing transparency", (i: ProductView) => `${i.offers.filter((o) => o.charges.length).length} of ${i.offers.length} offers priced`],
                  ["Financial exposure", (i: ProductView) => { const m = i.offers.filter((o) => o.charges.length); return m.length ? `Longest commitment ${Math.max(...m.map((o) => o.terms.minCommitmentMonths))} months` : "Unknown (no prices)"; }],
                ].map(([name, fn]) => (
                  <tr key={String(name)}><th scope="row" className="sticky-col font-normal text-fg-muted">{String(name)}</th>{items.map((i) => <td key={i.id} className="text-xs text-fg-secondary">{(fn as (i: ProductView) => string)(i)}</td>)}</tr>
                ))}
                <tr><th scope="row" className="sticky-col font-normal text-fg-muted">Downtime, obsolescence, supplier dependency</th>{items.map((i) => <td key={i.id} className="text-fg-muted">Not assessed: no data</td>)}</tr>

                <tr>
                  <td className="sticky-col" />
                  {items.map((i) => (
                    <td key={i.id} className="space-y-2">
                      <LiquidAnchor variant="primary" size="sm" block href={buildAssessUrl(webUrl, { solutionId: i.id })}>Compare acquisition models</LiquidAnchor>
                      <LiquidLink variant="secondary" size="sm" block href={`/rfq?solutionId=${i.id}`}>Request quote</LiquidLink>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <SurfacePanel as="section" surface="editorial" density="none" className={cn("p-6 sm:p-9", MOTION.reveal)}>
            <p className="type-eyebrow">Summary</p>
            <h2 className="type-title mt-2">Highlights</h2>
            <ul className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-line bg-[var(--border-subtle)] text-sm sm:grid-cols-2">
              {winners.map((w) => (
                <li key={w.label} className="bg-elevated p-4"><span className="block text-xs text-fg-muted">{w.label}</span>{w.id ? <b className="mt-1 block text-base text-positive"><span aria-hidden="true">▲ </span>{items.find((i) => i.id === w.id)?.name}</b> : <span className="mt-1 block text-fg-muted">{w.why}</span>}</li>
              ))}
              <li className="bg-elevated p-4 sm:col-span-2"><span className="text-fg-muted">Best technical suitability: </span><span className="text-fg-muted">depends on your requirements. </span><Link className="underline text-fg" href={`/match?${idsQs.replaceAll("ids=", "solutionId=")}`}>Check fit with your factory</Link></li>
            </ul>
            <p className="mt-4 text-xs text-fg-muted">A winner is shown only when the products are comparable in scope and the data is complete and unambiguous. Listed-charge totals are not total cost of ownership.</p>
          </SurfacePanel>

          <p className="text-sm"><Link className="btn btn-secondary" href={`/rfq?${idsQs.replaceAll("ids=", "solutionId=")}`}>Request quotations for all {items.length} products</Link></p>
        </>
      )}
    </main>
  );
}
