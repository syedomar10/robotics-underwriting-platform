/**
 * Listed-charge cost over a horizon. This ADDS UP the charges an offer lists. It is not total cost of ownership,
 * not discounted, and says nothing about savings, risk or return: NPV, ROI, payback, TCO and risk come from the
 * finance engine (services/finance-engine) in the assessment. Unknown inputs stay unknown and are reported.
 */
import type { CommercialOffer } from "@robo/contracts";

export interface CostInputs {
  years: number;
  /** Units processed per month, needed to price usage fees. */
  unitsPerMonth?: number;
  /** Operating hours per month, needed to price per-hour usage fees. */
  hoursPerMonth?: number;
}

export interface ListedCost {
  years: number;
  months: number;
  priced: boolean;
  oneTime: number;
  recurring: number;
  /** null = the offer has a usage fee but no volume was given. */
  usage: number | null;
  endOfTerm: number;
  total: number;
  /** Refundable deposits are paid and returned, so they are not part of the total. */
  refundableDeposit: number;
  /** Supplier-stated residual value, reported but never subtracted. */
  residualValue?: number;
  monthlyEquivalent: number;
  costPerUnit?: number;
  /** What the figure does not cover. */
  notes: string[];
}

export function listedCost(offer: CommercialOffer, inputs: CostInputs): ListedCost {
  const H = Math.round(inputs.years * 12);
  const term = offer.terms.termMonths;
  const notes: string[] = [];
  const result: ListedCost = { years: inputs.years, months: H, priced: offer.charges.length > 0, oneTime: 0, recurring: 0, usage: 0, endOfTerm: 0, total: 0, refundableDeposit: 0, monthlyEquivalent: 0, notes };
  if (!result.priced) {
    result.usage = 0;
    notes.push("No price listed for this offer.");
    return result;
  }

  for (const c of offer.charges) {
    const amount = c.amount.amount;
    const start = c.startMonth ?? 0;
    const end = Math.min(c.endMonth ?? term ?? H, H);
    const escalated = (m: number) => amount * (1 + (c.annualEscalation ?? 0)) ** Math.floor(m / 12);
    if (c.timing === "one_time") {
      if (start > H) continue;
      if (c.refundable) result.refundableDeposit += amount;
      else result.oneTime += amount;
    } else if (c.timing === "monthly") {
      for (let m = start; m <= end; m++) result.recurring += escalated(m);
    } else if (c.timing === "annual") {
      for (let m = start; m < Math.min(c.endMonth !== undefined || term !== undefined ? end + 1 : H, H); m += 12) result.recurring += escalated(m);
    } else if (c.timing === "end_of_term") {
      if (term !== undefined && term <= H) result.endOfTerm += amount;
    } else {
      const volume = c.timing === "per_unit" ? inputs.unitsPerMonth : inputs.hoursPerMonth;
      if (volume === undefined) {
        result.usage = null;
        continue;
      }
      const billable = Math.max(0, volume - (c.includedQuantityPerMonth ?? 0));
      for (let m = Math.max(start, 1); m <= end; m++) if (result.usage !== null) result.usage += billable * amount;
    }
  }

  if (term !== undefined && term < H) notes.push(`The contract term is ${term} months, shorter than the ${H}-month horizon. Costs after the term (renewal, buyout or replacement) are not included.`);
  if (result.usage === null) notes.push("Usage fees apply but no volume was entered, so they are not included.");
  if (result.refundableDeposit) notes.push("Refundable deposit is excluded from the total (paid and returned).");
  if (offer.terms.buyoutOption) notes.push("A purchase option exists and is not included.");
  if (offer.terms.residualValue && offer.terms.residualValue.afterMonths <= H) {
    result.residualValue = offer.terms.residualValue.value.amount;
    notes.push("Supplier-stated residual value is shown separately and not subtracted.");
  }

  result.total = result.oneTime + result.recurring + (result.usage ?? 0) + result.endOfTerm;
  result.monthlyEquivalent = H > 0 ? result.total / H : 0;
  if (inputs.unitsPerMonth && H > 0) result.costPerUnit = result.total / (inputs.unitsPerMonth * H);
  return result;
}

/** True when the offer's listed charges cover the whole horizon (ownership, or a term at least as long). */
export const coversHorizon = (o: CommercialOffer, years: number) => o.terms.termMonths === undefined || o.terms.termMonths >= years * 12;

/**
 * Cheapest listed cost among priced offers that cover the whole horizon, for sorting and highlights.
 * A 12-month rental is not "cheapest over 5 years": its cost after the term is unknown. undefined when none qualifies.
 */
export function cheapestListed(offers: CommercialOffer[], years = 5): number | undefined {
  const totals = offers.filter((o) => o.charges.length > 0 && coversHorizon(o, years)).map((o) => listedCost(o, { years }).total);
  return totals.length ? Math.min(...totals) : undefined;
}

/** Cheapest non-refundable up-front sum among purchase offers that are priced. */
export function purchasePrice(offers: CommercialOffer[]): number | undefined {
  const sums = offers
    .filter((o) => o.acquisitionModel === "purchase" && o.charges.length > 0)
    .map((o) => o.charges.filter((c) => c.timing === "one_time" && !c.refundable).reduce((a, c) => a + c.amount.amount, 0));
  return sums.length ? Math.min(...sums) : undefined;
}
