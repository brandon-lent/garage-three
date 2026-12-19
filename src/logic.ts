import { formatWeight, parseNum, uid } from "./format";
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

function hasLoggedDoneSet(exercise: SessionExercise | undefined): exercise is SessionExercise {
  return !!exercise?.sets.some((set) => set.done && (set.weight != null || set.reps != null));
}

/**
 * Most recent session where this lift had at least one completed set with numbers.
 * When a workout is given, that day's history wins: Monday's heavy 4×8 lunges and
 * Friday's lighter 3×10 lunges should not prefill each other.
 */
export function lastPerformance(
  sessions: Session[],
  exerciseId: ExerciseId,
  workoutId?: WorkoutId,
): (SessionExercise & { workoutId: WorkoutId; finishedAt: number }) | null {
  const ordered = [...sessions].sort((a, b) => b.finishedAt - a.finishedAt);
  const pick = (sameDay: boolean) => {
    for (const session of ordered) {
      if (sameDay && session.workoutId !== workoutId) continue;
      const exercise = session.exercises.find((item) => item.exerciseId === exerciseId);
      if (hasLoggedDoneSet(exercise)) {
        return { ...exercise, workoutId: session.workoutId, finishedAt: session.finishedAt };
      }
    }
    return null;
  };
  return (workoutId ? pick(true) : null) ?? pick(false);
}

/** "8/leg" → "8", "10–12" → "10", "max" → "". */
export function targetReps(prescription: Prescription): string {
  const match = /^\d+/.exec(prescription.repsLabel);
  return match ? match[0] : "";
}

