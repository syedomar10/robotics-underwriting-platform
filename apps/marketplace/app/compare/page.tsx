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
  const th = "p-3 text-left align-top";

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
    <main className="space-y-5">
      <BackLink />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Compare solutions</h1>
        {items.length >= 2 ? (
          <form className="flex items-end gap-2 text-sm">
            {items.map((i) => <input key={i.id} type="hidden" name="ids" value={i.id} />)}
            <label>Cost horizon (years)<input name="years" type="number" min="1" max="10" defaultValue={years} className="ml-2 w-16 rounded border border-slate-300 px-2 py-1" /></label>
            <button className="rounded bg-slate-900 px-3 py-1 text-white">Update</button>
          </form>
        ) : null}
      </div>

      {items.length < 2 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-500">
          Select two to four products in the <Link className="underline" href="/explore">catalogue</Link>. {items.length === 1 ? `One product selected so far: ${items[0]?.name}.` : ""}
        </p>
      ) : (
        <>
          {!sameClass ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              These listings differ in scope: {[...new Set(items.map((i) => listingClassLabel(i.listingClass)))].join(", ")}. A component price and a complete solution price describe different things, so winners are not shown and prices should be read as non-equivalent.
            </p>
          ) : null}

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="w-48 p-3" />
                  {items.map((i) => (
                    <th key={i.id} className={th}>
                      <p className="text-xs font-normal uppercase text-slate-500">{i.supplier.name}</p>
                      <Link className="hover:underline" href={`/solutions/${i.id}`}>{i.name}</Link>
                      <div className="mt-1 flex flex-wrap gap-1"><ClassBadge v={i} /></div>
                      <Link className="mt-1 block text-xs font-normal text-slate-500 hover:underline" href={`/compare?${items.filter((x) => x.id !== i.id).map((x) => `ids=${x.id}`).join("&")}`}>Remove</Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-slate-50"><td colSpan={items.length + 1} className="p-2 px-3 text-xs font-semibold uppercase text-slate-500">A. Technical</td></tr>
                <tr className="border-b border-slate-100"><td className="p-3 text-slate-500">Category</td>{items.map((i) => <td key={i.id} className="p-3">{categoryLabel(i.category)}</td>)}</tr>
                {specRows.map((p) => {
                  const values = items.map((i) => (!appliesTo(p, i.category) ? undefined : p.key === "throughputPerHour" ? bestThroughput(i) : i.specs[p.key]?.value));
                  const nums = values.map((v) => (typeof v === "number" ? v : undefined));
                  const best = p.better && sameClass ? winner(items, nums, p.better) : undefined;
                  return (
                    <tr key={p.key} className="border-b border-slate-100">
                      <td className="p-3 text-slate-500">{p.label.en}</td>
                      {items.map((i, idx) => {
                        const v = values[idx];
                        const na = !appliesTo(p, i.category);
                        const status = i.specs[p.key]?.status;
                        return (
                          <td key={i.id} className={`p-3 ${v === undefined ? "text-slate-400" : ""} ${best === i.id ? "font-semibold text-emerald-700" : ""}`}>
                            {na ? "Not applicable" : v === undefined ? "Not provided" : formatValue(p, v)}
                            {!na && status && v !== undefined ? <span className="block text-[11px] font-normal text-slate-400">{SPEC_STATUS[status].label}</span> : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

                <tr className="bg-slate-50"><td colSpan={items.length + 1} className="p-2 px-3 text-xs font-semibold uppercase text-slate-500">B. Financial (listed charges, excl. VAT, illustrative where marked)</td></tr>
                {MODELS.map((m) => (
                  <tr key={m} className="border-b border-slate-100 align-top">
                    <td className="p-3 text-slate-500">{MODEL_LABEL[m]}</td>
                    {items.map((i) => {
                      const o = i.offers.find((x) => x.acquisitionModel === m);
                      if (!o) return <td key={i.id} className="p-3 text-slate-400">No offer</td>;
                      if (!o.charges.length) return <td key={i.id} className="p-3 text-slate-500">Price on request</td>;
                      const c = listedCost(o, { years });
                      return (
                        <td key={i.id} className="p-3 text-xs">
                          <b className="text-sm">{money(c.total, o.currency)}</b> {coversHorizon(o, years) ? `over ${years} y` : `for the ${o.terms.termMonths}-month term only`}<br />
                          {money(c.oneTime, o.currency)} one-time{c.recurring ? `, ${money(c.recurring, o.currency)} recurring` : ""}{c.usage === null ? ", plus usage fee (volume unknown)" : c.usage ? `, ${money(c.usage, o.currency)} usage` : ""}
                          {o.isDemoData ? <span className="block text-amber-700">Illustrative</span> : null}
                          {!coversHorizon(o, years) ? <span className="block text-slate-400">Costs after the term are not listed</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}

                <tr className="bg-slate-50"><td colSpan={items.length + 1} className="p-2 px-3 text-xs font-semibold uppercase text-slate-500">C. Contractual</td></tr>
                {MODELS.map((m) => (
                  <tr key={m} className="border-b border-slate-100 align-top">
                    <td className="p-3 text-slate-500">{MODEL_LABEL[m]} terms</td>
                    {items.map((i) => {
                      const o = i.offers.find((x) => x.acquisitionModel === m && x.charges.length > 0);
                      if (!o) return <td key={i.id} className="p-3 text-slate-400">n/a</td>;
                      const t = o.terms;
                      return (
                        <td key={i.id} className="p-3 text-xs">
                          {t.termMonths ? `${t.termMonths} mo term` : "Ownership"}; min {t.minCommitmentMonths} mo{t.noticePeriodMonths !== undefined ? `; ${t.noticePeriodMonths} mo notice` : ""}<br />
                          Termination fee: {t.earlyTerminationFee ? money(t.earlyTerminationFee.amount, o.currency) : "none stated"}<br />
                          Purchase option: {t.buyoutOption ? `${money(t.buyoutOption.price.amount, o.currency)} from month ${t.buyoutOption.availableFromMonth}` : "none"}<br />
                          Included: {o.includedServices.length ? o.includedServices.map(label).join(", ") : "none"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="border-b border-slate-100"><td className="p-3 text-slate-500">Relocation, data ownership</td>{items.map((i) => <td key={i.id} className="p-3 text-slate-400">Not documented</td>)}</tr>

                <tr className="bg-slate-50"><td colSpan={items.length + 1} className="p-2 px-3 text-xs font-semibold uppercase text-slate-500">D. Risk indicators (from available data only)</td></tr>
                {[
                  ["Documentation completeness", (i: ProductView) => `${buildPassport(i).score}% (${buildPassport(i).provided} of ${buildPassport(i).applicable} required fields provided)`],
                  ["Maturity", (i: ProductView) => label(i.maturity)],
                  ["Specs pending verification", (i: ProductView) => `${Object.values(i.specs).filter((s) => !SPEC_STATUS[s.status].verified).length} of ${Object.keys(i.specs).length}`],
                  ["Pricing transparency", (i: ProductView) => `${i.offers.filter((o) => o.charges.length).length} of ${i.offers.length} offers priced`],
                  ["Financial exposure", (i: ProductView) => { const m = i.offers.filter((o) => o.charges.length); return m.length ? `Longest commitment ${Math.max(...m.map((o) => o.terms.minCommitmentMonths))} months` : "Unknown (no prices)"; }],
                ].map(([name, fn]) => (
                  <tr key={String(name)} className="border-b border-slate-100"><td className="p-3 text-slate-500">{String(name)}</td>{items.map((i) => <td key={i.id} className="p-3 text-xs">{(fn as (i: ProductView) => string)(i)}</td>)}</tr>
                ))}
                <tr className="border-b border-slate-100"><td className="p-3 text-slate-500">Downtime, obsolescence, supplier dependency</td>{items.map((i) => <td key={i.id} className="p-3 text-slate-400">Not assessed: no data</td>)}</tr>

                <tr>
                  <td className="p-3" />
                  {items.map((i) => (
                    <td key={i.id} className="space-y-1 p-3">
                      <a className="block rounded bg-slate-900 px-3 py-1.5 text-center text-white" href={buildAssessUrl(webUrl, { solutionId: i.id })}>Compare acquisition models</a>
                      <Link className="block rounded border border-slate-300 px-3 py-1.5 text-center" href={`/rfq?solutionId=${i.id}`}>Request quote</Link>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">Highlights</h2>
            <ul className="space-y-1 text-sm">
              {winners.map((w) => (
                <li key={w.label}><span className="text-slate-500">{w.label}: </span>{w.id ? <b className="text-emerald-700">{items.find((i) => i.id === w.id)?.name}</b> : <span className="text-slate-400">{w.why}</span>}</li>
              ))}
              <li><span className="text-slate-500">Best technical suitability: </span><span className="text-slate-400">depends on your requirements. </span><Link className="underline" href={`/match?${idsQs.replaceAll("ids=", "solutionId=")}`}>Check fit with your factory</Link></li>
            </ul>
            <p className="mt-2 text-xs text-slate-500">A winner is shown only when the products are comparable in scope and the data is complete and unambiguous. Listed-charge totals are not total cost of ownership.</p>
          </section>

          <p className="text-sm"><Link className="underline" href={`/rfq?${idsQs.replaceAll("ids=", "solutionId=")}`}>Request quotations for all {items.length} products</Link></p>
        </>
      )}
    </main>
  );
}
