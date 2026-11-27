import Link from "next/link";
import { suppliers, views } from "../../src/catalogue";
import { SUPPLIER_TYPE_LABEL } from "../../src/model/labels";
import { supplierTypes } from "../../src/model/registry";
import { Badge } from "../../src/ui";
import { Callout, MOTION, SectionHeader, cn } from "../../src/design";

export const metadata = { title: "For suppliers | Robotics Marketplace" };

export default function SuppliersPage() {
  return (
    <main className="space-y-12">
      <SectionHeader as="h1" size="h1" className={MOTION.enter} eyebrow="Suppliers · Listings · Quotation requests" title="For suppliers" description={<p className="text-[0.95rem]">Manufacturers, distributors, system integrators and financing providers list products and offers, state what is documented, and receive qualified requests for quotation. Listings are ranked by technical fit, never by payment.</p>} />

      <section className={cn("grid gap-4 md:grid-cols-3", MOTION.reveal)}>
        {[
          ["Structured listings", "Each product carries its specifications with a status (manufacturer declared, pending verification, estimated) so buyers can see what is known."],
          ["Documentation passport", "Datasheets, declarations and operating instructions raise your documentation completeness score. The score measures documentation only, not conformity."],
          ["Requests for quotation", "Buyers send a standard requirement profile. You answer with scope of supply, price, delivery, warranty and contract terms."],
        ].map(([title, text]) => (
          <div key={title} className="surface-glass pad-comfortable"><h2 className="type-h3">{title}</h2><p className="mt-3 text-sm leading-relaxed text-fg-secondary">{text}</p></div>
        ))}
      </section>

      <Callout tone="warning">
        <h2 className="font-semibold">What exists in this demonstration</h2>
        <p className="mt-1">Supplier accounts, product upload, verification and quotation responses are not built. The buyer-side request for quotation is a simulated workflow: nothing is sent to a supplier, and any responses shown are illustrative. To list a product today, add a record to a file in <code>data/products</code>; the structure is documented in <code>src/model/schema.ts</code>.</p>
        <Link href="/rfq" className="mt-2 inline-block font-medium underline">Try the simulated request for quotation</Link>
      </Callout>

      <section>
        <h2 className="type-eyebrow mb-3">Supplier types</h2>
        <ul className="flex flex-wrap gap-2">{supplierTypes.types.map((t) => <li key={t}><Badge>{SUPPLIER_TYPE_LABEL[t] ?? t}</Badge></li>)}</ul>
      </section>

      <section>
        <h2 className="type-h3 mb-4">Suppliers in this catalogue</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {suppliers.map((s) => {
            const n = views.filter((v) => v.supplierId === s.id).length;
            const type = views.find((v) => v.supplierId === s.id)?.supplierType ?? supplierTypes.bySupplier[s.id] ?? "manufacturer";
            return (
              <li key={s.id} className="surface-glass-dense space-y-1 p-4 text-sm">
                <b className="text-fg">{s.name}</b> {s.isDemoData ? <Badge tone="amber">Fictitious</Badge> : null}
                <p className="text-xs text-fg-muted">{SUPPLIER_TYPE_LABEL[type] ?? type} · {s.country} · {n} listing{n === 1 ? "" : "s"}</p>
                {n ? <Link href={`/explore?maker=${s.id}`} className="btn btn-ghost btn-sm -ml-3 text-xs">View listings</Link> : null}
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
