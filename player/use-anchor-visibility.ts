"use client";

import { useCallback, useSyncExternalStore } from "react";
import { dialogInFrontOf, findTutorialAnchor, resolveRingElement, topmostApplicationDialog } from "./anchor";
import type { TutorialDomPolicy } from "./dom-policy";
import { isTutorialAnchorFullyVisible } from "./visibility";

/** Anchors this step (or the one after it) still needs on screen. */
export interface TutorialDialogExpectation {
  /** Anchor ids the current and next step point at. */
  anchorIds: readonly string[];
  /** The host identifies this step's outcome as an expected dialog opening. */
  expectsDialog: boolean;
}

/**
 * A dialog outside the highlighted control temporarily owns the screen: our
 * modals lay a full-viewport backdrop over the workspace, so the control the
 * step is ringing stops accepting clicks. The tutorial must not keep pointing
 * through that modal, but tutorials deliberately teaching inside one still
 * need their spotlight.
 */
function isAnchorBlockedByApplicationDialog(
  anchor: HTMLElement,
  expectation: TutorialDialogExpectation,
  domPolicy: TutorialDomPolicy,
): boolean {
  // Anchorless steps point at the document body; they have no control that a
  // dialog could hide, and their outcome is often the dialog itself.
  if (anchor === anchor.ownerDocument.body) return false;
  const document = anchor.ownerDocument;
  // A host's floating window can be portalled above the semantic dialog that
  // raised it. Its control stays usable outside that dialog's DOM subtree.
  const foreground = topmostApplicationDialog(document, { domPolicy });
  if (foreground?.contains(anchor)) return false;
  // Floating windows also include persistent navigators. Their geometry helps
  // resolve foreground controls; only semantic modals block outside anchors.
  const topmostDialog = topmostApplicationDialog(document, { includeFloatingWindows: false, domPolicy });
  if (!topmostDialog || topmostDialog.contains(anchor)) return false;
  // A step whose host policy expects a dialog must not be paused by the very
  // dialog it asked for: the ribbon button that opened it now sits behind it,
  // and pausing would freeze the check that grades the opening.
  if (expectation.expectsDialog) return false;
  // Otherwise the dialog is only "expected" when it holds an anchor this step
  // or the next one needs — the preset picker's rows during the preset
  // tutorial, say. Merely *carrying* tutorial anchors is not enough: the same
  // picker opened mid-sentence during the vocabulary tour is exactly the
  // unrelated modal this pause exists for.
  return !expectation.anchorIds.some((id) => {
    const element = findTutorialAnchor(document, id, domPolicy);
    return element !== null && topmostDialog.contains(element);
  });
}

function useDialogSubscription(anchor: HTMLElement | null, sweep: boolean) {
  return useCallback((notify: () => void) => {
    if (!anchor) return () => {};
    const observer = new MutationObserver(notify);
    observer.observe(anchor.ownerDocument.body, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ["open", "aria-modal", "role", "data-state"],
    });
    // An embedded browser can coalesce a portal removal. Recheck blocked
    // controls so the lesson resumes even if that mutation is lost.
    const timer = sweep ? window.setInterval(notify, 250) : undefined;
    return () => {
      observer.disconnect();
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [anchor, sweep]);
}

export function useAnchorlessDialog(anchor: HTMLElement, domPolicy: TutorialDomPolicy) {
  const body = anchor === anchor.ownerDocument.body ? anchor : null;
  return useSyncExternalStore(
    useDialogSubscription(body, false),
    () => body ? topmostApplicationDialog(body.ownerDocument, { domPolicy }) : null,
    () => null,
  );
}

/** `dialogInFrontOf` the control the step marks, kept current while dialogs open and close. */
export function useDialogInFront(anchor: HTMLElement, targetId: string | null, domPolicy: TutorialDomPolicy) {
  return useSyncExternalStore(
    useDialogSubscription(anchor, true),
    () => dialogInFrontOf(anchor, resolveRingElement(anchor, targetId, domPolicy), domPolicy),
    () => null,
  );
}

export function useBlockingDialog(
  anchor: HTMLElement | null, expectation: TutorialDialogExpectation, domPolicy: TutorialDomPolicy,
  actionAccepted: () => boolean,
) {
  return useSyncExternalStore(
    useDialogSubscription(anchor, true),
    () => Boolean(anchor && !actionAccepted() && isAnchorBlockedByApplicationDialog(anchor, expectation, domPolicy)),
    () => false,
  );
}

export function useAnchorOutOfView(anchor: HTMLElement | null, actionAccepted: () => boolean) {
  const subscribe = useCallback((notify: () => void) => {
    if (!anchor) return () => {};
    let frame = 0;
    const update = () => {
      frame = 0;
      notify();
    };
    const scheduleUpdate = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };
    anchor.ownerDocument.addEventListener("scroll", scheduleUpdate, true);
    // A drawer sliding in on a transform moves the control without a scroll
    // or a resize; measured mid-slide it read as out of view for good.
    anchor.ownerDocument.addEventListener("transitionend", scheduleUpdate, true);
    anchor.ownerDocument.addEventListener("animationend", scheduleUpdate, true);
    window.addEventListener("resize", scheduleUpdate);
    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(scheduleUpdate);
    resizeObserver?.observe(anchor);
    let parent = anchor.parentElement;
    while (parent && parent !== anchor.ownerDocument.body) {
      resizeObserver?.observe(parent);
      parent = parent.parentElement;
    }
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      anchor.ownerDocument.removeEventListener("scroll", scheduleUpdate, true);
      anchor.ownerDocument.removeEventListener("transitionend", scheduleUpdate, true);
      anchor.ownerDocument.removeEventListener("animationend", scheduleUpdate, true);
      window.removeEventListener("resize", scheduleUpdate);
      resizeObserver?.disconnect();
    };
  }, [anchor]);
  // Removed controls belong to the lost-anchor grace period. Suspending for
  // scrolling here would prevent the successful action from being graded.
  return useSyncExternalStore(subscribe,
    // A control may also scroll away because it was used: what it opened is
    // what matters then, and the learner no longer needs the control.
    () => Boolean(anchor?.isConnected && !actionAccepted() && !isTutorialAnchorFullyVisible(anchor)),
    () => false,
  );
}