export function prefillSetValues(
  sessions: Session[],
  exerciseId: ExerciseId,
  count: number,
  context?: { workoutId: WorkoutId; prescription: Prescription },
): { weight: string; reps: string }[] {
  const last = lastPerformance(sessions, exerciseId, context?.workoutId);
  const logged = (last?.sets ?? []).filter((set) => set.done && (set.weight != null || set.reps != null));
  // Reps carry over only from the same day's prescription; otherwise start at today's target.
  const sameDay = !context || last?.workoutId === context.workoutId;
  const defaultReps = context ? targetReps(context.prescription) : "";
  const fallback = logged.length ? logged[logged.length - 1] : null;
  return Array.from({ length: count }, (_, index) => {
    const src = logged[index] ?? fallback;
    return {
      weight: src?.weight != null ? String(src.weight) : "",
      reps: sameDay && src?.reps != null ? String(src.reps) : defaultReps,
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

function blankLog(sessions: Session[], exercise: Prescription, workoutId: WorkoutId): ExerciseLog {
  const values = prefillSetValues(sessions, exercise.id, exercise.sets, { workoutId, prescription: exercise });
  return {
    note: "",
    sets: values.map((value) => ({ weight: value.weight, reps: value.reps, done: false })),
  };
}

export function createDraft(workoutId: WorkoutId, now: number, sessions: Session[]): Draft {
  const workout = getWorkout(workoutId);
  const exercises: Draft["exercises"] = {};
  for (const exercise of exercisesUsed(workout)) {
    exercises[exercise.id] = blankLog(sessions, exercise, workoutId);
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
    lastActivityAt: now,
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

/**
 * One phase transition. The next phase is anchored to the previous phase's
 * scheduled end (not to "now"), so a late tick never stretches a phase.
 */
function stepCarry(carry: CarryState, now: number): CarryState {
  const timer = carry.timer;
  if (timer.phase !== "ready" && timer.phase !== "work" && timer.phase !== "rest") return carry;
  if (timer.phaseEndsAt == null || now < timer.phaseEndsAt) return carry;
  const endedAt = timer.phaseEndsAt;

  if (timer.phase === "ready") {
    const round = carry.rounds[timer.roundIndex];
    const seconds = round?.targetSeconds ?? carry.selectedTarget;
    return {
      ...carry,
      timer: { phase: "work", roundIndex: timer.roundIndex, phaseEndsAt: endedAt + seconds * 1000 },
    };
  }

  if (timer.phase === "work") {
    const rounds = carry.rounds.map((round, index) =>
      index === timer.roundIndex ? { ...round, actualSeconds: round.targetSeconds } : round,
    );
    const nextOpen = rounds.findIndex((round) => round.actualSeconds == null);
    return {
      ...carry,
      rounds,
      timer:
        nextOpen < 0
          ? { phase: "done", roundIndex: timer.roundIndex, phaseEndsAt: null }
          : { phase: "rest", roundIndex: timer.roundIndex, phaseEndsAt: endedAt + CARRY_REST_SEC * 1000 },
    };
  }

  const nextOpen = carry.rounds.findIndex((round) => round.actualSeconds == null);
  if (nextOpen < 0) {
    return { ...carry, timer: { phase: "done", roundIndex: timer.roundIndex, phaseEndsAt: null } };
  }
  return {
    ...carry,
    timer: { phase: "ready", roundIndex: nextOpen, phaseEndsAt: endedAt + READY_SEC * 1000 },
  };
}

/**
 * Brings the carry timer up to wall-clock time. If Safari was backgrounded or
 * the phone was locked across several phases, this walks every missed phase.
 */
export function advanceCarry(carry: CarryState, now: number): CarryState {
  let current = carry;
  for (let guard = 0; guard < carry.rounds.length * 3 + 3; guard += 1) {
    const next = stepCarry(current, now);
    if (next === current) break;
    current = next;
  }
  return current;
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
  const last = !rounds.some((round) => round.actualSeconds == null);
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
  if (!prev.draft || !next.draft || prev.draft.id !== next.draft.id) return cues;
  const prevRest = prev.draft.rest;
  const nextRest = next.draft.rest;
  if (prevRest.status === "running" && nextRest.status === "done") cues.push("rest-done");
  const before = prev.draft.carry?.timer;
  const after = next.draft.carry?.timer;
  if (!before || !after || before.phase === "idle") return cues;
  if (before.phase === after.phase && before.roundIndex === after.roundIndex) return cues;
  // Several phases may pass in one tick after the phone wakes up. Cue the phase you are in now.
  if (after.phase === "work") cues.push("carry-go");
  else if (after.phase === "rest" || (after.phase === "done" && before.phase !== "done")) cues.push("carry-stop");
  else if (after.phase === "ready") cues.push("carry-rest-done");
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

/** A draft nobody has touched for this long was almost certainly left open by mistake. */
export const STALE_DRAFT_MS = 3 * 60 * 60 * 1000;

export function draftLastActivity(draft: Draft): number {
  return Math.max(draft.startedAt, draft.lastActivityAt ?? draft.startedAt);
}

export function isStaleDraft(draft: Draft, now: number): boolean {
  return now - draftLastActivity(draft) > STALE_DRAFT_MS;
}

/**
 * When saving a workout that was left open (e.g. finished the next morning),
 * stamp it at the last thing you did so it lands on the right day.
 */
export function finishTime(draft: Draft, now: number): number {
  return isStaleDraft(draft, now) ? draftLastActivity(draft) : now;
}

export function draftToSession(draft: Draft, requestedNow: number): Session {
  const now = finishTime(draft, requestedNow);
  const carryState =
    draft.carry && draft.carry.timer.phase === "work" ? stopCarryEarly(draft.carry, now) : draft.carry;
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
    carry: carryState
      ? {
          implementWeight: parseNum(carryState.implementWeight),
          rounds: carryState.rounds.map((round) => ({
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

export function hasLoggedWork(draft: Draft): boolean {
  return countDoneSets(draft) > 0 || !!draft.carry?.rounds.some((round) => round.actualSeconds != null);
}

export function carryIsLive(carry: CarryState | null | undefined): boolean {
  const phase = carry?.timer.phase;
  return phase === "ready" || phase === "work" || phase === "rest";
}

/** "40×8, 8, 8, 8" style recap of the last time a lift was done, preferring the same day. */
export function lastTimeLine(sessions: Session[], exerciseId: ExerciseId, workoutId: WorkoutId): string | null {
  const last = lastPerformance(sessions, exerciseId, workoutId);
  if (!last) return null;
  const done = last.sets.filter((set) => set.done);
  if (!done.length) return null;
  const meta = EXERCISES[exerciseId];
  const weights = [...new Set(done.map((set) => set.weight).filter((w): w is number => w != null))];
  const reps = done.map((set) => (set.reps == null ? "—" : String(set.reps))).join(", ");
  const unit = meta.perLeg ? "/leg" : "";
  if (!meta.tracksWeight || weights.length === 0) return `${reps}${unit}`;
  if (weights.length === 1) return `${formatWeight(weights[0])} lb × ${reps}${unit}`;
  return done
    .map((set) => `${set.weight == null ? "BW" : formatWeight(set.weight)}×${set.reps ?? "—"}`)
    .join(", ") + unit;
}
