// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parseBrowserCapture, serializeBrowserCapture } from "../browser-capture/validation";
import { importBrowserCapture, exportBrowserCaptureZip } from "../browser-capture/archive";
import { createCaptureStudioSample } from "./sample";
import { moveCaptureStep, removeCaptureStep, replaceCaptureCheckpoint, replaceCaptureTargetText, updateCaptureStep } from "./model";
import { captureReadingHtml, captureReadingMarkdown } from "./reading-export";
import { joinRecording, redactRecording } from "./recording-tools";
import { resolveTarget, targetDetails } from "../browser-capture/targets";

describe("captured-website authoring", () => {
  it("keeps reordered checkpoints, repaired targets, copy edits and privacy classification through a portable package", async () => {
    const original = createCaptureStudioSample();
    original.privacy = { mode: "unreviewed" };
    let edited = updateCaptureStep(original, "save", { title: "Save this project", instruction: "Confirm the project name, then create it.", target: { nodeId: 24, documentId: "sample", label: "Create project" } });
    edited = moveCaptureStep(edited, "save", -1);
    edited = removeCaptureStep(edited, "result");
    const reimported = await importBrowserCapture(await exportBrowserCaptureZip(edited));
    expect(reimported.steps.map((step) => step.id)).toEqual(["open", "save", "name"]);
    expect(reimported.steps[1]).toMatchObject({ atMs: 3002, title: "Save this project", target: { nodeId: 24 } });
    expect(reimported.events).toEqual(original.events);
    expect(reimported.privacy.mode).toBe("unreviewed");
    expect(JSON.stringify(reimported)).not.toContain("syntheticDataOnly");
    expect(original.steps[2]!.title).toBe("Create the project");
  });

  it("persists a target text edit in recorded DOM without pretending screenshots were redacted", () => {
    const original = createCaptureStudioSample();
    const edited = replaceCaptureTargetText(original, "open", "Create a plan");
    expect(serializeBrowserCapture(edited)).toContain("Create a plan");
    expect(JSON.stringify(original.events)).not.toContain("Create a plan");
    expect(edited.warnings).toContainEqual(expect.objectContaining({ code: "edited-interface-screenshots", stepId: "open" }));
    expect(edited.privacy.mode).toBe("unreviewed");
    expect(parseBrowserCapture(edited).events).toEqual(edited.events);
  });

  it("does not turn a display-data edit into a required learner answer", () => {
    const edited = replaceCaptureTargetText(createCaptureStudioSample(), "name", "A new baseline");
    expect(JSON.stringify(edited.events)).toContain("A new baseline");
    expect(edited.steps.find((step) => step.id === "name")!.value).toBeUndefined();
  });

  it("edits a button and text introduced by separate incremental DOM additions", () => {
    const capture = createCaptureStudioSample();
    const start = capture.events[0]!.timestamp;
    capture.steps[1]!.target = { nodeId: 100, documentId: "sample" };
    capture.events.splice(2, 0, { type: 3, timestamp: start + 10, data: { source: 0, adds: [
      { parentId: 3, nextId: null, node: { type: 2, id: 100, tagName: "button", attributes: {}, childNodes: [] } },
      { parentId: 100, nextId: null, node: { type: 3, id: 101, textContent: "Created in a mutation" } },
    ] } });
    const edited = replaceCaptureTargetText(capture, "name", "New button label");
    expect(edited.events[2]).toMatchObject({ data: { adds: [{ node: { id: 100 } }, { node: { id: 101, textContent: "New button label" } }] } });
    expect(JSON.stringify(capture.events[2])).toContain("Created in a mutation");
  });

  it("edits repeated checkpoints of one document without changing a reused node ID on another page", () => {
    const capture = createCaptureStudioSample();
    const start = capture.events[0]!.timestamp;
    const firstSnapshot = capture.events.find((event) => event.type === 2)!;
    capture.events = [
      capture.events[0]!,
      { type: 5, timestamp: start, data: { tag: "tourkit-document", payload: { documentId: "sample" } } },
      ...capture.events.slice(1),
      { type: 4, timestamp: start + 5000, data: { href: "https://example.invalid/projects", width: 1024, height: 700 } },
      { ...firstSnapshot, timestamp: start + 5001 },
      { type: 5, timestamp: start + 6000, data: { tag: "tourkit-document", payload: { documentId: "second" } } },
      { ...firstSnapshot, timestamp: start + 6001 },
    ];
    capture.pages!.push({ id: "second", origin: "https://example.invalid", path: "/second" });
    const edited = replaceCaptureTargetText(capture, "open", "Make another plan");
    expect(JSON.stringify(edited.events.find((event) => event.timestamp === start + 5001))).toContain("Make another plan");
    expect(JSON.stringify(edited.events.at(-1))).not.toContain("Make another plan");
    expect(JSON.stringify(edited.events.at(-1))).toContain("New project");
    capture.steps[0]!.target!.documentId = "second";
    expect(() => replaceCaptureTargetText(capture, "open", "Wrong page")).toThrow("another captured document");
  });

  it("escapes authored markup in reading exports", () => {
    const capture = createCaptureStudioSample();
    capture.title = '<script>alert("title")</script>';
    capture.steps[0]!.instruction = '<img src=x onerror="alert(1)">';
    const html = captureReadingHtml(capture);
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x');
    expect(captureReadingMarkdown(capture)).toContain('\\<script\\>');
  });
});

