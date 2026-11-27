/**
 * Commercial record types, independent of product authenticity.
 * The shared contract has only priceStatus (quoted, list, indicative, on_request) and isDemoData, so the finer
 * basis below is derived from those plus optional data/offer-meta.json (source URL and note per offer id).
 * A real product can carry an illustrative offer; the two labels are shown separately.
 */
import type { CommercialOffer } from "@robo/contracts";
import { z } from "zod";
import metaJson from "../../data/offer-meta.json";

export type OfferBasis = "published" | "supplier_confirmed" | "indicative" | "illustrative" | "request_quotation";

export const OFFER_BASIS: Record<OfferBasis, { label: string; tone: "green" | "blue" | "amber" | "slate"; hint: string }> = {
  published: { label: "Published price or terms", tone: "green", hint: "Taken from a public price list or published terms." },
  supplier_confirmed: { label: "Supplier-confirmed quotation", tone: "green", hint: "Quoted by the supplier for a stated scope." },
  indicative: { label: "Indicative estimate", tone: "blue", hint: "Budgetary and non-binding." },
  illustrative: { label: "Illustrative demo offer", tone: "amber", hint: "Made up to demonstrate the financial comparison. Not a supplier offer." },
  request_quotation: { label: "Request quotation", tone: "slate", hint: "No price is published. Ask the supplier." },
};

const Meta = z.record(z.string(), z.object({ basis: z.enum(["published", "supplier_confirmed", "indicative", "illustrative", "request_quotation"]).optional(), sourceUrl: z.url().optional(), note: z.string().optional(), retrievedOn: z.iso.date().optional() }));
export const offerMeta = Meta.parse(metaJson);

export function offerBasis(o: CommercialOffer): OfferBasis {
  const m = offerMeta[o.id]?.basis;
  if (m) return m;
  if (o.priceStatus === "on_request" || o.charges.length === 0) return "request_quotation";
  if (o.isDemoData) return "illustrative";
  return o.priceStatus === "list" ? "published" : o.priceStatus === "quoted" ? "supplier_confirmed" : "indicative";
}

export const offerSource = (o: CommercialOffer) => offerMeta[o.id]?.sourceUrl;
