import { useState } from "react";
import { CardioForm } from "../components/CardioForm";
import { WeeklyStrip } from "../components/WeeklyStrip";
import { formatClock, formatShort } from "../format";
import {
  countDoneSets,
  elapsedSeconds,
  hasLoggedWork,
  isStaleDraft,
  missedThisWeek,
  movementLine,
  suggestedWorkoutId,
} from "../logic";
import { getWorkout, WORKOUT_ORDER } from "../program";
import { useStore } from "../store";
import { useNow } from "../useNow";
import type { WorkoutId } from "../types";

function Mark() {
  return (
    <svg className="mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#141311" />
      <g fill="#ffc107">
        <rect x="14" y="12" width="36" height="8" />
        <rect x="26" y="28" width="24" height="8" />
        <rect x="14" y="44" width="36" height="8" />
        <rect x="40" y="12" width="10" height="40" />
      </g>
    </svg>
  );
}

export function HomeScreen({ onOpenWorkout }: { onOpenWorkout: () => void }) {
  const { state, dispatch } = useStore();
  const now = useNow(state.draft != null && state.draft.pausedAt == null);
  const [replaceId, setReplaceId] = useState<WorkoutId | null>(null);
  const suggested = suggestedWorkoutId(new Date(), state.sessions);
  const activeId = state.draft?.workoutId ?? suggested;
  const workout = getWorkout(activeId);
  const missed = state.draft ? [] : missedThisWeek(new Date(), state.sessions);
  const elapsed = state.draft ? elapsedSeconds(state.draft, now) : 0;

  const open = (id: WorkoutId) => {
    if (state.draft?.workoutId === id) {
      onOpenWorkout();
      return;
    }
    // An untouched draft (opened by mistake) is replaced without nagging.
    if (state.draft && hasLoggedWork(state.draft)) {
      setReplaceId(id);
      return;
    }
    dispatch({ type: "start", workoutId: id, now: Date.now() });
    onOpenWorkout();
  };

  return (
    <>
      <section className="hero">
        <p className="eyebrow">
          <Mark />
          {state.draft ? "In progress" : "Up next"}
        </p>
        <h1>{workout.name}</h1>
        <p className="lede">
          {workout.day} · about {workout.minutes} min
          {state.draft ? ` · ${countDoneSets(state.draft)} sets logged · ${formatClock(elapsed)}` : ""}
        </p>
        <p className="lede movements">
          {movementLine(activeId, state.draft?.fridayPress ?? "bench")}
        </p>
        {state.draft && isStaleDraft(state.draft, Date.now()) && (
          <p className="missed" data-testid="stale-home">
            This workout was started {formatShort(new Date(state.draft.startedAt))}. Open it to save or discard it.
          </p>
        )}
        {missed.length > 0 && (
          <p className="missed" data-testid="missed-note">
            {missed.map((id) => getWorkout(id).day).join(" and ")} {missed.length === 1 ? "is" : "are"} still open this week.
          </p>
        )}
        <div className="meta-row">
          <span className="pill">Supersets</span>
          <span className="pill">~30 min</span>
          {workout.carryRounds ? <span className="pill">Farmer carries</span> : null}
        </div>
        <button type="button" className="go" data-testid="start-workout" onClick={() => open(activeId)}>
          {state.draft ? `Resume ${workout.day}` : `Start ${workout.day}`}
        </button>
        <p className="quiet day-starts-label">Or pick a day</p>
        <div className="day-starts" role="group" aria-label="Start a specific day">
          {WORKOUT_ORDER.map((id) => (
            <button key={id} type="button" className="day-start" data-testid={`start-${id}`} aria-current={activeId === id ? "true" : undefined} onClick={() => open(id)}>
              {getWorkout(id).day}
            </button>
          ))}
        </div>
        {replaceId && (
          <div className="confirm" role="alertdialog" aria-label="Replace workout">
            <p>
              Discard the in-progress {getWorkout(state.draft?.workoutId ?? "monday").day} workout and start {getWorkout(replaceId).day}?
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="primary"
                data-testid="confirm-replace"
                onClick={() => {
                  dispatch({ type: "start", workoutId: replaceId, now: Date.now() });
                  setReplaceId(null);
                  onOpenWorkout();
                }}
              >
                Start {getWorkout(replaceId).day}
              </button>
              <button type="button" className="ghost" data-testid="cancel-replace" onClick={() => setReplaceId(null)}>
                Keep going
              </button>
            </div>
          </div>
        )}
      </section>
      <WeeklyStrip />
      <div className="section-head">
        <h2>Quick log</h2>
      </div>
      <CardioForm />
    </>
  );
}
