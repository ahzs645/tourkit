import { expect, it } from "vitest";
import { TutorialManifestSchema } from "../core/schema";
import { tutorialManifestToRecordingDraft } from "../recording/draft";
import { tutorialDocument } from "./document";
import { tutorialMarkdown } from "./guides";

const setup = {
  kind: "overview" as const,
  goal: "Find the project's Reports folder and explain its purpose.",
  audience: ["New staff"],
  access: ["Practice workspace with the sample project"],
  startingScreen: "Project → Reports",
  scenarioDate: "2026-09-18",
  sources: [{ title: "User manual", version: "Supplemented 2026-09-20", articleIds: ["303107"], capturedAt: "2026-09-20" }],
  applicationVersion: "Practice stage 2.31",
  limitations: ["This overview does not assess creating or editing records."],
};

const manifest = TutorialManifestSchema.parse({
  schemaVersion: 1, id: "lesson-setup", title: "Review the Reports folder", defaultMode: "practice",
  launch: { fixture: "sample-project", path: "/project/", hash: {} }, setup,
  chapters: [{ id: "review", title: "Review", steps: [
    { id: "reports-overview", contentKind: "note", completion: "continue", overlay: { title: "Review Reports", body: "Read the overview, then choose Continue." } },
    { id: "open-settings", action: { id: "project.open", args: { page: "settings" } },
      check: { description: "the Settings folder is open.", all: [{ path: "project.page", equals: "settings" }] },
      overlay: { title: "Open Settings", body: "Open the Settings folder." } },
    { id: "return-reports", action: { id: "project.open", args: { page: "reports" } },
      check: { description: "the Reports folder is open.", all: [{ path: "project.page", equals: "reports" }] },
      overlay: { title: "Return to Reports", body: "Return to the Reports folder." } },
  ] }],
});

it.each([
  ["manifest", { manifest }],
  ["draft", { draft: tutorialManifestToRecordingDraft(manifest) }],
])("writes a %s's setup and limits without inventing a screenshot or outcome or renumbering actions", (_kind, source) => {
  const doc = tutorialDocument(source);
  const preparation = doc.chapters[0].steps[0];
  const markdown = tutorialMarkdown(doc);
  expect(doc.chapters[0].title).toBe("Lesson setup");
  expect(preparation).toMatchObject({ number: 0, contentKind: "prerequisite", screenshotMode: "none" });
  expect(preparation.actionNumber).toBeUndefined();
  expect(preparation.outcome).toBeUndefined();
  expect(preparation.screenshot).toBeUndefined();
  expect(preparation.instruction).toContain(setup.goal);
  expect(preparation.instruction).toContain(setup.startingScreen);
  expect(preparation.instruction).toContain(setup.scenarioDate);
  expect(preparation.instruction).toContain(setup.applicationVersion);
  expect(preparation.instruction).toContain(setup.sources[0].version);
  expect(preparation.instruction).toContain("articles 303107");
  expect(preparation.instruction).toContain(setup.limitations[0]);
  expect(preparation.instruction).not.toContain("Done when:");
  expect(markdown).toContain("### Prerequisite: Before you begin");
  expect(markdown).toContain(setup.limitations[0]);
  expect(markdown).not.toContain("![");
  expect(doc.chapters[1].steps.map((step) => step.actionNumber)).toEqual([undefined, 1, 2]);
  expect(markdown).toContain("### 1. Open Settings");
  expect(markdown).toContain("### 2. Return to Reports");
  expect(doc.chapters[1].steps.map((step) => step.number)).toEqual([1, 2, 3]);
});
