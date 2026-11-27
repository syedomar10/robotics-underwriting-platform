import Link from "next/link";
import { getView } from "../../../src/catalogue";
import { MODEL_LABEL, money } from "../../../src/format";
import { getRfq, simulateResponses } from "../../../src/rfq";

export const dynamic = "force-dynamic";

export default async function RfqSent({ params }: { params: Promise<{ id: string }> }) {
  const rfq = getRfq((await params).id);
  const responses = rfq ? simulateResponses(rfq) : [];
  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Request recorded (simulated)</h1>
      <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">SIMULATED: stored in the demo only and not sent to any supplier. The responses below are illustrative, generated from catalogue offers. They are not supplier quotations.</p>
      {!rfq ? <p>Request not found. Demo requests live in server memory and are lost on restart.</p> : (
        <>
          <dl className="space-y-1 rounded-lg border border-slate-200 bg-white p-5 text-sm">
            <div><dt className="inline text-slate-500">Reference: </dt><dd className="inline">{rfq.id}</dd></div>
            <div><dt className="inline text-slate-500">Products: </dt><dd className="inline">{rfq.solutionIds.map((id) => getView(id)?.name ?? id).join("; ")}</dd></div>
            <div><dt className="inline text-slate-500">Company: </dt><dd className="inline">{rfq.companyName}, {rfq.contactName}</dd></div>
            <div><dt className="inline text-slate-500">Quantity: </dt><dd className="inline">{rfq.quantity}</dd></div>
          </dl>
          <h2 className="font-semibold">Illustrative supplier responses</h2>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[680px] text-sm">
              <thead><tr className="border-b border-slate-200 text-left align-top"><th className="w-36 p-3" />{responses.map((r) => <th key={r.solutionId} className="p-3"><span className="text-xs font-normal uppercase text-slate-500">{r.supplierName}</span><br />{getView(r.solutionId)?.name}</th>)}</tr></thead>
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
                  <tr key={name} className="border-b border-slate-100 align-top"><td className="p-3 text-slate-500">{name}</td>{responses.map((r) => <td key={r.solutionId} className="p-3 text-xs">{f(r)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Link href="/explore" className="underline">Back to catalogue</Link>
    </main>
  );
}
