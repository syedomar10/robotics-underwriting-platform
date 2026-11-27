/**
 * Automation Passport: a structured documentation profile and the Documentation Completeness Score (DCS).
 * DCS = verified applicable required fields / applicable required fields x 100.
 * It measures documentation only. It does not imply legal conformity or product safety.
 */
import type { ProductView } from "../catalogue";
import { DOC_STATUS, SPEC_STATUS } from "../model/labels";
import { parameters, standardsFor } from "../model/registry";

export interface PassportField {
  id: string;
  label: string;
  kind: "spec" | "document";
  provided: boolean;
  verified: boolean;
  statusLabel: string;
  applicable: boolean;
}

export interface Passport {
  score: number;
  applicable: number;
  verified: number;
  provided: number;
  fields: PassportField[];
}

const REQUIRED_DOCS: { kind: string; label: string }[] = [
  { kind: "datasheet", label: "Manufacturer datasheet" },
  { kind: "declaration", label: "Declaration of Conformity or Incorporation" },
  { kind: "operating_instructions", label: "Operating instructions" },
];

export function buildPassport(p: ProductView): Passport {
  const fields: PassportField[] = [];
  for (const param of parameters.filter((x) => x.requiredFor.includes(p.category))) {
    const spec = p.specs[param.key];
    if (spec?.status === "not_applicable") {
      fields.push({ id: param.key, label: param.label.en, kind: "spec", provided: false, verified: false, statusLabel: SPEC_STATUS.not_applicable.label, applicable: false });
      continue;
    }
    const status = spec ? SPEC_STATUS[spec.status] : SPEC_STATUS.not_provided;
    fields.push({ id: param.key, label: param.label.en, kind: "spec", provided: !!spec, verified: !!spec && status.verified, statusLabel: status.label, applicable: true });
  }
  for (const req of REQUIRED_DOCS) {
    const doc = p.documents.find((d) => d.kind === req.kind);
    const status = doc ? DOC_STATUS[doc.status] : DOC_STATUS.not_documented;
    const provided = !!doc && doc.status !== "not_documented";
    fields.push({ id: req.kind, label: req.label, kind: "document", provided, verified: !!doc && status.verified, statusLabel: status.label, applicable: true });
  }
  const applicable = fields.filter((f) => f.applicable);
  const verified = applicable.filter((f) => f.verified).length;
  return {
    score: applicable.length ? Math.round((verified / applicable.length) * 100) : 0,
    applicable: applicable.length,
    verified,
    provided: applicable.filter((f) => f.provided).length,
    fields,
  };
}

/** Standards relevant to the product class, with the declaration status recorded for this product. */
export function standardsProfile(p: ProductView) {
  return standardsFor(p.category)
    .filter((s) => s.applicability !== "only_if_collaborative" || p.specs.collaborative?.value === true)
    .map((s) => ({ standard: s, declaration: p.standards.find((d) => d.standardId === s.id)?.status ?? ("not_documented" as const) }));
}
