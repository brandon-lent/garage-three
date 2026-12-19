import { emptyState } from "./logic";
import { getWorkout } from "./program";
import type { Draft, Persisted, WorkoutId } from "./types";

export const STORAGE_KEY = "garage-three";

const WORKOUTS: WorkoutId[] = ["monday", "wednesday", "friday"];

function isDraft(value: unknown): value is Draft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Draft;
  if (!WORKOUTS.includes(draft.workoutId)) return false;
  if (!draft.id || !draft.exercises || !draft.rest) return false;
  try {
    getWorkout(draft.workoutId);
  } catch {
    return false;
  }
  return true;
}

export function parseBackup(text: string): { ok: true; data: Persisted } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  if (!json || typeof json !== "object") return { ok: false, error: "That file isn't a Garage Three backup." };
  const raw = json as Partial<Persisted>;
  if (raw.version !== 1 || !Array.isArray(raw.sessions) || !Array.isArray(raw.cardio)) {
    return { ok: false, error: "That file isn't a Garage Three backup." };
  }
  let draft: Draft | null = null;
  if (raw.draft != null) {
    if (!isDraft(raw.draft)) return { ok: false, error: "That backup's in-progress workout couldn't be read." };
    draft = raw.draft;
  }
  const autoRest = raw.prefs && typeof raw.prefs === "object" ? raw.prefs.autoRest !== false : true;
  return {
    ok: true,
    data: {
      version: 1,
      sessions: raw.sessions,
      cardio: raw.cardio,
      draft,
      prefs: { autoRest },
    },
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
    return parsed.ok ? parsed.data : emptyState();
  } catch {
    return emptyState();
  }
}

export function saveState(state: Persisted): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode or a full quota. The session still works until reload.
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
