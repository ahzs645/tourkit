"use client";

import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "../shared/cn";

/** Shared vertical resize grip. Callers supply sizing, positioning, and input handlers. */
export const ResizeHandle = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  function ResizeHandle({ className, children, ...props }, ref) {
    return (
      <div
        ref={ref}
        role="separator"
        aria-orientation="vertical"
        tabIndex={0}
        className={cn(
          "group flex w-4 touch-none cursor-col-resize select-none items-center justify-center rounded-lg outline-hidden hover:bg-tk-accent/10 focus-visible:ring-2 focus-visible:ring-tk-accent",
          className
        )}
        {...props}
      >
        <span aria-hidden="true" className="pointer-events-none h-10 w-1 rounded-full bg-tk-track transition-colors group-hover:bg-tk-accent group-focus-visible:bg-tk-accent" />
        {children}
      </div>
    );
  }
);

