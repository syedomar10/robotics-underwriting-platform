/** Offer presentation: side-by-side summary table and per-offer charge breakdown. */
import Link from "next/link";
import { buildAssessUrl, type CommercialOffer } from "@robo/contracts";
import { MODEL_LABEL, PRICE_STATUS_LABEL, TIMING_SUFFIX, chargeMoney, label, money, summarizeOffer } from "./format";
import { OFFER_BASIS, offerBasis, offerMeta, offerSource } from "./model/commercial";
import { Badge } from "./ui";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";

export function OfferComparison({ offers }: { offers: CommercialOffer[] }) {
  const priced = offers.filter((o) => o.charges.length > 0);
  if (priced.length < 2) return null;
  const rows: [string, (o: CommercialOffer) => React.ReactNode][] = [
    ["Upfront (non-refundable)", (o) => money(summarizeOffer(o).upfront, o.currency)],
    ["Refundable deposit", (o) => { const d = summarizeOffer(o).refundableDeposit; return d ? money(d, o.currency) : "None"; }],
    ["Monthly fees", (o) => { const m = summarizeOffer(o).monthly; return m ? money(m, o.currency) : "None"; }],
    ["Usage fees", (o) => { const u = summarizeOffer(o).usage; return u.length ? u.map((c) => `${chargeMoney(c)} ${TIMING_SUFFIX[c.timing]}${c.includedQuantityPerMonth ? ` above ${c.includedQuantityPerMonth.toLocaleString("en-GB")}/mo` : ""}`).join("; ") : "None"; }],
    ["Annual fees", (o) => { const a = summarizeOffer(o).annual; return a ? money(a, o.currency) : "None"; }],
    ["Contract term", (o) => (o.terms.termMonths ? `${o.terms.termMonths} months` : "Ownership")],
    ["Minimum commitment", (o) => `${o.terms.minCommitmentMonths} months`],
    ["Early termination fee", (o) => (o.terms.earlyTerminationFee ? money(o.terms.earlyTerminationFee.amount, o.currency) : "None stated")],
    ["Purchase option", (o) => (o.terms.buyoutOption ? `${money(o.terms.buyoutOption.price.amount, o.currency)} from month ${o.terms.buyoutOption.availableFromMonth}` : "None")],
    ["Residual value (supplier-stated)", (o) => (o.terms.residualValue ? `${money(o.terms.residualValue.value.amount, o.currency)} after ${o.terms.residualValue.afterMonths} months` : "n/a")],
    ["Services included", (o) => (o.includedServices.length ? o.includedServices.map(label).join(", ") : "None")],
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left">
            <th className="py-2 pr-3 font-medium text-slate-500">Compare acquisition models</th>
            {priced.map((o) => <th key={o.id} className="px-2 py-2">{MODEL_LABEL[o.acquisitionModel]}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, f]) => (
            <tr key={name} className="border-b border-slate-100 align-top">
              <td className="py-1.5 pr-3 text-slate-500">{name}</td>
              {priced.map((o) => <td key={o.id} className="px-2 py-1.5">{f(o)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-slate-500">Sums of listed charges only. This is not total cost of ownership: NPV, TCO, payback and risk are computed by the finance engine in the assessment.</p>
    </div>
  );
}

export function OfferCard({ offer, solutionId }: { offer: CommercialOffer; solutionId: string }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{MODEL_LABEL[offer.acquisitionModel]}</h3>
          <Badge tone={OFFER_BASIS[offerBasis(offer)].tone}>{OFFER_BASIS[offerBasis(offer)].label}</Badge>
          <Badge>{PRICE_STATUS_LABEL[offer.priceStatus]}</Badge>
        </div>
        <div className="flex gap-2 text-sm">
          <a className="rounded bg-slate-900 px-3 py-1.5 text-white" href={buildAssessUrl(webUrl, { solutionId, offerId: offer.id })}>Evaluate this offer</a>
          <Link className="rounded border border-slate-300 px-3 py-1.5" href={`/rfq?solutionId=${solutionId}&offerId=${offer.id}`}>Request quote</Link>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">{OFFER_BASIS[offerBasis(offer)].hint}{offerSource(offer) ? <> Source: <a className="underline" href={offerSource(offer)} target="_blank" rel="noreferrer">{new URL(offerSource(offer) as string).host}</a>.</> : null}{offerMeta[offer.id]?.note ? ` ${offerMeta[offer.id]?.note}` : ""}</p>
      {offer.charges.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">No price published. Request a quote. The financial assessment will report insufficient data rather than guess.</p>
      ) : (
        <table className="mt-3 w-full text-sm">
          <tbody>
            {offer.charges.map((c, i) => (
              <tr key={i} className="border-b border-slate-100">
                <td className="py-1 pr-2"><span className="text-xs uppercase text-slate-400">{label(c.category)}</span><br />{c.label}{c.refundable ? " (refundable)" : ""}</td>
                <td className="whitespace-nowrap py-1 text-right">
                  {chargeMoney(c)} <span className="text-xs text-slate-500">{TIMING_SUFFIX[c.timing]}</span>
                  {c.startMonth !== undefined || c.endMonth !== undefined ? <div className="text-xs text-slate-400">{c.startMonth !== undefined ? `from month ${c.startMonth}` : ""}{c.endMonth !== undefined ? ` to ${c.endMonth}` : ""}</div> : null}
                  {c.includedQuantityPerMonth ? <div className="text-xs text-slate-400">{c.includedQuantityPerMonth.toLocaleString("en-GB")} included / month</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className="mt-3 grid gap-x-6 text-sm sm:grid-cols-2">
        <div><dt className="inline text-slate-500">Term: </dt><dd className="inline">{offer.terms.termMonths ? `${offer.terms.termMonths} months` : "n/a"}</dd></div>
        <div><dt className="inline text-slate-500">Minimum commitment: </dt><dd className="inline">{offer.terms.minCommitmentMonths} months</dd></div>
        {offer.terms.noticePeriodMonths !== undefined ? <div><dt className="inline text-slate-500">Notice: </dt><dd className="inline">{offer.terms.noticePeriodMonths} months</dd></div> : null}
        {offer.terms.earlyTerminationFee ? <div><dt className="inline text-slate-500">Early termination: </dt><dd className="inline">{money(offer.terms.earlyTerminationFee.amount, offer.currency)}</dd></div> : null}
        {offer.terms.buyoutOption ? <div><dt className="inline text-slate-500">Purchase option: </dt><dd className="inline">{money(offer.terms.buyoutOption.price.amount, offer.currency)} from month {offer.terms.buyoutOption.availableFromMonth}{offer.terms.buyoutOption.feeCreditFraction ? `, ${Math.round(offer.terms.buyoutOption.feeCreditFraction * 100)}% of fees credited` : ""}</dd></div> : null}
      </dl>
      <p className="mt-2 text-sm"><span className="text-slate-500">Included: </span>{offer.includedServices.length ? offer.includedServices.map(label).join(", ") : "nothing beyond the listed charges"}</p>
      {offer.exclusions.length ? <p className="text-sm"><span className="text-slate-500">Not included: </span>{offer.exclusions.join(", ")}</p> : null}
      {offer.validUntil ? <p className="mt-1 text-xs text-slate-400">Valid until {offer.validUntil} · Regions {offer.region.join(", ")}</p> : null}
    </div>
  );
}
