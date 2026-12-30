// Shared authoring controls. Dense editors use sm; ordinary forms use md.
// Keep multiline controls flexible by applying CONTROL_HEIGHTS only to single-line controls.
export const CONTROL_FOCUS =
  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-tk-accent focus-visible:ring-offset-2 focus-visible:ring-offset-tk-bg";

export const CONTROL_BASE =
  "w-full border bg-tk-bg text-tk-ink transition-colors " +
  "placeholder:text-tk-ink-3 focus:outline-hidden focus:ring-2 " +
  "disabled:cursor-not-allowed disabled:opacity-50";

export const CONTROL_DEFAULT =
  "border-tk-line hover:enabled:border-tk-ink-3 focus:border-tk-accent focus:ring-tk-accent/25";

export const CONTROL_ERROR =
  "border-tk-danger focus:border-tk-danger focus:ring-tk-danger/25";

export const CONTROL_SIZES = {
  sm: "rounded-lg px-2.5 py-1 text-sm leading-5",
  md: "rounded-lg px-3 py-1.5 text-sm leading-5"
} as const;

export const CONTROL_HEIGHTS = { sm: "h-8", md: "h-9" } as const;
export type ControlSize = keyof typeof CONTROL_SIZES;

export const FIELD_LABEL = "block text-xs font-medium text-tk-ink-2";
export const CHECKBOX_ROW =
  "flex min-h-8 cursor-pointer items-center gap-2 rounded-lg py-1 text-sm font-normal text-tk-ink-2 has-disabled:cursor-not-allowed has-disabled:text-tk-ink-3";
export const PANEL_SURFACE =
  "rounded-xl border border-tk-line-soft bg-tk-bg";
export const MENU_SURFACE =
  "rounded-lg border border-tk-line-soft bg-tk-bg py-1 shadow-lg";
export const MENU_ITEM =
  "flex min-h-9 w-full items-center gap-2 px-3 py-2 text-left text-sm text-tk-ink-2 transition-colors hover:enabled:bg-tk-fill focus-visible:bg-tk-accent-soft focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50";

