"use client";

import type { ReactNode } from "react";
import { Modal } from "../ui/modal";

/** `tk-capture` on the panel: dialogs open under <body>, outside the Studio's own colour tokens. */
export function CaptureDialog({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return <Modal open onClose={onClose} size="lg" dismissOnBackdrop={false} className="tk-capture">
    <Modal.Header title={title} />
    <Modal.Body className="tk-capture-dialog-body">{children}</Modal.Body>
    {footer && <Modal.Footer>{footer}</Modal.Footer>}
  </Modal>;
}
