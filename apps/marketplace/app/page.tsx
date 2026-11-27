import Form from "next/form";
import Link from "next/link";
import { getView, views, suppliers } from "../src/catalogue";
import { FIELD_LG, LiquidAnchor, LiquidButton, LiquidLink, MOTION, SectionHeader, SurfacePanel, cn } from "../src/design";
import { t } from "../src/i18n";
import { taxonomy } from "../src/model/registry";
import { ProductCard } from "../src/ui";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";
const FEATURED = ["sol-cell-ur20-palletizing", "sol-ur20", "sol-fanuc-crx10ia", "sol-abb-irb2600", "sol-mir250", "sol-cell-weld-crx10"];

/** Browse tile: label + count, links into the filtered catalogue. */
function BrowseTile({ href, title, meta, index }: { href: string; title: string; meta: string; index: number }) {
  return (
    <li>
      <Link href={href} className={cn("surface-glass-dense group flex h-full items-center justify-between gap-4 px-4 py-3.5", MOTION.lift)}>
        <span className="min-w-0">
          <span className="block font-medium leading-snug text-fg">{title}</span>
          <span className="num block text-xs text-fg-muted">{meta}</span>
        </span>
        <span className="type-eyebrow shrink-0 text-fg-faint transition-colors group-hover:text-accent" aria-hidden="true">{String(index + 1).padStart(2, "0")} →</span>
      </Link>
    </li>
  );
}

