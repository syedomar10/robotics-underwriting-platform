import type { Profile } from "../discovery/profile";
import { analyze } from "./analysis";

/** A marketplace selection is tested at the step it is built for, preferring the diagnosed one. */
export function stepForSolution(profile: Profile, applications: readonly string[]): string | undefined {
  const analysis = analyze(profile);
  const fits = profile.steps.filter((s) => applications.includes(String(s.facts.application?.value)));
  return (fits.find((s) => s.id === analysis.recommendedStepId) ?? fits.find((s) => s.id === analysis.requestedStepId) ?? fits[0])?.id;
}
