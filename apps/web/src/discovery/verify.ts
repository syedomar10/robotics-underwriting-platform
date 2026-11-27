/**
 * The anti-fabrication gate. A model-proposed fact is accepted only if its quote is literally
 * in the customer's message and, for numbers, the value is readable from that quote.
 * Anything derived becomes a suggestion the customer must confirm.
 */
import type { FieldDef } from "./fields";
import type { Fact } from "./profile";

export const normalise = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

export function quoteIsFrom(quote: string, message: string): boolean {
  const q = normalise(quote);
  return q.length > 0 && normalise(message).includes(q);
}

const WORDS: Record<string, number> = { zero: 0, one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

/** All plausible readings of the numbers in a text, scaled readings first. */
export function numbersIn(text: string): number[] {
  const found: number[] = [];
  const pattern = /(\d{1,3}(?:[.,  ']\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d+)?)\s*(k\b|thousand\b|million\b|mio\b|m\b(?![²2])|%|percent\b)?/gi;
  for (const [, raw = "", suffix = ""] of text.matchAll(pattern)) {
    const readings = new Set<number>();
    const grouped = raw.match(/^(\d{1,3}(?:[.,  ']\d{3})+)([.,]\d{1,2})?$/);
    if (grouped) readings.add(Number(grouped[1]!.replace(/\D/g, "") + (grouped[2]?.replace(",", ".") ?? "")));
    if (/^\d+(?:[.,]\d+)?$/.test(raw)) readings.add(Number(raw.replace(",", ".")));
    const s = suffix.toLowerCase();
    for (const n of readings) {
      if (s === "k" || s === "thousand") found.push(n * 1_000);
      else if (s === "m" || s === "million" || s === "mio") found.push(n * 1_000_000);
      else if (s === "%" || s === "percent") found.push(n / 100);
      found.push(n);
    }
  }
  for (const word of normalise(text).split(/[^a-z]+/)) if (word in WORDS) found.push(WORDS[word]!);
  return found;
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-6);

const COUNTRIES: Record<string, string[]> = {
  DE: ["germany", "deutschland", "german"], AT: ["austria", "österreich", "austrian"], CH: ["switzerland", "schweiz", "swiss"],
  NL: ["netherlands", "dutch"], FR: ["france", "french"], IT: ["italy", "italian"], PL: ["poland", "polish"], ES: ["spain", "spanish"],
  DK: ["denmark", "danish"], CZ: ["czech"], GB: ["united kingdom", "britain", "england", "uk"], US: ["united states", "usa", "america"],
};

/** Turns raw text into the field's type, or undefined when it does not fit. */
export function coerce(def: FieldDef, raw: string): Fact["value"] | undefined {
  const text = raw.trim();
  if (!text) return undefined;
  if (def.type === "number" || def.type === "fraction") {
    const direct = /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : numbersIn(text)[0];
    if (direct === undefined) return undefined;
    const value = def.type === "fraction" && direct > 1 ? direct / 100 : direct;
    if ((def.min !== undefined && value < def.min) || (def.max !== undefined && value > def.max)) return undefined;
    return value;
  }
  const lower = normalise(text);
  if (def.type === "bool") {
    if (/^(true|yes|y|ja|yeah|yep|correct|available|sure)\b/.test(lower)) return true;
    if (/^(false|no|n|nein|nope|not)\b/.test(lower)) return false;
    return undefined;
  }
  if (def.type === "enum") {
    const spaced = lower.replace(/_/g, " ");
    const options = [...(def.options ?? [])].sort((a, b) => b.length - a.length);
    const word = (o: string) => new RegExp(`(^|[^a-z])${o.toLowerCase().replace(/_/g, " ")}($|[^a-z])`).test(spaced);
    return options.find((o) => o.toLowerCase().replace(/_/g, " ") === spaced) ?? options.find(word);
  }
  if (def.key === "company.country") {
    if (/^[a-z]{2}$/i.test(text)) return text.toUpperCase();
    return Object.entries(COUNTRIES).find(([, names]) => names.some((n) => new RegExp(`\\b${n}\\b`).test(lower)))?.[0];
  }
  return text.slice(0, 600);
}

export type Verdict = "accept" | "confirm" | "reject";

/** Judgements that steer gates need explicit wording; otherwise the customer confirms them. */
const EVIDENCE: Record<string, RegExp | Record<string, RegExp>> = {
  "goal.primary": {
    throughput: /throughput|output|capacity|keep(ing)? up|faster|more (units|cases|parts|volume)|bottleneck|backlog|demand/i,
    labour: /labou?r|manual work|staff|people|workers|operators|hiring|headcount|personnel/i,
    quality: /quality|defect|scrap|error|reject|rework|complaint/i,
    safety: /safety|injur|ergonom|lifting|accident|back pain|strain/i,
    cost: /cost|expensive|cheaper|saving|margin/i,
  },
  "finance.riskTolerance": /risk|cautious|conservative|aggressive|careful|bold/i,
  necessary: /requir|necessary|needed|must|mandatory|essential|remove|eliminat|skip|pointless|law|regulat|customer/i,
  improvementTried: /tried|improv|optimi[sz]|lean|kaizen|layout|changeover|fixture|standardi[sz]|already|nothing|never/i,
  safetyConcern: /safety|injur|ergonom|lift|heavy|accident|pain|strain|danger|hazard/i,
  staffingDifficulty: /staff|hire|hiring|recruit|find (people|workers)|short[- ]?(staffed|handed)|turnover|absen|nobody/i,
  "site.internalOwner": /owner|responsible|lead|manager|in charge|champion|project/i,
  "site.consistentProduct": /consistent|same|uniform|orient|position|format|vary|varies|random|mixed/i,
  "site.powerAvailable": /power|400 ?v|volt|electric|socket|supply/i,
  "site.staffInformed": /operator|team|works council|staff|informed|involved|consulted/i,
};

export function verify(def: FieldDef, value: Fact["value"], quote: string, message: string, answering = false): Verdict {
  if (!quoteIsFrom(quote, message)) return "reject";
  if (typeof value === "number") {
    return numbersIn(quote).some((n) => close(n, value) || (def.type === "fraction" && close(n / 100, value))) ? "accept" : "confirm";
  }
  const q = normalise(quote);
  const rule = EVIDENCE[def.key];
  if (rule && !answering) {
    const pattern = rule instanceof RegExp ? rule : rule[String(value)];
    if (!pattern?.test(q)) return "confirm";
  }
  if (def.key === "company.country") {
    const names = [String(value).toLowerCase(), ...(COUNTRIES[String(value)] ?? [])];
    return names.some((n) => new RegExp(`\\b${n}\\b`).test(q)) ? "accept" : "confirm";
  }
  if (def.key === "company.name" || def.key === "requirementOwner") return q.includes(normalise(String(value))) ? "accept" : "confirm";
  return "accept";
}

export const saysUnknown = (message: string) => /\b(don'?t know|do not know|no idea|not sure|unknown|can'?t say|skip|weiß nicht|keine ahnung)\b/i.test(message);
