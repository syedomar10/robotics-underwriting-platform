/** SIMULATED supplier inquiry. Stored in memory only; nothing is sent to any supplier. Responses are generated from catalogue offers and are illustrative. */
import { z } from "zod";
import { Id } from "@robo/contracts";
import { getView } from "./catalogue";
import { listedCost } from "./lib/cost";

export const RfqInput = z.object({
  solutionId: Id,
  /** Further products to include in the same request. */
  alsoSolutionIds: z.array(Id).max(5).optional(),
  offerId: Id.optional(),
  companyName: z.string().trim().min(1).max(200),
  contactName: z.string().trim().min(1).max(200),
  email: z.email(),
  country: z.string().length(2).optional(),
  quantity: z.number().int().min(1).max(1000).default(1),
  message: z.string().trim().max(2000).optional(),
  requirements: z.object({ application: z.string().optional(), payloadKg: z.number().positive().optional(), reachMm: z.number().positive().optional(), throughputPerHour: z.number().positive().optional(), areaM2: z.number().positive().optional(), region: z.string().length(2).optional() }).optional(),
});
export type RfqInput = z.infer<typeof RfqInput>;

export interface Rfq extends RfqInput {
  id: string;
  solutionIds: string[];
  supplierIds: string[];
  createdAt: string;
  simulated: true;
  status: "simulated_not_sent";
}

export interface SimulatedResponse {
  solutionId: string;
  supplierName: string;
  status: "illustrative_quotation" | "awaiting_supplier";
  note: string;
  model?: string;
  upfront?: number;
  monthly?: number;
  fiveYearListed?: number;
  currency?: string;
  delivery: string;
  warranty: string;
  maintenance: string;
  contract: string;
  scope: string[];
  exclusions: string[];
}

const store = ((globalThis as { __rfqStore?: Map<string, Rfq> }).__rfqStore ??= new Map<string, Rfq>());

export function createRfq(input: RfqInput): Rfq | { error: string } {
  const solutionIds = [...new Set([input.solutionId, ...(input.alsoSolutionIds ?? [])])];
  const found = solutionIds.map(getView);
  if (found.some((v) => !v)) return { error: "Unknown solution" };
  if (input.offerId && !found.some((v) => v?.offers.some((o) => o.id === input.offerId))) return { error: "Offer does not belong to the selected solutions" };
  const rfq: Rfq = {
    ...input,
    id: `rfq-${Date.now().toString(36)}-${store.size + 1}`,
    solutionIds,
    supplierIds: [...new Set(found.flatMap((v) => (v ? [v.supplierId] : [])))],
    createdAt: new Date().toISOString(),
    simulated: true,
    status: "simulated_not_sent",
  };
  store.set(rfq.id, rfq);
  return rfq;
}

export const getRfq = (id: string) => store.get(id);

/** Deterministic, illustrative responses built from the catalogue. Not supplier quotations. */
export function simulateResponses(rfq: Rfq): SimulatedResponse[] {
  return rfq.solutionIds.flatMap((id): SimulatedResponse[] => {
    const v = getView(id);
    if (!v) return [];
    const offer = (rfq.offerId && v.offers.find((o) => o.id === rfq.offerId && o.charges.length)) || v.offers.find((o) => o.charges.length);
    const delivery = v.leadTimeWeeks ? `${v.leadTimeWeeks.min} to ${v.leadTimeWeeks.max} weeks (illustrative)` : "To be quoted";
    if (!offer) {
      return [{ solutionId: id, supplierName: v.supplier.name, status: "awaiting_supplier" as const, note: "Price on request. A real supplier would reply with a quotation; no response is generated here.", delivery, warranty: "Not stated", maintenance: "Not stated", contract: "To be quoted", scope: v.composition.included, exclusions: v.composition.excluded }];
    }
    const c = listedCost(offer, { years: 5 });
    return [{
      solutionId: id,
      supplierName: v.supplier.name,
      status: "illustrative_quotation" as const,
      note: "Illustrative response generated from the catalogue offer. Not a supplier quotation.",
      model: offer.acquisitionModel,
      upfront: c.oneTime,
      monthly: offer.charges.filter((x) => x.timing === "monthly").reduce((a, x) => a + x.amount.amount, 0),
      fiveYearListed: c.total,
      currency: offer.currency,
      delivery,
      warranty: "Not stated",
      maintenance: offer.includedServices.includes("maintenance") ? "Included" : "Separate charge or not stated",
      contract: offer.terms.termMonths ? `${offer.terms.termMonths} months, minimum commitment ${offer.terms.minCommitmentMonths} months` : "Ownership",
      scope: v.composition.included,
      exclusions: [...new Set([...offer.exclusions, ...v.composition.excluded])],
    }];
  });
}
