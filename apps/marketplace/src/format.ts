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

/** Typical tasks per application category (editorial, not a claim about a specific product). */
export const APPLICATION_INFO: Record<string, string> = {
  palletizing: "Stacking cases, bags or trays onto pallets in a defined pattern at the end of a line.",
  depalletizing: "Unstacking layers or cases from pallets onto conveyors or into machines.",
  pick_and_place: "Moving parts or products between fixed positions, for example from a conveyor into a tray.",
  packaging: "Loading products into cartons, trays or crates, and case packing.",
  machine_tending: "Loading and unloading workpieces for CNC machines, presses or injection moulding.",
  welding: "Arc or spot welding of fixtured parts along programmed or taught paths.",
  assembly: "Joining, inserting or fastening components in a repeatable sequence.",
  dispensing: "Applying adhesive, sealant or fluid along a path.",
  surface_finishing: "Grinding, polishing, sanding or deburring.",
  quality_inspection: "Presenting parts to cameras or sensors for measurement and defect detection.",
  intralogistics: "Moving materials between stations or storage inside a facility.",
};

/** One line per offer for catalogue cards, so a low lease upfront is never shown as the product's price. */
export function offerLine(o: CommercialOffer): string {
  const name = MODEL_LABEL[o.acquisitionModel] ?? o.acquisitionModel;
  if (o.charges.length === 0) return `${name}: price on request`;
  const s = summarizeOffer(o);
  const parts = [`${money(s.upfront, o.currency)} upfront`];
  if (s.monthly) parts.push(`${money(s.monthly, o.currency)}/month`);
  if (s.usage.length) parts.push("usage fee");
  return `${name}: ${parts.join(" + ")}`;
}