describe("practice authoring", () => {
  it("joins with new document IDs, remaps routes and replaces a single screen", async () => {
    const base = createCaptureStudioSample();
    const take = createCaptureStudioSample();
    take.steps[0]!.nextStepId = "save";
    take.steps[0]!.links = [{ target: { nodeId: 22 }, stepId: "result" }];
    const joined = joinRecording(base, take);
    expect(joined.steps[3]!.finishOnSuccess).toBe(true);
    const added = joined.steps[4]!;
    expect(added.target?.documentId).not.toBe("sample");
    expect(added.nextStepId).toBe(joined.steps[6]!.id);
    expect(added.links![0]!.stepId).toBe(joined.steps.at(-1)!.id);
    expect(added.atMs).toBeGreaterThan(base.steps.at(-1)!.atMs);
    const replaced = joinRecording(base, take, { id: "name", from: "save" });
    expect(replaced.steps).toHaveLength(4);
    expect(replaced.steps[1]).toMatchObject({ id: "name", title: base.steps[1]!.title, target: { nodeId: 24 } });
    const deleted = removeCaptureStep(joined, joined.steps[6]!.id);
    expect(deleted.steps[4]!.nextStepId).toBeUndefined();
    expect(await importBrowserCapture(new Uint8Array(await (await exportBrowserCaptureZip(deleted)).arrayBuffer()))).toEqual(deleted);
    take.viewport.width++;
    expect(() => joinRecording(base,take)).toThrow(/viewport/);
  });
  it("removes repeated text, image bytes and API copies without editing the source", () => {
    const base = createCaptureStudioSample();
    base.services = {fixtures:[{id:"demo",request:{url:"/api",method:"GET"},response:{body:{name:"Launch plan"}}}]};
    const clean = redactRecording(base, "Launch plan");
    expect(JSON.stringify(clean)).not.toContain("Launch plan");
    expect(clean.services!.fixtures![0]!.response.body).toEqual({name:"[removed]"});
    expect(clean.assets).toEqual([]);
    expect(JSON.stringify(base)).toContain("Launch plan");
  });
  it("keeps screenshot guides and interface edits attached to the right steps when joining takes", () => {
    const screenshot = { dataUrl: createCaptureStudioSample().steps.find((step) => step.screenshot)?.screenshot?.dataUrl ?? "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", width: 1, height: 1, alt: "Screen" };
    const base = createCaptureStudioSample();
    base.elementEdits = [{ id: "all", target: { nodeId: 24 }, text: "Everywhere" }];
    base.textEdits = [{ stepId: "name", target: { nodeId: 24 }, nodeId: 25, text: "Old checkpoint" }];
    const take = createCaptureStudioSample();
    take.steps[0]!.screenshot = screenshot;
    take.steps[1]!.screenshotGuide = { frameStepId: take.steps[0]!.id, hotspots: [{ id: "go", point: { x: 0.5, y: 0.5 }, label: "Go", destination: "save" }] };
    take.elementEdits = [{ id: "one", stepId: "save", target: { nodeId: 24 }, text: "Take only" }];
    const joined = joinRecording(base, take);
    const [first, second, third] = joined.steps.slice(base.steps.length);
    expect(second!.screenshotGuide).toMatchObject({ frameStepId: first!.id, hotspots: [{ destination: third!.id }] });
    const everywhere = joined.elementEdits!.filter((edit) => edit.text === "Everywhere");
    expect(everywhere.length).toBeGreaterThan(0);
    for (const edit of everywhere) expect(edit.target.documentId ? base.pages!.some(({ id }) => id === edit.target.documentId) : base.steps.some(({ id }) => id === edit.stepId)).toBe(true);
    expect(joined.elementEdits!.find((edit) => edit.text === "Take only")!.stepId).toBe(third!.id);
    // Only one step is imported, so its guide's frame and destination are not available.
    const replaced = joinRecording(base, take, { id: "name", from: "name" });
    expect(replaced.steps.find(({ id }) => id === "name")!.screenshotGuide).toBeUndefined();
    expect(replaced.textEdits).toEqual([]);
    expect(replaced.elementEdits!.some((edit) => edit.text === "Take only")).toBe(false);
  });
  it("redacts captures that carry screenshot guides and image edits", () => {
    const base = createCaptureStudioSample();
    const screenshot = { dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", width: 1, height: 1, alt: "Screen" };
    base.steps[0]!.screenshot = screenshot;
    base.steps[1]!.screenshotGuide = { frameStepId: base.steps[0]!.id };
    base.elementEdits = [{ id: "logo", stepId: "open", target: { nodeId: 24 }, text: "Launch plan", image: screenshot }];
    const clean = redactRecording(base, "Launch plan");
    expect(clean.steps.some((step) => step.screenshotGuide || step.screenshot)).toBe(false);
    expect(JSON.stringify(clean)).not.toContain("base64");
  });
  it("moves every checkpoint field and leaves page-bound practice controls behind", () => {
    const base = createCaptureStudioSample();
    const source = base.steps.find(({ id }) => id === "save")!;
    source.action = "key"; source.key = "Escape"; source.focusNodeId = 24;
    const step = base.steps.find(({ id }) => id === "open")!;
    step.links = [{ target: { nodeId: 22 }, stepId: "result" }]; step.nextStepId = "save";
    const same = replaceCaptureCheckpoint(base, "open", "save");
    expect(parseBrowserCapture(same).steps.find(({ id }) => id === "open")).toMatchObject({ atMs: source.atMs, action: "key", key: "Escape", focusNodeId: 24, links: step.links, nextStepId: "save" });
    base.pages = [...(base.pages ?? []), { id: "other-page", origin: "https://capture.invalid", path: "/other" }];
    source.sourceDocumentId = "other-page"; delete source.target;
    const moved = parseBrowserCapture(replaceCaptureCheckpoint(base, "open", "save")).steps.find(({ id }) => id === "open")!;
    expect(moved.links).toBeUndefined();
    expect(moved.nextStepId).toBe("save");
  });
  it("uses only unambiguous stable attributes within the recorded root", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const shadow = host.attachShadow({mode:"open"});
    shadow.innerHTML = '<button data-tutorial-id="apply">Apply</button>';
    const button = shadow.querySelector("button")!;
    const target = { nodeId: 4, ...targetDetails(button, () => 7, document) };
    const mirror = { getNode: (id: number) => id === 7 ? host : null };
    expect(resolveTarget(target,document,mirror)).toBe(button);
    shadow.append(button.cloneNode(true));
    expect(resolveTarget(target,document,mirror)).toBeNull();
    host.remove();
  });
});
