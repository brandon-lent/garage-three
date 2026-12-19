import {
  advanceDraftTimers,
  adjustRest,
  beginCarry,
  carryIsLive,
  createDraft,
  draftToSession,
  pauseRest,
  resumeRest,
  skipRest,
  startRestState,
  stopCarryEarly,
  withCarryTarget,
  restSecondsAfterCheck,
} from "./logic";
import type {
  CardioEntry,
  CarryTarget,
  Draft,
  ExerciseId,
  Persisted,
  PressChoice,
  WorkoutId,
} from "./types";

export type Action =
  | { type: "start"; workoutId: WorkoutId; now: number }
  | { type: "discard" }
  | { type: "toggle-set"; exerciseId: ExerciseId; setIndex: number; now: number }
  | { type: "edit-set"; exerciseId: ExerciseId; setIndex: number; field: "weight" | "reps"; value: string }
  | { type: "edit-note"; exerciseId: ExerciseId; note: string }
  | { type: "toggle-warmup"; id: string }
  | { type: "set-press"; press: PressChoice }
  | { type: "pause-elapsed"; now: number }
  | { type: "resume-elapsed"; now: number }
  | { type: "finish"; now: number }
  | { type: "start-rest"; seconds: number; now: number }
  | { type: "adjust-rest"; delta: number; now: number }
  | { type: "pause-rest"; now: number }
  | { type: "resume-rest"; now: number }
  | { type: "skip-rest" }
  | { type: "set-auto"; on: boolean }
  | { type: "set-carry-target"; seconds: CarryTarget }
  | { type: "set-carry-weight"; weight: string }
  | { type: "start-carry"; now: number }
  | { type: "stop-carry"; now: number }
  | { type: "pause-carry" }
  | { type: "reset-carry" }
  | { type: "tick"; now: number }
  | { type: "add-cardio"; entry: CardioEntry }
  | { type: "delete-cardio"; id: string }
  | { type: "delete-session"; id: string }
  | { type: "import"; data: Persisted };

function mapExercise(draft: Draft, exerciseId: ExerciseId, update: (log: NonNullable<Draft["exercises"][ExerciseId]>) => NonNullable<Draft["exercises"][ExerciseId]>): Draft | null {
  const current = draft.exercises[exerciseId];
  if (!current) return null;
  return { ...draft, exercises: { ...draft.exercises, [exerciseId]: update(current) } };
}

