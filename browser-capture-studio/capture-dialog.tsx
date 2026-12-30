"use client";

import type { ReactNode } from "react";
import { Modal } from "../ui/modal";

/** `tk-capture` on the panel: dialogs open under <body>, outside the Studio's own colour tokens. */
export function CaptureDialog({ title, description, wide = false, onClose, children, footer }: { title: string; description?: string; wide?: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return <Modal open onClose={onClose} size={wide ? "xl" : "lg"} dismissOnBackdrop={false} className="tk-capture">
    <Modal.Header title={title} description={description} />
    <Modal.Body className="tk-capture-dialog-body">{children}</Modal.Body>
    {footer && <Modal.Footer>{footer}</Modal.Footer>}
  </Modal>;
}
