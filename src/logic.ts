import { parseNum, uid } from "./format";
import { inSameWeek, localDateKey, startOfWeek } from "./format";
import {
  EXERCISES,
  WARMUP,
  WORKOUT_ORDER,
  activePlan,
  exercisesUsed,
  findPrescription,
  getWorkout,
  type Prescription,
} from "./program";
import type {
  CardioEntry,
  CarryState,
  CarryTarget,
  CueKind,
  Draft,
  ExerciseId,
  ExerciseLog,
  Persisted,
  PressChoice,
  RestState,
  Session,
  SessionExercise,
  WorkoutId,
} from "./types";

export const REST_WITHIN_PAIR = 75;
export const REST_BETWEEN_PAIRS = 120;
export const READY_SEC = 5;
export const CARRY_REST_SEC = 60;
export const SESSION_TARGET_SEC = 30 * 60;
export const DEFAULT_CARRY_TARGET: CarryTarget = 40;

export function emptyState(): Persisted {
  return { version: 1, sessions: [], cardio: [], draft: null, prefs: { autoRest: true } };
}

export function idleRest(): RestState {
  return { status: "idle", durationSec: REST_WITHIN_PAIR, endsAt: null, pausedRemaining: null };
}

export function startRestState(seconds: number, now: number): RestState {
  return {
    status: "running",
    durationSec: seconds,
    endsAt: now + seconds * 1000,
    pausedRemaining: null,
  };
}

export function restRemaining(rest: RestState, now: number): number {
  if (rest.status === "running" && rest.endsAt != null) {
    return Math.max(0, (rest.endsAt - now) / 1000);
  }
  if (rest.status === "paused" && rest.pausedRemaining != null) return rest.pausedRemaining;
  return 0;
}

export function advanceRest(rest: RestState, now: number): RestState {
  if (rest.status === "running" && rest.endsAt != null && now >= rest.endsAt) {
    return { ...rest, status: "done", endsAt: null, pausedRemaining: 0 };
  }
  return rest;
}

export function pauseRest(rest: RestState, now: number): RestState {
  if (rest.status !== "running" || rest.endsAt == null) return rest;
  const remaining = Math.max(1, Math.ceil((rest.endsAt - now) / 1000));
  return { ...rest, status: "paused", endsAt: null, pausedRemaining: remaining };
}

export function resumeRest(rest: RestState, now: number): RestState {
  if (rest.status !== "paused" || rest.pausedRemaining == null) return rest;
  return {
    ...rest,
    status: "running",
    endsAt: now + rest.pausedRemaining * 1000,
    pausedRemaining: null,
  };
}

export function skipRest(rest: RestState): RestState {
  if (rest.status === "idle") return rest;
  return { status: "idle", durationSec: rest.durationSec, endsAt: null, pausedRemaining: null };
}

export function adjustRest(rest: RestState, delta: number, now: number): RestState {
  if (rest.status === "running" && rest.endsAt != null) {
    const nextEnd = rest.endsAt + delta * 1000;
    if (nextEnd <= now) return { ...rest, status: "done", endsAt: null, pausedRemaining: 0 };
    const remaining = (nextEnd - now) / 1000;
    return { ...rest, endsAt: nextEnd, durationSec: Math.max(rest.durationSec + delta, remaining) };
  }
  if (rest.status === "paused" && rest.pausedRemaining != null) {
    const remaining = rest.pausedRemaining + delta;
    if (remaining <= 0) return { ...rest, status: "done", endsAt: null, pausedRemaining: 0 };
    return { ...rest, pausedRemaining: remaining, durationSec: Math.max(rest.durationSec + delta, remaining) };
  }
  if ((rest.status === "idle" || rest.status === "done") && delta > 0) return startRestState(delta, now);
  return rest;
}

export function carryIsOpen(draft: Draft): boolean {
  return !!draft.carry && draft.carry.rounds.some((round) => round.actualSeconds == null);
}

