import Form from "next/form";
import Link from "next/link";
import { FiltersPanel } from "../../src/filters-ui";
import { activeChips, applyFilters, parseFilterState, withoutParam, type SearchParams } from "../../src/lib/filters";
import { views } from "../../src/catalogue";
import { Callout, EmptyState, LiquidButton, LiquidPill, MOTION, SectionHeader } from "../../src/design";
import { ProductCard } from "../../src/ui";

export const metadata = { title: "Explore robots | Robotics Marketplace" };

export default async function ExplorePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const f = parseFilterState(sp);
  const rows = applyFilters(f);
  const chips = activeChips(f, sp);

  return (
    <main className="space-y-8">
      <SectionHeader
        as="h1"
        size="h1"
        className={MOTION.enter}
        eyebrow={<span className="num">Catalogue · {rows.length} of {views.length} listings</span>}
        title="Explore industrial automation"
        description={<p className="text-[0.95rem]">{rows.length} of {views.length} listings. Complete solutions are deployable packages; component listings (robot arms, vehicles) still need tooling, safety and integration, so they are not equivalent products.</p>}
      />

      <Form action="/explore" className="surface-glass flex gap-2 rounded-full p-1.5">
        <label htmlFor="explore-q" className="sr-only">Search the catalogue</label>
        <input id="explore-q" name="q" defaultValue={f.q} placeholder="Search by name, manufacturer, application, or describe a need, e.g. cobot palletising 20 kg" className="field field-lg border-transparent bg-transparent shadow-none" />
        <LiquidButton variant="primary" size="lg">Search</LiquidButton>
      </Form>

      {f.interp && f.interp.notes.length ? (
        <Callout tone="accent" role="status">
          Interpreted as: {f.interp.notes.join(" · ")}{f.interp.rest ? ` · text "${f.interp.rest}"` : ""}.{" "}
          <Link className="underline" href={`?${new URLSearchParams({ q: f.q, nl: "0" }).toString()}`}>Search the exact words instead</Link>
        </Callout>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[288px_minmax(0,1fr)] xl:gap-8">
        <FiltersPanel f={f} />
        <Form action="/compare" className="min-w-0 space-y-4">
          <div className="surface-glass-dense sticky top-[var(--sticky-offset)] z-[var(--z-sticky)] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-full py-2 pl-5 pr-2 text-sm">
            <span className="num font-semibold text-fg">{rows.length} result{rows.length === 1 ? "" : "s"}</span>
            <span className="hidden text-fg-muted sm:inline">Tick 2 to 4 products to compare.</span>
            <LiquidButton variant="primary" size="sm">Compare selected</LiquidButton>
          </div>
          <p className="text-xs text-fg-muted sm:hidden">Tick 2 to 4 products to compare.</p>
          {chips.length ? (
            <div className="flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <LiquidPill key={c.label + c.href} href={c.href} selected title="Remove filter" className="min-h-0 py-1 text-xs">{c.label} <span aria-hidden="true">✕</span><span className="sr-only">(remove filter)</span></LiquidPill>
              ))}
              <Link href={withoutParam({}, "")} className="btn btn-ghost btn-sm text-xs">Clear all</Link>
            </div>
          ) : null}
          {rows.length === 0 ? (
            <EmptyState title="No listing matches these filters.">
              <p>Requirements are never relaxed automatically. Remove a filter above, or{" "}
                <Link className="underline text-fg" href="/rfq">ask suppliers directly</Link> or{" "}
                <Link className="underline text-fg" href="/match">check fit against your factory requirements</Link>.
              </p>
            </EmptyState>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{rows.map((r) => <ProductCard key={r.view.id} v={r.view} unknown={r.unknown} selectable />)}</ul>
          )}
        </Form>
      </div>
    </main>
  );
}
