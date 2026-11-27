import Form from "next/form";
import Link from "next/link";
import { FiltersPanel } from "../../src/filters-ui";
import { activeChips, applyFilters, parseFilterState, withoutParam, type SearchParams } from "../../src/lib/filters";
import { views } from "../../src/catalogue";
import { ProductCard } from "../../src/ui";

export const metadata = { title: "Explore robots | Robotics Marketplace" };

export default async function ExplorePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const f = parseFilterState(sp);
  const rows = applyFilters(f);
  const chips = activeChips(f, sp);

  return (
    <main className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Explore industrial automation</h1>
        <p className="text-sm text-slate-600">
          {rows.length} of {views.length} listings. Complete solutions are deployable packages; component listings (robot arms, vehicles) still need tooling, safety and integration, so they are not equivalent products.
        </p>
      </div>

      <Form action="/explore" className="flex gap-2">
        <input name="q" defaultValue={f.q} placeholder="Search by name, manufacturer, application, or describe a need, e.g. cobot palletising 20 kg" className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm" />
        <button className="rounded bg-slate-900 px-4 py-2 text-sm text-white">Search</button>
      </Form>

      {f.interp && f.interp.notes.length ? (
        <p className="rounded border border-sky-200 bg-sky-50 p-2 text-sm text-sky-900">
          Interpreted as: {f.interp.notes.join(" · ")}{f.interp.rest ? ` · text "${f.interp.rest}"` : ""}.{" "}
          <Link className="underline" href={`?${new URLSearchParams({ q: f.q, nl: "0" }).toString()}`}>Search the exact words instead</Link>
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <FiltersPanel f={f} />
        <Form action="/compare" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm">
            <span className="font-medium">{rows.length} result{rows.length === 1 ? "" : "s"}</span>
            <span className="text-slate-500">Tick 2 to 4 products to compare.</span>
            <button className="rounded bg-slate-900 px-3 py-1.5 text-white">Compare selected</button>
          </div>
          {chips.length ? (
            <div className="flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <Link key={c.label + c.href} href={c.href} className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs hover:bg-slate-100" title="Remove filter">{c.label} ✕</Link>
              ))}
              <Link href={withoutParam({}, "")} className="text-xs underline">Clear all</Link>
            </div>
          ) : null}
          {rows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
              <p className="font-medium">No listing matches these filters.</p>
              <p className="mt-1 text-sm">Requirements are never relaxed automatically. Remove a filter above, or{" "}
                <Link className="underline" href="/rfq">ask suppliers directly</Link> or{" "}
                <Link className="underline" href="/match">check fit against your factory requirements</Link>.
              </p>
            </div>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{rows.map((r) => <ProductCard key={r.view.id} v={r.view} unknown={r.unknown} selectable />)}</ul>
          )}
        </Form>
      </div>
    </main>
  );
}
