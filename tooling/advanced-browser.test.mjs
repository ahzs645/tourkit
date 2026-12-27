import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import { createJiti } from "jiti";
import { build } from "esbuild";
import { openLocalDemo } from "./demo-replay.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url);
const { importBrowserCapture } = await jiti.import("../browser-capture/archive.ts");
const { CHANNEL } = await jiti.import("../apps/recorder-extension/protocol.ts");
const documentHtml = `<!doctype html><link rel="stylesheet" href="/demo.css"><label for="city">City</label><input id="city"><button data-tutorial-id="add-city">Add city</button><output></output><script src="/app.js"></script>`;
const script = `
const result = document.querySelector('output');
const field = document.querySelector('input');
fetch('/cities').then(r=>r.json()).then(data=>result.textContent=data[0].name);
fetch('/omitted');fetch('/private');
document.querySelector('button').onclick=async()=>{
 const response=await fetch('/cities',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:field.value})});
 const data=await response.json();
 result.textContent=data.error||data.name;
};`;

test("local demo packages startup resources and public JSON, then runs the frontend offline", { timeout: 65000 }, async t => {
  const work = await mkdtemp(path.join(tmpdir(), "tourkit-demo-"));
  const ext = path.join(work, "extension");
  const server = createServer((req, res) => {
    const send = (type, content, status = 200) => {
      if (req.url !== "/omitted") res.setHeader("X-TourKit-Demo", "public");
      res.writeHead(status, { "content-type": type }).end(content);
    };
    if (req.url === "/") return send("text/html", documentHtml);
    if (req.url === "/demo.css") return send("text/css","output{color:rgb(30,60,90)}");
    if (req.url === "/app.js") return send("text/javascript",script);
    if (req.url === "/cities") {
      if (req.method === "GET") return send("application/json",'[{"name":"London"}]');
      let text = "";
      req.on("data", chunk => { text += chunk; });
      req.on("end", () => JSON.parse(text).name.trim() ? send("application/json", text, 201) : send("application/json",'{"error":"Name required"}',422));
      return;
    }
    if (req.url === "/private") return send("application/json",'{"nested":{"accessToken":"excluded-secret"}}');
    if (req.url === "/omitted") return send("application/json",'{"name":"excluded-unmarked"}');
    res.writeHead(404).end();
  });
  let recording, browser;
  const stop = async () => { if (server.listening) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } };
  t.after(async () => { await recording?.close(); await browser?.close(); await stop(); await rm(work, {recursive:true,force:true}); });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  await cp(path.join(root, "dist-extension-advanced"), ext, { recursive: true });
  const manifest = JSON.parse(await readFile(path.join(ext,"manifest.json"),"utf8"));
  assert.ok(manifest.permissions.includes("debugger"));
  assert.equal(manifest.host_permissions, undefined);
  manifest.host_permissions = ["http://127.0.0.1/*"];
  await writeFile(path.join(ext, "manifest.json"), JSON.stringify(manifest));
  const options = { headless:true, channel:"chromium", executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH };
  recording = await chromium.launchPersistentContext(path.join(work,"profile"), { ...options, ignoreDefaultArgs:["--disable-extensions"],
    args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`] });
  const worker = recording.serviceWorkers()[0] ?? await recording.waitForEvent("serviceworker");
  const dashboard = await recording.newPage();
  await dashboard.goto(new URL("dashboard.html",worker.url()).href);
  const command = message => dashboard.evaluate(async payload => {
    const r = await chrome.runtime.sendMessage(payload);
    if (!r.ok) throw new Error(r.error);
    return r;
  },{channel:CHANNEL,...message});
  const source = await recording.newPage();
  await source.goto(origin);
  const tabId = await dashboard.evaluate(async origin => (await chrome.tabs.query({ url: origin + "/*" }))[0].id, origin);
  const {sessionId} = await command({type:"start",tabId,title:"City register",screenshots:false,advanced:true});
  await source.locator("#tourkit-recorder-indicator").waitFor({timeout:10000});
  const workflow = async page => {
    await expect(page.locator("output")).toHaveText("London");
    await expect(page.locator("output")).toHaveCSS("color","rgb(30, 60, 90)");
    await page.locator("#city").fill(" ");
    await page.getByText("Add city",{exact:true}).click();
    await expect(page.locator("output")).toHaveText("Name required");
    await page.locator("#city").fill("Accra");
    await page.getByText("Add city",{exact:true}).click();
    await expect(page.locator("output")).toHaveText("Accra");
  };
  await workflow(source);
  await command({type:"stop",sessionId});
  const {demo} = (await command({type:"status"})).active;
  assert.deepEqual(demo.files.map(f=>f.path).sort(),["/","/app.js","/demo.css"]);
  assert.deepEqual(demo.fixtures.map(f=>f.response.status),[200,422,201]);
  assert.doesNotMatch(JSON.stringify(demo),/excluded-|authorization|cookie/i);
  await dashboard.reload();
  const opened = recording.waitForEvent("page");
  await dashboard.getByText("Open in Studio",{exact:true}).click();
  const studio = await opened;
  const saving = studio.waitForEvent("download");
  await studio.getByText("Save package",{exact:true}).click();
  const capture = await importBrowserCapture(new Uint8Array(await readFile(await (await saving).path())));
  assert.deepEqual(capture.services.fixtures,demo.fixtures);
  assert.equal(capture.manifest.mode,"interface-with-fixtures");
  await recording.close();
  await stop();
  browser = await chromium.launch(options);
  demo.sockets = { "/news": [{city:"Accra"}] };
  demo.eventStreams = { "/events": [{count:2}] };
  const {page,reset,missing} = await openLocalDemo(browser,demo,capture);
  await workflow(page);
  await page.evaluate(() => localStorage.setItem("demo", "stale"));
  await reset();
  assert.equal(await page.evaluate(() => localStorage.getItem("demo")), null);
  await workflow(page);
  const streamed = await page.evaluate(async () => {
    const first = stream => new Promise((resolve, reject) => {
      stream.onmessage = event => { stream.close(); resolve(JSON.parse(event.data)); };
      stream.onerror = () => reject(new Error("Could not replay local event"));
    });
    return Promise.all([first(new EventSource("/events")), first(new WebSocket("ws://" + location.host + "/news"))]);
  });
  assert.deepEqual(streamed, [{count:2},{city:"Accra"}]);
  assert.equal(await page.evaluate(async()=> (await fetch("/unknown")).status),501);
  assert.ok(missing.some(url=>url.endsWith("/unknown")));
  const bundle = await build({stdin:{contents:"import {guideCapturedLesson} from './browser-capture/live';window.guide=guideCapturedLesson;",resolveDir:root},bundle:true,write:false});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(capture=>{
    window.lesson=window.guide(capture,{document,restore(){document.querySelector("#city").value=""}});
  },capture);
  const panel = page.getByRole("complementary",{name:"TourKit guide"});
  await panel.getByText("Next",{exact:true}).click();
  await page.locator("#city").fill("Lisbon");
  await page.locator("#city").press("Enter");
  await expect(panel).toContainText("Select Add city");
  await page.getByText("Add city",{exact:true}).click();
  await expect(panel).toContainText("Complete City");
  await panel.getByText("Reset",{exact:true}).click();
  await expect(panel).toContainText("Start here");
  await expect(page.locator("#city")).toHaveValue("");
});
