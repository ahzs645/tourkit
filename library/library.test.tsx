// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { parseTutorialManifest } from "../core/schema";
import { TutorialLibrary } from "./tutorial-library";
import { TutorialLibraryProgress } from "./progress";
import { createTutorialLibraryStatusSource, useTutorialLibraryStatuses } from "./status-source";
import { createTutorialCompletionStore } from "../player/completion-store";
import { TutorialCardMenu } from "../components/tutorial-card-menu";
import type { TutorialLesson } from "../core/lesson";
import type { TutorialManifest } from "../core/schema";
import { capturedLessonSummary, filterTutorialLibrarySections, isCapturedLesson, tutorialLessonSummary, tutorialLibraryExportGroups, tutorialLibrarySummary, tutorialMatchesQuery, tutorialStatusKind, tutorialsInSections, type CapturedLessonSummary, type TutorialLibrarySection } from "./model";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function lesson(id: string, title: string, setup = false) {
  return parseTutorialManifest({
    schemaVersion: 1, id, title, description: `Learn ${title.toLowerCase()}`, estimatedMinutes: 7,
    launch: { path: "/training", fixture: "empty" },
    ...(setup ? { setup: { kind: "task", goal: "Create a purchase order", audience: ["Storekeepers"], access: ["Training workspace"], startingScreen: "Inventory",
      sources: [{ title: "Operations guide", version: "1", articleIds: ["receiving-42"] }], limitations: ["Practice only"] } } : {}),
    chapters: [{ id: "start", title: "Start", steps: [{ id: "read", completion: "continue", overlay: { title, body: "Read the introduction" } }] }],
  });
}

const inventory = lesson("inventory.create-order", "Create an order", true);
const astronomy = lesson("astronomy.plan-session", "Plan an observing session");
const collections: readonly TutorialLibrarySection[] = [
  { id: "supply-chain", title: "Warehouse training", description: "Receiving supplies", tutorials: [inventory] },
  { id: "night-sky", title: "Observatory training", tutorials: [astronomy] },
];

describe("published tutorial library model", () => {
  it("combines word search, status and setup filters without relying on manifest track IDs", () => {
    const statuses = { [inventory.id]: { completedAt: 17 }, [astronomy.id]: { inProgressStep: 1 } };
    expect(filterTutorialLibrarySections(collections, statuses, { query: "STOREKEEPERS receiving-42", status: "done", lessonKind: "task" }).map((section) => section.id)).toEqual(["supply-chain"]);
    expect(filterTutorialLibrarySections(collections, statuses, { query: "order", status: "in-progress" })).toEqual([]);
    expect(filterTutorialLibrarySections(collections, statuses, { status: "in-progress" })[0].shown).toEqual([astronomy]);
    expect(tutorialLibraryExportGroups(collections)).toEqual(collections.map(({ id, title, tutorials }) => ({ id, title, tutorials })));
  });

  it("counts lessons once and suggests unfinished progress ahead of new lessons, never completed progress", () => {
    const duplicate = [...collections, { id: "featured", title: "Featured", tutorials: [inventory] }];
    expect(tutorialsInSections(duplicate)).toEqual([inventory, astronomy]);
    const statuses = { [inventory.id]: { completedAt: 0, inProgressStep: 1 }, [astronomy.id]: { inProgressStep: 1 } };
    expect(tutorialStatusKind(statuses[inventory.id])).toBe("done");
    expect(tutorialLibrarySummary([inventory, inventory, astronomy], statuses)).toMatchObject({ total: 2, completedCount: 1, suggested: astronomy, inProgress: astronomy });
    expect(tutorialLibrarySummary([inventory], statuses).suggested).toBeNull();
  });
});

