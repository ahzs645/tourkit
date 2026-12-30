// @vitest-environment happy-dom
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ContextMenu } from "./context-menu";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const chosen = vi.fn();
function Host() {
  const [open, setOpen] = useState(false);
  return <><button id="trigger" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(true)}>More</button>
    <ContextMenu open={open} x={0} y={0} onClose={() => setOpen(false)} items={[{ id: "one", label: "One", onSelect: () => chosen(document.activeElement?.id) }]} /></>;
}
let root: Root;
const trigger = () => document.getElementById("trigger") as HTMLButtonElement;
const menu = () => document.querySelector('[role="menu"]');
const press = () => act(async () => { trigger().dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); trigger().focus(); trigger().click(); });

beforeEach(async () => {
  chosen.mockClear();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<React.StrictMode><Host /></React.StrictMode>));
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); });

it("returns focus to its button on Escape and before a choice runs", async () => {
  await press();
  expect(document.activeElement).toBe(menu());
  await act(async () => menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(menu()).toBeNull();
  expect(document.activeElement).toBe(trigger());
  await press();
  await act(async () => document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click());
  expect(chosen).toHaveBeenCalledExactlyOnceWith("trigger");
  expect(document.activeElement).toBe(trigger());
});

it("closes when its button is pressed again, and opens on the next press", async () => {
  await press();
  expect(menu()).not.toBeNull();
  await press();
  expect(menu()).toBeNull();
  await press();
  expect(menu()).not.toBeNull();
});
