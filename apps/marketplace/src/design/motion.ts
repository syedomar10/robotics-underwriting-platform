/** Shared motion presets (CSS classes defined in styles/motion.css). Reduced motion is handled in CSS. */
export const MOTION = {
  /** Page header entrance on load. */
  enter: "motion-enter",
  enterDelayed: "motion-enter-delayed",
  /** Section / card-group reveal at ~20 % visibility (scroll-driven, progressive enhancement). */
  reveal: "motion-reveal",
  fade: "motion-fade",
  dialog: "motion-dialog",
  /** Hover lift + press for link cards. */
  lift: "interactive-lift",
} as const;
