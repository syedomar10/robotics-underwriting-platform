/** SIMULATED supplier inquiry. Stored in memory only; nothing is sent to any supplier. */
import { z } from "zod";
import { Id } from "@robo/contracts";
import { catalogue } from "./catalogue";

export const RfqInput = z.object({
  solutionId: Id,
  offerId: Id.optional(),
  companyName: z.string().trim().min(1).max(200),
  contactName: z.string().trim().min(1).max(200),
  email: z.email(),
  country: z.string().length(2).optional(),
  quantity: z.number().int().min(1).max(1000).default(1),
  message: z.string().trim().max(2000).optional(),
});
export type RfqInput = z.infer<typeof RfqInput>;

export interface Rfq extends RfqInput {
  id: string;
  supplierId: string;
  createdAt: string;
  simulated: true;
  status: "simulated_not_sent";
}

const store = ((globalThis as { __rfqStore?: Map<string, Rfq> }).__rfqStore ??= new Map<string, Rfq>());

export function createRfq(input: RfqInput): Rfq | { error: string } {
  const solution = catalogue.solutions.find((s) => s.id === input.solutionId);
  if (!solution) return { error: "Unknown solution" };
  if (input.offerId && !catalogue.offers.some((o) => o.id === input.offerId && o.solutionId === solution.id)) return { error: "Offer does not belong to this solution" };
  const rfq: Rfq = { ...input, id: `rfq-${Date.now().toString(36)}-${store.size + 1}`, supplierId: solution.supplierId, createdAt: new Date().toISOString(), simulated: true, status: "simulated_not_sent" };
  store.set(rfq.id, rfq);
  return rfq;
}

export const getRfq = (id: string) => store.get(id);
