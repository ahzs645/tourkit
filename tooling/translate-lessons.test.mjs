import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createJiti } from "jiti";
import { translateLessons } from "./translate-lessons.mjs";

const jiti = createJiti(import.meta.url);
const { createWrittenLesson } = await jiti.import("../browser-capture/scene.ts");
const { exportBrowserCaptureZip, importBrowserCapture } = await jiti.import("../browser-capture/archive.ts");

const manifest = (id, body) => ({ schemaVersion: 1, id, title: "Orders", launch: { fixture: "empty" },
  chapters: [{ id: "a", title: "Create", steps: [{ id: "one", completion: "continue", overlay: { title: "Create", body } }] }] });

test("one spreadsheet serves lessons of both formats and survives edits to them", async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), "tourkit-translations-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const at = (name) => path.join(folder, name);
  const csv = at("fr.csv");
  const capture = createWrittenLesson({ title: "Orders", steps: [{ title: "Create", instruction: "Read this first." }], problems: [] });
  await writeFile(at("written.tourkit"), new Uint8Array(await (await exportBrowserCaptureZip(capture)).arrayBuffer()));
  await writeFile(at("live.json"), JSON.stringify([manifest("m1", "Select Create to start the order."), manifest("m2", "Read this first.")]));
  const inputs = [at("written.tourkit"), at("live.json")];
  const first = await translateLessons({ csv, inputs });
  assert.deepEqual([first.lessons, first.translated, first.changed], [3, 0, 0]);
  const sheet = await readFile(csv, "utf8");
  assert.equal(sheet.match(/^Create,/gm).length, 1);
  await writeFile(csv, sheet.replace("Create,,", "Create,Créer,").replace("Read this first.,,", "Read this first.,À lire d’abord.,").replace("Select Create to start the order.,,", "Select Create to start the order.,Sélectionnez Créer.,"));

  await writeFile(at("live.json"), JSON.stringify([manifest("m1", "Select Create to start your order."), manifest("m2", "Read this first.")]));
  const second = await translateLessons({ csv, inputs, language: "fr", apply: at("out") });
  assert.deepEqual([second.translated, second.changed, second.unused], [2, 1, 1]);
  const [m1, m2] = JSON.parse(await readFile(at("out/live.json"), "utf8"));
  assert.equal(m1.chapters[0].title, "Créer");
  assert.equal(m1.chapters[0].steps[0].overlay.body, "Select Create to start your order.");
  assert.equal(m2.chapters[0].steps[0].overlay.body, "À lire d’abord.");
  const written = await importBrowserCapture(new Uint8Array(await readFile(at("out/written.tourkit"))));
  assert.deepEqual(written.translations, [{ language: "fr", strings: { Create: "Créer", "Read this first.": "À lire d’abord." } }]);
  assert.equal(written.title, "Orders");

  const third = await translateLessons({ csv, inputs });
  assert.deepEqual([third.translated, third.changed, third.unused], [2, 1, 1]);
  await assert.rejects(translateLessons({ csv, inputs, language: "fr", apply: folder }), /another folder/);
  await assert.rejects(translateLessons({ csv, inputs, apply: at("out") }), /Name the language/);
});
