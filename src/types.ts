export type WorkoutId = "monday" | "wednesday" | "friday";

export type ExerciseId =
  | "reverse-lunge"
  | "pullup"
  | "bench"
  | "curl"
  | "deadlift"
  | "close-grip";

export type PressChoice = "bench" | "close-grip";

export type CarryTarget = 30 | 40;

export type CardioKind = "fightcamp" | "run" | "walk";

export type RestStatus = "idle" | "running" | "paused" | "done";

export type CarryPhase = "idle" | "ready" | "work" | "rest" | "done";

export type CueKind = "rest-done" | "carry-go" | "carry-stop" | "carry-rest-done";

export type SetLog = {
  weight: string;
  reps: string;
  done: boolean;
};

export type ExerciseLog = {
  sets: SetLog[];
  note: string;
};

export type RestState = {
  status: RestStatus;
  durationSec: number;
  endsAt: number | null;
  pausedRemaining: number | null;
};

export type CarryRound = {
  targetSeconds: CarryTarget;
  actualSeconds: number | null;
};

export type CarryTimer = {
  phase: CarryPhase;
  roundIndex: number;
  phaseEndsAt: number | null;
};

export type CarryState = {
  implementWeight: string;
  selectedTarget: CarryTarget;
  rounds: CarryRound[];
  timer: CarryTimer;
};

export type Draft = {
  id: string;
  workoutId: WorkoutId;
  startedAt: number;
  /** Last time you logged or edited something. Used to date a workout that was left open. */
  lastActivityAt?: number;
  accumulatedPauseMs: number;
  pausedAt: number | null;
  warmup: Record<string, boolean>;
  fridayPress: PressChoice;
  exercises: Partial<Record<ExerciseId, ExerciseLog>>;
  carry: CarryState | null;
  rest: RestState;
};

export type SetRecord = {
  weight: number | null;
  reps: number | null;
  done: boolean;
};

export type SessionExercise = {
  exerciseId: ExerciseId;
  name: string;
  note: string;
  sets: SetRecord[];
};

export type Session = {
  id: string;
  workoutId: WorkoutId;
  startedAt: number;
  finishedAt: number;
  durationSec: number;
  fridayPress: PressChoice | null;
  exercises: SessionExercise[];
  carry: {
    implementWeight: number | null;
    rounds: { targetSeconds: number; actualSeconds: number | null }[];
  } | null;
};

export type CardioEntry = {
  id: string;
  kind: CardioKind;
  date: string;
  minutes: number | null;
  distanceMi: number | null;
  steps: number | null;
  note: string;
  feel: string;
  createdAt: number;
};

export type Prefs = {
  autoRest: boolean;
};

export type Persisted = {
  version: 1;
  sessions: Session[];
  cardio: CardioEntry[];
  draft: Draft | null;
  prefs: Prefs;
};

export type Tab = "home" | "workout" | "cardio" | "history";
