/** Display helpers. These only format and sum listed charges; no financial evaluation happens here. */
import type { CommercialOffer, Charge } from "@robo/contracts";

export const label = (s: string) => s.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());

export const MODEL_LABEL: Record<string, string> = { purchase: "Purchase", lease: "Lease", rental: "Flexible rental", raas: "Robotics-as-a-Service" };

export function money(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: amount < 1 ? 3 : 0 }).format(amount);
}

export const chargeMoney = (c: Charge) => money(c.amount.amount, c.amount.currency);

export const TIMING_SUFFIX: Record<Charge["timing"], string> = {
  one_time: "one-time",
  monthly: "/ month",
  annual: "/ year",
  per_unit: "/ unit",
  per_operating_hour: "/ operating hour",
  end_of_term: "at end of term",
};

export interface OfferSummary {
  /** Non-refundable one-time charges. */
  upfront: number;
  refundableDeposit: number;
  monthly: number;
  annual: number;
  usage: Charge[];
  currency: string;
}

export function summarizeOffer(o: CommercialOffer): OfferSummary {
  const sum = (f: (c: Charge) => boolean) => o.charges.filter(f).reduce((a, c) => a + c.amount.amount, 0);
  return {
    upfront: sum((c) => c.timing === "one_time" && !c.refundable),
    refundableDeposit: sum((c) => c.timing === "one_time" && !!c.refundable),
    monthly: sum((c) => c.timing === "monthly"),
    annual: sum((c) => c.timing === "annual"),
    usage: o.charges.filter((c) => c.timing === "per_unit" || c.timing === "per_operating_hour"),
    currency: o.currency,
  };
}

/** Spend by category for non-recurring charges: shows what an arm price leaves out. */
export function oneTimeByCategory(o: CommercialOffer): { category: string; amount: number }[] {
  const map = new Map<string, number>();
  for (const c of o.charges) if (c.timing === "one_time" && !c.refundable) map.set(c.category, (map.get(c.category) ?? 0) + c.amount.amount);
  return [...map].map(([category, amount]) => ({ category, amount }));
}

export const PRICE_STATUS_LABEL: Record<CommercialOffer["priceStatus"], string> = {
  quoted: "Quoted",
  list: "List price",
  indicative: "Indicative",
  on_request: "Price on request",
};
