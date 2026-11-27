import type { ProductView } from "../catalogue";
import { parameters, appliesTo } from "../model/registry";
import type { ParameterDef, SpecEntry } from "../model/schema";

export function formatValue(def: ParameterDef, value: SpecEntry["value"]): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "number") return `${def.prefix ?? ""}${value.toLocaleString("en-GB")}${def.unit ? ` ${def.unit}` : ""}`;
  return value;
}

export interface SpecRow {
  def: ParameterDef;
  entry?: SpecEntry;
  /** Cell throughput comes from the per-application map, not from specs. */
  text?: string;
}

/** Applicable parameters for a product, grouped in registry order. Missing ones stay visible as "Not provided". */
export function specGroups(v: ProductView): { group: string; rows: SpecRow[] }[] {
  const order = ["mechanical", "production", "electrical", "integration", "environmental"];
  const rows: SpecRow[] = parameters
    .filter((p) => appliesTo(p, v.category))
    .map((def) => {
      if (def.key === "throughputPerHour") {
        const t = Object.entries(v.throughput);
        return { def, text: t.length ? t.map(([a, n]) => `${n.toLocaleString("en-GB")} / h (${a.replaceAll("_", " ")})`).join(", ") : undefined, entry: t.length ? ({ key: def.key, value: 0, status: v.demo ? "illustrative_demo" : "pending_verification" } as SpecEntry) : undefined };
      }
      const entry = v.specs[def.key];
      return { def, entry, text: entry ? formatValue(def, entry.value) : undefined };
    });
  return order.map((group) => ({ group, rows: rows.filter((r) => r.def.group === group) })).filter((g) => g.rows.length);
}

export const GROUP_LABEL: Record<string, string> = { mechanical: "Mechanical", production: "Production", electrical: "Electrical", integration: "Integration and network", environmental: "Environmental" };

export const bestThroughput = (v: ProductView, app?: string) => {
  const values = app ? [v.throughput[app]] : Object.values(v.throughput);
  const d = values.filter((x): x is number => x !== undefined);
  return d.length ? Math.max(...d) : undefined;
};
