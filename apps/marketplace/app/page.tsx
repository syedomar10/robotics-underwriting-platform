import Form from "next/form";
import Link from "next/link";
import { getView, views, suppliers } from "../src/catalogue";
import { t } from "../src/i18n";
import { taxonomy } from "../src/model/registry";
import { ProductCard } from "../src/ui";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";
const FEATURED = ["sol-cell-ur20-palletizing", "sol-ur20", "sol-fanuc-crx10ia", "sol-abb-irb2600", "sol-mir250", "sol-cell-weld-crx10"];

export default function Home() {
  const featured = FEATURED.map(getView).filter((v) => v !== undefined);
  const makers = suppliers.filter((s) => !s.isDemoData).map((s) => ({ s, n: views.filter((v) => v.supplierId === s.id).length })).filter((m) => m.n > 0);

  return (
    <main className="space-y-10">
      <section className="-mx-6 -mt-6 bg-slate-900 px-6 py-12 text-white">
        <div className="mx-auto max-w-3xl space-y-5 text-center">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("hero.title")}</h1>
          <p className="text-slate-300">{t("hero.subtitle")}</p>
          <Form action="/explore" className="flex gap-2">
            <input name="q" placeholder={t("hero.search")} className="w-full rounded border border-slate-600 bg-white px-3 py-2.5 text-sm text-slate-900" />
            <button className="rounded bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-500">Search</button>
          </Form>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/explore" className="rounded bg-white px-5 py-2.5 text-sm font-medium text-slate-900">{t("hero.explore")}</Link>
            <a href={`${webUrl}/automate`} className="rounded bg-white px-5 py-2.5 text-sm font-medium text-slate-900">{t("hero.find")}</a>
          </div>
          <p className="text-xs text-slate-400">Browsing, searching, filtering and comparing need no account. Prices are shown excl. VAT and always labelled: quoted, list, indicative, illustrative or on request.</p>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("home.byApplication")}</h2>
        <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {taxonomy.applications.slice(0, 11).map((a) => (
            <li key={a.id}>
              <Link href={`/explore?app=${a.id}`} className="block rounded-lg border border-slate-200 bg-white p-3 hover:border-slate-400">
                <span className="font-medium">{a.label.en}</span>
                <span className="block text-xs text-slate-500">{views.filter((v) => v.applications.includes(a.id)).length} listings</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("home.byCategory")}</h2>
        <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {taxonomy.categories.map((c) => {
            const n = views.filter((v) => v.category === c.id).length;
            return (
              <li key={c.id}>
                <Link href={`/explore?cat=${c.id}`} className="block rounded-lg border border-slate-200 bg-white p-3 hover:border-slate-400">
                  <span className="font-medium">{c.label.en}</span>
                  <span className="block text-xs text-slate-500">{n ? `${n} listings` : "No listings yet"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("home.featured")}</h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{featured.map((v) => <ProductCard key={v.id} v={v} />)}</ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("home.manufacturers")}</h2>
        <ul className="flex flex-wrap gap-2">
          {makers.map(({ s, n }) => (
            <li key={s.id}><Link href={`/explore?maker=${s.id}`} className="inline-block rounded border border-slate-200 bg-white px-3 py-1.5 text-sm hover:border-slate-400">{s.name} <span className="text-xs text-slate-500">({n})</span></Link></li>
          ))}
        </ul>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">{t("home.how")}</h2>
          <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate-700">
            <li>Browse or filter listings by application and specification.</li>
            <li>Compare 2 to 4 products, checking scope and acquisition terms.</li>
            <li>Check fit against your factory requirements.</li>
            <li>Send a quotation request, or continue to the financial assessment.</li>
          </ol>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">{t("home.transparency")}</h2>
          <p className="mt-2 text-sm text-slate-700">Every specification carries a status, from &quot;manufacturer declared&quot; to &quot;pending verification&quot;. Missing values are shown as missing, never as zero. A robot arm is never compared with a turnkey cell as if they were the same product.</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">{t("home.assessment")}</h2>
          <p className="mt-2 text-sm text-slate-700">Not sure what to automate? The assessment looks at your process first and tests whether automation is the right answer before matching products. Net present value, payback and risk are calculated by the finance engine there.</p>
          <a href={`${webUrl}/automate`} className="mt-2 inline-block text-sm font-medium underline">Start the assessment</a>
        </div>
      </section>

      <section className="rounded-lg bg-slate-900 p-6 text-white">
        <h2 className="text-lg font-semibold">{t("home.supplierCta")}</h2>
        <p className="mt-1 text-sm text-slate-300">See how listings, documentation status and quotation requests work for suppliers.</p>
        <Link href="/suppliers" className="mt-3 inline-block rounded bg-white px-4 py-2 text-sm font-medium text-slate-900">For suppliers</Link>
      </section>
    </main>
  );
}