describe("library status source", () => {
  it("keys snapshots by actual IDs and invalidates through the host's same-document subscription", () => {
    let changed: (() => void) | undefined;
    const dispose = vi.fn();
    const completions: Record<string, { completedAt: number }> = { first: { completedAt: 17 } };
    const source = createTutorialLibraryStatusSource({
      readCompletions: () => completions,
      readProgress: (id) => id === "second" ? { stepIndex: 2 } : null,
      subscribe: (listener) => { changed = listener; return dispose; },
    });
    const notify = vi.fn();
    const stop = source.subscribe(notify);
    const first = source.getSnapshot(["first"]);
    expect(source.getSnapshot(["first"])).toBe(first);
    expect(source.getSnapshot(["second"])).toEqual({ second: { inProgressStep: 3 } });
    completions.second = { completedAt: 23 };
    changed?.();
    expect(notify).toHaveBeenCalledOnce();
    expect(source.getSnapshot(["second"])).toEqual({ second: { completedAt: 23, inProgressStep: 3 } });
    stop();
    expect(dispose).toHaveBeenCalledOnce();
  });

  it("reports every mode a lesson was completed in, from a per-mode completion store", () => {
    const completions = createTutorialCompletionStore({ namespace: "library-modes" });
    try {
      completions.mark("both", "practice");
      completions.mark("both", "autoplay");
      completions.mark("watched", "autoplay");
      const source = createTutorialLibraryStatusSource({ readCompletions: completions.read, readProgress: () => null });
      const statuses = source.getSnapshot(["both", "watched", "none"]);
      expect(statuses.both.completedModes).toEqual(["practice", "autoplay"]);
      expect(statuses.watched.completedModes).toEqual(["autoplay"]);
      expect(statuses.none).toBeUndefined();
      expect(tutorialStatusKind(statuses.watched)).toBe("done");
    } finally { completions.clear(); }
  });

  it("updates mounted consumers on writes, catalog replacement and persistence-scope replacement", async () => {
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    const completions: Record<string, { completedAt: number }> = {};
    const first = createTutorialLibraryStatusSource({ readCompletions: () => completions, readProgress: () => null });
    const second = createTutorialLibraryStatusSource({ readCompletions: () => ({}), readProgress: () => null });
    function Consumer({ ids, source }: { ids: string[]; source: typeof first }) {
      const statuses = useTutorialLibraryStatuses(ids, source);
      return <output>{JSON.stringify(statuses)}</output>;
    }
    try {
      await act(async () => root.render(<Consumer ids={[inventory.id]} source={first} />));
      expect(host.textContent).toBe("{}");
      completions[inventory.id] = { completedAt: 42 };
      await act(async () => first.invalidate());
      expect(host.textContent).toContain('"completedAt":42');
      await act(async () => root.render(<Consumer ids={[astronomy.id]} source={first} />));
      expect(host.textContent).toBe("{}");
      await act(async () => root.render(<Consumer ids={[inventory.id]} source={second} />));
      expect(host.textContent).toBe("{}");
    } finally { await act(async () => root.unmount()); host.remove(); }
  });
});

