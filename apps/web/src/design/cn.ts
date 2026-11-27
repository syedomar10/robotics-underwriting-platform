/** Joins class names, skipping falsy values. Presentation helper only. */
export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
