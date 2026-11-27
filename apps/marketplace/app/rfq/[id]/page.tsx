import Link from "next/link";
import { getView } from "../../../src/catalogue";
import { MODEL_LABEL, money } from "../../../src/format";
import { getRfq, simulateResponses } from "../../../src/rfq";
import { Callout, MOTION, SectionHeader } from "../../../src/design";

export const dynamic = "force-dynamic";

export default async function RfqSent({ params }: { params: Promise<{ id: string }> }) {
  const rfq = getRfq((await params).id);
  const responses = rfq ? simulateResponses(rfq) : [];
  return (
    <main className="space-y-8">
      <SectionHeader as="h1" size="h1" className={MOTION.enter} eyebrow="Request for quotation" title="Request recorded (simulated)" />
      <Callout tone="warning" role="note">SIMULATED: stored in the demo only and not sent to any supplier. The responses below are illustrative, generated from catalogue offers. They are not supplier quotations.</Callout>
      {!rfq ? <p>Request not found. Demo requests live in server memory and are lost on restart.</p> : (
        <>
          <dl className="surface-glass-dense pad-comfortable num space-y-1.5 text-sm text-fg">
            <div><dt className="inline text-fg-muted">Reference: </dt><dd className="inline">{rfq.id}</dd></div>
            <div><dt className="inline text-fg-muted">Products: </dt><dd className="inline">{rfq.solutionIds.map((id) => getView(id)?.name ?? id).join("; ")}</dd></div>
            <div><dt className="inline text-fg-muted">Company: </dt><dd className="inline">{rfq.companyName}, {rfq.contactName}</dd></div>
            <div><dt className="inline text-fg-muted">Quantity: </dt><dd className="inline">{rfq.quantity}</dd></div>
          </dl>
          <h2 className="type-h3">Illustrative supplier responses</h2>
          <div className="surface-glass-dense scroll-x p-0">
            <table className="data-table min-w-[680px]">
              <thead><tr><th className="sticky-col w-36"><span className="sr-only">Attribute</span></th>{responses.map((r) => <th scope="col" key={r.solutionId}><span className="type-eyebrow font-normal">{r.supplierName}</span><br />{getView(r.solutionId)?.name}</th>)}</tr></thead>
              <tbody>
                {([
                  ["Status", (r) => (r.status === "illustrative_quotation" ? "Illustrative quotation" : "Awaiting supplier")],
                  ["Model", (r) => (r.model ? MODEL_LABEL[r.model] ?? r.model : "n/a")],
                  ["Price", (r) => (r.currency && r.upfront !== undefined ? `${money(r.upfront, r.currency)} one-time${r.monthly ? ` + ${money(r.monthly, r.currency)}/month` : ""}` : "On request")],
                  ["5-year listed total", (r) => (r.currency && r.fiveYearListed !== undefined ? money(r.fiveYearListed, r.currency) : "n/a")],
                  ["Delivery", (r) => r.delivery],
                  ["Warranty", (r) => r.warranty],
                  ["Maintenance", (r) => r.maintenance],
                  ["Contract", (r) => r.contract],
                  ["Scope of supply", (r) => r.scope.join("; ") || "To be quoted"],
                  ["Exclusions", (r) => r.exclusions.join("; ") || "None stated"],
                  ["Note", (r) => r.note],
                ] as [string, (r: ReturnType<typeof simulateResponses>[number]) => string][]).map(([name, f]) => (
                  <tr key={name}><th scope="row" className="sticky-col font-normal text-fg-muted">{name}</th>{responses.map((r) => <td key={r.solutionId} className="text-xs text-fg-secondary">{f(r)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Link href="/explore" className="btn btn-secondary">Back to catalogue</Link>
    </main>
  );
}
