import type { TutorialPlayerStatus } from "./types";

interface PlaybackState {
  status: TutorialPlayerStatus;
  resumeStatus: TutorialPlayerStatus;
  alreadyDone: boolean;
}

type PlaybackEvent =
  | { type: "navigate"; status: TutorialPlayerStatus }
  | { type: "enter"; status: "waiting" | "showing"; paused: boolean }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "clear-grade" }
  | { type: "grade"; satisfied: boolean; alreadyDone: boolean };

/** A host update can earn or revoke credit while paused. Keep the pause in
 * place and change where Resume will take the learner in the same update. */
export function playbackReducer(state: PlaybackState, event: PlaybackEvent): PlaybackState {
  switch (event.type) {
    case "navigate":
      return state.status === event.status ? state : { ...state, status: event.status };
    case "enter":
      return event.paused
        ? { status: "paused", resumeStatus: event.status, alreadyDone: false }
        : { ...state, status: event.status, alreadyDone: false };
    case "pause":
      return { ...state, status: "paused", resumeStatus: state.status };
    case "resume":
      return { ...state, status: state.resumeStatus };
    case "clear-grade":
      return state.alreadyDone ? { ...state, alreadyDone: false } : state;
    case "grade": {
      const next = event.satisfied ? "showing" : "waiting";
      const alreadyDone = event.satisfied && event.alreadyDone;
      const key = state.status === "paused" ? "resumeStatus" : "status";
      if (state[key] === next && alreadyDone === state.alreadyDone) return state;
      return { ...state, [key]: next, alreadyDone };
    }
  }
}
