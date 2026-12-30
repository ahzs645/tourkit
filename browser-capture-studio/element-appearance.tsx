"use client";

import { useId, useState } from "react";
import type { BrowserCaptureElementEdit, BrowserCaptureTarget } from "../browser-capture/types";
import type { TutorialScreenshot } from "../core/screenshot";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { captureTargetLabel } from "./model";

export interface AppearanceSelection {
  target: BrowserCaptureTarget;
  tag: string;
  text?: string;
}

interface ElementAppearanceProps {
  selection: AppearanceSelection;
  stepId: string;
  scope: "step" | "page";
  edits: BrowserCaptureElementEdit[];
  readImage: (file: File) => Promise<TutorialScreenshot>;
  onSave: (id: string, edit?: BrowserCaptureElementEdit) => void;
}

const colors = [["color", "Text color"], ["backgroundColor", "Background color"], ["borderColor", "Border color"]] as const;
const sizes = [["borderRadius", "Corner radius (px)", 0], ["fontSize", "Text size (px)", 6]] as const;

export function ElementAppearance({ selection, stepId, scope, edits, readImage, onSave }: ElementAppearanceProps) {
  const { target } = selection;
  const existing = edits.find((edit) => edit.target.nodeId === target.nodeId && edit.target.documentId === target.documentId &&
    edit.stepId === (scope === "step" ? stepId : undefined));
  return <>
    <p className="tk-capture-element-name">{captureTargetLabel(target)}</p>
    <AppearanceFields key={`${scope}:${existing?.id ?? "new"}`} selection={selection} existing={existing} readImage={readImage}
      onSave={(fields) => {
        const id = existing?.id ?? crypto.randomUUID();
        if (!Object.keys(fields).length) { if (existing) onSave(id); return; }
        onSave(id, { id, target, ...(scope === "step" ? { stepId } : {}), ...fields });
      }}
      onRemove={existing ? () => onSave(existing.id) : undefined} />
  </>;
}

type AppearanceFields = Omit<BrowserCaptureElementEdit, "id" | "target" | "stepId">;

function AppearanceFields({ selection, existing, readImage, onSave, onRemove }: {
  selection: AppearanceSelection;
  existing?: BrowserCaptureElementEdit;
  readImage: ElementAppearanceProps["readImage"];
  onSave: (fields: AppearanceFields) => void;
  onRemove?: () => void;
}) {
  const [image, setImage] = useState(existing?.image);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const originalText = existing?.text ?? selection.text;
  const textId = useId();
  return <form className="tk-capture-appearance" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields: AppearanceFields = {};
    for (const [name] of colors) {
      const value = data.get(name);
      if (typeof value === "string" && value) fields[name] = value;
    }
    for (const [name] of sizes) {
      const value = data.get(name);
      if (typeof value === "string" && value !== "") fields[name] = Number(value);
    }
    const content = data.get("text");
    if (typeof content === "string" && (existing?.text !== undefined || content !== originalText)) fields.text = content;
    if (image) {
      const alt = String(data.get("alt") ?? "").trim();
      if (!alt) { setError("Add an image description."); return; }
      fields.image = { ...image, alt };
    }
    onSave(fields);
  }}>
    {originalText !== undefined && <div className="tk-capture-field"><label htmlFor={textId}>Element text</label><Textarea size="sm" id={textId} name="text" rows={2} maxLength={4000} defaultValue={originalText} /></div>}
    {selection.tag === "img" && <label className="tk-capture-field">Replacement image (PNG)<Input size="sm" type="file" className="h-auto" accept="image/png" onChange={async (event) => {
      const file = event.currentTarget.files?.[0];
      if (!file) return;
      setError(""); setLoading(true);
      try { setImage(await readImage(file)); }
      catch (caught) { setError(caught instanceof Error ? caught.message : "This image could not be read."); }
      finally { setLoading(false); }
    }} /></label>}
    {image && <div className="tk-capture-appearance-image"><img src={image.dataUrl} alt="" /><label className="tk-capture-field">Image description<Input size="sm" key={image.alt} name="alt" required maxLength={500} defaultValue={image.alt} /></label>
      <Button size="sm" onClick={() => { setImage(undefined); setError(""); }}>Clear image</Button></div>}
    <div className="tk-capture-appearance-fields">
      {colors.map(([name, label]) => <label key={name} className="tk-capture-field">{label}<Input size="sm" name={name} pattern="#[0-9a-fA-F]{6}" placeholder="#000000" title="Use a six-digit hex color" defaultValue={existing?.[name]} /></label>)}
      {sizes.map(([name, label, min]) => <label key={name} className="tk-capture-field">{label}<Input size="sm" name={name} type="number" min={min} max={120} step="any" defaultValue={existing?.[name]} /></label>)}
    </div>
    {error && <p role="alert" className="tk-capture-error">{error}</p>}
    <div className="tk-capture-inline-actions"><Button size="sm" variant="primary" type="submit" disabled={loading}>Save element edit</Button>
      {onRemove && <Button size="sm" onClick={onRemove}>Remove edit</Button>}</div>
  </form>;
}
