import { createRoot, type Root } from "react-dom/client";
import { CaptureStudio } from "../../browser-capture-studio";
import type { BrowserCapturePackage } from "../../browser-capture/types";
import { createBrowserCaptureInteractiveExporter, createDefaultBrowserCaptureInteractiveExporter } from "../../browser-capture-export";
import { followSystemColorScheme } from "../system-color-scheme";

/** Extension pages may load a local recording before mounting the same editor. */
export function mountCaptureStudio(element: HTMLElement, initialCapture?: BrowserCapturePackage): Root {
  followSystemColorScheme();
  const root = createRoot(element);
  const embedded = document.getElementById("tourkit-player-runtime")?.textContent;
  const exportInteractive = embedded
    ? createBrowserCaptureInteractiveExporter({ loadRuntime: async () => JSON.parse(embedded) })
    : createDefaultBrowserCaptureInteractiveExporter(new URL("./player-runtime.json", document.baseURI));
  root.render(<CaptureStudio initialCapture={initialCapture} exportInteractive={exportInteractive} />);
  return root;
}
