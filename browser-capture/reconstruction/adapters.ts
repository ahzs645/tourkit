import type { BrowserCaptureAsset } from "../types";
import { interpolate, type PracticeRule, type PracticeState } from "./rules";

interface AdapterContext {
  state: PracticeState;
  assets: BrowserCaptureAsset[];
  resolve: (node: number) => Element | null;
  go: (id: string) => void;
  notify: (notice: string) => void;
  changed: (node: number) => void;
  isActive: () => boolean;
}

/** All generated elements belong to the inert reconstructed document. The
 * trusted host handles downloads separately, only on a deliberate button click. */
export function installAdapters(rules: PracticeRule[], context: AdapterContext) {
  const { state, resolve, notify } = context;
  const cleanups: (() => void)[] = [];
  const substitutes = new Map<number, HTMLElement>();
  // Install the fallback before measuring regions, in either authoring order.
  for (const rule of [...rules].sort((a, b) => Number(a.kind === "hotspot") - Number(b.kind === "hotspot"))) {
    if (!("node" in rule)) continue;
    const target = resolve(rule.node);
    if (!target || !target.isConnected) {
      notify("A simulated control is missing on this screen.");
      continue;
    }
    const doc = target.ownerDocument;
    const win = doc.defaultView!;
    const box = doc.createElement("div");
    box.dataset.tourkitAdapter = rule.kind;
    box.style.cssText =
      "box-sizing:border-box;font:14px/1.45 system-ui;color:#17233b;background:#f6f7fd;padding:8px;border-radius:6px;overflow-wrap:anywhere";
    const set = (variable: string, value: string) => {
      if (!context.isActive()) return;
      state.variables.set(variable, value);
      context.changed(rule.node);
    };
    const button = (label: string, action: (button: HTMLButtonElement) => void) => {
      const el = doc.createElement("button");
      el.textContent = label;
      el.type = "button";
      el.style.cssText =
        "color:white;background:#574bb9;border:0;border-radius:5px;padding:7px 10px;cursor:pointer;font:inherit;margin:2px";
      el.addEventListener("click", (event) => {
        event.preventDefault();
        if (context.isActive()) action(el);
      });
      box.append(el);
      return el;
    };
    const text = (template: string) => {
      try {
        return interpolate(template, state.variables);
      } catch {
        notify("A simulated value is too long.");
        return "";
      }
    };
    if (rule.kind === "hotspot") {
      const hit = button(rule.label, () => context.go(rule.destination));
      hit.style.cssText += ";width:100%;height:100%;margin:0;overflow:hidden;background:#403791cc;border:2px solid white";
      box.style.cssText = "position:fixed;z-index:2147483600;padding:0;background:transparent";
      const anchor = substitutes.get(rule.node) ?? target;
      const place = () => {
        const rect = anchor.getBoundingClientRect();
        Object.assign(box.style, {
          left: rect.x + rule.x * rect.width + "px",
          top: rect.y + rule.y * rect.height + "px",
          width: rule.width * rect.width + "px",
          height: rule.height * rect.height + "px",
        });
      };
      doc.body.append(box);
      place();
      win.addEventListener("scroll", place, true);
      const observer = new win.ResizeObserver(place);
      observer.observe(anchor);
      cleanups.push(() => {
        observer.disconnect();
        win.removeEventListener("scroll", place, true);
        box.remove();
      });
      continue;
    }
    if (rule.kind === "image") {
      const asset = context.assets.find((asset) => asset.id === rule.asset && asset.mime.startsWith("image/"));
      if (!asset || !target.matches("img,canvas,iframe,div,video")) {
        notify("Choose a bundled image for this region.");
        continue;
      }
      const img = doc.createElement("img");
      img.src = asset.dataUrl;
      img.alt = target.getAttribute("alt") || "Recorded appearance";
      const rect = target.getBoundingClientRect();
      img.style.cssText = "width:100%;height:100%;object-fit:fill";
      box.style.cssText =
        "display:block;width:" + (rect.width || 300) + "px;max-width:100%;height:" + (rect.height || 150) + "px";
      box.append(img);
    } else if (rule.kind === "upload" || rule.kind === "choice") {
      const select = doc.createElement("select");
      select.setAttribute("aria-label", rule.kind === "upload" ? "Choose a sample file" : "Practice choice");
      select.style.cssText = "max-width:100%;padding:5px;font:inherit;color:#202440;background:white";
      const option = (value: string, label: string) => {
        const item = doc.createElement("option");
        item.value = value;
        item.textContent = label;
        select.append(item);
      };
      option("", rule.kind === "upload" ? "Choose a sample file" : "Choose an option");
      for (const value of rule.kind === "upload" ? rule.files.map((f) => f.name) : rule.options) option(value, value);
      select.value = state.variables.get(rule.variable) ?? "";
      select.addEventListener("change", () => {
        if (!context.isActive()) return;
        if (rule.kind === "upload") {
          const file = rule.files.find((f) => f.name === select.value);
          if (file) state.files.set(file.name, text(file.content));
          state.variables.set(rule.variable + "_content", file ? state.files.get(file.name)! : "");
        }
        set(rule.variable, select.value);
      });
      box.append(select);
    } else if (rule.kind === "toggle") {
      const control = button(
        target.getAttribute("aria-label") || target.textContent?.trim().slice(0, 80) || rule.variable,
        (el) => {
          const value = String(el.getAttribute("aria-pressed") !== "true");
          el.setAttribute("aria-pressed", value);
          el.style.background = value === "true" ? "#226b50" : "#574bb9";
          set(rule.variable, value);
        },
      );
      control.setAttribute("aria-pressed", String(state.variables.get(rule.variable) === "true"));
    } else if (rule.kind === "download") {
      button("Save " + rule.file.name, () => {
        const contents = text(rule.file.content);
        state.files.set(rule.file.name, contents);
        notify(rule.file.name + " is ready in Practice files.");
        context.changed(rule.node);
      });
    } else if (rule.kind === "rows") {
      const rows = [...rule.items.map(text), ...Array.from(state.tables.get(rule.collection)?.values() ?? [])];
      let offset = 0;
      const draw = () => {
        box.replaceChildren();
        const list = doc.createElement("ul");
        for (const value of rows.slice(offset, offset + rule.pageSize)) {
          const item = doc.createElement("li");
          item.textContent = value;
          list.append(item);
        }
        box.append(list);
        if (!rows.length) box.append("No records yet");
        if (offset)
          button("Previous rows", () => {
            offset -= rule.pageSize;
            draw();
          });
        if (offset + rule.pageSize < rows.length)
          button("More rows", () => {
            offset += rule.pageSize;
            draw();
          });
      };
      draw();
    } else if (rule.kind === "stream") {
      let cursor = 0;
      box.setAttribute("role", "status");
      box.textContent = text(rule.messages[0]!);
      const timer = globalThis.setInterval(() => {
        if (++cursor >= rule.messages.length) {
          globalThis.clearInterval(timer);
          return;
        }
        box.textContent = text(rule.messages[cursor]!);
      }, rule.intervalMs);
      cleanups.push(() => globalThis.clearInterval(timer));
    }
    const old = (target as HTMLElement).style;
    if (!old || !target.parentElement || target.matches("body,html,head,style,script")) {
      box.remove();
      continue;
    }
    const prior = old.cssText;
    old.setProperty("display", "none", "important");
    target.after(box);
    substitutes.set(rule.node, box);
    cleanups.push(() => {
      old.cssText = prior;
      box.remove();
    });
  }
  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}
