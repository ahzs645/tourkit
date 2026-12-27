import { isTutorialReferenceLink, type TutorialManifest } from "../core/schema";

/** Offline checks against the supplied publication set. No private URLs are requested. */
export function auditTutorialGuides(catalog: readonly TutorialManifest[]) {
  const lessons = new Map(catalog.map(t => [t.id, t]));
  const findings: { lesson: string; step: string; reason: string; href?: string }[] = [];
  for (const t of catalog) for (const c of t.chapters) for (const s of c.steps) {
    const location = { lesson: t.id, step: s.id };
    if (s.screenshotMode !== "none" && !s.screenshot) findings.push({ ...location, reason: "Capture needed" });
    for (const { href } of s.reference?.related ?? []) {
      if (!isTutorialReferenceLink(href)) {
        findings.push({ ...location, reason: "Invalid address", href });
        continue;
      }
      const url = new URL(href, "https://tourkit.invalid");
      const params = new URLSearchParams(url.hash.slice(1));
      const id = params.get("tutorial") ?? url.searchParams.get("tutorial");
      if (id === null || !href.startsWith("/")) continue;
      const lesson = lessons.get(id);
      const fixture = params.get("fixture") ?? url.searchParams.get("fixture");
      if (!lesson || lesson.launch.path !== url.pathname || (fixture !== null && lesson.launch.fixture !== fixture)) {
        findings.push({ ...location, reason: "Unresolved lesson or fixture", href });
      }
    }
  }
  return findings;
}
