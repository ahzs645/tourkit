import React from "react";
import { createRoot } from "react-dom/client";
import { parseBrowserCapture } from "../../browser-capture";
import { preferredCaptureLanguage } from "../../browser-capture/translation";
// Not from the index: its other exports would bring their stylesheets into every exported lesson.
import { BrowserCapturePlayer } from "../../browser-capture-studio/player";
import { parseScreenshotWalkthrough } from "../../browser-capture/screenshot-walkthrough";
import { ScreenshotWalkthroughPlayer } from "../../browser-capture-studio/screenshot-player";

const root = document.getElementById("root");
if (!root) throw new Error("The capture player mount is missing.");
try {
  const source = document.getElementById("tourkit-capture-data")?.textContent;
  const screenshots = document.getElementById("tourkit-screenshot-data")?.textContent;
  if (screenshots) createRoot(root).render(<ScreenshotWalkthroughPlayer lesson={parseScreenshotWalkthrough(JSON.parse(screenshots))} />);
  else if (source) {
    const capture = parseBrowserCapture(JSON.parse(source));
    // A link can name the language: lesson.html#lang=fr
    const asked = new URLSearchParams(location.hash.slice(1)).get("lang");
    createRoot(root).render(<BrowserCapturePlayer capture={capture} language={preferredCaptureLanguage(capture, [...asked ? [asked] : [], ...navigator.languages])} />);
  }
  else throw new Error("The capture package is missing.");
} catch (error) {
  root.textContent = `This tutorial could not be opened: ${error instanceof Error ? error.message : String(error)}`;
}
