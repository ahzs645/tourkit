"use client";

import { forwardRef, type SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../shared/cn";
import {
  CONTROL_BASE,
  CONTROL_DEFAULT,
  CONTROL_ERROR,
  CONTROL_SIZES,
  CONTROL_HEIGHTS,
  type ControlSize
} from "./control-styles";

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  invalid?: boolean;
  size?: ControlSize;
}

/**
 * A native select that looks like BuilderSelect's trigger. It keeps the
 * platform's picker on phones and announces its value, so use it for plain
 * lists; use BuilderSelect when options need icons, descriptions or search.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { invalid, size = "md", className, children, ...rest },
  ref
) {
  return (
    <span className="relative block w-full">
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          CONTROL_BASE,
          invalid ? CONTROL_ERROR : CONTROL_DEFAULT,
          CONTROL_SIZES[size],
          CONTROL_HEIGHTS[size],
          "cursor-pointer appearance-none truncate pr-8",
          className
        )}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
    </span>
  );
});
