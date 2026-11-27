import type { AcquisitionModel } from "@robo/contracts";
import { CHART } from "../../../src/design/chart";

/** Series colours are tokens (--chart-series-*), validated for the dark surface. Rejected options are also dashed and labelled. */
export const MODEL_COLOR: Record<AcquisitionModel, string> = { purchase: CHART.purchase, lease: CHART.lease, rental: CHART.rental, raas: CHART.raas };

export const money = (v: number, currency: string) => new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);
export const compact = (v: number, currency: string) => new Intl.NumberFormat("en-GB", { style: "currency", currency, notation: "compact", maximumFractionDigits: Math.abs(v) < 1000 ? 0 : 1 }).format(v);
export const percentage = (v: number) => `${Math.round(v * 1000) / 10} %`;
export const months = (v: number | null) => (v === null ? "Beyond horizon" : `${Math.round(v * 10) / 10} mo`);

/** Engine values formatted by their declared unit. */
export function byUnit(v: number | null, unit: string, currency: string): string {
  if (v === null) return "–";
  if (unit === "fraction" || unit === "probability") return percentage(v);
  if (unit === "months") return `${Math.round(v * 10) / 10} mo`;
  if (unit.startsWith(currency)) return `${money(v, currency)}${unit.slice(currency.length)}`;
  return `${Math.round(v * 100) / 100} ${unit}`;
}

export function niceTicks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / count || 1;
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * power).find((s) => s >= raw) ?? power * 10;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.abs(v) < 1e-9 ? 0 : v);
  return out;
}
