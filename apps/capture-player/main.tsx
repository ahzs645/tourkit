import React from "react";
import { createRoot } from "react-dom/client";
import { parseBrowserCapture } from "../../browser-capture";
import { BrowserCapturePlayer } from "../../browser-capture-studio";
import { parseScreenshotWalkthrough } from "../../browser-capture/screenshot-walkthrough";
import { ScreenshotWalkthroughPlayer } from "../../browser-capture-studio/screenshot-player";

const root = document.getElementById("root");
if (!root) throw new Error("The capture player mount is missing.");
try {
  const source = document.getElementById("tourkit-capture-data")?.textContent;
  const screenshots = document.getElementById("tourkit-screenshot-data")?.textContent;
  if (screenshots) createRoot(root).render(<ScreenshotWalkthroughPlayer lesson={parseScreenshotWalkthrough(JSON.parse(screenshots))} />);
  else if (source) createRoot(root).render(<BrowserCapturePlayer capture={parseBrowserCapture(JSON.parse(source))} />);
  else throw new Error("The capture package is missing.");
} catch (error) {
  root.textContent = `This tutorial could not be opened: ${error instanceof Error ? error.message : String(error)}`;
}
