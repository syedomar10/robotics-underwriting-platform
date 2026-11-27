/**
 * Registry-driven catalogue filtering. Filters for technical parameters are generated from
 * data/registry/parameters.json, so a new parameter becomes filterable without touching this file.
 * Unknown values are kept and flagged (never guessed) unless `strict` is set.
 */
import { views, type ProductView } from "../catalogue";
import { ACQ_LABEL } from "../model/labels";
import { applicationLabel, categoryLabel, getParameter, listingClassLabel, parameters, appliesTo, supplierTypes } from "../model/registry";
import type { ParameterDef } from "../model/schema";
import { cheapestListed, purchasePrice } from "./cost";
import { buildPassport } from "./passport";
import { interpretQuery, type Interpretation } from "./query";

export type SearchParams = Record<string, string | string[] | undefined>;

const arr = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter((x) => x !== "");
const one = (v: string | string[] | undefined) => arr(v)[0] ?? "";
const num = (v: string | string[] | undefined) => {
  const s = one(v);
  const n = Number(s.replace(",", "."));
  return s !== "" && Number.isFinite(n) && n >= 0 ? n : undefined;
};

export const SORTS = [
  { id: "relevance", label: "Relevance" },
  { id: "suitability", label: "Technical suitability" },
  { id: "price", label: "Lowest purchase price" },
  { id: "cost5y", label: "Lowest 5-year listed cost (offers covering 5 years)" },
  { id: "docs", label: "Highest documentation completeness" },
  { id: "updated", label: "Most recently updated" },
  { id: "name", label: "Name" },
] as const;
export type SortId = (typeof SORTS)[number]["id"];

export interface FilterState {
  q: string;
  literal: boolean;
  app: string[];
  cat: string[];
  cls: string[];
  maker: string[];
  stype: string[];
  model: string[];
  /** Parameter filters keyed by registry key. */
  params: Record<string, string[]>;
  maxUpfront?: number;
  maxMonthly?: number;
  minDcs?: number;
  strict: boolean;
  sort: SortId;
  interp: Interpretation | null;
}

export function parseFilterState(sp: SearchParams): FilterState {
  const q = one(sp.q).trim();
  const literal = one(sp.nl) === "0";
  const interp = q && !literal ? interpretQuery(q) : null;
  const params: Record<string, string[]> = {};
  for (const p of parameters) if (p.filter) { const v = arr(sp[`f_${p.key}`]); if (v.length) params[p.key] = v; }
  if (interp?.minPayloadKg && !params.payloadKg) params.payloadKg = [String(interp.minPayloadKg)];
  if (interp?.minReachMm && !params.reachMm) params.reachMm = [String(interp.minReachMm)];
  const sort = one(sp.sort);
  return {
    q,
    literal,
    app: [...new Set([...arr(sp.app), ...(interp?.apps ?? [])])],
    cat: [...new Set([...arr(sp.cat), ...(interp?.cats ?? [])])],
    cls: arr(sp.cls),
    maker: arr(sp.maker),
    stype: arr(sp.stype),
    model: arr(sp.model),
    params,
    maxUpfront: num(sp.maxUpfront),
    maxMonthly: num(sp.maxMonthly),
    minDcs: num(sp.minDcs),
    strict: one(sp.strict) === "1",
    sort: SORTS.some((s) => s.id === sort) ? (sort as SortId) : "relevance",
    interp,
  };
}

export interface Row {
  view: ProductView;
  unknown: string[];
  dcs: number;
  textScore: number;
}

const dcsCache = new Map<string, number>();
export const dcsOf = (v: ProductView) => {
  let s = dcsCache.get(v.id);
  if (s === undefined) { s = buildPassport(v).score; dcsCache.set(v.id, s); }
  return s;
};

function paramValue(v: ProductView, key: string) {
  return v.specs[key]?.value;
}

/** undefined = unknown, true/false = decided. */
function checkParam(v: ProductView, def: ParameterDef, wanted: string[]): boolean | undefined {
  if (!appliesTo(def, v.category)) return false;
  let actual = paramValue(v, def.key);
  if (def.key === "throughputPerHour") {
    const t = Object.values(v.throughput);
    actual = t.length ? Math.max(...t) : undefined;
  }
  if (actual === undefined) return undefined;
  const first = wanted[0] ?? "";
  const n = Number(first);
  switch (def.filter) {
    case "min": return typeof actual === "number" ? actual >= n : undefined;
    case "max": return typeof actual === "number" ? actual <= n : undefined;
    case "eq": return typeof actual === "number" ? actual === n : undefined;
    case "bool": return actual === (first === "1");
    case "enum": return typeof actual === "string" ? wanted.includes(actual) : undefined;
    case "multi": return Array.isArray(actual) ? wanted.every((w) => actual.includes(w)) : undefined;
    default: return undefined;
  }
}

