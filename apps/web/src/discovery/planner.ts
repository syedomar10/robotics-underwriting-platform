/** Chooses the single most valuable next question. Deterministic, so it never loops or drifts. */
import type { SolutionMatch } from "@robo/contracts";
import { analyze } from "../domain/analysis";
import { buildRegister, fieldDef } from "../domain/register";
import { globalField, stepField, type FieldDef } from "./fields";
import type { Profile, Step } from "./profile";

export interface Question { key: string; stepId?: string; question: string; why: string; options?: readonly string[]; impact?: "blocking" | "decision_changing" }

export const skipKey = (key: string, stepId?: string) => `${stepId ?? ""}:${key}`;

export const STEPS_QUESTION: Question = {
  key: "steps",
  question: "Walk me through your process from incoming material to finished goods. Where does it hurt?",
  why: "We find the bottleneck before discussing robots.",
};

/**
 * First the facts needed to locate the bottleneck. After that, with the marketplace results to
 * test against, only questions whose answer can block or change the decision.
 */
export function nextQuestion(profile: Profile, pool?: SolutionMatch[]): Question | null {
  if (profile.steps.length === 0 && !profile.skipped.includes(skipKey("steps"))) return STEPS_QUESTION;
  const analysis = analyze(profile);
  const focus = profile.steps.find((s) => s.id === analysis.focusStepId);

  const ask = (def: FieldDef, step?: Step): Question | null => {
    const facts = step ? step.facts : profile.facts;
    if (facts[def.key] || profile.skipped.includes(skipKey(def.key, step?.id))) return null;
    return { key: def.key, stepId: step?.id, question: def.question.replace("{step}", step?.name ?? ""), why: def.why, options: def.options };
  };
  const global = (...keys: string[]) => () => keys.map((k) => ask(globalField(k)!)).find(Boolean) ?? null;
  const onFocus = (...keys: string[]) => () => (focus ? (keys.map((k) => ask(stepField(k)!, focus)).find(Boolean) ?? null) : null);
  const capacities = () =>
    profile.steps
      .filter((s) => !s.facts.cycleTimeSec && !s.facts.capacityPerHour)
      .map((s) => ask(stepField("capacityPerHour")!, s))
      .find(Boolean) ?? null;

  const essentials = [global("goal.primary", "line.monthlyDemand", "line.shiftsPerDay", "line.hoursPerShift", "line.operatingDaysPerYear"), capacities];
  for (const stage of essentials) {
    const question = stage();
    if (question) return question;
  }

  if (pool?.length) {
    for (const item of buildRegister(profile, pool).items) {
      const def = fieldDef(item);
      if (!def || !item.field || item.impact === "low" || item.state === "confirmed") continue;
      const step = profile.steps.find((s) => s.id === item.field!.stepId);
      const question = ask(def, step);
      if (question) return { ...question, why: item.effects[0] ?? question.why, impact: item.impact };
    }
    return null;
  }

  const sequence = [
    onFocus("operatorsPerShift", "necessary", "improvementTried", "requirementOwner", "application"),
    global("site.itemWeightKg", "site.availableAreaM2", "company.country", "line.labourCostPerHour"),
    global("finance.currency", "finance.availableCapital", "finance.horizonMonths", "finance.riskTolerance", "finance.currentCash", "finance.minCashReserve", "finance.monthlyOperatingBudget"),
    global("site.consistentProduct", "site.internalOwner", "site.powerAvailable", "site.staffInformed"),
    global("line.monthlyDemandHigh", "line.annualDemandGrowth", "site.existingMachinery", "line.monthlyDemandLow", "company.industry", "company.name", "finance.maxUpfrontSpend", "finance.maxPaybackMonths", "line.demandSecuredMonths"),
  ];
  for (const stage of sequence) {
    const question = stage();
    if (question) return question;
  }
  return null;
}

export interface Coverage { label: string; known: number; total: number }

export function coverage(profile: Profile): Coverage[] {
  const analysis = analyze(profile);
  const focus = profile.steps.find((s) => s.id === analysis.focusStepId);
  const count = (label: string, flags: boolean[]) => ({ label, known: flags.filter(Boolean).length, total: flags.length });
  const g = (k: string) => Boolean(profile.facts[k]);
  return [
    count("Diagnosis", [profile.steps.length > 0, g("goal.primary"), g("line.monthlyDemand"), g("line.shiftsPerDay"), g("line.hoursPerShift"), g("line.operatingDaysPerYear"), g("line.monthlyDemandHigh"), g("line.annualDemandGrowth"), ...profile.steps.map((s) => Boolean(s.facts.capacityPerHour || s.facts.cycleTimeSec))]),
    count("Technical fit", [Boolean(focus?.facts.application), g("site.itemWeightKg"), g("site.availableAreaM2"), g("company.country")]),
    count("Underwriting", [Boolean(focus?.facts.operatorsPerShift), g("line.labourCostPerHour"), g("finance.currency"), g("finance.horizonMonths"), g("finance.riskTolerance"), g("finance.availableCapital")]),
    count("Readiness", [g("site.consistentProduct"), g("site.internalOwner"), g("site.powerAvailable"), g("site.staffInformed")]),
  ];
}
