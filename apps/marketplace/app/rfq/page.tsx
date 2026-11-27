import { redirect } from "next/navigation";
import { getSolutionDetail } from "../../src/catalogue";
import { MODEL_LABEL } from "../../src/format";
import { createRfq, RfqInput } from "../../src/rfq";
import { BackLink } from "../../src/ui";
import type { SearchParams } from "../../src/discovery";

const field = "w-full rounded border border-slate-300 px-2 py-1.5 text-sm";

async function submit(formData: FormData) {
  "use server";
  const text = (k: string) => String(formData.get(k) ?? "");
  const parsed = RfqInput.safeParse({
    solutionId: text("solutionId"),
    offerId: text("offerId") || undefined,
    companyName: text("companyName"),
    contactName: text("contactName"),
    email: text("email"),
    country: text("country") || undefined,
    quantity: Number(text("quantity") || 1),
    message: text("message") || undefined,
  });
  if (!parsed.success) redirect(`/rfq?solutionId=${encodeURIComponent(text("solutionId"))}&error=1`);
  const rfq = createRfq(parsed.data);
  if ("error" in rfq) redirect(`/rfq?solutionId=${encodeURIComponent(text("solutionId"))}&error=1`);
  redirect(`/rfq/${rfq.id}`);
}

export default async function RfqPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const solutionId = String(sp.solutionId ?? "");
  const offerId = sp.offerId ? String(sp.offerId) : "";
  const detail = getSolutionDetail(solutionId);

  return (
    <main className="mx-auto max-w-2xl space-y-4">
      <BackLink />
      <h1 className="text-2xl font-semibold tracking-tight">Request a quote</h1>
      <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">Simulated workflow: your inquiry is recorded in this demo only. Nothing is sent to {detail?.supplier.name ?? "any supplier"}.</p>
      {!detail ? <p className="text-red-700">Unknown solution.</p> : (
        <form action={submit} className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm">
          {sp.error ? <p className="text-red-700">Please complete all required fields with valid values.</p> : null}
          <input type="hidden" name="solutionId" value={detail.solution.id} />
          <p><b>{detail.solution.name}</b><br /><span className="text-slate-500">{detail.supplier.name}</span></p>
          <label className="block">Offer
            <select name="offerId" defaultValue={offerId} className={field}>
              <option value="">Any / not specified</option>
              {detail.offers.map((o) => <option key={o.id} value={o.id}>{MODEL_LABEL[o.acquisitionModel]}</option>)}
            </select>
          </label>
          <label className="block">Company *<input name="companyName" required className={field} /></label>
          <label className="block">Contact name *<input name="contactName" required className={field} /></label>
          <label className="block">Email *<input name="email" type="email" required className={field} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">Country (ISO code)<input name="country" maxLength={2} placeholder="DE" className={field} /></label>
            <label className="block">Quantity<input name="quantity" type="number" min="1" defaultValue={1} className={field} /></label>
          </div>
          <label className="block">Requirements<textarea name="message" rows={4} className={field} /></label>
          <button className="rounded bg-slate-900 px-4 py-2 text-white">Submit simulated inquiry</button>
        </form>
      )}
    </main>
  );
}
