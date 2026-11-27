/**
 * Factory fit check: deterministic comparison of stated requirements with published specifications.
 * Every result is explained. Missing data yields "information unavailable", never a guess or a percentage.
 * This is catalogue screening. Final technical feasibility belongs to the intelligence module (Team 2),
 * and safety conformity to the integrator's risk assessment.
 */
import { getView, type ProductView } from "../catalogue";
import { applicationLabel, standardsFor } from "../model/registry";
import { listedCost } from "./cost";
import { buildPassport } from "./passport";
import type { SearchParams } from "./filters";

export type Verdict = "compatible" | "partial" | "not_compatible" | "unavailable" | "engineering_required";

export const VERDICT_LABEL: Record<Verdict, string> = {
  compatible: "Compatible",
  partial: "Partially compatible",
  not_compatible: "Not compatible",
  unavailable: "Information unavailable",
  engineering_required: "Further engineering assessment required",
};

export interface Requirements {
  application?: string;
  payloadKg?: number;
  reachMm?: number;
  throughputPerHour?: number;
  areaM2?: number;
  protocols: string[];
  ip?: string;
  collaborative?: boolean;
  region?: string;
  years: number;
}

export interface Dimension {
  id: string;
  label: string;
  verdict: Verdict;
  explanation: string;
}

export interface FitResult {
  view: ProductView;
  overall: Verdict;
  overallExplanation: string;
  dimensions: Dimension[];
  meets: string[];
  fails: string[];
  unknown: string[];
  additionalIntegration: string[];
  safetyAssessments: string[];
  financialNote: string;
  hasRequirements: boolean;
}

