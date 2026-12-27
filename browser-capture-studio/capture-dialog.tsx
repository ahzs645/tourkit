"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function CaptureDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} aria-labelledby={titleId} className="tk-capture-dialog" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="tk-capture-dialog-header"><h2 id={titleId}>{title}</h2>
      <button type="button" className="tk-capture-button is-icon" aria-label="Close dialog" onClick={onClose}><X size={16} /></button>
    </div>
    {children}
  </dialog>;
}
