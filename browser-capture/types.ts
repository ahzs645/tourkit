import type { TutorialResponseFixture, TutorialSimulatedCollection } from "../simulation";
import type { TutorialScreenshot } from "../core/screenshot";
import type { TutorialTranslation } from "../core/translation";

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** The engine payload is intentionally opaque to consumers of the portable format. */
export interface BrowserCaptureEvent {
  type: number;
  timestamp: number;
  data: JsonValue;
}

export interface BrowserCaptureTarget {
  nodeId: number;
  /** Recording document identity, not a CSS frame selector. */
  documentId?: string;
  selector?: string;
  label?: string;
  role?: string;
  /** Embedding nodes from the top document down to this root. */
  path?: Array<{ kind: "frame" | "shadow"; nodeId: number }>;
  rect?: { x: number; y: number; width: number; height: number };
}

export type BrowserCaptureAction = "click" | "input" | "change" | "scroll" | "navigate" | "continue" | "key";

export interface CaptureCondition {
  variable: string;
  operator: "required" | "equals" | "contains" | "minLength";
  expected?: string;
  message?: string;
  otherwise?: string;
}

export interface CaptureBinding {
  target: BrowserCaptureTarget;
  /** Text only, with {{variable}} substitutions. */
  template: string;
}
export interface CaptureLink { target: BrowserCaptureTarget; stepId: string }
export interface CaptureServices {
  fixtures?: TutorialResponseFixture[];
  collections?: TutorialSimulatedCollection[];
}

export interface BrowserCaptureImagePoint { x: number; y: number }

export interface BrowserCaptureHotspot {
  id: string;
  point: BrowserCaptureImagePoint;
  label: string;
  /** Omit for the next published step, or use null to finish. */
  destination?: string | null;
}

export interface BrowserCaptureScreenshotGuide {
  /** Step that owns the screenshot. Coordinates are fractions of that image. */
  frameStepId: string;
  hotspot?: BrowserCaptureImagePoint;
  hotspots?: BrowserCaptureHotspot[];
  zoom?: number;
  focus?: BrowserCaptureImagePoint;
}

/**
 * A step written in Studio instead of recorded. Its screen is drawn from the
 * step's title, instruction and answers; the answers' routes are the step's
 * own target and links, as on a recorded screen.
 */
export interface BrowserCaptureScene {
  /** `feedback` follows a wrong answer, so it is never simply the next step. */
  kind: "reading" | "question" | "feedback";
  /** In the order shown. The step's target is the right one. */
  answers?: { nodeId: number; label: string }[];
  accent?: string;
}

/** Part of a video, played before the learner takes the step. */
export interface BrowserCaptureClip { mediaId: string; startMs: number; endMs: number }

export interface BrowserCaptureMedia {
  id: string;
  /** The author's file name. */
  name: string;
  mime: "video/mp4" | "video/webm";
  dataUrl: string;
  durationMs: number;
  width: number;
  height: number;
  captions?: { startMs: number; endMs: number; text: string }[];
}

export interface BrowserCaptureStep {
  id: string;
  title: string;
  instruction: string;
  /** Milliseconds from the first event, immediately before the expected action. */
  atMs: number;
  /** Exact pre-action full snapshot when multiple events share a timestamp. */
  snapshotIndex?: number;
  /** Optional resulting state, useful for the final action in a recording. */
  afterMs?: number;
  action: BrowserCaptureAction;
  target?: BrowserCaptureTarget;
  sourceDocumentId?: string;
  screenshot?: TutorialScreenshot;
  screenshotGuide?: BrowserCaptureScreenshotGuide;
  /** Makes a screenshot taken after an action distinguishable from its starting state. */
  screenshotAtMs?: number;
  /** Optional authored required answer; observed/masked recorder values are not criteria. */
  value?: string;
  disabled?: boolean;
  key?: string;
  focusNodeId?: number;
  variable?: string;
  condition?: CaptureCondition;
  nextStepId?: string;
  finishOnSuccess?: boolean;
  bindings?: CaptureBinding[];
  links?: CaptureLink[];
  rules?: import("./reconstruction/rules").PracticeRule[];
  scene?: BrowserCaptureScene;
  clip?: BrowserCaptureClip;
  /** Practice gives no hint here and counts whether the first try was right. */
  scored?: boolean;
}

export interface BrowserCaptureAsset {
  id: string;
  /** Captured resource identifier. The player never fetches this URL. */
  url: string;
  mime: string;
  dataUrl: string;
}

export interface BrowserCaptureWarning {
  code: string;
  message: string;
  stepId?: string;
}

export interface BrowserCaptureElementEdit {
  id: string;
  target: BrowserCaptureTarget;
  /** With no step ID, apply to the same element throughout its captured page. */
  stepId?: string;
  text?: string;
  image?: TutorialScreenshot;
  color?: string;
  backgroundColor?: string;
  borderColor?: string;
  borderRadius?: number;
  fontSize?: number;
}

export interface BrowserCaptureTextEdit {
  stepId: string;
  /** The parent identity keeps an authored edit inside its captured document. */
  target: BrowserCaptureTarget;
  nodeId: number;
  text: string;
}

export interface BrowserCapturePage {
  id: string;
  origin: string;
  /** Query and fragment are deliberately excluded from source metadata. */
  path: string;
}

export interface BrowserCapturePackage {
  format: "tourkit-browser-capture";
  version: 1;
  id: string;
  title: string;
  /** BCP 47 tag of the language the lesson is written in; English when omitted. */
  language?: string;
  translations?: TutorialTranslation[];
  createdAt: string;
  updatedAt: string;
  engine: { name: "rrweb"; version: string };
  viewport: { width: number; height: number; devicePixelRatio?: number };
  manifest?: {
    mode: "interface" | "interface-with-fixtures";
    entryStepId?: string;
    requires: string[];
  };
  services?: CaptureServices;
  /** Masked does not mean synthetic, anonymous, or safe to publish. */
  privacy: { mode: "masked" | "reviewed" | "unreviewed"; notes?: string };
  pages?: BrowserCapturePage[];
  events: BrowserCaptureEvent[];
  steps: BrowserCaptureStep[];
  /** Learners can save their results as a file when they finish. */
  resultsFile?: boolean;
  assets?: BrowserCaptureAsset[];
  media?: BrowserCaptureMedia[];
  elementEdits?: BrowserCaptureElementEdit[];
  textEdits?: BrowserCaptureTextEdit[];
  warnings: BrowserCaptureWarning[];
}

export interface BrowserCaptureLimits {
  maxBytes: number;
  maxEvents: number;
  maxSteps: number;
  maxAssets: number;
  maxDepth: number;
  maxNodes: number;
}

export const DEFAULT_BROWSER_CAPTURE_LIMITS: Readonly<BrowserCaptureLimits> = Object.freeze({
  maxBytes: 64 * 1024 * 1024,
  maxEvents: 200_000,
  maxSteps: 2_000,
  maxAssets: 2_000,
  maxDepth: 160,
  maxNodes: 1_000_000,
});
