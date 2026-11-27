/** What we know about the customer. Every fact carries where it came from; absent means unknown. */
import { z } from "zod";

export const Fact = z.object({
  value: z.union([z.string().max(600), z.number(), z.boolean()]),
  origin: z.enum(["stated", "answered", "confirmed", "edited", "demo"]),
  quote: z.string().max(600).optional(),
});
export const Step = z.object({ id: z.string().max(40), name: z.string().min(1).max(120), facts: z.record(z.string(), Fact) });
export const Profile = z.object({ facts: z.record(z.string(), Fact), steps: z.array(Step).max(15), skipped: z.array(z.string()).max(300) });

export type Fact = z.infer<typeof Fact>;
export type Step = z.infer<typeof Step>;
export type Profile = z.infer<typeof Profile>;
type Facts = Record<string, Fact>;

export const emptyProfile = (): Profile => ({ facts: {}, steps: [], skipped: [] });

export const num = (facts: Facts, key: string): number | undefined => {
  const v = facts[key]?.value;
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
};
export const str = (facts: Facts, key: string): string | undefined => {
  const v = facts[key]?.value;
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
};
export const bool = (facts: Facts, key: string): boolean | undefined => {
  const v = facts[key]?.value;
  return typeof v === "boolean" ? v : undefined;
};

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function findStep(profile: Profile, name: string): Step | undefined {
  const wanted = norm(name);
  if (!wanted) return undefined;
  return (
    profile.steps.find((s) => norm(s.name) === wanted) ??
    profile.steps.find((s) => norm(s.name).includes(wanted) || wanted.includes(norm(s.name)))
  );
}

export function addStep(profile: Profile, name: string): Step {
  const existing = profile.steps.find((s) => norm(s.name) === norm(name));
  if (existing) return existing;
  const next = Math.max(0, ...profile.steps.map((s) => Number(s.id.slice(1)) || 0)) + 1;
  const step: Step = { id: `s${next}`, name: name.trim().slice(0, 120), facts: {} };
  profile.steps.push(step);
  return step;
}
