import { describe, expect, it } from "vitest";

import {
  applyCaptureToDraft,
  createTutorialRecordingDraft,
  insertDraftStep,
  normalizeTutorialRecordingDraft,
  tutorialManifestToRecordingDraft,
  tutorialRecordingDraftToManifest,
} from "./draft";
import {
  deserializeTutorialRecordingDraft,
  serializeTutorialRecordingDraft
} from "./serialization";

describe("tutorial recording serialization", () => {
  it("round trips Continue explanations and validates their completion option", async () => {
    const draft = insertDraftStep(createTutorialRecordingDraft(), null);
    draft.steps[0].completion = "continue";
    draft.steps[0].contentKind = "note";
    const text = await serializeTutorialRecordingDraft(draft);
    expect((await deserializeTutorialRecordingDraft(text)).steps[0]).toMatchObject({ completion: "continue", contentKind: "note" });
    const invalid = JSON.parse(text);
    invalid.steps[0].completion = "invalid";
    await expect(deserializeTutorialRecordingDraft(JSON.stringify(invalid))).rejects.toThrow();
    delete draft.steps[0].completion;
    const legacyText = await serializeTutorialRecordingDraft(draft);
    expect(JSON.parse(legacyText).steps[0]).not.toHaveProperty("completion");
    expect((await deserializeTutorialRecordingDraft(legacyText)).steps[0]).not.toHaveProperty("completion");
  });

  it("reads drafts with a listed, unknown or missing track and keeps it through the manifest", async () => {
    const draft = insertDraftStep(createTutorialRecordingDraft(), null);
    Object.assign(draft.steps[0], { title: "Read", instruction: "Read this.", completion: "continue" });
    const saved = JSON.parse(await serializeTutorialRecordingDraft(draft));
    for (const track of ["clinical-data", "delivery", "observatory"]) {
      const imported = await deserializeTutorialRecordingDraft(JSON.stringify({ ...saved, track }));
      expect(imported.track).toBe(track);
      expect(normalizeTutorialRecordingDraft(structuredClone(imported)).track).toBe(track);
      const manifest = tutorialRecordingDraftToManifest(imported);
      expect(manifest.track).toBe(track);
      expect(tutorialManifestToRecordingDraft(manifest).track).toBe(track);
    }
    const { track: _track, ...older } = saved;
    expect((await deserializeTutorialRecordingDraft(JSON.stringify(older))).track).toBe("getting-started");
  });

  it("round trips a portable draft with narration audio", async () => {
    const draft = applyCaptureToDraft(createTutorialRecordingDraft({ id: "portable" }), {
      startedAt: new Date().toISOString(),
      durationMs: 900,
      warnings: [],
      actions: [{ id: "builder.addField", args: { type: "text" }, atMs: 200 }],
      audio: {
        blob: new Blob(["audio bytes"], { type: "audio/webm" }),
        mimeType: "audio/webm",
        durationMs: 900
      }
    });

    const imported = await deserializeTutorialRecordingDraft(
      await serializeTutorialRecordingDraft(draft)
    );

    expect(imported.id).toBe("portable");
    expect(imported.steps[0].action).toMatchObject({ id: "builder.addField" });
    expect(imported.audio?.blob.type).toBe("audio/webm");
    expect(await imported.audio?.blob.text()).toBe("audio bytes");
  });

  it("imports MediaRecorder audio MIME parameters from a portable draft", async () => {
    const draft = applyCaptureToDraft(createTutorialRecordingDraft({ id: "opus-audio" }), {
      startedAt: new Date().toISOString(),
      durationMs: 500,
      warnings: [],
      actions: [],
      audio: {
        blob: new Blob(["opus bytes"], { type: "audio/webm;codecs=opus" }),
        mimeType: "audio/webm;codecs=opus",
        durationMs: 500,
      },
    });

    const imported = await deserializeTutorialRecordingDraft(
      await serializeTutorialRecordingDraft(draft),
    );

    expect(imported.audio?.blob.type).toBe("audio/webm;codecs=opus");
    expect(await imported.audio?.blob.text()).toBe("opus bytes");
  });
});

