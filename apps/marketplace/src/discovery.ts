/** UI-side filtering for the catalogue page. Unknown specs are kept and flagged unless `strict` is set. */
import type { AcquisitionModel, SolutionMatch } from "@robo/contracts";
import { catalogue } from "./catalogue";

export type SearchParams = Record<string, string | string[] | undefined>;

export interface Filters {
  q: string;
  app: string;
  type: "" | "cell" | "component";
  maker: string;
  minPayload?: number;
  minReach?: number;
  minThroughput?: number;
  collab: boolean;
  model: "" | AcquisitionModel;
  strict: boolean;
  sort: "relevance" | "payload" | "reach" | "name";
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const num = (v: string | string[] | undefined) => {
  const n = Number(one(v));
  return one(v) !== "" && Number.isFinite(n) && n > 0 ? n : undefined;
};

export function parseFilters(sp: SearchParams): Filters {
  const type = one(sp.type);
  const model = one(sp.model);
  const sort = one(sp.sort);
  return {
    q: one(sp.q).trim(),
    app: one(sp.app),
    type: type === "cell" || type === "component" ? type : "",
    maker: one(sp.maker),
    minPayload: num(sp.minPayload),
    minReach: num(sp.minReach),
    minThroughput: num(sp.minThroughput),
    collab: one(sp.collab) === "1",
    model: model === "purchase" || model === "lease" || model === "rental" || model === "raas" ? model : "",
    strict: one(sp.strict) === "1",
    sort: sort === "payload" || sort === "reach" || sort === "name" ? sort : "relevance",
  };
}

export interface Row {
  match: SolutionMatch;
  /** Filter criteria that could not be checked because the specification is unpublished. */
  unknown: string[];
}

const bestThroughput = (m: SolutionMatch, app: string) => {
  const t = m.solution.capabilities.throughputPerHour as Record<string, number> | undefined;
  if (!t) return undefined;
  const values = app ? [t[app]] : Object.values(t);
  const defined = values.filter((v): v is number => v !== undefined);
  return defined.length ? Math.max(...defined) : undefined;
};

export function discover(f: Filters): Row[] {
  const rows: Row[] = [];
  const needle = f.q.toLowerCase();
  for (const solution of catalogue.solutions) {
    const supplier = catalogue.suppliers.find((s) => s.id === solution.supplierId);
    if (!supplier) continue;
    const offers = catalogue.offers.filter((o) => o.solutionId === solution.id);
    const match: SolutionMatch = { solution, supplier, offers, unverifiedConstraints: [] };
    const caps = solution.capabilities;

    if (needle) {
      const hay = [solution.name, supplier.name, solution.summary, solution.kind, ...solution.applications].join(" ").toLowerCase().replaceAll("_", " ");
      if (!needle.split(/\s+/).every((w) => hay.includes(w))) continue;
    }
    if (f.app && !solution.applications.includes(f.app as never)) continue;
    if (f.type === "cell" && !solution.isCompleteCell) continue;
    if (f.type === "component" && solution.isCompleteCell) continue;
    if (f.maker && solution.supplierId !== f.maker) continue;
    if (f.model && !offers.some((o) => o.acquisitionModel === f.model)) continue;

    const unknown: string[] = [];
    const atLeast = (label: string, required: number | undefined, actual: number | undefined) => {
      if (required === undefined) return true;
      if (actual === undefined) { unknown.push(label); return true; }
      return actual >= required;
    };
    if (!atLeast("payload", f.minPayload, caps.payloadKg)) continue;
    if (!atLeast("reach", f.minReach, caps.reachMm)) continue;
    if (!atLeast("throughput", f.minThroughput, bestThroughput(match, f.app))) continue;
    if (f.collab) {
      if (caps.collaborative === undefined) unknown.push("collaborative");
      else if (!caps.collaborative) continue;
    }
    if (f.strict && unknown.length) continue;
    rows.push({ match, unknown });
  }

  const key = (r: Row) => r.match.solution;
  if (f.sort === "payload") rows.sort((a, b) => (key(b).capabilities.payloadKg ?? 0) - (key(a).capabilities.payloadKg ?? 0));
  else if (f.sort === "reach") rows.sort((a, b) => (key(b).capabilities.reachMm ?? 0) - (key(a).capabilities.reachMm ?? 0));
  else if (f.sort === "name") rows.sort((a, b) => key(a).name.localeCompare(key(b).name));
  else rows.sort((a, b) => a.unknown.length - b.unknown.length || Number(key(b).isCompleteCell) - Number(key(a).isCompleteCell) || key(a).name.localeCompare(key(b).name));
  return rows;
}

export { bestThroughput };