function upfrontOf(v: ProductView) {
  const sums = v.offers.filter((o) => o.charges.length).map((o) => o.charges.filter((c) => c.timing === "one_time" && !c.refundable).reduce((a, c) => a + c.amount.amount, 0));
  return sums.length ? Math.min(...sums) : undefined;
}
function monthlyOf(v: ProductView) {
  const sums = v.offers.filter((o) => o.charges.length).map((o) => o.charges.filter((c) => c.timing === "monthly").reduce((a, c) => a + c.amount.amount, 0)).filter((s) => s > 0);
  return sums.length ? Math.min(...sums) : undefined;
}

function textScore(v: ProductView, rest: string): number {
  if (!rest) return 0;
  const hay = [v.name, v.supplier.name, v.summary, v.category, ...v.applications].join(" ").toLowerCase().replaceAll("_", " ");
  const words = rest.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.every((w) => hay.includes(w))) return -1;
  return words.reduce((a, w) => a + (v.name.toLowerCase().includes(w) ? 3 : 1), 0);
}

export function applyFilters(f: FilterState, pool: ProductView[] = views): Row[] {
  const rest = f.interp ? f.interp.rest : f.q;
  const rows: Row[] = [];
  for (const v of pool) {
    const ts = textScore(v, rest);
    if (ts < 0) continue;
    if (f.app.length && !f.app.some((a) => v.applications.includes(a))) continue;
    if (f.cat.length && !f.cat.includes(v.category)) continue;
    if (f.cls.length && !f.cls.includes(v.listingClass)) continue;
    if (f.maker.length && !f.maker.includes(v.supplierId)) continue;
    if (f.stype.length && !f.stype.includes(v.supplierType)) continue;
    if (f.model.length && !v.offers.some((o) => f.model.includes(o.acquisitionModel))) continue;

    const unknown: string[] = [];
    let ok = true;
    for (const [key, wanted] of Object.entries(f.params)) {
      const def = getParameter(key);
      if (!def) continue;
      const r = checkParam(v, def, wanted);
      if (r === false) { ok = false; break; }
      if (r === undefined) unknown.push(def.label.en.toLowerCase());
    }
    if (!ok) continue;
    if (f.maxUpfront !== undefined) {
      const u = upfrontOf(v);
      if (u === undefined) unknown.push("price"); else if (u > f.maxUpfront) continue;
    }
    if (f.maxMonthly !== undefined) {
      const m = monthlyOf(v);
      if (m === undefined) unknown.push("monthly price"); else if (m > f.maxMonthly) continue;
    }
    const dcs = dcsOf(v);
    if (f.minDcs !== undefined && dcs < f.minDcs) continue;
    if (f.strict && unknown.length) continue;
    rows.push({ view: v, unknown: [...new Set(unknown)], dcs, textScore: ts });
  }
  return sortRows(rows, f);
}

const classRank: Record<string, number> = { complete_solution: 0, configurable_solution: 1, component: 2 };

function sortRows(rows: Row[], f: FilterState): Row[] {
  const byName = (a: Row, b: Row) => a.view.name.localeCompare(b.view.name);
  const priceKey = (r: Row, fn: (v: ProductView) => number | undefined) => fn(r.view) ?? Number.POSITIVE_INFINITY;
  const base = (a: Row, b: Row) => Number(a.view.lifecycle === "discontinued") - Number(b.view.lifecycle === "discontinued") || a.unknown.length - b.unknown.length || (classRank[a.view.listingClass] ?? 3) - (classRank[b.view.listingClass] ?? 3) || byName(a, b);
  const sorters: Record<SortId, (a: Row, b: Row) => number> = {
    relevance: (a, b) => b.textScore - a.textScore || base(a, b),
    suitability: base,
    price: (a, b) => priceKey(a, (v) => purchasePrice(v.offers)) - priceKey(b, (v) => purchasePrice(v.offers)) || byName(a, b),
    cost5y: (a, b) => priceKey(a, (v) => cheapestListed(v.offers)) - priceKey(b, (v) => cheapestListed(v.offers)) || byName(a, b),
    docs: (a, b) => b.dcs - a.dcs || byName(a, b),
    updated: (a, b) => b.view.updatedAt.localeCompare(a.view.updatedAt) || byName(a, b),
    name: byName,
  };
  return [...rows].sort(sorters[f.sort]);
}