export function reducer(state: Persisted, action: Action): Persisted {
  switch (action.type) {
    case "start":
      return { ...state, draft: createDraft(action.workoutId, action.now, state.sessions) };
    case "discard":
      return state.draft ? { ...state, draft: null } : state;
    case "toggle-set": {
      const target = state.draft?.exercises[action.exerciseId]?.sets[action.setIndex];
      if (!state.draft || !target) return state;
      const toggled = mapExercise(state.draft, action.exerciseId, (log) => ({
        ...log,
        sets: log.sets.map((set, index) => (index === action.setIndex ? { ...set, done: !set.done } : set)),
      }));
      if (!toggled) return state;
      const before = state.draft.exercises[action.exerciseId]?.sets[action.setIndex]?.done;
      const after = toggled.exercises[action.exerciseId]?.sets[action.setIndex]?.done;
      const touched = { ...toggled, lastActivityAt: Math.max(toggled.lastActivityAt ?? 0, action.now) };
      if (before === false && after === true && state.prefs.autoRest) {
        const seconds = restSecondsAfterCheck(touched, action.exerciseId);
        if (seconds) return { ...state, draft: { ...touched, rest: startRestState(seconds, action.now) } };
      }
      return { ...state, draft: touched };
    }
    case "edit-set": {
      if (!state.draft) return state;
      const next = mapExercise(state.draft, action.exerciseId, (log) => ({
        ...log,
        sets: log.sets.map((set, index) => (index === action.setIndex ? { ...set, [action.field]: action.value } : set)),
      }));
      return next ? { ...state, draft: next } : state;
    }
    case "edit-note": {
      if (!state.draft) return state;
      const next = mapExercise(state.draft, action.exerciseId, (log) => ({ ...log, note: action.note.slice(0, 200) }));
      return next ? { ...state, draft: next } : state;
    }
    case "toggle-warmup": {
      if (!state.draft) return state;
      return {
        ...state,
        draft: { ...state.draft, warmup: { ...state.draft.warmup, [action.id]: !state.draft.warmup[action.id] } },
      };
    }
    case "set-press": {
      if (!state.draft || state.draft.fridayPress === action.press) return state;
      return { ...state, draft: { ...state.draft, fridayPress: action.press } };
    }
    case "pause-elapsed": {
      if (!state.draft || state.draft.pausedAt != null) return state;
      return { ...state, draft: { ...state.draft, pausedAt: action.now } };
    }
    case "resume-elapsed": {
      if (!state.draft || state.draft.pausedAt == null) return state;
      return {
        ...state,
        draft: {
          ...state.draft,
          pausedAt: null,
          accumulatedPauseMs: state.draft.accumulatedPauseMs + Math.max(0, action.now - state.draft.pausedAt),
        },
      };
    }
    case "finish": {
      if (!state.draft) return state;
      return { ...state, draft: null, sessions: [draftToSession(state.draft, action.now), ...state.sessions] };
    }
    case "start-rest":
      return state.draft ? { ...state, draft: { ...state.draft, rest: startRestState(action.seconds, action.now) } } : state;
    case "adjust-rest":
      return state.draft
        ? { ...state, draft: { ...state.draft, rest: adjustRest(state.draft.rest, action.delta, action.now) } }
        : state;
    case "pause-rest":
      return state.draft ? { ...state, draft: { ...state.draft, rest: pauseRest(state.draft.rest, action.now) } } : state;
    case "resume-rest":
      return state.draft ? { ...state, draft: { ...state.draft, rest: resumeRest(state.draft.rest, action.now) } } : state;
    case "skip-rest":
      return state.draft ? { ...state, draft: { ...state.draft, rest: skipRest(state.draft.rest) } } : state;
    case "set-auto":
      return state.prefs.autoRest === action.on ? state : { ...state, prefs: { ...state.prefs, autoRest: action.on } };
    case "set-carry-target": {
      if (!state.draft?.carry) return state;
      const carry = withCarryTarget(state.draft.carry, action.seconds);
      if (carry === state.draft.carry) return state;
      return { ...state, draft: { ...state.draft, carry } };
    }
    case "set-carry-weight": {
      if (!state.draft?.carry) return state;
      return { ...state, draft: { ...state.draft, carry: { ...state.draft.carry, implementWeight: action.weight } } };
    }
    case "start-carry": {
      if (!state.draft?.carry || carryIsLive(state.draft.carry)) return state;
      // The carry timer runs its own get-ready and rest phases, so a leftover lift rest would just compete with it.
      return {
        ...state,
        draft: {
          ...state.draft,
          carry: beginCarry(state.draft.carry, action.now),
          rest: skipRest(state.draft.rest),
          lastActivityAt: action.now,
        },
      };
    }
    case "stop-carry": {
      if (!state.draft?.carry) return state;
      const carry = stopCarryEarly(state.draft.carry, action.now);
      if (carry === state.draft.carry) return state;
      return { ...state, draft: { ...state.draft, carry, lastActivityAt: action.now } };
    }
    case "pause-carry": {
      // Between rounds (get ready / rest) you can step away; held rounds stay, "Resume carries" picks up the next one.
      const carry = state.draft?.carry;
      if (!state.draft || !carry || (carry.timer.phase !== "ready" && carry.timer.phase !== "rest")) return state;
      return {
        ...state,
        draft: { ...state.draft, carry: { ...carry, timer: { phase: "idle", roundIndex: carry.timer.roundIndex, phaseEndsAt: null } } },
      };
    }
    case "reset-carry": {
      if (!state.draft?.carry || carryIsLive(state.draft.carry)) return state;
      const carry = state.draft.carry;
      return {
        ...state,
        draft: {
          ...state.draft,
          carry: {
            ...carry,
            rounds: carry.rounds.map(() => ({
              targetSeconds: carry.selectedTarget,
              actualSeconds: null,
            })),
            timer: { phase: "idle", roundIndex: 0, phaseEndsAt: null },
          },
        },
      };
    }
    case "tick": {
      if (!state.draft) return state;
      const draft = advanceDraftTimers(state.draft, action.now);
      return draft === state.draft ? state : { ...state, draft };
    }
    case "add-cardio":
      return { ...state, cardio: [action.entry, ...state.cardio] };
    case "delete-cardio":
      return { ...state, cardio: state.cardio.filter((entry) => entry.id !== action.id) };
    case "delete-session":
      return { ...state, sessions: state.sessions.filter((session) => session.id !== action.id) };
    case "import":
      return {
        version: 1,
        sessions: action.data.sessions,
        cardio: action.data.cardio,
        draft: action.data.draft,
        prefs: { autoRest: action.data.prefs.autoRest !== false },
      };
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}
