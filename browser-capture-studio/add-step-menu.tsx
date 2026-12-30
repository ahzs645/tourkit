"use client";

import { CircleHelp, FileText, Film, MessageCircle, Upload } from "lucide-react";
import type { ReactElement } from "react";
import type { OutlineStep } from "../shared/outline";
import { ContextMenu } from "../ui/context-menu";

/** The kinds of step an author can add, from the toolbar or at a place on the path map. */
export function AddStepMenu({ at, label, feedback, onAdd, onOutline, onVideo, onClose }: {
  /** Where the menu opens. Closed while undefined. */
  at: { x: number; y: number } | undefined;
  label: string;
  /** What the learner does after feedback. Set only where feedback would follow an answer, so it is offered only where it would be seen. */
  feedback?: "try again" | "go on" | undefined;
  onAdd: (outline: { steps: readonly OutlineStep[] }, notice: string, kind?: "feedback") => void;
  onOutline: () => void;
  onVideo?: () => void;
  onClose: () => void;
}): ReactElement {
  return <ContextMenu open={Boolean(at)} x={at?.x ?? 0} y={at?.y ?? 0} ariaLabel={label} onClose={onClose} items={[
    { id: "text", label: "Text step", icon: <FileText size={14} />, onSelect: () => onAdd({ steps: [{ title: "New step", instruction: "" }] }, "Text step added.") },
    { id: "question", label: "Question", icon: <CircleHelp size={14} />, onSelect: () => onAdd({ steps: [{ title: "New question", instruction: "", answers: [{ label: "Right answer", right: true }, { label: "Another answer", right: false }] }] }, "Question added.") },
    ...(feedback ? [{ id: "feedback", label: "Feedback on this answer", icon: <MessageCircle size={14} />, onSelect: () => onAdd({ steps: [{ title: "Not quite", instruction: `Explain why, then let the learner ${feedback}.` }] }, "Feedback step added.", "feedback") }] : []),
    { id: "outline", label: "From text or a saved set…", icon: <Upload size={14} />, onSelect: onOutline },
    ...(onVideo ? [{ id: "video", label: "From a video…", icon: <Film size={14} />, onSelect: onVideo }] : []),
  ]} />;
}
