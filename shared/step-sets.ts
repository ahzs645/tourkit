import { z } from "zod";
import { browserTutorialStorage, tutorialStorageKey, type TutorialStorageOptions } from "./storage";

/** Steps kept for other lessons, as the text `parseOutline` reads. */
export const TutorialStepSetSchema = z.strictObject({ id: z.string().min(1).max(160), name: z.string().trim().min(1).max(100), text: z.string().trim().min(1).max(100_000) });
export type TutorialStepSet = z.infer<typeof TutorialStepSetSchema>;
const setsSchema = z.array(TutorialStepSetSchema).max(100);

export function createTutorialStepSetStore(options: TutorialStorageOptions = {}) {
  const key = tutorialStorageKey("step-sets", options.namespace);
  const storage = options.storage ?? (() => browserTutorialStorage("localStorage"));
  return {
    read(): TutorialStepSet[] {
      try { return setsSchema.parse(JSON.parse(storage()?.getItem(key) ?? "[]")); }
      catch { return []; }
    },
    save(sets: TutorialStepSet[]): void {
      const store = storage();
      if (!store) throw new Error("This browser cannot save step sets. Copy the text to keep it.");
      store.setItem(key, JSON.stringify(setsSchema.parse(sets)));
    },
  };
}
export type TutorialStepSetStore = ReturnType<typeof createTutorialStepSetStore>;
