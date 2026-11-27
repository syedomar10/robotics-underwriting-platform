/**
 * One place for demand scenarios and capacity arithmetic, so every screen and gate agrees.
 * Values stay unrounded; rounding happens only when shown.
 */
import { num, type Profile } from "../discovery/profile";

/** Our default for the time needed to plan, buy and ramp equipment. Shown wherever it is used. */
export const PLANNING_LEAD_MONTHS = 12;

export interface Demand {
  /** Good units per scheduled hour. */
  typical?: number;
  /** Only when a peak month was actually given. Never assumed equal to typical. */
  peak?: number;
  /** Yearly change as a fraction; only when given. */
  growth?: number;
  horizonMonths?: number;
}

export type CapacityStatus = "short_now" | "short_peak" | "short_future" | "covered" | "unverified" | "unknown";
export interface Coverage { status: CapacityStatus; /** Months from today until demand exceeds capacity; 0 = already. */ shortFromMonth?: number }

export interface Scenario { id: "typical" | "peak" | "future" | "future_peak"; label: string; requiredPerHour: number }

export const availableHoursPerYear = (p: Profile): number | undefined => {
  const s = num(p.facts, "line.shiftsPerDay");
  const h = num(p.facts, "line.hoursPerShift");
  const d = num(p.facts, "line.operatingDaysPerYear");
  return s && h && d ? s * h * d : undefined;
};

export function readDemand(profile: Profile): Demand {
  const hours = availableHoursPerYear(profile);
  const monthly = num(profile.facts, "line.monthlyDemand");
  const high = num(profile.facts, "line.monthlyDemandHigh");
  const growth = profile.facts["line.annualDemandGrowth"]?.value;
  const perHour = (m: number | undefined) => (m !== undefined && m > 0 && hours ? (m * 12) / hours : undefined);
  const typical = perHour(monthly);
  const peak = perHour(high);
  return {
    typical,
    peak: typical !== undefined && peak !== undefined ? Math.max(peak, typical) : undefined,
    growth: typeof growth === "number" && growth > -1 ? growth : undefined,
    horizonMonths: num(profile.facts, "finance.horizonMonths") || undefined,
  };
}

/** Floating-point tolerant: capacity exactly equal to demand covers it. */
export const meets = (capacity: number, demand: number) => capacity >= demand - 1e-9 * Math.max(1, demand);

export const projected = (perHour: number, growth: number, months: number) => perHour * Math.pow(1 + growth, months / 12);

export function monthsUntilExceeded(capacity: number, demand: number, growth: number): number | undefined {
  if (!meets(capacity, demand)) return 0;
  if (growth <= 0) return undefined;
  return Math.max(1, Math.ceil((12 * Math.log(capacity / demand)) / Math.log(1 + growth) - 1e-9));
}

/**
 * Judges a capacity against every demand scenario. "covered" requires peak and growth to be
 * known and all steps measured: meeting typical demand alone is only "unverified".
 */
export function assessCapacity(capacity: number | undefined, d: Demand, complete = true): Coverage {
  if (capacity === undefined || d.typical === undefined) return { status: "unknown" };
  if (!meets(capacity, d.typical)) return { status: "short_now", shortFromMonth: 0 };
  if (d.peak !== undefined && !meets(capacity, d.peak)) return { status: "short_peak", shortFromMonth: 0 };
  if (d.growth !== undefined) {
    const month = monthsUntilExceeded(capacity, d.peak ?? d.typical, d.growth);
    if (month !== undefined && (d.horizonMonths === undefined || month <= d.horizonMonths)) return { status: "short_future", shortFromMonth: month };
  }
  return { status: !complete || d.peak === undefined || d.growth === undefined ? "unverified" : "covered" };
}

export const isShort = (status: CapacityStatus) => status === "short_now" || status === "short_peak" || status === "short_future";

export function scenarios(d: Demand): Scenario[] {
  const out: Scenario[] = [];
  if (d.typical === undefined) return out;
  out.push({ id: "typical", label: "Typical month today", requiredPerHour: d.typical });
  if (d.peak !== undefined) out.push({ id: "peak", label: "Peak month today", requiredPerHour: d.peak });
  if (d.growth !== undefined && d.horizonMonths) {
    out.push({ id: "future", label: `Typical month in month ${d.horizonMonths}`, requiredPerHour: projected(d.typical, d.growth, d.horizonMonths) });
    if (d.peak !== undefined) out.push({ id: "future_peak", label: `Peak month in month ${d.horizonMonths}`, requiredPerHour: projected(d.peak, d.growth, d.horizonMonths) });
  }
  return out;
}

export const missingDemand = (d: Demand) => [d.peak === undefined ? "peak demand" : "", d.growth === undefined ? "demand growth" : ""].filter(Boolean);

/** Display rounding: one decimal. */
export const rate = (v: number) => Math.round(v * 10) / 10;
/** A stated fraction as a percentage, keeping the decimals the customer gave. */
export const share = (v: number) => `${Math.round(v * 1000) / 10} %`;
/** A required rate is rounded up, ignoring floating-point noise. */
export const atLeast = (v: number) => Math.ceil(v - 1e-6);
/** Never shows "100 %" for a load that is actually above or below it. */
export function percent(v: number): string {
  const whole = Math.round(v * 100);
  if (whole !== 100 || Math.abs(v - 1) < 1e-9) return `${whole} %`;
  return `${(v > 1 ? Math.ceil(v * 1000 - 1e-6) : Math.floor(v * 1000 + 1e-6)) / 10} %`;
}
