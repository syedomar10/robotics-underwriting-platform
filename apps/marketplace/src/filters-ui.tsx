/** Filter sidebar. Parameter filters are generated from the registry via facetsFor(), so they adapt to the selected category. */
import Form from "next/form";
import Link from "next/link";
import { views } from "./catalogue";
import { ACQ_LABEL, SUPPLIER_TYPE_LABEL } from "./model/labels";
import { facetsFor, SORTS, type FilterState } from "./lib/filters";
import { taxonomy, supplierTypes } from "./model/registry";
import { FIELD, LiquidButton } from "./design";

const input = FIELD;

function Group({ title, children, open = false }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="disclosure border-b border-line py-3 last:border-b-0">
      <summary className="type-eyebrow min-h-8 text-fg-secondary hover:text-fg">{title}</summary>
      <div className="mt-2 space-y-1.5 text-sm">{children}</div>
    </details>
  );
}

function Checks({ name, options, selected }: { name: string; options: { value: string; label: string }[]; selected: string[] }) {
  return (
    <>
      {options.map((o) => (
        <label key={o.value} className="check">
          <input type="checkbox" name={name} value={o.value} defaultChecked={selected.includes(o.value)} /> {o.label}
        </label>
      ))}
    </>
  );
}

function FilterForm({ f }: { f: FilterState }) {
  const facets = facetsFor(f);
  const makers = [...new Map(views.map((v) => [v.supplierId, v.supplier.name])).entries()];
  const hide = (cat: string) => (f.cat.length === 0 ? false : !f.cat.includes(cat));
  void hide;
  return (
    <Form action="/explore" className="text-sm">
      {f.q ? <input type="hidden" name="q" value={f.q} /> : null}
      {f.literal ? <input type="hidden" name="nl" value="0" /> : null}
      <Group title="Application" open>
        <Checks name="app" selected={f.app} options={taxonomy.applications.map((a) => ({ value: a.id, label: a.label.en }))} />
      </Group>
      <Group title="Robot category" open>
        <Checks name="cat" selected={f.cat} options={taxonomy.categories.map((c) => ({ value: c.id, label: c.label.en }))} />
      </Group>
      <Group title="Listing type" open>
        <Checks name="cls" selected={f.cls} options={taxonomy.listingClasses.map((c) => ({ value: c.id, label: c.label.en }))} />
      </Group>
      <Group title="Technical and production" open>
        {facets.length === 0 ? <p className="type-meta">No technical filters for this selection.</p> : null}
        {facets.map(({ def, options }) => {
          const cur = f.params[def.key] ?? [];
          const name = `f_${def.key}`;
          const label = `${def.label.en}${def.unit ? ` (${def.unit})` : ""}`;
          if (def.filter === "min" || def.filter === "max" || def.filter === "eq")
            return (
              <label key={def.key} className="field-label">
                {def.filter === "min" ? "Min " : def.filter === "max" ? "Max " : ""}
                {label}
                <input name={name} type="number" min="0" step="any" defaultValue={cur[0]} className={input} />
              </label>
            );
          if (def.filter === "bool")
            return (
              <label key={def.key} className="check">
                <input type="checkbox" name={name} value="1" defaultChecked={cur[0] === "1"} /> {def.label.en}
              </label>
            );
          return (
            <fieldset key={def.key} className="space-y-0.5 pt-1">
              <legend className="field-label mb-1">{label}</legend>
              <Checks name={name} selected={cur} options={(options ?? []).map((o) => ({ value: o, label: o }))} />
            </fieldset>
          );
        })}
      </Group>
      <Group title="Commercial model and budget">
        <Checks name="model" selected={f.model} options={Object.entries(ACQ_LABEL).map(([value, label]) => ({ value, label }))} />
        <label className="field-label pt-1">Max upfront investment (€)<input name="maxUpfront" type="number" min="0" step="any" defaultValue={f.maxUpfront} className={input} /></label>
        <label className="field-label">Max monthly expenditure (€)<input name="maxMonthly" type="number" min="0" step="any" defaultValue={f.maxMonthly} className={input} /></label>
      </Group>
      <Group title="Supplier">
        <Checks name="stype" selected={f.stype} options={supplierTypes.types.map((t) => ({ value: t, label: SUPPLIER_TYPE_LABEL[t] ?? t }))} />
        <Checks name="maker" selected={f.maker} options={makers.map(([value, label]) => ({ value, label }))} />
      </Group>
      <Group title="Documentation">
        <label className="field-label">Min documentation completeness (%)<input name="minDcs" type="number" min="0" max="100" defaultValue={f.minDcs} className={input} /></label>
      </Group>
      <div className="space-y-3 border-t border-line pt-4">
        <label className="check"><input type="checkbox" name="strict" value="1" defaultChecked={f.strict} /> Hide products with unpublished specs</label>
        <label className="field-label">Sort
          <select name="sort" defaultValue={f.sort} className={input}>{SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
        </label>
        <div className="flex gap-2 pt-1">
          <LiquidButton variant="primary" size="sm" className="flex-1">Apply filters</LiquidButton>
          <Link href="/explore" className="btn btn-secondary btn-sm">Reset</Link>
        </div>
      </div>
    </Form>
  );
}

/** Desktop sidebar plus mobile drawer (a native <details>, so it works without JavaScript). */
export function FiltersPanel({ f }: { f: FilterState }) {
  return (
    <>
      <details className="disclosure surface-glass-dense px-4 py-3 lg:hidden">
        <summary className="min-h-9 text-sm font-semibold">Filters</summary>
        <div className="mt-2"><FilterForm f={f} /></div>
      </details>
      <aside aria-label="Filters" className="surface-glass-dense sticky top-[var(--sticky-offset)] hidden max-h-[calc(100vh-var(--nav-height)-1.5rem)] self-start overflow-y-auto px-4 py-2 [scrollbar-width:thin] lg:block"><FilterForm f={f} /></aside>
    </>
  );
}
