import { addWarning, type RecordingSession } from "./protocol";
import { demoJson, demoMime, demoPath, type DemoArchive } from "./demo";
import { updateSession } from "./storage";

type Headers = Record<string, string>;
const header = (headers: Headers, name: string) => Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
type NetworkEvent = {
  requestId: string; encodedDataLength?: number;
  request?: { method: string; url: string; headers: Headers; postData?: string; hasPostData?: boolean };
  response?: { status: number; url: string; mimeType: string; headers: Headers };
};
type Pending = { method: string; path: string; body?: string; accepted?: { status: number; mime: string } };
let active: { id: string; tabId: number; origin: string; requests: Map<string, Pending>; queue: Promise<void> } | undefined;

export function localDemo(address: string): DemoArchive {
  const origin = new URL(address).origin;
  const entry = demoPath(address, origin);
  if (!entry) throw new Error("Advanced capture needs a synthetic demo at http://127.0.0.1 with an explicit port and no private parameters.");
  return { format: "tourkit-local-demo", version: 1, origin, entry, files: [], fixtures: [] };
}

async function note(id: string) {
  await updateSession(id, session => addWarning(session, { code: "demo-skipped", message: "Some demo responses were skipped. Only small, explicitly public loopback resources and safe JSON can be saved. Check the archive before use." }));
}

async function collect(run: NonNullable<typeof active>, requestId: string, pending: Pending) {
  const { mime, status } = pending.accepted!;
  const { body, base64Encoded } = await chrome.debugger.sendCommand({ tabId: run.tabId }, "Network.getResponseBody", { requestId }) as { body: string; base64Encoded: boolean };
  if (body.length > 2_000_000) throw new Error("Response too large.");
  const bytes = base64Encoded ? Uint8Array.from(atob(body), ch => ch.charCodeAt(0)) : new TextEncoder().encode(body);
  let encoded = "";
  if (mime !== "application/json") {
    for (let i = 0; i < bytes.length; i += 8192) encoded += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  const request = { url: pending.path, method: pending.method, ...(pending.body ? { body: demoJson(pending.body) } : {}) };
  const response = mime === "application/json" ? { status, body: demoJson(new TextDecoder().decode(bytes)) } : undefined;
  await updateSession(run.id, session => {
    const demo = session.demo;
    if (!demo || session.status !== "recording") return;
    if (JSON.stringify(demo).length + bytes.length * 2 + (pending.body?.length ?? 0) > 12_000_000 || demo.fixtures.length >= 500 || demo.files.length >= 500) throw new Error("Archive is full.");
    if (response) demo.fixtures.push({ id: "demo-" + (demo.fixtures.length + 1), times: 1, request, response });
    else if (!demo.files.some(file => file.path === pending.path)) demo.files.push({ path: pending.path, mime, base64: btoa(encoded) });
  });
}

function observed(source: chrome.debugger.Debuggee, method: string, data?: object) {
  const run = active;
  if (!run || source.tabId !== run.tabId || !data) return;
  const { requestId, request, response, encodedDataLength } = data as NetworkEvent;
  if (method === "Network.requestWillBeSent" && request) {
    run.requests.delete(requestId);
    if (!request.url.startsWith(run.origin + "/")) return;
    const path = demoPath(request.url, run.origin);
    if (!path || run.requests.size >= 100 || !/^(GET|POST|PUT|PATCH|DELETE)$/.test(request.method) ||
        header(request.headers, "authorization") || header(request.headers, "cookie") ||
        (request.hasPostData && (!request.postData || request.postData.length > 262144 || !header(request.headers, "content-type")?.startsWith("application/json")))) return;
    run.requests.set(requestId, { path, method: request.method, body: request.postData });
    return;
  }
  const item = run.requests.get(requestId);
  if (!item) return;
  if (method === "Network.responseReceived" && response) {
    const mime = response.mimeType;
    if (demoPath(response.url, run.origin) !== item.path || header(response.headers, "x-tourkit-demo") !== "public" ||
        header(response.headers, "set-cookie") || !(mime === "application/json" || (demoMime.test(mime) && item.method === "GET" && response.status === 200))) {
      run.requests.delete(requestId);
      run.queue = run.queue.then(() => note(run.id)).catch(() => {});
    } else item.accepted = { status: response.status, mime };
  }
  if (method === "Network.loadingFailed" || method === "Network.loadingFinished") {
    run.requests.delete(requestId);
    if (method === "Network.loadingFinished" && item.accepted) {
      run.queue = run.queue.then(() => (encodedDataLength ?? 0) > 2_000_000 ? note(run.id) : collect(run, requestId, item))
        .catch(() => note(run.id)).catch(() => {});
    }
  }
}

export async function startDemo(session: RecordingSession) {
  if (!session.demo || !chrome.debugger) throw new Error("Install the separate local demo build to use advanced mode.");
  const target = { tabId: session.tabId };
  await chrome.debugger.attach(target, "1.3");
  active = { id: session.id, tabId: session.tabId, origin: session.demo.origin, requests: new Map(), queue: Promise.resolve() };
  chrome.debugger.onEvent.addListener(observed);
  try {
    await chrome.debugger.sendCommand(target, "Network.enable", { maxPostDataSize: 262144 });
    await chrome.debugger.sendCommand(target, "Network.setCacheDisabled", { cacheDisabled: true });
  } catch (error) { await stopDemo(session.id); throw error; }
}

export async function stopDemo(id: string) {
  if (!active || active.id !== id) return;
  const run = active;
  active = undefined;
  chrome.debugger.onEvent.removeListener(observed);
  await run.queue;
  await chrome.debugger.detach({ tabId: run.tabId }).catch(() => {});
}

chrome.debugger?.onDetach.addListener(source => {
  if (active && active.tabId === source.tabId) {
    const id = active.id;
    active = undefined;
    chrome.debugger.onEvent.removeListener(observed);
    void note(id).catch(() => {});
  }
});