// ---- facets (which filters to show) ----

export interface Facet {
  def: ParameterDef;
  options?: string[];
}

/** Filters relevant to the selected categories that have data on at least one product in that scope. */
export function facetsFor(f: FilterState): Facet[] {
  const scope = views.filter((v) => !f.cat.length || f.cat.includes(v.category));
  return parameters
    .filter((p) => p.filter !== null && scope.some((v) => appliesTo(p, v.category)))
    .flatMap((p) => {
      const present = scope.filter((v) => appliesTo(p, v.category) && (paramValue(v, p.key) !== undefined || (p.key === "throughputPerHour" && Object.keys(v.throughput).length)));
      if (!present.length) return [];
      if (p.filter === "enum") return [{ def: p, options: [...new Set(present.map((v) => String(paramValue(v, p.key))))].sort() }];
      if (p.filter === "multi") {
        const used = new Set(present.flatMap((v) => (paramValue(v, p.key) as string[] | undefined) ?? []));
        return [{ def: p, options: (p.options ?? []).filter((o) => used.has(o)) }];
      }
      return [{ def: p }];
    });
}

// ---- chips ----

export interface Chip { label: string; href: string }

export function withoutParam(sp: SearchParams, key: string, value?: string): string {
  const qs = new URLSearchParams();
  for (const [k, raw] of Object.entries(sp)) {
    for (const v of arr(raw)) {
      if (k === key && (value === undefined || v === value)) continue;
      qs.append(k, v);
    }
  }
  const s = qs.toString();
  return s ? `?${s}` : "?";
}

export function activeChips(f: FilterState, sp: SearchParams): Chip[] {
  const chips: Chip[] = [];
  if (f.q) chips.push({ label: `"${f.q}"`, href: withoutParam(sp, "q") });
  for (const a of arr(sp.app)) chips.push({ label: applicationLabel(a), href: withoutParam(sp, "app", a) });
  for (const c of arr(sp.cat)) chips.push({ label: categoryLabel(c), href: withoutParam(sp, "cat", c) });
  for (const c of f.cls) chips.push({ label: listingClassLabel(c), href: withoutParam(sp, "cls", c) });
  for (const m of f.maker) chips.push({ label: views.find((v) => v.supplierId === m)?.supplier.name ?? m, href: withoutParam(sp, "maker", m) });
  for (const t of f.stype) chips.push({ label: t.replaceAll("_", " "), href: withoutParam(sp, "stype", t) });
  for (const m of f.model) chips.push({ label: ACQ_LABEL[m] ?? m, href: withoutParam(sp, "model", m) });
  for (const [key, wanted] of Object.entries(f.params)) {
    const def = getParameter(key);
    if (!def) continue;
    const prefix = def.filter === "min" ? "≥ " : def.filter === "max" ? "≤ " : "";
    for (const w of wanted) {
      if (f.interp && (key === "payloadKg" || key === "reachMm") && !arr(sp[`f_${key}`]).length) continue;
      chips.push({ label: `${def.label.en} ${prefix}${def.kind === "boolean" ? "yes" : w}${def.unit ? ` ${def.unit}` : ""}`, href: withoutParam(sp, `f_${key}`, w) });
    }
  }
  if (f.maxUpfront !== undefined) chips.push({ label: `Upfront ≤ € ${f.maxUpfront}`, href: withoutParam(sp, "maxUpfront") });
  if (f.maxMonthly !== undefined) chips.push({ label: `Monthly ≤ € ${f.maxMonthly}`, href: withoutParam(sp, "maxMonthly") });
  if (f.minDcs !== undefined) chips.push({ label: `Documentation ≥ ${f.minDcs}%`, href: withoutParam(sp, "minDcs") });
  if (f.strict) chips.push({ label: "Hide unpublished specs", href: withoutParam(sp, "strict") });
  return chips;
}

export const supplierTypeOptions = supplierTypes.types;
