/**
 * Deterministic keyword interpretation of a search phrase. No AI: it only maps known words and numbers to
 * filters and always shows the user what it understood. Free-text understanding belongs to Team 2's module.
 */
import { applicationLabel, categoryLabel, taxonomy } from "../model/registry";

export interface Interpretation {
  apps: string[];
  cats: string[];
  minPayloadKg?: number;
  minReachMm?: number;
  /** Words that were not interpreted; matched as plain text. */
  rest: string;
  notes: string[];
}

const APP_WORDS: [RegExp, string][] = [
  [/\bdepalleti[sz](?:ing|er|ation)?\b/, "depalletizing"],
  [/\bpalleti[sz](?:ing|er|ation|e)?\b/, "palletizing"],
  [/\bmachine[- ]?tend(?:ing)?\b|\bcnc\b/, "machine_tending"],
  [/\bweld(?:ing|er)?\b/, "welding"],
  [/\bassembl(?:y|ing)\b/, "assembly"],
  [/\bpick(?:ing)?(?:[- ]and[- ]|\s*&\s*)place\b/, "pick_and_place"],
  [/\bpack(?:aging|ing)\b/, "packaging"],
  [/\binspect(?:ion|ing)?\b|\bquality\b/, "quality_inspection"],
  [/\bmaterial[- ]handling\b/, "material_handling"],
  [/\bintralogistics\b|\binternal logistics\b|\btransport\b/, "intralogistics"],
  [/\bsort(?:ing)?\b|\bpicking\b/, "picking_sorting"],
  [/\bdispens(?:e|ing)\b|\bglu(?:e|ing)\b/, "dispensing"],
  [/\bgrind(?:ing)?\b|\bpolish(?:ing)?\b|\bdeburr(?:ing)?\b/, "surface_finishing"],
];
const CAT_WORDS: [RegExp, string][] = [
  [/\bcobots?\b|\bcollaborative\b/, "cobot"],
  [/\bamrs?\b|\bmobile robots?\b/, "amr"],
  [/\bagvs?\b/, "agv"],
  [/\bcells?\b/, "complete_cell"],
  [/\bindustrial robots?\b|\brobot arms?\b/, "industrial_robot"],
];

export function interpretQuery(q: string): Interpretation {
  let text = ` ${q.toLowerCase()} `;
  const out: Interpretation = { apps: [], cats: [], rest: "", notes: [] };
  for (const [re, id] of APP_WORDS) if (re.test(text)) { out.apps.push(id); text = text.replace(re, " "); }
  for (const [re, id] of CAT_WORDS) if (re.test(text)) { out.cats.push(id); text = text.replace(re, " "); }
  const kg = /(\d+(?:[.,]\d+)?)\s*kg\b/.exec(text);
  if (kg?.[1]) { out.minPayloadKg = Number(kg[1].replace(",", ".")); text = text.replace(kg[0], " "); }
  const mm = /(\d+(?:[.,]\d+)?)\s*mm\b/.exec(text);
  if (mm?.[1]) { out.minReachMm = Number(mm[1].replace(",", ".")); text = text.replace(mm[0], " "); }
  out.rest = text.replace(/\b(for|with|robot|robots|at least|min|minimum|payload|reach|the|a|an|and|or)\b/g, " ").replace(/\s+/g, " ").trim();
  out.apps = [...new Set(out.apps)].filter((a) => taxonomy.applications.some((x) => x.id === a));
  if (out.apps.length) out.notes.push(`Application: ${out.apps.map(applicationLabel).join(", ")}`);
  if (out.cats.length) out.notes.push(`Category: ${out.cats.map(categoryLabel).join(", ")}`);
  if (out.minPayloadKg) out.notes.push(`Payload at least ${out.minPayloadKg} kg`);
  if (out.minReachMm) out.notes.push(`Reach at least ${out.minReachMm} mm`);
  return out;
}