const arr = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter((x) => x !== "");
const num = (v: string | string[] | undefined) => {
  const s = arr(v)[0];
  const n = s === undefined ? NaN : Number(s.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function parseRequirements(sp: SearchParams): Requirements {
  const collab = arr(sp.r_collab)[0];
  return {
    application: arr(sp.r_app)[0],
    payloadKg: num(sp.r_payload),
    reachMm: num(sp.r_reach),
    throughputPerHour: num(sp.r_throughput),
    areaM2: num(sp.r_area),
    protocols: arr(sp.r_protocols),
    ip: arr(sp.r_ip)[0]?.toUpperCase(),
    collaborative: collab === "1" ? true : undefined,
    region: arr(sp.r_region)[0]?.toUpperCase(),
    years: num(sp.r_years) ?? 5,
  };
}

export const hasRequirements = (r: Requirements) =>
  !!(r.application || r.payloadKg || r.reachMm || r.throughputPerHour || r.areaM2 || r.protocols.length || r.ip || r.collaborative || r.region);

function ipParts(ip: string): [number, number] | undefined {
  const m = /^IP(\d)(\d)$/.exec(ip);
  return m ? [Number(m[1]), Number(m[2])] : undefined;
}

export function evaluateFit(v: ProductView, r: Requirements): FitResult {
  const dims: Dimension[] = [];
  const meets: string[] = [];
  const fails: string[] = [];
  const unknown: string[] = [];
  const n = (k: string) => (typeof v.specs[k]?.value === "number" ? (v.specs[k]?.value as number) : undefined);
  const mark = (ok: boolean | undefined, label: string, detail: string) => (ok === undefined ? unknown : ok ? meets : fails).push(`${label}: ${detail}`);

  // Application
  if (r.application) {
    const ok = v.applications.includes(r.application);
    mark(ok, "Application", `${applicationLabel(r.application)} ${ok ? "is a listed application" : "is not a listed application"}`);
  }

  // Mechanical
  const mech: (boolean | undefined)[] = [];
  const mechText: string[] = [];
  if (r.payloadKg) {
    const p = n("payloadKg");
    const ok = p === undefined ? undefined : p >= r.payloadKg;
    mech.push(ok);
    mechText.push(p === undefined ? "payload not published" : `payload ${p} kg vs ${r.payloadKg} kg required`);
    mark(ok, "Payload", p === undefined ? "not published" : `${p} kg vs ${r.payloadKg} kg required`);
  }
  if (r.reachMm) {
    const p = n("reachMm");
    const ok = p === undefined ? undefined : p >= r.reachMm;
    mech.push(ok);
    mechText.push(p === undefined ? "reach not published" : `reach ${p} mm vs ${r.reachMm} mm required`);
    mark(ok, "Reach", p === undefined ? "not published" : `${p} mm vs ${r.reachMm} mm required`);
  }
  if (mech.length) dims.push({ id: "mechanical", label: "Mechanical", verdict: mech.includes(false) ? "not_compatible" : mech.includes(undefined) ? "unavailable" : "compatible", explanation: `${mechText.join("; ")}. Payload is the rated value and must cover the tool and workpiece together.` });

  // Production
  if (r.throughputPerHour) {
    const t = r.application ? v.throughput[r.application] : Object.values(v.throughput).sort((a, b) => b - a)[0];
    if (t === undefined) {
      const reason = v.listingClass === "component" ? "Robot-level specifications do not state throughput. It depends on the cycle, tool and layout." : "No throughput is published for this solution.";
      dims.push({ id: "production", label: "Production suitability", verdict: "unavailable", explanation: `${reason} ${r.throughputPerHour}/h required, so this cannot be confirmed from the catalogue.` });
      unknown.push(`Throughput: not published (${r.throughputPerHour}/h required)`);
    } else {
      const ok = t >= r.throughputPerHour;
      dims.push({ id: "production", label: "Production suitability", verdict: ok ? "compatible" : "not_compatible", explanation: `Listed throughput ${t}/h vs ${r.throughputPerHour}/h required. ${v.demo ? "Illustrative figure." : ""}`.trim() });
      mark(ok, "Throughput", `${t}/h vs ${r.throughputPerHour}/h required`);
    }
  }

  // Spatial
  if (r.areaM2) {
    const f = n("footprintM2");
    if (f === undefined) {
      dims.push({ id: "spatial", label: "Spatial", verdict: "unavailable", explanation: `Footprint not published. ${r.areaM2} m² available.` });
      unknown.push("Footprint: not published");
    } else {
      const ok = f <= r.areaM2;
      dims.push({ id: "spatial", label: "Spatial", verdict: ok ? "compatible" : "not_compatible", explanation: `Footprint ${f} m² vs ${r.areaM2} m² available. Access, maintenance space and infeed are not checked.` });
      mark(ok, "Footprint", `${f} m² vs ${r.areaM2} m² available`);
    }
  }

  // Network
  if (r.protocols.length) {
    const list = v.specs.protocols?.value;
    if (!Array.isArray(list)) {
      dims.push({ id: "network", label: "Network and electrical", verdict: "unavailable", explanation: `Supported protocols are not published. Required: ${r.protocols.join(", ")}.` });
      unknown.push("Network protocols: not published");
    } else {
      const missing = r.protocols.filter((p) => !list.includes(p));
      dims.push({ id: "network", label: "Network and electrical", verdict: missing.length === 0 ? "compatible" : "not_compatible", explanation: missing.length ? `Not listed: ${missing.join(", ")}. A gateway or add-on may exist; ask the supplier.` : `Lists ${list.join(", ")}.` });
      mark(missing.length === 0, "Protocols", missing.length ? `missing ${missing.join(", ")}` : "all required listed");
    }
  }

  // Environment
  if (r.ip) {
    const have = typeof v.specs.ipRating?.value === "string" ? (v.specs.ipRating.value as string) : undefined;
    const want = ipParts(r.ip);
    const got = have ? ipParts(have) : undefined;
    if (!want) {
      dims.push({ id: "environment", label: "Environment", verdict: "unavailable", explanation: `"${r.ip}" is not a valid IP code (expected e.g. IP54).` });
    } else if (!got) {
      dims.push({ id: "environment", label: "Environment", verdict: "unavailable", explanation: `Protection rating not published. ${r.ip} required.` });
      unknown.push("Protection rating: not published");
    } else {
      const ok = got[0] >= want[0] && got[1] >= want[1];
      dims.push({ id: "environment", label: "Environment", verdict: ok ? "compatible" : "not_compatible", explanation: `${have} vs ${r.ip} required.` });
      mark(ok, "Protection", `${have} vs ${r.ip} required`);
    }
  }

  // Safety integration
  if (r.collaborative) {
    const c = v.specs.collaborative?.value;
    dims.push({ id: "safety", label: "Safety integration", verdict: c === true ? "engineering_required" : c === false ? "not_compatible" : "unavailable", explanation: c === true ? "Listed as collaborative. Collaborative operation still depends on tool, workpiece, speed and a risk assessment." : c === false ? "Not listed as collaborative. It would need safeguarding." : "Collaborative capability is not published." });
    mark(c === undefined ? undefined : c === true, "Collaborative", c === undefined ? "not published" : c ? "listed as collaborative" : "not collaborative");
  } else {
    dims.push({ id: "safety", label: "Safety integration", verdict: "engineering_required", explanation: "Safeguarding and safety functions are defined by the integrator's risk assessment. This site does not certify safety or conformity." });
  }

  // Service
  if (r.region) {
    const ok = v.supplier.serviceRegions.includes(r.region);
    dims.push({ id: "service", label: "Service availability", verdict: ok ? "partial" : "not_compatible", explanation: ok ? `${v.supplier.name} lists ${r.region} as a service region. This is a marketplace record pending confirmation by the supplier.` : `${r.region} is not among ${v.supplier.name}'s listed service regions (${v.supplier.serviceRegions.join(", ")}).` });
    mark(ok, "Service region", ok ? `${r.region} listed (unconfirmed)` : `${r.region} not listed`);
  }

  if (v.lifecycle === "discontinued" && dims.length) {
    dims.push({ id: "lifecycle", label: "Availability", verdict: "partial", explanation: `Discontinued by the manufacturer${v.successor ? `; succeeded by ${getView(v.successor)?.name ?? v.successor}` : ""}. Check availability, spare parts and support.` });
    fails.push("Availability: discontinued model");
  }

  const verdicts = dims.map((d) => d.verdict);
  const incomplete = v.listingClass !== "complete_solution";
  let overall: Verdict;
  let overallExplanation: string;
  if (!dims.length) {
    overall = "unavailable";
    overallExplanation = "No requirements entered, so nothing was checked.";
  } else if (verdicts.includes("not_compatible")) {
    overall = "not_compatible";
    overallExplanation = "At least one stated requirement is not met by the published specification.";
  } else if (verdicts.includes("unavailable")) {
    overall = "unavailable";
    overallExplanation = "Not every requirement could be checked because specifications are missing. The result is inconclusive, not positive.";
  } else if (verdicts.includes("partial")) {
    overall = "partial";
    overallExplanation = "Requirements are met or unconfirmed in part; see the dimensions below.";
  } else if (incomplete || verdicts.includes("engineering_required")) {
    overall = "engineering_required";
    overallExplanation = incomplete ? "The checked specifications fit, but this is not a complete solution: tooling, safety, integration and commissioning remain." : "The checked specifications fit; engineering assessment is still required.";
  } else {
    overall = "compatible";
    overallExplanation = "All checked requirements are met by the published specification.";
  }

  const priced = v.offers.find((o) => o.charges.length > 0);
  const financialNote = priced
    ? `Listed-charge totals over ${r.years} years are on the product page (undiscounted, illustrative where marked). Value, savings and payback come from the finance engine.`
    : "No priced offer exists, so no cost can be shown. Request a quote.";
  return {
    view: v,
    overall,
    overallExplanation,
    dimensions: dims,
    meets,
    fails,
    unknown,
    additionalIntegration: [...v.integrationRequirements, ...v.composition.excluded.map((x) => `Not included: ${x}`)],
    safetyAssessments: [
      "Risk assessment of the complete application (EN ISO 12100 method).",
      ...standardsFor(v.category).slice(0, 4).map((s) => `${s.identifier}: applicability to be confirmed by the integrator.`),
    ],
    financialNote: priced ? financialNote : financialNote,
    hasRequirements: dims.length > 0,
  };
}

const overallRank: Record<Verdict, number> = { compatible: 0, engineering_required: 1, partial: 2, unavailable: 3, not_compatible: 4 };

/** Deterministic order: no failed requirement first, then fewest unknowns, then complete solutions, then documentation, then name. */
export function rankFit(results: FitResult[]): FitResult[] {
  const cls: Record<string, number> = { complete_solution: 0, configurable_solution: 1, component: 2 };
  return [...results].sort(
    (a, b) =>
      overallRank[a.overall] - overallRank[b.overall] ||
      a.unknown.length - b.unknown.length ||
      (cls[a.view.listingClass] ?? 3) - (cls[b.view.listingClass] ?? 3) ||
      buildPassport(b.view).provided - buildPassport(a.view).provided ||
      a.view.name.localeCompare(b.view.name),
  );
}

export { listedCost };
