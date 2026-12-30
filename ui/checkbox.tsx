"use client";

import { forwardRef, useEffect, useRef, type InputHTMLAttributes } from "react";
import clsx from "clsx";
import { CONTROL_FOCUS } from "./control-styles";
import styles from "./checkbox.module.css";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  indeterminate?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { indeterminate = false, className, ...rest },
  ref
) {
  const innerRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (innerRef.current) innerRef.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <input
      ref={(node) => {
        innerRef.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      }}
      type="checkbox"
      className={clsx(
        styles.checkbox,
        CONTROL_FOCUS,
        "h-4 w-4 shrink-0 cursor-pointer appearance-none rounded-sm border border-tk-ink-3 bg-tk-bg text-tk-primary-ink transition-colors checked:border-tk-primary checked:bg-tk-primary indeterminate:border-tk-primary indeterminate:bg-tk-primary",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...rest}
    />
  );
});

