import { describe, expect, it } from "vitest";
import { fillOutline, outlineBlanks, outlineText, parseOutline } from "./outline";

describe("pasted procedures", () => {
  it("reads an introduction as the title and indented lines as instructions", () => {
    expect(parseOutline(`To add a team:

1. Open **Settings**
2. Select _Teams_. The list opens.
   Wait for it to load.
   - Admins see every team
3. Save changes | Select Save at the top right.
`)).toEqual({ title: "Add a team", problems: [], steps: [
      { title: "Open Settings", instruction: "" },
      { title: "Select Teams", instruction: "The list opens.\nWait for it to load.\n- Admins see every team" },
      { title: "Save changes", instruction: "Select Save at the top right." },
    ] });
  });

  it("reads nested checkboxes as a question and names what is wrong with one", () => {
    const text = `1. Which role fits a new member?
   [x] Editor
   [ ] Administrator | Administrators can delete the site.
2. Save`;
    expect(parseOutline(text).steps[0]).toEqual({ title: "Which role fits a new member?", instruction: "", answers: [
      { label: "Editor", right: true }, { label: "Administrator", right: false, feedback: "Administrators can delete the site." },
    ] });
    expect(parseOutline(text.replace("[x]", "[ ]")).problems).toEqual(["“Which role fits a new member?” needs exactly one right answer. Mark it with [x]."]);
    expect(parseOutline("1. Same?\n  [x] A\n  [ ] A").problems).toEqual(["“Same?” lists the same answer twice."]);
  });

  it.each([
    ["markdown headings", "# Invite a colleague\n## Before you start\nAsk for their address.\n## Steps\n- Open Users\n- Select Invite", "Invite a colleague", ["Before you start", "Steps", "Open Users", "Select Invite"]],
    ["a checklist", "- [ ] Open the door\n- [x] Close it", undefined, ["Open the door", "Close it"]],
    ["Word numbering", "1.\tOpen the file\r\n2.\tPrint it", undefined, ["Open the file", "Print it"]],
    ["numbered items with loose bullets", "1. Pack\n- shoes\n- socks\n2. Leave", undefined, ["Pack", "Leave"]],
    ["plain lines", "Open the file\nPrint it", undefined, ["Open the file", "Print it"]],
    ["paragraphs", "Open the file\nIt is on the desktop.\n\nPrint it", undefined, ["Open the file", "Print it"]],
    ["written step numbers", "Step 1: Open\nStep 2 - Close", undefined, ["Open", "Close"]],
    ["abbreviations", "1. Ask an owner, e.g. Sam, for access\n2. See Dr. Lee", undefined, ["Ask an owner, e.g. Sam, for access", "See Dr. Lee"]],
  ])("reads %s", (_name, text, title, titles) => {
    const outline = parseOutline(text);
    expect(outline.title).toBe(title);
    expect(outline.steps.map(step => step.title)).toEqual(titles);
    expect(outline.problems).toEqual([]);
  });

  it("keeps the whole of a long line as the instruction", () => {
    const line = "Open the settings page and then look for the section about notifications which is close to the bottom of the page";
    const [step] = parseOutline(`1. ${line}`).steps;
    expect(step!.instruction).toBe(line);
    expect(step!.title.length).toBeLessThan(90);
    expect(step!.title.endsWith("…")).toBe(true);
  });

  it("writes steps back as text that reads the same", () => {
    const steps = [
      { title: "Select Save. Then wait", instruction: "" },
      { title: "Check", instruction: "One\n- two\nthree" },
      { title: "Pick", instruction: "Look closely.", answers: [{ label: "A", right: false, feedback: "Not A." }, { label: "B", right: true }] },
    ];
    expect(parseOutline(outlineText(steps)).steps).toEqual(steps);
  });

  it("fills named blanks and leaves empty ones visible", () => {
    const text = "1. Sign in to {{product}}\n2. Ask {{ owner }} about {{product}}";
    expect(outlineBlanks(text)).toEqual(["product", "owner"]);
    expect(fillOutline(text, { product: "Webforms", owner: " " })).toBe("1. Sign in to Webforms\n2. Ask {{ owner }} about Webforms");
  });

  it("has nothing to add for empty text", () => {
    expect(parseOutline(" \n\n")).toEqual({ steps: [], problems: [] });
  });
});
