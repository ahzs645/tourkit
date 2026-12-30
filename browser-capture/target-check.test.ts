// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { checkTarget } from "./target-check";

const check = (html: string, target: { label?: string; role?: string; selector?: string }, typed?: string[]) => {
  document.body.innerHTML = html;
  const { status, detail, label } = checkTarget({ nodeId: 1, ...target }, document, typed);
  return { status, detail, label };
};

describe("checking a recorded control", () => {
  beforeEach(() => { Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList; });

  it("accepts the names either recorder gives", () => {
    const long = "word ".repeat(40).trim();
    expect(check('<button title="Save the page">Save</button>', { role: "button", label: "Save" }).status).toBe("found");
    expect(check('<button title="Save the page">Save</button>', { role: "button", label: "Save the page" }).status).toBe("found");
    expect(check(`<button>${long}</button>`, { role: "button", label: long.slice(0, 80) }).status).toBe("found");
    expect(check("<input id=pin>", { role: "textbox", label: "field", selector: '[id="pin"]' }).status).toBe("found");
  });

  it("says what changed about one that is still there", () => {
    expect(check("<button id=go>Send</button>", { role: "button", label: "Submit", selector: '[id="go"]' }).detail).toBe("It is now called “Send”, not “Submit”.");
    expect(check("<button id=other>Submit</button>", { role: "button", label: "Submit", selector: '[id="go"]' }).status).toBe("changed");
    expect(check("<button>Edit</button><button>Edit</button>", { role: "button", label: "Edit" }).detail).toBe("2 controls are called “Edit”.");
  });

  it("does not settle for a different control", () => {
    expect(check("<a href=/>Submit</a><button>Submit all</button>", { role: "button", label: "Submit" }).status).toBe("missing");
    expect(check("<button>Open B</button>", { role: "button", label: "Open A" }, ["Tourkit check"]).status).toBe("missing");
    expect(check("<button>Tourkit check</button>", { role: "button", label: "Cancel" }, ["Tourkit check"]).status).toBe("missing");
    expect(check("<p></p>", { selector: "##bad" }).status).toBe("missing");
  });
});
