import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getView, views, type ProductView } from "../../src/catalogue";
import { MODEL_LABEL } from "../../src/format";
import type { SearchParams } from "../../src/lib/filters";
import { createRfq, RfqInput } from "../../src/rfq";
import { BackLink } from "../../src/ui";
import { Callout, FIELD, LiquidButton, MOTION, SectionHeader, cn } from "../../src/design";

export const metadata = { title: "Get quotations | Robotics Marketplace" };
const field = FIELD;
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
    <main className="mx-auto max-w-3xl space-y-8">
      <BackLink />
      <SectionHeader as="h1" size="h1" className={MOTION.enter} eyebrow="Request for quotation" title="Get quotations" />
      <Callout tone="warning" role="note">Simulated workflow: the request is recorded in this demo only and nothing is sent to any supplier. Any responses shown afterwards are illustrative, generated from catalogue data.</Callout>

      {selected.length === 0 ? (
        <Form action="/rfq" className="surface-glass-dense pad-comfortable space-y-4 text-sm">
          <h2 className="type-h3">1. Select the solutions to request quotations for (up to 6)</h2>
          <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto rounded-xl border border-line bg-sunken px-3 [scrollbar-width:thin]">
            {views.map((v) => <li key={v.id}><label className="check py-1.5"><input type="checkbox" name="solutionId" value={v.id} /> {v.name} <span className="text-xs text-fg-muted">({v.supplier.name})</span></label></li>)}
          </ul>
          <LiquidButton variant="primary">Continue</LiquidButton>
        </Form>
      ) : (
        <form action={submit} className="surface-glass-dense pad-comfortable space-y-5 text-sm">
          {sp.error ? <Callout tone="critical" role="alert"><span aria-hidden="true">! </span>Please complete all required fields with valid values.</Callout> : null}
          <h2 className="type-eyebrow">Selected solutions</h2>
          <ul className="space-y-1.5 text-fg-secondary">
            {selected.map((v) => <li key={v.id}><input type="hidden" name="solutionId" value={v.id} /><b className="text-fg">{v.name}</b> <span className="text-fg-muted">· {v.supplier.name}</span></li>)}
          </ul>
          <Link className="btn btn-ghost btn-sm -ml-3" href="/rfq">Change selection</Link>

          <label className="field-label">Preferred offer (optional)
            <select name="offerId" defaultValue={offerId} className={field}>
              <option value="">Any / not specified</option>
              {selected.flatMap((v) => v.offers.map((o) => <option key={o.id} value={o.id}>{v.name}: {MODEL_LABEL[o.acquisitionModel]}</option>))}
            </select>
          </label>

          <h2 className="type-eyebrow border-t border-line pt-5">Requirement profile</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field-label">Application<input name="application" placeholder="e.g. palletising" className={field} /></label>
            <label className="field-label">Payload needed (kg)<input name="payloadKg" type="number" min="0" step="any" className={field} /></label>
            <label className="field-label">Throughput (units/h)<input name="throughputPerHour" type="number" min="0" step="any" className={field} /></label>
            <label className="field-label">Available area (m²)<input name="areaM2" type="number" min="0" step="any" className={field} /></label>
            <label className="field-label">Installation country (ISO)<input name="region" maxLength={2} placeholder="DE" className={field} /></label>
            <label className="field-label">Quantity<input name="quantity" type="number" min="1" defaultValue={1} className={field} /></label>
          </div>
          <label className="field-label">Further requirements<textarea name="message" rows={3} className={field} /></label>

          <h2 className="type-eyebrow border-t border-line pt-5">Your details</h2>
          <p className="type-meta -mt-2">Only what a supplier needs to reply. No VAT ID is required.</p>
          <label className="field-label">Company *<input name="companyName" required className={field} /></label>
          <label className="field-label">Contact name *<input name="contactName" required className={field} /></label>
          <label className="field-label">Email *<input name="email" type="email" required className={field} /></label>
          <label className="field-label">Country (ISO code)<input name="country" maxLength={2} className={field} /></label>
          <div className="border-t border-line pt-5"><LiquidButton variant="primary" size="lg">Submit simulated request</LiquidButton></div>
        </form>
      )}
    </main>
  );
}