describe("library interface", () => {
  it("renders unrelated collections, metadata and callback launches without an application environment", async () => {
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    const launch = vi.fn();
    const ordered = { ...astronomy, prerequisites: [inventory.id] };
    try {
      await act(async () => root.render(<TutorialLibrary sections={[collections[0], { ...collections[1], tutorials: [ordered] }]} onLaunch={launch} layout="rows" showSectionNavigation showLessonTypeFilter={false} />));
      expect(host.textContent).toContain("Warehouse training");
      expect(host.textContent).toContain("Observatory training");
      expect(host.textContent).toContain("7 min");
      expect(host.textContent).toContain("Best after: Create an order");
      expect(host.querySelector('[data-testid="tutorial-setup"]')?.textContent).toContain("Create a purchase order");
      const row = host.querySelector(`[data-tutorial-card="${astronomy.id}"]`)!;
      const watch = Array.from(row.querySelectorAll("button")).find((button) => button.textContent === "Watch")!;
      await act(async () => watch.click());
      expect(launch).toHaveBeenCalledWith(ordered, "autoplay");
      const statusFilter = host.querySelector('[role="group"][aria-label="Filter tutorials by status"]')!;
      const done = Array.from(statusFilter.querySelectorAll("button")).find((button) => button.textContent?.startsWith("Completed"))!;
      await act(async () => done.click());
      expect(host.querySelectorAll("[data-tutorial-card]")).toHaveLength(0);
      expect(host.textContent).toContain("No tutorials match.");
      expect(host.querySelector('[aria-disabled="true"]')?.hasAttribute("href")).toBe(false);
    } finally { await act(async () => root.unmount()); host.remove(); }
  });

  it("keeps link routing and menu actions supplied by the consumer and uses completed-state labels", async () => {
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    const statuses = { [inventory.id]: { completedAt: 17, inProgressStep: 1 } };
    try {
      await act(async () => root.render(<>
        <TutorialLibraryProgress tutorials={[inventory, astronomy]} statuses={statuses} launchHref={(tutorial, mode) => `/academy/${tutorial.id}?mode=${mode}`} />
        <TutorialLibrary sections={collections} statuses={statuses} launchHref={(tutorial, mode) => `/academy/${tutorial.id}?mode=${mode}`} numberLessons
          renderMenu={(tutorial, notify) => <button type="button" onClick={() => notify(`Exported ${tutorial.title}`)}>Export</button>} />
      </>));
      const progress = host.querySelector("aside")!;
      expect(progress.querySelector("a")?.getAttribute("href")).toBe(`/academy/${astronomy.id}?mode=practice`);
      const card = host.querySelector(`[data-tutorial-card="${inventory.id}"]`)!;
      expect(card.textContent).toContain("Practice again");
      expect(card.querySelector("a")?.getAttribute("href")).toBe(`/academy/${inventory.id}?mode=practice`);
      await act(async () => card.querySelector("button")!.click());
      expect(host.querySelector('[role="status"]')?.textContent).toBe("Exported Create an order");
    } finally { await act(async () => root.unmount()); host.remove(); }
  });

  it("lists lesson summaries without step bodies and hands the same summaries to host callbacks", async () => {
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    const twoChapters = parseTutorialManifest({ ...inventory, id: "two-chapters", chapters: [
      { id: "a", title: "A", steps: [{ id: "a1", completion: "continue", overlay: { title: "A1", body: "Read." } }, { id: "a2", completion: "continue", overlay: { title: "A2", body: "Read." } }] },
      { id: "b", title: "B", steps: [{ id: "b1", completion: "continue", overlay: { title: "B1", body: "Read." } }] },
    ] });
    const summary = tutorialLessonSummary(twoChapters);
    expect(summary).not.toHaveProperty("chapters");
    expect(summary).toMatchObject({ id: "two-chapters", chapterCount: 2, stepCount: 3, setup: twoChapters.setup });
    const launched: unknown[] = [];
    try {
      await act(async () => root.render(<>
        <TutorialLibraryProgress tutorials={[summary]} statuses={{}} onLaunch={(tutorial) => launched.push(tutorial)} />
        <TutorialLibrary sections={[{ id: "summaries", title: "Summaries", tutorials: [summary] }]} statuses={{ [summary.id]: { inProgressStep: 2 } }}
          onLaunch={(tutorial, mode) => launched.push([tutorial.stepCount, mode])} renderMenu={(tutorial) => <span data-testid="menu">{tutorial.chapterCount}</span>} />
      </>));
      const card = host.querySelector('[data-tutorial-card="two-chapters"]')!;
      expect(card.textContent).toContain("2 chapters · 3 steps");
      expect(card.textContent).toContain("Step 2 of 3");
      expect(host.querySelector('[data-testid="menu"]')?.textContent).toBe("2");
      await act(async () => Array.from(card.querySelectorAll("button")).find((button) => button.textContent === "Watch")!.click());
      expect(launched).toEqual([[3, "autoplay"]]);
    } finally { await act(async () => root.unmount()); host.remove(); }
  });
});

it("filters by role, application path and task group together", () => {
  const t = lesson("roles", "Role search", true);
  const sections = [{ id: "work", title: "Work", tutorials: [t] }];
  const filter = { role: "Storekeepers", system: "/training", sectionId: "work" };
  expect(filterTutorialLibrarySections(sections, {}, filter)).toHaveLength(1);
  for (const key of Object.keys(filter)) {
    expect(filterTutorialLibrarySections(sections, {}, { ...filter, [key]: "wrong" })).toHaveLength(0);
  }
});

