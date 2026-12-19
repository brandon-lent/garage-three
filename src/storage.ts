import { createDraft, emptyState, idleRest } from "./logic";
import { EXERCISES, WARMUP } from "./program";
import type {
  CardioEntry,
  CardioKind,
  CarryPhase,
  CarryState,
  Draft,
  ExerciseId,
  ExerciseLog,
  Persisted,
  RestState,
  Session,
  SessionExercise,
  SetRecord,
  WorkoutId,
} from "./types";

export const STORAGE_KEY = "garage-three";

const WORKOUTS: WorkoutId[] = ["monday", "wednesday", "friday"];
const CARDIO_KINDS: CardioKind[] = ["fightcamp", "run", "walk"];
const CARRY_PHASES: CarryPhase[] = ["idle", "ready", "work", "rest", "done"];

type Obj = Record<string, unknown>;

const isObj = (value: unknown): value is Obj => !!value && typeof value === "object" && !Array.isArray(value);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const str = (value: unknown, max = 200): string => (typeof value === "string" ? value.slice(0, max) : "");
const isExerciseId = (value: unknown): value is ExerciseId => typeof value === "string" && value in EXERCISES;
const isWorkoutId = (value: unknown): value is WorkoutId => WORKOUTS.includes(value as WorkoutId);
const numText = (value: unknown): string =>
  typeof value === "string" ? value.slice(0, 10) : typeof value === "number" && Number.isFinite(value) ? String(value) : "";

function normalizeSession(value: unknown): Session | null {
  if (!isObj(value) || !isWorkoutId(value.workoutId)) return null;
  const finishedAt = num(value.finishedAt);
  if (finishedAt == null) return null;
  const exercises: SessionExercise[] = [];
  if (Array.isArray(value.exercises)) {
    for (const raw of value.exercises) {
      if (!isObj(raw) || !isExerciseId(raw.exerciseId)) continue;
      const sets: SetRecord[] = Array.isArray(raw.sets)
        ? raw.sets.filter(isObj).map((set) => ({ weight: num(set.weight), reps: num(set.reps), done: set.done === true }))
        : [];
      exercises.push({
        exerciseId: raw.exerciseId,
        name: str(raw.name) || EXERCISES[raw.exerciseId].name,
        note: str(raw.note),
        sets,
      });
    }
  }
  let carry: Session["carry"] = null;
  if (isObj(value.carry)) {
    carry = {
      implementWeight: num(value.carry.implementWeight),
      rounds: Array.isArray(value.carry.rounds)
        ? value.carry.rounds.filter(isObj).map((round) => ({
            targetSeconds: num(round.targetSeconds) ?? 40,
            actualSeconds: num(round.actualSeconds),
          }))
        : [],
    };
  }
  const startedAt = num(value.startedAt) ?? finishedAt;
  return {
    id: str(value.id, 80) || `s-${finishedAt}`,
    workoutId: value.workoutId,
    startedAt,
    finishedAt,
    durationSec: Math.max(0, num(value.durationSec) ?? Math.round((finishedAt - startedAt) / 1000)),
    fridayPress: value.fridayPress === "bench" || value.fridayPress === "close-grip" ? value.fridayPress : null,
    exercises,
    carry,
  };
}

