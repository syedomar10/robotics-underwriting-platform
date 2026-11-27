import Form from "next/form";
import Link from "next/link";
import { Application } from "@robo/contracts";
import { catalogue } from "../src/catalogue";
import { discover, parseFilters, type Row, type SearchParams } from "../src/discovery";
import { MODEL_LABEL, label, money, summarizeOffer } from "../src/format";
import { Badge, ConfigBadge, DataStatusBadge, RobotGlyph, SpecSummary } from "../src/ui";

const input = "w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm";

function Card({ row }: { row: Row }) {
  const { solution, supplier, offers } = row.match;
  const priced = offers.filter((o) => o.priceStatus !== "on_request");
  const models = [...new Set(offers.map((o) => o.acquisitionModel))];
  const cheapestUpfront = priced.length ? Math.min(...priced.map((o) => summarizeOffer(o).upfront)) : undefined;
  return (
    <li className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-start justify-between gap-2">
        <label className="flex items-center gap-1.5 text-xs text-slate-500">
          <input type="checkbox" name="ids" value={solution.id} /> Compare
        </label>
        <ConfigBadge solution={solution} />
      </div>
      <RobotGlyph kind={solution.kind} />
      <p className="mt-2 text-xs uppercase tracking-wide text-slate-500">{supplier.name}</p>
      <Link href={`/solutions/${solution.id}`} className="font-semibold leading-snug hover:underline">{solution.name}</Link>
      <p className="mt-1 line-clamp-2 text-sm text-slate-600">{solution.summary}</p>
      <div className="mt-3"><SpecSummary s={solution} /></div>
      <p className="mt-3 text-xs text-slate-500">{solution.applications.map(label).join(" · ")}</p>
      {row.unknown.length ? <p className="mt-2 text-xs text-amber-700">Unpublished, cannot be checked: {row.unknown.join(", ")}</p> : null}
      <div className="mt-3 flex flex-wrap gap-1">
        {models.map((m) => <Badge key={m}>{MODEL_LABEL[m]}</Badge>)}
      </div>
      <p className="mt-2 text-sm">
        {cheapestUpfront !== undefined ? <>From <b>{money(cheapestUpfront, "EUR")}</b> upfront <span className="text-xs text-slate-500">(illustrative)</span></> : <span className="text-slate-500">Price on request</span>}
      </p>
      <div className="mt-3"><DataStatusBadge solution={solution} /></div>
    </li>
  );
}

export default async function CataloguePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const f = parseFilters(await searchParams);
  const rows = discover(f);
  const makers = catalogue.suppliers.filter((s) => catalogue.solutions.some((x) => x.supplierId === s.id));

  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Industrial robot catalogue</h1>
        <p className="text-sm text-slate-600">{rows.length} of {catalogue.solutions.length} solutions. Robot arms are components; complete cells include tooling, safety and integration.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[250px_1fr]">
        <Form action="" className="space-y-3 self-start rounded-lg border border-slate-200 bg-white p-4 text-sm">
          <label className="block">Search<input name="q" defaultValue={f.q} placeholder="Name, maker, application" className={input} /></label>
          <label className="block">Application
            <select name="app" defaultValue={f.app} className={input}>
              <option value="">All</option>
              {Application.options.map((a) => <option key={a} value={a}>{label(a)}</option>)}
            </select>
          </label>
          <label className="block">Type
            <select name="type" defaultValue={f.type} className={input}>
              <option value="">Cells and components</option>
              <option value="cell">Complete cells</option>
              <option value="component">Components (arms)</option>
            </select>
          </label>
          <label className="block">Manufacturer / supplier
            <select name="maker" defaultValue={f.maker} className={input}>
              <option value="">All</option>
              {makers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          <label className="block">Min payload (kg)<input name="minPayload" type="number" min="0" step="any" defaultValue={f.minPayload} className={input} /></label>
          <label className="block">Min reach (mm)<input name="minReach" type="number" min="0" step="any" defaultValue={f.minReach} className={input} /></label>
          <label className="block">Min throughput (units/h)<input name="minThroughput" type="number" min="0" step="any" defaultValue={f.minThroughput} className={input} /></label>
          <label className="block">Acquisition model
            <select name="model" defaultValue={f.model} className={input}>
              <option value="">Any</option>
              {Object.entries(MODEL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" name="collab" value="1" defaultChecked={f.collab} /> Collaborative only</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="strict" value="1" defaultChecked={f.strict} /> Hide products with unpublished specs</label>
          <label className="block">Sort
            <select name="sort" defaultValue={f.sort} className={input}>
              <option value="relevance">Relevance</option>
              <option value="payload">Payload</option>
              <option value="reach">Reach</option>
              <option value="name">Name</option>
            </select>
          </label>
          <div className="flex gap-2">
            <button className="rounded bg-slate-900 px-3 py-1.5 text-white">Apply</button>
            <Link href="/" className="rounded border border-slate-300 px-3 py-1.5">Reset</Link>
          </div>
        </Form>

        <Form action="/compare" className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm">
            <span className="text-slate-600">Tick products to compare side by side (2 to 4).</span>
            <button className="rounded bg-slate-900 px-3 py-1.5 text-white">Compare selected</button>
          </div>
          {rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-500">No solution matches these filters. Hard requirements are never relaxed automatically.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{rows.map((r) => <Card key={r.match.solution.id} row={r} />)}</ul>
          )}
        </Form>
      </div>
    </main>
  );
}
