import { createRoot } from "react-dom/client";
import { parseBrowserCapture } from "../../browser-capture";
import { createBrowserCaptureInteractiveExporter } from "../../browser-capture-export";
import { CaptureStudio } from "../../browser-capture-studio";
import { followSystemColorScheme } from "../../apps/system-color-scheme";

const root = document.getElementById("root")!;
followSystemColorScheme();
try {
  const data = JSON.parse(document.getElementById("wordpress-project")!.textContent!);
  const capture = parseBrowserCapture(data.capture);
  const exportInteractive = createBrowserCaptureInteractiveExporter({ loadRuntime: async () => data.runtime });
  createRoot(root).render(<CaptureStudio initialCapture={capture} exportInteractive={exportInteractive} />);
} catch (error) {
  root.textContent = String(error);
}
