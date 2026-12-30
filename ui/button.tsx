"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "../shared/cn";
import { Spinner } from "./spinner";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  /**
   * When true, renders only an icon — require aria-label via `aria-label`.
   * The icon is `leftIcon`, or the children when no `leftIcon` is given.
   */
  iconOnly?: boolean;
  fullWidth?: boolean;
}

const BASE =
  "inline-flex items-center justify-center gap-1.5 font-semibold transition-colors " +
  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-tk-bg " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-tk-primary text-tk-primary-ink shadow-xs hover:bg-tk-primary-hover focus-visible:ring-tk-accent",
  secondary:
    "border border-tk-line bg-tk-bg text-tk-ink-2 hover:border-tk-ink-3 hover:text-tk-ink " +
    "focus-visible:ring-tk-accent",
  ghost:
    "bg-transparent text-tk-ink-2 hover:bg-tk-fill hover:text-tk-ink focus-visible:ring-tk-accent",
  danger:
    "bg-tk-danger text-tk-bg shadow-xs hover:bg-tk-danger/85 focus-visible:ring-tk-danger",
  success:
    "bg-tk-success text-tk-bg shadow-xs hover:bg-tk-success/85 focus-visible:ring-tk-success"
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-7 px-2.5 text-xs rounded-lg",
  md: "h-9 px-3.5 text-sm rounded-lg",
  lg: "h-11 px-5 text-base rounded-lg"
};

const ICON_ONLY_SIZES: Record<ButtonSize, string> = {
  sm: "h-7 w-7 rounded-lg",
  md: "h-9 w-9 rounded-lg",
  lg: "h-11 w-11 rounded-lg"
};

const SPINNER_SIZES: Record<ButtonSize, string> = {
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
  lg: "h-5 w-5"
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    loading = false,
    leftIcon,
    rightIcon,
    iconOnly = false,
    fullWidth = false,
    disabled,
    className,
    children,
    type = "button",
    ...rest
  },
  ref
) {
  const isDisabled = disabled || loading;
  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        BASE,
        VARIANTS[variant],
        iconOnly ? ICON_ONLY_SIZES[size] : SIZES[size],
        fullWidth && "w-full",
        className
      )}
      {...rest}
    >
      {loading ? (
        <Spinner className={SPINNER_SIZES[size]} />
      ) : (
        leftIcon
      )}
      {iconOnly ? (!loading && !leftIcon ? children : null) : children}
      {!loading && rightIcon}
    </button>
  );
});