export function restSecondsAfterCheck(draft: Draft, exerciseId: ExerciseId): number | null {
  const plan = activePlan(getWorkout(draft.workoutId), draft.fridayPress);
  const mine = plan.find((item) => item.exercise.id === exerciseId);
  if (!mine) return null;
  const open = (item: (typeof plan)[number]) =>
    (draft.exercises[item.exercise.id]?.sets ?? []).some((set) => !set.done);
  if (plan.filter((item) => item.pairId === mine.pairId).some(open)) return REST_WITHIN_PAIR;
  if (plan.filter((item) => item.pairId !== mine.pairId).some(open) || carryIsOpen(draft)) {
    return REST_BETWEEN_PAIRS;
  }
  return null;
}

export function nextSet(draft: Draft): { exerciseId: ExerciseId; setIndex: number } | null {
  const plan = activePlan(getWorkout(draft.workoutId), draft.fridayPress);
  let pair: "A" | "B" | null = null;
  let items: typeof plan = [];
  const flush = () => {
    if (!items.length) return null;
    const max = Math.max(...items.map((item) => item.exercise.sets));
    for (let setIndex = 0; setIndex < max; setIndex += 1) {
      for (const item of items) {
        if (setIndex >= item.exercise.sets) continue;
        const set = draft.exercises[item.exercise.id]?.sets[setIndex];
        if (set && !set.done) return { exerciseId: item.exercise.id, setIndex };
      }
    }
    return null;
  };
  for (const item of plan) {
    if (pair !== item.pairId) {
      const found = flush();
      if (found) return found;
      pair = item.pairId;
      items = [item];
    } else {
      items.push(item);
    }
  }
  return flush();
}

export function readyToBump(
  prescription: Prescription,
  sets: { done: boolean; reps: string | number | null }[],
): boolean {
  if (prescription.bumpReps == null) return false;
  const needed = sets.slice(0, prescription.sets);
  if (needed.length < prescription.sets) return false;
  return needed.every((set) => {
    if (!set.done) return false;
    const reps = parseNum(set.reps);
    return reps != null && reps >= (prescription.bumpReps as number);
  });
}

export function lastPerformance(sessions: Session[], exerciseId: ExerciseId): SessionExercise | null {
  const ordered = [...sessions].sort((a, b) => b.finishedAt - a.finishedAt);
  for (const session of ordered) {
    const exercise = session.exercises.find((item) => item.exerciseId === exerciseId);
    if (exercise?.sets.some((set) => set.weight != null || set.reps != null)) return exercise;
  }
  return null;
}

export function prefillSetValues(
  sessions: Session[],
  exerciseId: ExerciseId,
  count: number,
): { weight: string; reps: string }[] {
  const last = lastPerformance(sessions, exerciseId);
  const logged = last?.sets ?? [];
  let fallback: { weight: number | null; reps: number | null } | null = null;
  for (let i = logged.length - 1; i >= 0; i -= 1) {
    if (logged[i].weight != null || logged[i].reps != null) {
      fallback = logged[i];
      break;
    }
  }
  return Array.from({ length: count }, (_, index) => {
    const candidate = logged[index];
    const src = candidate && (candidate.weight != null || candidate.reps != null) ? candidate : fallback;
    return {
      weight: src?.weight != null ? String(src.weight) : "",
      reps: src?.reps != null ? String(src.reps) : "",
    };
  });
}

export function lastCarryWeight(sessions: Session[]): string {
  const ordered = [...sessions].sort((a, b) => b.finishedAt - a.finishedAt);
  for (const session of ordered) {
    if (session.carry?.implementWeight != null) return String(session.carry.implementWeight);
  }
  return "";
}

function blankLog(sessions: Session[], exercise: Prescription): ExerciseLog {
  const values = prefillSetValues(sessions, exercise.id, exercise.sets);
  return {
    note: "",
    sets: values.map((value) => ({ weight: value.weight, reps: value.reps, done: false })),
  };
}

