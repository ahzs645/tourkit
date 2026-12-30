"use client";

import type { ReactNode } from "react";
import { cn } from "../shared/cn";
import { CONTROL_FOCUS } from "../ui/control-styles";

/** A few exclusive views, one of them on. Each stays a pressed or unpressed button. */
export function SegmentedControl<Value extends string>({ label, value, options, onChange }: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string; icon?: ReactNode }[];
  onChange: (value: Value) => void;
}) {
  return <div role="group" aria-label={label} className="inline-flex w-fit max-w-full items-center gap-0.5 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800">
    {options.map((option) => <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}
      className={cn(CONTROL_FOCUS, "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors", option.value === value
        ? "bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300"
        : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white")}>
      {option.icon}{option.label}
    </button>)}
  </div>;
}
