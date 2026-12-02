import type { CaptureStudioProps } from "../../browser-capture-studio";

// The optional Studio build injects a bundled exporter. Applications can pass their own adapter.
declare const tourkitBuildGuideExporter: CaptureStudioProps["exportGuide"];

export const captureDocumentGuide = typeof tourkitBuildGuideExporter === "function" ? tourkitBuildGuideExporter : undefined;