describe("captured lessons beside application lessons", () => {
  const view: TutorialLesson<"capture"> = {
    kind: "capture", id: "supplier-site", title: "Order from the supplier", revision: "steps-2-x", startStepId: "open",
    steps: [{ id: "open", title: "Open", instructions: "Open it.", completion: "outcome" }, { id: "send", title: "Send", instructions: "Send it.", completion: "outcome" }],
  };
  const captured = capturedLessonSummary(view, { description: "Uses the supplier's own website.", setup: inventory.setup });
  const sections: readonly TutorialLibrarySection<TutorialManifest | CapturedLessonSummary>[] = [
    { id: "mixed", title: "Purchasing", tutorials: [inventory, captured] },
    { id: "websites", title: "Websites", tutorials: [captured] },
    { id: "empty", title: "Empty", tutorials: [] },
  ];

  it("summarises a capture as plain data and filters, counts and suggests it like any lesson", () => {
    expect(JSON.parse(JSON.stringify(captured))).toEqual({
      kind: "capture", id: "supplier-site", title: "Order from the supplier", description: "Uses the supplier's own website.",
      setup: inventory.setup, revision: "steps-2-x", stepCount: 2,
    });
    expect([inventory, tutorialLessonSummary(inventory), captured].map(isCapturedLesson)).toEqual([false, false, true]);
    const shown = (filter: Parameters<typeof filterTutorialLibrarySections>[2], statuses = {}) =>
      filterTutorialLibrarySections(sections, statuses, { sectionId: "mixed", ...filter }).flatMap((section) => section.shown.map((entry) => entry.id));
    expect(shown({})).toEqual([inventory.id, captured.id]);
    expect(shown({ lessonKind: "capture" })).toEqual([captured.id]);
    expect(shown({ lessonKind: "task" })).toEqual([inventory.id, captured.id]);
    expect(shown({ role: "Storekeepers", query: "supplier's own" })).toEqual([captured.id]);
    // It runs on no application page.
    expect(shown({ system: "/training" })).toEqual([inventory.id]);
    expect(shown({ status: "in-progress" }, { [captured.id]: { inProgressStep: 2 } })).toEqual([captured.id]);
    expect(tutorialMatchesQuery(captured, "undefined")).toBe(false);
    const unique = tutorialsInSections(sections);
    expect(tutorialLibrarySummary(unique, { [inventory.id]: { completedAt: 1 } })).toMatchObject({ total: 2, completedCount: 1, suggested: captured });
  });

  it("keeps captures out of application export and menus", () => {
    expect(tutorialLibraryExportGroups(sections)).toEqual([
      { id: "mixed", title: "Purchasing", tutorials: [inventory] }, { id: "empty", title: "Empty", tutorials: [] },
    ]);
    // @ts-expect-error The application menu needs a launch path and a manifest.
    void (() => <TutorialCardMenu tutorial={captured} onNotice={() => {}} />);
    // @ts-expect-error A library that lists only manifests cannot be given a capture.
    void (() => <TutorialLibrary<TutorialManifest> sections={sections} onLaunch={() => {}} />);
  });

  it("shows captured lessons in both layouts and hands them to the host's callbacks", async () => {
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    const launched: unknown[] = [];
    const render = (layout: "cards" | "rows") => root.render(<TutorialLibrary sections={[sections[0]]} layout={layout} statuses={{ [captured.id]: { inProgressStep: 2 } }}
      onLaunch={(entry, mode) => launched.push([isCapturedLesson(entry) ? entry.revision : entry.launch.path, mode])}
      renderMenu={(entry) => isCapturedLesson(entry) ? null : <button type="button">Menu</button>} />);
    try {
      for (const layout of ["cards", "rows"] as const) {
        await act(async () => render(layout));
        const card = host.querySelector('[data-tutorial-card="supplier-site"]')!;
        expect(card.textContent).toContain("Captured website");
        expect(card.textContent).toContain("Step 2 of 2");
        expect(card.textContent).not.toMatch(/undefined|NaN|chapter| min/);
        expect(card.textContent).not.toContain("Menu");
        expect(host.querySelector(`[data-tutorial-card="${inventory.id}"]`)!.textContent).toMatch(/7 min.*Beginner/);
        await act(async () => Array.from(card.querySelectorAll("button")).find((button) => button.textContent === "Continue")!.click());
      }
      expect(launched).toEqual([["steps-2-x", "practice"], ["steps-2-x", "practice"]]);
    } finally { await act(async () => root.unmount()); host.remove(); }
  });
});