export function createDraft(workoutId: WorkoutId, now: number, sessions: Session[]): Draft {
  const workout = getWorkout(workoutId);
  const exercises: Draft["exercises"] = {};
  for (const exercise of exercisesUsed(workout)) {
    exercises[exercise.id] = blankLog(sessions, exercise);
  }
  const carry: CarryState | null =
    workout.carryRounds == null
      ? null
      : {
          implementWeight: lastCarryWeight(sessions),
          selectedTarget: DEFAULT_CARRY_TARGET,
          rounds: Array.from({ length: workout.carryRounds }, () => ({
            targetSeconds: DEFAULT_CARRY_TARGET,
            actualSeconds: null,
          })),
          timer: { phase: "idle", roundIndex: 0, phaseEndsAt: null },
        };
  const warmup: Record<string, boolean> = {};
  for (const item of WARMUP) warmup[item.id] = false;
  return {
    id: uid(),
    workoutId,
    startedAt: now,
    accumulatedPauseMs: 0,
    pausedAt: null,
    warmup,
    fridayPress: "bench",
    exercises,
    carry,
    rest: idleRest(),
  };
}

export function elapsedSeconds(draft: Draft, now: number): number {
  const livePause = draft.pausedAt != null ? Math.max(0, now - draft.pausedAt) : 0;
  return Math.max(0, Math.floor((now - draft.startedAt - draft.accumulatedPauseMs - livePause) / 1000));
}

export function countDoneSets(draft: Draft): number {
  const plan = activePlan(getWorkout(draft.workoutId), draft.fridayPress);
  return plan.reduce((sum, item) => {
    const sets = draft.exercises[item.exercise.id]?.sets ?? [];
    return sum + sets.filter((set) => set.done).length;
  }, 0);
}

export function countPlannedSets(draft: Draft): number {
  return activePlan(getWorkout(draft.workoutId), draft.fridayPress).reduce(
    (sum, item) => sum + item.exercise.sets,
    0,
  );
}

export function withCarryTarget(carry: CarryState, target: CarryTarget): CarryState {
  return {
    ...carry,
    selectedTarget: target,
    rounds: carry.rounds.map((round, index) => {
      if (round.actualSeconds != null) return round;
      if (carry.timer.phase === "work" && index === carry.timer.roundIndex) return round;
      if (round.targetSeconds === target) return round;
      return { ...round, targetSeconds: target };
    }),
  };
}

export function carryElapsedSeconds(carry: CarryState, now: number): number {
  const round = carry.rounds[carry.timer.roundIndex];
  if (!round || carry.timer.phaseEndsAt == null) return 0;
  const remaining = Math.max(0, (carry.timer.phaseEndsAt - now) / 1000);
  return Math.max(0, Math.round(round.targetSeconds - remaining));
}

export function advanceCarry(carry: CarryState, now: number): CarryState {
  const timer = carry.timer;
  if (timer.phase !== "ready" && timer.phase !== "work" && timer.phase !== "rest") return carry;
  if (timer.phaseEndsAt == null || now < timer.phaseEndsAt) return carry;

  if (timer.phase === "ready") {
    const round = carry.rounds[timer.roundIndex];
    const seconds = round?.targetSeconds ?? carry.selectedTarget;
    return {
      ...carry,
      timer: { phase: "work", roundIndex: timer.roundIndex, phaseEndsAt: now + seconds * 1000 },
    };
  }

  if (timer.phase === "work") {
    const rounds = carry.rounds.map((round, index) =>
      index === timer.roundIndex ? { ...round, actualSeconds: round.targetSeconds } : round,
    );
    const last = timer.roundIndex >= rounds.length - 1;
    return {
      ...carry,
      rounds,
      timer: last
        ? { phase: "done", roundIndex: timer.roundIndex, phaseEndsAt: null }
        : { phase: "rest", roundIndex: timer.roundIndex, phaseEndsAt: now + CARRY_REST_SEC * 1000 },
    };
  }

  const nextIndex = Math.min(timer.roundIndex + 1, carry.rounds.length - 1);
  return {
    ...carry,
    timer: { phase: "ready", roundIndex: nextIndex, phaseEndsAt: now + READY_SEC * 1000 },
  };
}

