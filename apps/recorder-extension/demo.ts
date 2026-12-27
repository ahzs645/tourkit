import type { TutorialResponseFixture, SimulationValue } from "../../simulation";

/** Executable files stay in a separate, explicitly trusted, local-only archive. */
export interface DemoArchive {
  format: "tourkit-local-demo";
  version: 1;
  origin: string;
  entry: string;
  files: { path: string; mime: string; base64: string }[];
  fixtures: TutorialResponseFixture[];
}

export function demoPath(address: string, origin: string) {
  const url = new URL(address);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.origin !== origin ||
      url.username || url.password || url.hash || !/^\/(?!\/)[A-Za-z0-9_./-]*$/.test(url.pathname) ||
      /auth|secret|token|password|login|account|session|cookie|credential/i.test(url.pathname)) return;
  for (const [name, value] of url.searchParams) {
    if (!["page","limit","order","sort","v"].includes(name) || !/^[a-zA-Z0-9._-]{1,24}$/.test(value)) return;
  }
  url.searchParams.sort();
  return url.pathname + url.search;
}

export function demoJson(text: string): SimulationValue {
  if (text.length > 256 * 1024) throw new Error("Demo JSON is too large.");
  return JSON.parse(text, (key, value) => {
    if (/password|token|authorization|cookie|secret|session|credential|api.?key|email|phone|__proto__|constructor|prototype/i.test(key) ||
        (typeof value === "string" && /bearer\s|[\w.-]+@[\w.-]+\.|eyJ[\w-]+\.[\w-]+\./i.test(value))) throw new Error("Private demo data.");
    return value;
  });
}

export const demoMime = /^(?:text\/(?:css|html|javascript)|application\/javascript|image\/(?:png|jpeg|webp|gif|svg\+xml)|font\/woff2?)$/;
