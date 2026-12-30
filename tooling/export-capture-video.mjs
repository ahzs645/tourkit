// Render the same isolated DOM checkpoints used by Capture Studio, with optional local narration.
import { execFile } from "node:child_process";
import { access, link, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { chromium } from "@playwright/test";
import { createJiti } from "jiti";
import { buildCapturePlayerRuntime } from "./build-capture-studio.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  "auto-voice": { type: "boolean" }, "audio-dir": { type: "string" }, help: { type: "boolean" },
} });
const usage = "Usage: npm run export:video -- lesson.tourkit video.mp4 [--auto-voice | --audio-dir ./narration]";
if (values.help) { console.log(usage); process.exit(0); }
if (positionals.length !== 2 || values["auto-voice"] && values["audio-dir"]) throw new Error(usage);
const [input, output] = positionals.map(file => path.resolve(file));
const run = promisify(execFile);
const jiti = createJiti(import.meta.url);
const { importBrowserCapture } = await jiti.import("../browser-capture/archive.ts");
const { browserCaptureInteractiveHtml } = await jiti.import("../browser-capture-export/interactive.ts");
const { captureWithOnlyStep } = await jiti.import("./capture-step.ts");
const capture = await importBrowserCapture(new Uint8Array(await readFile(input)));
const steps = capture.steps.filter(step => !step.disabled && step.scene?.kind !== "feedback");
if (!steps.length) throw new Error("Include at least one lesson step.");
const audioDir = values["audio-dir"] && path.resolve(values["audio-dir"]);
if (audioDir) for (let i = 1; i <= steps.length; i++) await access(path.join(audioDir, i + ".wav"));
await mkdir(path.dirname(output), { recursive: true });
const temp = await mkdtemp(path.join(path.dirname(output), ".tmp-video-"));
const ffmpeg = args => run("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", ...args], { cwd: temp });
let browser;
try {
  const runtime = await buildCapturePlayerRuntime();
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  const context = await browser.newContext({ viewport: { width: 1280, height: 960 }, offline: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  const url = "https://tourkit.invalid/render";
  let html;
  await page.route("**/*", route => route.request().url() === url
    ? route.fulfill({ contentType: "text/html", body: html }) : route.abort());
  const frames = [], audio = [];
  let seconds = 0;
  for (const [index, step] of steps.entries()) {
    const n = index + 1;
    console.log(`Rendering ${n}/${steps.length} · ${step.title}`);
    // A fresh player for each seek prevents the previous frame's target ring
    // or asynchronously rebuilt document from leaking into the next slide.
    html = browserCaptureInteractiveHtml(captureWithOnlyStep(capture, step), runtime);
    await page.goto(url);
    await page.frameLocator('iframe[title$="captured interface"]').frameLocator(".replayer-wrapper > iframe").locator("body").waitFor({ state: "attached" });
    await page.locator(".tk-capture-stage-message").waitFor({ state: "hidden" });
    // A video has nobody to answer, so it shows what to choose.
    const answer = page.getByRole("button", { name: "Show me", exact: true });
    if (await answer.count()) await answer.click();
    if (step.target) await page.locator(".tk-capture-target-ring").waitFor();
    for (const frame of page.frames()) await frame.evaluate(() => document.fonts.ready.then(() => true));
    await page.addStyleTag({ content: `
      .tk-capture-player-footer,.tourkit-step-actions,.tk-capture-player-header button{display:none!important}
      .tk-capture-player>.tk-capture-replay-viewport{max-height:none}
    ` });
    await page.getByTestId("tutorial-card-heading").evaluate((label, text) => { label.textContent = text; }, `Step ${n} of ${steps.length}`);
    // Normalize the actual slide canvas before concatenating. A longer
    // instruction can change the player height between successive steps.
    await page.locator(".tk-capture-player").evaluate(player => {
      const box = player.getBoundingClientRect();
      const scale = Math.min(innerWidth / box.width, innerHeight / box.height, 1);
      Object.assign(player.style, { position: "absolute", margin: "0", width: box.width + "px",
        left: (innerWidth - box.width * scale) / 2 + "px", top: "0", transformOrigin: "top left", transform: `scale(${scale})` });
    });
    await page.screenshot({ path: path.join(temp, n + ".png"), animations: "disabled" });
    let duration = Math.max(3, Math.ceil(step.instruction.split(/\s+/).length / 2.7));
    if (values["auto-voice"] || audioDir) {
      let source;
      if (audioDir) source = ["-i", path.join(audioDir, n + ".wav")];
      else {
        await writeFile(path.join(temp, "speech.txt"), step.instruction.trim() || step.title);
        source = ["-f", "lavfi", "-i", "flite=textfile=speech.txt:voice=slt"];
      }
      await ffmpeg([...source, "-map", "0:a:0", "-af", "apad=pad_dur=0.5", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", n + ".wav"]);
      const probe = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", n + ".wav"], { cwd: temp });
      duration = Number(probe.stdout.trim());
      if (!Number.isFinite(duration) || duration <= 0) throw new Error("Could not measure narration duration.");
      audio.push(`file '${n}.wav'`);
    }
    frames.push(`file '${n}.png'\nduration ${duration}`);
    seconds += duration;
  }
  frames.push(`file '${steps.length}.png'`);
  await writeFile(path.join(temp, "frames.txt"), frames.join("\n"));
  const audioArgs = [];
  if (audio.length) {
    await writeFile(path.join(temp, "audio.txt"), audio.join("\n"));
    audioArgs.push("-f", "concat", "-i", "audio.txt", "-c:a", "aac");
  }
  await ffmpeg(["-f", "concat", "-i", "frames.txt", ...audioArgs,
    "-vf", "fps=25,tpad=stop_mode=clone:stop_duration=1",
    "-r", "25", "-t", String(seconds), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "video.mp4"]);
  // Publish only a complete file, preserving existing exports on failure or collision.
  await link(path.join(temp, "video.mp4"), output);
  console.log(output);
} finally {
  await browser?.close();
  await rm(temp, { recursive: true, force: true });
}