export function beginCarry(carry: CarryState, now: number): CarryState {
  const index = carry.rounds.findIndex((round) => round.actualSeconds == null);
  if (index < 0) {
    return { ...carry, timer: { phase: "done", roundIndex: Math.max(0, carry.rounds.length - 1), phaseEndsAt: null } };
  }
  return { ...carry, timer: { phase: "ready", roundIndex: index, phaseEndsAt: now + READY_SEC * 1000 } };
}

export function stopCarryEarly(carry: CarryState, now: number): CarryState {
  if (carry.timer.phase !== "work") return carry;
  const index = carry.timer.roundIndex;
  const elapsed = carryElapsedSeconds(carry, now);
  const rounds = carry.rounds.map((round, i) => (i === index ? { ...round, actualSeconds: elapsed } : round));
  const last = index >= rounds.length - 1;
  return {
    ...carry,
    rounds,
    timer: last
      ? { phase: "done", roundIndex: index, phaseEndsAt: null }
      : { phase: "rest", roundIndex: index, phaseEndsAt: now + CARRY_REST_SEC * 1000 },
  };
}

export function advanceDraftTimers(draft: Draft, now: number): Draft {
  const rest = advanceRest(draft.rest, now);
  const carry = draft.carry ? advanceCarry(draft.carry, now) : null;
  if (rest === draft.rest && carry === draft.carry) return draft;
  return { ...draft, rest, carry };
}

export function cuesFromTransition(prev: Persisted, next: Persisted): CueKind[] {
  const cues: CueKind[] = [];
  const prevRest = prev.draft?.rest;
  const nextRest = next.draft?.rest;
  if (prevRest?.status === "running" && nextRest?.status === "done") cues.push("rest-done");
  const prevPhase = prev.draft?.carry?.timer.phase;
  const nextPhase = next.draft?.carry?.timer.phase;
  if (prevPhase && nextPhase && prevPhase !== nextPhase) {
    if (prevPhase === "ready" && nextPhase === "work") cues.push("carry-go");
    if (prevPhase === "work" && (nextPhase === "rest" || nextPhase === "done")) cues.push("carry-stop");
    if (prevPhase === "rest" && nextPhase === "ready") cues.push("carry-rest-done");
  }
  return cues;
}

export function cueLabel(kind: CueKind): string {
  switch (kind) {
    case "rest-done":
      return "Rest done";
    case "carry-go":
      return "Carry";
    case "carry-stop":
      return "Carry round done";
    case "carry-rest-done":
      return "Get ready";
  }
}

export function draftToSession(draft: Draft, now: number): Session {
  const workout = getWorkout(draft.workoutId);
  const activeIds = new Set(activePlan(workout, draft.fridayPress).map((item) => item.exercise.id));
  const extra = (Object.keys(draft.exercises) as ExerciseId[]).filter((id) => {
    if (activeIds.has(id)) return false;
    return (draft.exercises[id]?.sets ?? []).some((set) => set.done);
  });
  const ids = [...activeIds, ...extra];
  return {
    id: draft.id,
    workoutId: draft.workoutId,
    startedAt: draft.startedAt,
    finishedAt: now,
    durationSec: elapsedSeconds(draft, now),
    fridayPress: draft.workoutId === "friday" ? draft.fridayPress : null,
    exercises: ids.map((id) => {
      const log = draft.exercises[id];
      return {
        exerciseId: id,
        name: EXERCISES[id].name,
        note: log?.note ?? "",
        sets: (log?.sets ?? []).map((set) => ({
          weight: parseNum(set.weight),
          reps: parseNum(set.reps),
          done: set.done,
        })),
      };
    }),
    carry: draft.carry
      ? {
          implementWeight: parseNum(draft.carry.implementWeight),
          rounds: draft.carry.rounds.map((round) => ({
            targetSeconds: round.targetSeconds,
            actualSeconds: round.actualSeconds,
          })),
        }
      : null,
  };
}

