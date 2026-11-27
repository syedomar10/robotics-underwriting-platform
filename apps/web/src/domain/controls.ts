/**
 * Separates a manual implementation from the requirement behind it. Quality, safety and
 * compliance controls are never proposed for removal or bypass in live production.
 * Detection is deliberately broad: a false positive only adds caution.
 */
import { str, type Step } from "../discovery/profile";

const BY_NAME = /inspect|quality|safety|\btest|verif|check|complian|audit|calibrat|metal.?detect|x-?ray|steril|sanit|clean|hygien|allergen|label|trace|leak|weigh|certif|release|interlock|guard|prüf|kontroll|sicherheit/i;
const BY_OWNER = /\blaw\b|legal|regulat|complian|safety|quality|audit|haccp|\bgmp\b|\biso\b/i;

export const isControlStep = (step: Step): boolean =>
  str(step.facts, "application") === "quality_inspection" || BY_NAME.test(step.name) || BY_OWNER.test(str(step.facts, "requirementOwner") ?? "");

export const CONTROL_RULE = "Keep the current control running in live production. Any other way of meeting the requirement needs engineering and compliance validation before it replaces it.";
export const CONTROL_VALIDATION = "Engineering and compliance validation before it replaces the current control";
