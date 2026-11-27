import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getView, views, type ProductView } from "../../src/catalogue";
import { MODEL_LABEL } from "../../src/format";
import type { SearchParams } from "../../src/lib/filters";
import { createRfq, RfqInput } from "../../src/rfq";
import { BackLink } from "../../src/ui";

export const metadata = { title: "Get quotations | Robotics Marketplace" };
const field = "w-full rounded border border-slate-300 px-2 py-1.5 text-sm";
const arr = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter(Boolean);

async function submit(formData: FormData) {
  "use server";
  const text = (k: string) => String(formData.get(k) ?? "");
  const ids = formData.getAll("solutionId").map(String).filter(Boolean);
  const back = `/rfq?${ids.map((i) => `solutionId=${encodeURIComponent(i)}`).join("&")}&error=1`;
  const n = (k: string) => (text(k) ? Number(text(k)) : undefined);
  const parsed = RfqInput.safeParse({
    solutionId: ids[0] ?? "",
    alsoSolutionIds: ids.slice(1),
    offerId: text("offerId") || undefined,
    companyName: text("companyName"),
    contactName: text("contactName"),
    email: text("email"),
    country: text("country") || undefined,
    quantity: Number(text("quantity") || 1),
    message: text("message") || undefined,
    requirements: { application: text("application") || undefined, payloadKg: n("payloadKg"), throughputPerHour: n("throughputPerHour"), areaM2: n("areaM2"), region: text("region") || undefined },
  });
  if (!parsed.success) redirect(back);
  const rfq = createRfq(parsed.data);
  if ("error" in rfq) redirect(back);
  redirect(`/rfq/${rfq.id}`);
}

export default async function RfqPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const selected = arr(sp.solutionId).map(getView).filter((v): v is ProductView => !!v).slice(0, 6);
  const offerId = arr(sp.offerId)[0] ?? "";

  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <BackLink />
      <h1 className="text-2xl font-semibold tracking-tight">Get quotations</h1>
      <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">Simulated workflow: the request is recorded in this demo only and nothing is sent to any supplier. Any responses shown afterwards are illustrative, generated from catalogue data.</p>

      {selected.length === 0 ? (
        <Form action="/rfq" className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm">
          <h2 className="font-semibold">1. Select the solutions to request quotations for (up to 6)</h2>
          <ul className="max-h-96 space-y-1 overflow-y-auto">
            {views.map((v) => <li key={v.id}><label className="flex items-center gap-2"><input type="checkbox" name="solutionId" value={v.id} /> {v.name} <span className="text-xs text-slate-500">({v.supplier.name})</span></label></li>)}
          </ul>
          <button className="rounded bg-slate-900 px-4 py-2 text-white">Continue</button>
        </Form>
      ) : (
        <form action={submit} className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm">
          {sp.error ? <p className="text-red-700">Please complete all required fields with valid values.</p> : null}
          <h2 className="font-semibold">Selected solutions</h2>
          <ul className="space-y-1">
            {selected.map((v) => <li key={v.id}><input type="hidden" name="solutionId" value={v.id} /><b>{v.name}</b> <span className="text-slate-500">· {v.supplier.name}</span></li>)}
          </ul>
          <Link className="text-xs underline" href="/rfq">Change selection</Link>

          <label className="block">Preferred offer (optional)
            <select name="offerId" defaultValue={offerId} className={field}>
              <option value="">Any / not specified</option>
              {selected.flatMap((v) => v.offers.map((o) => <option key={o.id} value={o.id}>{v.name}: {MODEL_LABEL[o.acquisitionModel]}</option>))}
            </select>
          </label>

          <h2 className="pt-2 font-semibold">Requirement profile</h2>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">Application<input name="application" placeholder="e.g. palletising" className={field} /></label>
            <label className="block">Payload needed (kg)<input name="payloadKg" type="number" min="0" step="any" className={field} /></label>
            <label className="block">Throughput (units/h)<input name="throughputPerHour" type="number" min="0" step="any" className={field} /></label>
            <label className="block">Available area (m²)<input name="areaM2" type="number" min="0" step="any" className={field} /></label>
            <label className="block">Installation country (ISO)<input name="region" maxLength={2} placeholder="DE" className={field} /></label>
            <label className="block">Quantity<input name="quantity" type="number" min="1" defaultValue={1} className={field} /></label>
          </div>
          <label className="block">Further requirements<textarea name="message" rows={3} className={field} /></label>

          <h2 className="pt-2 font-semibold">Your details</h2>
          <p className="text-xs text-slate-500">Only what a supplier needs to reply. No VAT ID is required.</p>
          <label className="block">Company *<input name="companyName" required className={field} /></label>
          <label className="block">Contact name *<input name="contactName" required className={field} /></label>
          <label className="block">Email *<input name="email" type="email" required className={field} /></label>
          <label className="block">Country (ISO code)<input name="country" maxLength={2} className={field} /></label>
          <button className="rounded bg-slate-900 px-4 py-2 text-white">Submit simulated request</button>
        </form>
      )}
    </main>
  );
}