/** Soonest lift day that is today or still ahead this week. Sat/Sun point at Monday. */
export function calendarSlotIndex(now: Date): number {
  const dow = now.getDay();
  if (dow === 0 || dow === 6 || dow === 1) return 0;
  if (dow === 2 || dow === 3) return 1;
  return 2;
}

export function completedThisWeek(sessions: Session[], now: Date): Set<WorkoutId> {
  return new Set(
    sessions.filter((session) => inSameWeek(new Date(session.finishedAt), now)).map((session) => session.workoutId),
  );
}

export function suggestedWorkoutId(now: Date, sessions: Session[]): WorkoutId {
  const done = completedThisWeek(sessions, now);
  const start = calendarSlotIndex(now);
  for (let i = 0; i < 3; i += 1) {
    const id = WORKOUT_ORDER[(start + i) % 3];
    const nextWeek = start + i >= 3;
    if (!nextWeek) {
      if (!done.has(id)) return id;
      continue;
    }
    return id;
  }
  return WORKOUT_ORDER[start];
}

export function missedThisWeek(now: Date, sessions: Session[]): WorkoutId[] {
  const done = completedThisWeek(sessions, now);
  const start = calendarSlotIndex(now);
  const missed: WorkoutId[] = [];
  for (let i = 0; i < start; i += 1) {
    if (!done.has(WORKOUT_ORDER[i])) missed.push(WORKOUT_ORDER[i]);
  }
  return missed;
}

export type DayMark = {
  date: string;
  label: string;
  dayNum: number;
  isToday: boolean;
  lifts: WorkoutId[];
  fightcamp: boolean;
  run: boolean;
  walk: boolean;
};

const WEEK_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function weekStrip(now: Date, sessions: Session[], cardio: CardioEntry[]): DayMark[] {
  const start = startOfWeek(now);
  const todayKey = localDateKey(now);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = localDateKey(date);
    const logs = cardio.filter((entry) => entry.date === key);
    return {
      date: key,
      label: WEEK_LABELS[index],
      dayNum: date.getDate(),
      isToday: key === todayKey,
      lifts: sessions
        .filter((session) => localDateKey(new Date(session.finishedAt)) === key)
        .map((session) => session.workoutId),
      fightcamp: logs.some((entry) => entry.kind === "fightcamp"),
      run: logs.some((entry) => entry.kind === "run"),
      walk: logs.some((entry) => entry.kind === "walk"),
    };
  });
}

export type ProgressionPoint = {
  sessionId: string;
  finishedAt: number;
  weight: number | null;
  reps: number[];
  ready: boolean;
};

export function progressionFor(sessions: Session[], exerciseId: ExerciseId): ProgressionPoint[] {
  const points: ProgressionPoint[] = [];
  const ordered = [...sessions].sort((a, b) => b.finishedAt - a.finishedAt);
  for (const session of ordered) {
    const exercise = session.exercises.find((item) => item.exerciseId === exerciseId);
    if (!exercise) continue;
    const done = exercise.sets.filter((set) => set.done);
    if (!done.length) continue;
    const weights = done.map((set) => set.weight).filter((weight): weight is number => weight != null);
    const prescription = findPrescription(session.workoutId, exerciseId);
    points.push({
      sessionId: session.id,
      finishedAt: session.finishedAt,
      weight: weights.length ? Math.max(...weights) : null,
      reps: done.map((set) => set.reps).filter((reps): reps is number => reps != null),
      ready: prescription ? readyToBump(prescription, exercise.sets) : false,
    });
  }
  return points;
}

export function movementLine(workoutId: WorkoutId, press: PressChoice): string {
  const workout = getWorkout(workoutId);
  const names = activePlan(workout, press).map((item) => EXERCISES[item.exercise.id].short);
  if (workout.carryRounds) names.push("Farmer carries");
  return names.join(" · ");
}
