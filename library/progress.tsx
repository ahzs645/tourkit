"use client";

import type { ReactElement } from "react";
import { CircleCheck } from "lucide-react";
import type { TutorialManifest } from "../core/schema";
import { TutorialLaunchControl, type TutorialLibraryLaunch } from "./lesson";
import { tutorialLibrarySummary, type TutorialLibraryEntry, type TutorialLibraryStatuses } from "./model";

export type TutorialLibraryProgressProps<T extends TutorialLibraryEntry = TutorialManifest> = TutorialLibraryLaunch<T> & {
  tutorials: readonly T[];
  statuses: TutorialLibraryStatuses;
  variant?: "card" | "compact";
  label?: string;
  startLabel?: string;
};

export function TutorialLibraryProgress<T extends TutorialLibraryEntry = TutorialManifest>({ tutorials, statuses, variant = "card", label = "Learning progress", startLabel = "Start", ...launch }: TutorialLibraryProgressProps<T>): ReactElement {
  const { total, completedCount, inProgress, suggested } = tutorialLibrarySummary(tutorials, statuses);
  const progress = (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={completedCount}
      className={variant === "card" ? "mt-3 h-2 overflow-hidden rounded-full bg-tk-track" : "h-1.5 w-32 overflow-hidden rounded-full bg-tk-track"}>
      <div className="h-full rounded-full bg-tk-success transition-[width]" style={{ width: `${total ? completedCount / total * 100 : 0}%` }} />
    </div>
  );
  if (variant === "compact") return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-4" aria-label={label}>
      <div className="flex items-center gap-3 text-sm text-tk-ink-3"><span>{completedCount} of {total} completed</span>{progress}</div>
      {suggested ? <TutorialLaunchControl {...launch} tutorial={suggested} mode="practice" className="rounded-lg bg-tk-primary px-4 py-2 text-sm font-semibold text-tk-primary-ink hover:bg-tk-primary-hover">{inProgress ? "Continue" : completedCount ? "Next lesson" : startLabel}</TutorialLaunchControl> : null}
    </div>
  );
  return (
    <aside aria-label={label} className="rounded-2xl border border-tk-line-soft bg-tk-bg p-5 shadow-xs">
      <p className="text-xs font-semibold uppercase tracking-wide text-tk-ink-3">Your progress</p>
      <p className="mt-2 text-2xl font-semibold">{completedCount}<span className="text-base font-normal text-tk-ink-3"> of {total} completed</span></p>
      {progress}
      {suggested ? (
        <TutorialLaunchControl {...launch} tutorial={suggested} mode="practice" className="mt-4 flex w-full items-center justify-center rounded-lg bg-tk-primary px-4 py-2 text-sm font-semibold text-tk-primary-ink hover:bg-tk-primary-hover">
          {inProgress ? `Continue: ${suggested.title}` : completedCount ? `Next: ${suggested.title}` : startLabel}
        </TutorialLaunchControl>
      ) : total > 0 ? <p className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-tk-success"><CircleCheck className="h-4 w-4" aria-hidden="true" />You have finished every tutorial.</p> : null}
    </aside>
  );
}
