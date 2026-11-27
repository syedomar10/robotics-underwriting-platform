import Link from "next/link";
import { suppliers, views } from "../../src/catalogue";
import { SUPPLIER_TYPE_LABEL } from "../../src/model/labels";
import { supplierTypes } from "../../src/model/registry";
import { Badge } from "../../src/ui";

export const metadata = { title: "For suppliers | Robotics Marketplace" };

export default function SuppliersPage() {
  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">For suppliers</h1>
        <p className="max-w-3xl text-sm text-slate-600">Manufacturers, distributors, system integrators and financing providers list products and offers, state what is documented, and receive qualified requests for quotation. Listings are ranked by technical fit, never by payment.</p>
      </div>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          ["Structured listings", "Each product carries its specifications with a status (manufacturer declared, pending verification, estimated) so buyers can see what is known."],
          ["Documentation passport", "Datasheets, declarations and operating instructions raise your documentation completeness score. The score measures documentation only, not conformity."],
          ["Requests for quotation", "Buyers send a standard requirement profile. You answer with scope of supply, price, delivery, warranty and contract terms."],
        ].map(([title, text]) => (
          <div key={title} className="rounded-lg border border-slate-200 bg-white p-4"><h2 className="font-semibold">{title}</h2><p className="mt-1 text-sm text-slate-600">{text}</p></div>
        ))}
      </section>

      <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <h2 className="font-semibold">What exists in this demonstration</h2>
        <p className="mt-1">Supplier accounts, product upload, verification and quotation responses are not built. The buyer-side request for quotation is a simulated workflow: nothing is sent to a supplier, and any responses shown are illustrative. To list a product today, add a record to a file in <code>data/products</code>; the structure is documented in <code>src/model/schema.ts</code>.</p>
        <Link href="/rfq" className="mt-2 inline-block font-medium underline">Try the simulated request for quotation</Link>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Supplier types</h2>
        <ul className="flex flex-wrap gap-2">{supplierTypes.types.map((t) => <li key={t}><Badge>{SUPPLIER_TYPE_LABEL[t] ?? t}</Badge></li>)}</ul>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Suppliers in this catalogue</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {suppliers.map((s) => {
            const n = views.filter((v) => v.supplierId === s.id).length;
            const type = views.find((v) => v.supplierId === s.id)?.supplierType ?? supplierTypes.bySupplier[s.id] ?? "manufacturer";
            return (
              <li key={s.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                <b>{s.name}</b> {s.isDemoData ? <Badge tone="amber">Fictitious</Badge> : null}
                <p className="text-xs text-slate-500">{SUPPLIER_TYPE_LABEL[type] ?? type} · {s.country} · {n} listing{n === 1 ? "" : "s"}</p>
                {n ? <Link href={`/explore?maker=${s.id}`} className="text-xs underline">View listings</Link> : null}
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