function normalizeCardio(value: unknown): CardioEntry | null {
  if (!isObj(value) || !CARDIO_KINDS.includes(value.kind as CardioKind)) return null;
  if (typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return null;
  const createdAt = num(value.createdAt) ?? 0;
  return {
    id: str(value.id, 80) || `c-${value.date}-${createdAt}`,
    kind: value.kind as CardioKind,
    date: value.date,
    minutes: num(value.minutes),
    distanceMi: num(value.distanceMi),
    steps: num(value.steps),
    note: str(value.note),
    feel: str(value.feel),
    createdAt,
  };
}

function normalizeRest(value: unknown): RestState {
  if (!isObj(value)) return idleRest();
  const durationSec = num(value.durationSec) ?? idleRest().durationSec;
  if (value.status === "running" && num(value.endsAt) != null) {
    return { status: "running", durationSec, endsAt: num(value.endsAt), pausedRemaining: null };
  }
  if (value.status === "paused" && num(value.pausedRemaining) != null) {
    return { status: "paused", durationSec, endsAt: null, pausedRemaining: num(value.pausedRemaining) };
  }
  if (value.status === "done") return { status: "done", durationSec, endsAt: null, pausedRemaining: 0 };
  return { ...idleRest(), durationSec };
}

function normalizeLog(value: unknown, fallback: ExerciseLog): ExerciseLog {
  if (!isObj(value) || !Array.isArray(value.sets)) return fallback;
  const sets = fallback.sets.map((blank, index) => {
    const raw = (value.sets as unknown[])[index];
    if (!isObj(raw)) return blank;
    return { weight: numText(raw.weight), reps: numText(raw.reps), done: raw.done === true };
  });
  return { note: str(value.note), sets };
}

function normalizeCarry(value: unknown, fallback: CarryState | null): CarryState | null {
  if (!fallback) return null;
  if (!isObj(value) || !Array.isArray(value.rounds)) return fallback;
  const target = (n: unknown) => (n === 30 || n === 40 ? n : fallback.selectedTarget);
  const rounds = fallback.rounds.map((blank, index) => {
    const raw = (value.rounds as unknown[])[index];
    if (!isObj(raw)) return blank;
    return { targetSeconds: target(raw.targetSeconds), actualSeconds: num(raw.actualSeconds) };
  });
  const timer = isObj(value.timer) ? value.timer : {};
  const phase = CARRY_PHASES.includes(timer.phase as CarryPhase) ? (timer.phase as CarryPhase) : "idle";
  const phaseEndsAt = num(timer.phaseEndsAt);
  const live = phase === "ready" || phase === "work" || phase === "rest";
  const roundIndex = Math.min(Math.max(0, Math.floor(num(timer.roundIndex) ?? 0)), rounds.length - 1);
  return {
    implementWeight: numText(value.implementWeight),
    selectedTarget: target(value.selectedTarget),
    rounds,
    timer: live && phaseEndsAt == null ? { phase: "idle", roundIndex: 0, phaseEndsAt: null } : { phase, roundIndex, phaseEndsAt: live ? phaseEndsAt : null },
  };
}

/**
 * Rebuilds a draft against today's program so a hand-edited or older backup
 * can never leave the workout screen with a missing exercise or set.
 */
export function normalizeDraft(value: unknown): Draft | null {
  if (!isObj(value) || !isWorkoutId(value.workoutId)) return null;
  const startedAt = num(value.startedAt);
  if (startedAt == null || !isObj(value.exercises)) return null;
  const base = createDraft(value.workoutId, startedAt, []);
  const exercises: Draft["exercises"] = {};
  for (const id of Object.keys(base.exercises) as ExerciseId[]) {
    exercises[id] = normalizeLog((value.exercises as Obj)[id], base.exercises[id] as ExerciseLog);
  }
  const warmup: Record<string, boolean> = {};
  const rawWarmup = isObj(value.warmup) ? value.warmup : {};
  for (const item of WARMUP) warmup[item.id] = rawWarmup[item.id] === true;
  const pausedAt = num(value.pausedAt);
  return {
    id: str(value.id, 80) || base.id,
    workoutId: value.workoutId,
    startedAt,
    lastActivityAt: num(value.lastActivityAt) ?? startedAt,
    accumulatedPauseMs: Math.max(0, num(value.accumulatedPauseMs) ?? 0),
    pausedAt,
    warmup,
    fridayPress: value.fridayPress === "close-grip" ? "close-grip" : "bench",
    exercises,
    carry: normalizeCarry(value.carry, base.carry),
    rest: normalizeRest(value.rest),
  };
}

export function parseBackup(text: string): { ok: true; data: Persisted } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  if (!isObj(json)) return { ok: false, error: "That file isn't a Garage Three backup." };
  if (json.version !== 1 || !Array.isArray(json.sessions) || !Array.isArray(json.cardio)) {
    return { ok: false, error: "That file isn't a Garage Three backup." };
  }
  let draft: Draft | null = null;
  if (json.draft != null) {
    draft = normalizeDraft(json.draft);
    if (!draft) return { ok: false, error: "That backup's in-progress workout couldn't be read." };
  }
  const seenSessions = new Set<string>();
  const sessions = json.sessions
    .map(normalizeSession)
    .filter((session): session is Session => {
      if (!session || seenSessions.has(session.id)) return false;
      seenSessions.add(session.id);
      return true;
    })
    .sort((a, b) => b.finishedAt - a.finishedAt);
  const seenCardio = new Set<string>();
  const cardio = json.cardio
    .map(normalizeCardio)
    .filter((entry): entry is CardioEntry => {
      if (!entry || seenCardio.has(entry.id)) return false;
      seenCardio.add(entry.id);
      return true;
    });
  const autoRest = isObj(json.prefs) ? json.prefs.autoRest !== false : true;
  return {
    ok: true,
    data: { version: 1, sessions, cardio, draft, prefs: { autoRest } },
  };
}

export function serializeState(state: Persisted, exportedAt = new Date().toISOString()): string {
  return JSON.stringify({ ...state, exportedAt }, null, 2);
}

export function loadState(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = parseBackup(raw);
    if (parsed.ok) return parsed.data;
    // Never silently throw away unreadable data: park it so a later fix can recover it.
    try {
      localStorage.setItem(`${STORAGE_KEY}-unreadable-${Date.now()}`, raw);
    } catch {
      // Nothing more we can do.
    }
    return emptyState();
  } catch {
    return emptyState();
  }
}

/** Returns false when the browser refused the write (private mode, full quota). */
export function saveState(state: Persisted): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Ask the browser not to evict our data under storage pressure. Best effort. */
export function requestPersistentStorage(): void {
  try {
    const storage = typeof navigator !== "undefined" ? navigator.storage : undefined;
    if (storage && typeof storage.persist === "function") void storage.persist().catch(() => {});
  } catch {
    // Not supported.
  }
}

export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * On iPhone, a Home Screen app can't reliably "download" a blob. The share sheet
 * ("Save to Files", AirDrop, Mail) works everywhere, so prefer it when available.
 */
export async function exportText(filename: string, text: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  if (nav && typeof nav.share === "function" && typeof nav.canShare === "function" && typeof File === "function") {
    try {
      const file = new File([text], filename, { type: "application/json" });
      if (nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: "Garage Three backup" });
        return "shared";
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // Fall through to a plain download.
    }
  }
  downloadText(filename, text);
  return "downloaded";
}