export default function Home() {
  const featured = FEATURED.map(getView).filter((v) => v !== undefined);
  const makers = suppliers.filter((s) => !s.isDemoData).map((s) => ({ s, n: views.filter((v) => v.supplierId === s.id).length })).filter((m) => m.n > 0);

  return (
    <main className="space-y-24 sm:space-y-32">
      <section className="relative -mx-[var(--gutter)] px-[var(--gutter)] pb-6 pt-12 sm:pt-20">
        <div className="grid-hairline pointer-events-none absolute inset-0 -top-28" aria-hidden="true" />
        <div className="relative mx-auto max-w-5xl space-y-8 text-center">
          <p className={cn("type-eyebrow", MOTION.enter)}>Independent · Industrial automation · Excl. VAT, always labelled</p>
          <h1 className={cn("type-display mx-auto max-w-[14ch]", MOTION.enter)}>{t("hero.title")}</h1>
          <p className={cn("type-lead mx-auto max-w-2xl", MOTION.enterDelayed)}>{t("hero.subtitle")}</p>
          <Form action="/explore" className={cn("surface-glass mx-auto flex max-w-3xl gap-2 rounded-full p-2", MOTION.enterDelayed)}>
            <label htmlFor="hero-q" className="sr-only">{t("hero.search")}</label>
            <input id="hero-q" name="q" placeholder={t("hero.search")} className={cn(FIELD_LG, "border-transparent bg-transparent shadow-none")} />
            <LiquidButton variant="primary" size="lg">Search</LiquidButton>
          </Form>
          <div className={cn("flex flex-wrap justify-center gap-3", MOTION.enterDelayed)}>
            <LiquidLink href="/explore" variant="secondary" size="lg">{t("hero.explore")}</LiquidLink>
            <LiquidAnchor href={`${webUrl}/automate`} variant="secondary" size="lg">{t("hero.find")}</LiquidAnchor>
          </div>
          <p className="mx-auto max-w-2xl text-xs text-fg-muted">Browsing, searching, filtering and comparing need no account. Prices are shown excl. VAT and always labelled: quoted, list, indicative, illustrative or on request.</p>
        </div>
      </section>

      <section className={cn("space-y-8", MOTION.reveal)}>
        <SectionHeader eyebrow="01 · Applications" title={t("home.byApplication")} />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {taxonomy.applications.slice(0, 11).map((a, i) => (
            <BrowseTile key={a.id} index={i} href={`/explore?app=${a.id}`} title={a.label.en} meta={`${views.filter((v) => v.applications.includes(a.id)).length} listings`} />
          ))}
        </ul>
      </section>

      <section className={cn("space-y-8", MOTION.reveal)}>
        <SectionHeader eyebrow="02 · Categories" title={t("home.byCategory")} />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {taxonomy.categories.map((c, i) => {
            const n = views.filter((v) => v.category === c.id).length;
            return <BrowseTile key={c.id} index={i} href={`/explore?cat=${c.id}`} title={c.label.en} meta={n ? `${n} listings` : "No listings yet"} />;
          })}
        </ul>
      </section>

      <section className={cn("space-y-8", MOTION.reveal)}>
        <SectionHeader eyebrow="03 · Featured" title={t("home.featured")} />
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{featured.map((v) => <ProductCard key={v.id} v={v} />)}</ul>
      </section>

      <section className={cn("space-y-8", MOTION.reveal)}>
        <SectionHeader eyebrow="04 · Providers" title={t("home.manufacturers")} />
        <ul className="flex flex-wrap gap-2">
          {makers.map(({ s, n }) => (
            <li key={s.id}><Link href={`/explore?maker=${s.id}`} className="pill">{s.name} <span className="num text-xs text-fg-muted">({n})</span></Link></li>
          ))}
        </ul>
      </section>

      <SurfacePanel as="section" surface="editorial" density="none" className={cn("grid gap-px overflow-hidden md:grid-cols-3", MOTION.reveal)}>
        <div className="p-7 sm:p-9">
          <p className="type-eyebrow">Process</p>
          <h2 className="type-h3 mt-3">{t("home.how")}</h2>
          <ol className="mt-4 space-y-2.5 text-sm text-fg-secondary">
            {["Browse or filter listings by application and specification.", "Compare 2 to 4 products, checking scope and acquisition terms.", "Check fit against your factory requirements.", "Send a quotation request, or continue to the financial assessment."].map((step, i) => (
              <li key={step} className="flex gap-3"><span className="type-eyebrow num mt-0.5 shrink-0">{String(i + 1).padStart(2, "0")}</span><span>{step}</span></li>
            ))}
          </ol>
        </div>
        <div className="border-t border-line p-7 sm:p-9 md:border-l md:border-t-0">
          <p className="type-eyebrow">Transparency</p>
          <h2 className="type-h3 mt-3">{t("home.transparency")}</h2>
          <p className="mt-4 text-sm leading-relaxed text-fg-secondary">Every specification carries a status, from &quot;manufacturer declared&quot; to &quot;pending verification&quot;. Missing values are shown as missing, never as zero. A robot arm is never compared with a turnkey cell as if they were the same product.</p>
        </div>
        <div className="border-t border-line p-7 sm:p-9 md:border-l md:border-t-0">
          <p className="type-eyebrow">Assessment</p>
          <h2 className="type-h3 mt-3">{t("home.assessment")}</h2>
          <p className="mt-4 text-sm leading-relaxed text-fg-secondary">Not sure what to automate? The assessment looks at your process first and tests whether automation is the right answer before matching products. Net present value, payback and risk are calculated by the finance engine there.</p>
          <LiquidAnchor href={`${webUrl}/automate`} variant="primary" size="sm" className="mt-5">Start the assessment</LiquidAnchor>
        </div>
      </SurfacePanel>

      <SurfacePanel as="section" surface="glass" density="none" radius="panel" className={cn("flex flex-col items-start justify-between gap-6 p-8 sm:flex-row sm:items-center sm:p-10", MOTION.reveal)}>
        <div className="space-y-2">
          <h2 className="type-title">{t("home.supplierCta")}</h2>
          <p className="text-sm text-fg-secondary">See how listings, documentation status and quotation requests work for suppliers.</p>
        </div>
        <LiquidLink href="/suppliers" variant="primary">For suppliers</LiquidLink>
      </SurfacePanel>
    </main>
  );
}
