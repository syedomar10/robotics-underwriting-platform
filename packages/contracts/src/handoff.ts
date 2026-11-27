/** Customer A: marketplace -> assessment deep link. Producer: Team 1. Consumer: Team 2. */
import { z } from "zod";
import { Id } from "./common";

export const HandoffParams = z.object({ solutionId: Id, offerId: Id.optional() });
export type HandoffParams = z.infer<typeof HandoffParams>;

/** e.g. buildAssessUrl("http://localhost:3000", { solutionId: "sol-demo-pal-cobot" }) */
export function buildAssessUrl(webBaseUrl: string, params: HandoffParams): string {
  const url = new URL("/assess", webBaseUrl);
  url.searchParams.set("solutionId", params.solutionId);
  if (params.offerId) url.searchParams.set("offerId", params.offerId);
  return url.toString();
}
