/**
 * Minimal translation layer. Add a locale by adding a file with the same keys and registering it below.
 * Missing keys fall back to English, so partial translations are safe. Product data labels (parameters,
 * applications, categories) carry their own `de` strings in data/registry.
 */
import { de } from "./de";
import { en, type MessageKey } from "./en";

const locales = { en, de } as const;
export type Locale = keyof typeof locales;

export const locale: Locale = process.env.NEXT_PUBLIC_LOCALE === "de" ? "de" : "en";

export function t(key: MessageKey, lang: Locale = locale): string {
  const table: Partial<Record<MessageKey, string>> = locales[lang];
  return table[key] ?? en[key];
}

/** Picks the label for the active locale from a `{ en, de }` registry label. */
export const pick = (label: { en: string; de: string }, lang: Locale = locale) => label[lang] || label.en;

export type { MessageKey };
