import type { TutorialFocusHighlight } from "./schema";

export const referenceHeadings = {
  faq: "Frequently asked questions",
  troubleshooting: "Troubleshooting",
  related: "Related tutorials",
};

export function fieldLegend(highlights: readonly Pick<TutorialFocusHighlight, "number" | "label">[] = []) {
  return highlights.filter(item => item.number && item.label?.trim())
    .sort((a, b) => a.number! - b.number!).map(item => `${item.number}. ${item.label}`);
}
