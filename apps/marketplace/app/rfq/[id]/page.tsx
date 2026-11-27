import Link from "next/link";
import { getSolutionDetail } from "../../../src/catalogue";
import { getRfq } from "../../../src/rfq";

export const dynamic = "force-dynamic";

export default async function RfqSent({ params }: { params: Promise<{ id: string }> }) {
  const rfq = getRfq((await params).id);
  const detail = rfq && getSolutionDetail(rfq.solutionId);
  return (
    <main className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Inquiry recorded (simulated)</h1>
      <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">SIMULATED: this inquiry was stored in the demo only and was not sent to any supplier.</p>
      {!rfq || !detail ? <p>Inquiry not found. Demo inquiries live in server memory and are lost on restart.</p> : (
        <dl className="space-y-1 rounded-lg border border-slate-200 bg-white p-5 text-sm">
          <div><dt className="inline text-slate-500">Reference: </dt><dd className="inline">{rfq.id}</dd></div>
          <div><dt className="inline text-slate-500">Product: </dt><dd className="inline">{detail.solution.name} ({detail.supplier.name})</dd></div>
          <div><dt className="inline text-slate-500">Offer: </dt><dd className="inline">{rfq.offerId ?? "not specified"}</dd></div>
          <div><dt className="inline text-slate-500">Company: </dt><dd className="inline">{rfq.companyName}, {rfq.contactName}</dd></div>
          <div><dt className="inline text-slate-500">Quantity: </dt><dd className="inline">{rfq.quantity}</dd></div>
        </dl>
      )}
      <Link href="/" className="underline">Back to catalogue</Link>
    </main>
  );
}
