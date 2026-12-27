import type { BrowserCapturePackage } from "../browser-capture/types";
import { parseBrowserCapture } from "../browser-capture/validation";

const DATABASE = "tourkit-capture-studio";
const restorePointLimit = 5;

export interface CaptureRestorePoint {
  id: string;
  captureId: string;
  createdAt: string;
  reason: string;
  capture: BrowserCapturePackage;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("This browser does not provide local draft storage.")); return; }
    const request = indexedDB.open(DATABASE, 2);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion < 1) {
        request.result.createObjectStore("drafts", { keyPath: "id" });
        request.result.createObjectStore("metadata");
      }
      if (event.oldVersion < 2) {
        request.result.createObjectStore("restorePoints", { keyPath: "id" }).createIndex("captureId", "captureId");
      }
    };
    request.onerror = () => reject(request.error ?? new Error("Local draft storage could not open."));
    request.onsuccess = () => resolve(request.result);
  });
}

export async function saveCaptureRestorePoint(capture: BrowserCapturePackage, reason: string): Promise<void> {
  const validated = parseBrowserCapture(capture);
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("restorePoints", "readwrite");
    const store = transaction.objectStore("restorePoints");
    const read = store.index("captureId").getAll(capture.id);
    read.onsuccess = () => {
      const earlier = (read.result as CaptureRestorePoint[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const createdAt = new Date(Math.max(Date.now(), earlier[0] ? Date.parse(earlier[0].createdAt) + 1 : 0)).toISOString();
      store.add({ id: crypto.randomUUID(), captureId: capture.id, createdAt, reason, capture: validated });
      for (const previous of earlier.slice(restorePointLimit - 1)) store.delete(previous.id);
    };
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error("The restore point could not be saved.")); };
  });
}

export async function listCaptureRestorePoints(captureId: string): Promise<CaptureRestorePoint[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("restorePoints", "readonly");
    const read = transaction.objectStore("restorePoints").index("captureId").getAll(captureId);
    transaction.oncomplete = () => {
      database.close();
      resolve((read.result as CaptureRestorePoint[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    };
    transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error("Restore points could not be loaded.")); };
  });
}

export async function saveCaptureStudioDraft(capture: BrowserCapturePackage): Promise<void> {
  const validated = parseBrowserCapture(capture);
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(["drafts", "metadata"], "readwrite");
    transaction.objectStore("drafts").put(validated);
    transaction.objectStore("metadata").put(validated.id, "last-draft");
    transaction.oncomplete = () => { database.close(); resolve(); };
    transaction.onerror = () => { database.close(); reject(transaction.error ?? new Error("Local draft storage is unavailable or full.")); };
    transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error("Saving this draft was interrupted.")); };
  });
}

export async function readCaptureStudioDraft(id?: string): Promise<BrowserCapturePackage | null> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(["drafts", "metadata"], "readonly");
    let result: BrowserCapturePackage | null = null;
    let failure: unknown;
    const read = (key: string) => {
      const request = transaction.objectStore("drafts").get(key);
      request.onsuccess = () => { if (request.result) { try { result = parseBrowserCapture(request.result); } catch (error) { failure = error; } } };
    };
    if (id) read(id);
    else {
      const request = transaction.objectStore("metadata").get("last-draft");
      request.onsuccess = () => { if (typeof request.result === "string") read(request.result); };
    }
    transaction.oncomplete = () => { database.close(); if (failure) reject(failure); else resolve(result); };
    transaction.onerror = () => { database.close(); reject(transaction.error ?? new Error("Saved edits could not be loaded.")); };
  });
}
