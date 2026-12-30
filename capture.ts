/** Public capture contract: protocol, framing, replay and screenshot freshness. */
export * from "./recording/capture-protocol";
export * from "./recording/capture-bounds";
export * from "./recording/capture-interface";
export * from "./recording/capture-all";
export * from "./recording/screenshot-replay";
export * from "./recording/screenshot-freshness";
/** Canvas helpers for a host that renders its own page image with html2canvas-pro. */
export { frameTutorialCanvas, type TutorialFrameRect } from "./recording/capture-framing";
export { normalizeTutorialCaptureGradients } from "./recording/capture-gradients";
export { restoreCapturePopovers } from "./recording/capture-popovers";
export { guidePointer } from "./recording/guide-overlay";
export { TutorialCaptureRun } from "./components/tutorial-capture-run";
