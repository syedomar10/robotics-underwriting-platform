import Link from "next/link";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "./cn";
import { BUTTON_CLASS, SIZE_CLASS, type ButtonVariant, type Size } from "./variants";

type Visual = { variant?: ButtonVariant; size?: Size; block?: boolean };
const classes = ({ variant = "secondary", size = "md", block }: Visual, extra?: string) => cn(BUTTON_CLASS[variant], SIZE_CLASS[size], block && "btn-block", extra);

/** Native <button>. type, disabled, aria-* and handlers pass through unchanged. Default type stays the HTML default (submit inside forms). */
export function LiquidButton({ variant, size, block, className, ...rest }: Visual & ComponentPropsWithoutRef<"button">) {
  return <button {...rest} className={classes({ variant, size, block }, className)} />;
}

/** In-app link styled as a button (Next.js <Link>, so client navigation and basePath are preserved). */
export function LiquidLink({ variant, size, block, className, ...rest }: Visual & ComponentPropsWithoutRef<typeof Link>) {
  return <Link {...rest} className={classes({ variant, size, block }, className)} />;
}

/** Plain <a> styled as a button, for cross-app or external destinations. */
export function LiquidAnchor({ variant, size, block, className, ...rest }: Visual & ComponentPropsWithoutRef<"a">) {
  return <a {...rest} className={classes({ variant, size, block }, className)} />;
}
