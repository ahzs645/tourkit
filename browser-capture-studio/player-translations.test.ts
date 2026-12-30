import { expect, it } from "vitest";
import { CAPTURE_PLAYER_TEXT, capturePlayerWords } from "../browser-capture/translation";
import { placeholdersKept } from "../core/translation";
import { playerTranslation } from "./player-translations";

it("starts French, Spanish and German with every word of the player", () => {
  for (const language of ["fr-CA", "es", "de"]) {
    const strings = playerTranslation(language);
    const { labels } = capturePlayerWords(strings);
    for (const text of Object.values(CAPTURE_PLAYER_TEXT)) expect(Object.hasOwn(strings, text), `${language}: ${text}`).toBe(true);
    expect(labels.next).not.toBe("Next");
    expect(Object.entries(strings).filter(([source, text]) => !placeholdersKept(source, text))).toEqual([]);
  }
  expect(playerTranslation("ja")).toEqual({});
});
