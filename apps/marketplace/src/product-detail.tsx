/** Full product view, used by the product page and by the quick-view window. */
import Link from "next/link";
import { buildAssessUrl } from "@robo/contracts";
import { getSolutionDetail, getSource } from "./catalogue";
import { APPLICATION_INFO, MODEL_LABEL, label, money, oneTimeByCategory } from "./format";
import { OfferCard, OfferComparison } from "./offers";
import { Badge, ConfigBadge, DataStatusBadge, RobotGlyph, Section, Spec } from "./ui";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";

export function ProductDetail({ id }: { id: string }) {
  const detail = getSolutionDetail(id);
  if (!detail) return <p className="p-6 text-red-700">Unknown solution.</p>;
  const { solution, supplier, offers } = detail;
  const c = solution.capabilities;
  const src = getSource(solution.id);
  const withPrice = offers.find((o) => o.charges.length > 0);
  const breakdown = withPrice ? oneTimeByCategory(withPrice) : [];
  const total = breakdown.reduce((a, b) => a + b.amount, 0);
  const throughput = c.throughputPerHour ? Object.entries(c.throughputPerHour) : [];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-5">
        <div className="flex gap-5 rounded-lg border border-slate-200 bg-white p-5">
          <div className="hidden w-40 shrink-0 sm:block"><RobotGlyph kind={solution.kind} /></div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">{supplier.name}{supplier.isDemoData ? " · fictitious" : ""}</p>
            <h1 className="text-2xl font-semibold tracking-tight">{solution.name}</h1>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <ConfigBadge solution={solution} /> <Badge>{label(solution.kind)}</Badge> <Badge>{label(solution.maturity)}</Badge> <DataStatusBadge solution={solution} />
            </div>
            <p className="mt-3 text-sm text-slate-700">{solution.summary}</p>
          </div>
        </div>

        <Section title="Use cases">
          <ul className="space-y-2 text-sm">
            {solution.applications.map((a) => (
              <li key={a}>
                <b>{label(a)}</b>
                <span className="text-slate-600">: {APPLICATION_INFO[a] ?? ""}</span>
                {c.throughputPerHour?.[a] ? <span className="text-slate-500"> Listed throughput {c.throughputPerHour[a]} / h.</span> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Typical tasks for each application category. Confirm with the supplier what this specific product supports for your process.</p>
        </Section>

        <Section title={solution.isCompleteCell ? "What is included" : "Arm versus deployable solution"}>
          {solution.isCompleteCell ? (
            <ul className="list-inside list-disc text-sm">{solution.includedComponents.map((x) => <li key={x}>{x}</li>)}</ul>
          ) : (
            <div className="space-y-2 text-sm">
              <p className="rounded bg-amber-50 p-3 text-amber-900">This is a robot component, not a deployable automation solution. The arm price excludes tooling, safety equipment, integration, installation and training, each of which is a separate cost.</p>
              <p className="text-slate-500">Included: {solution.includedComponents.join(", ")}</p>
              <p>See complete cells: <Link className="underline" href={`/?type=cell&app=${solution.applications[0]}`}>browse complete cells</Link></p>
            </div>
          )}
        </Section>

        <Section title="Technical specifications">
          <dl>
            <Spec name="Payload" value={c.payloadKg !== undefined ? `${c.payloadKg} kg` : undefined} />
            <Spec name="Reach" value={c.reachMm !== undefined ? `${c.reachMm} mm` : undefined} />
            <Spec name="Repeatability" value={c.repeatabilityMm !== undefined ? `±${c.repeatabilityMm} mm` : undefined} />
            <Spec name="Throughput" value={throughput.length ? throughput.map(([a, v]) => `${v} / h (${label(a)})`).join(", ") : undefined} />
            <Spec name="Footprint" value={c.footprintM2 !== undefined ? `${c.footprintM2} m²` : undefined} />
            <Spec name="Ingress protection" value={c.ipRating} />
            <Spec name="Collaborative" value={c.collaborative === undefined ? undefined : c.collaborative ? "Yes" : "No"} />
            <Spec name="Operating temperature" value={c.operatingTempC ? `${c.operatingTempC.min} to ${c.operatingTempC.max} °C` : undefined} />
            <Spec name="Power" value={c.powerKw !== undefined ? `${c.powerKw} kW` : undefined} />
            <Spec name="Lead time" value={solution.deploymentLeadTimeWeeks ? `${solution.deploymentLeadTimeWeeks.min} to ${solution.deploymentLeadTimeWeeks.max} weeks` : undefined} />
          </dl>
          <p className="mt-2 text-xs text-slate-500">&quot;Not published&quot; means unknown here, never zero. Validate before relying on it.</p>
        </Section>

        <Section title="Installation and integration considerations">
          <ul className="list-inside list-disc text-sm">{solution.integrationRequirements.map((x) => <li key={x}>{x}</li>)}</ul>
        </Section>

        <Section title="Commercial offers">
          {offers.length === 0 ? <p className="text-sm text-slate-500">No offers listed. Request a quote.</p> : (
            <div className="space-y-4">
              <OfferComparison offers={offers} />
              {offers.map((o) => <OfferCard key={o.id} offer={o} solutionId={solution.id} />)}
            </div>
          )}
        </Section>

        <Section title="Sources and data status">
          <p className="text-sm">{src?.note ?? "No source recorded."}</p>
          {src?.site ? <p className="mt-1 text-sm">Source: <a className="underline" href={src.site} target="_blank" rel="noreferrer">{supplier.name}</a>{src.lookup ? `, search for "${src.lookup}"` : ""}</p> : null}
          {supplier.website ? <p className="text-sm">Supplier website: <a className="underline" href={supplier.website} target="_blank" rel="noreferrer">{supplier.website}</a></p> : null}
        </Section>
      </div>

      <aside className="space-y-4 self-start lg:sticky lg:top-0">
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Investment decision</h2>
          <a className="block rounded bg-slate-900 px-3 py-2 text-center text-sm text-white" href={buildAssessUrl(webUrl, { solutionId: solution.id })}>Compare acquisition models</a>
          <p className="text-xs text-slate-500">Sends this solution and all of its offers to the financial assessment, where purchase, lease, rental and RaaS are evaluated. Nothing is calculated here.</p>
          <Link className="block rounded border border-slate-300 px-3 py-2 text-center text-sm" href={`/rfq?solutionId=${solution.id}`}>Request quote</Link>
          <Link className="block rounded border border-slate-300 px-3 py-2 text-center text-sm" href={`/compare?ids=${solution.id}`}>Add to comparison</Link>
        </div>
        {breakdown.length && withPrice ? (
          <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
            <h2 className="mb-2 font-semibold">Upfront cost structure</h2>
            <p className="mb-2 text-xs text-slate-500">{MODEL_LABEL[withPrice.acquisitionModel]} offer, illustrative</p>
            <ul className="space-y-1.5">
              {breakdown.map((b) => (
                <li key={b.category}>
                  <div className="flex justify-between"><span>{label(b.category)}</span><span>{money(b.amount, withPrice.currency)}</span></div>
                  <div className="h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded bg-slate-500" style={{ width: `${(b.amount / total) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex justify-between border-t pt-2 font-medium"><span>Total upfront</span><span>{money(total, withPrice.currency)}</span></p>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
