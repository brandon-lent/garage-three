import { useState } from "react";
import { CarryPanel } from "../components/CarryPanel";
import { ExerciseCard } from "../components/ExerciseCard";
import { formatClock } from "../format";
import { SESSION_TARGET_SEC, carryIsOpen, countDoneSets, countPlannedSets, elapsedSeconds, nextSet } from "../logic";
import { EXERCISES, WARMUP, WORKOUT_ORDER, activePlan, choiceOptions, getWorkout } from "../program";
import { useStore } from "../store";
import { useNow } from "../useNow";

export function WorkoutScreen({ onExit }: { onExit: () => void }) {
  const { state, dispatch } = useStore();
  const draft = state.draft;
  const now = useNow(!!draft && draft.pausedAt == null);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  if (!draft) {
    return (
      <section className="hero">
        <p className="eyebrow">No workout going</p>
        <h1>Pick a day</h1>
        <p className="lede">Start Monday, Wednesday, or Friday whenever you get to the garage.</p>
        <div className="day-starts">
          {WORKOUT_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              className="day-start"
              onClick={() => dispatch({ type: "start", workoutId: id, now: Date.now() })}
            >
              {getWorkout(id).day}
            </button>
          ))}
        </div>
      </section>
    );
  }

  const workout = getWorkout(draft.workoutId);
  const plan = activePlan(workout, draft.fridayPress);
  const options = choiceOptions(workout);
  const upcoming = nextSet(draft);
  const seconds = elapsedSeconds(draft, now);
  const overtime = seconds > SESSION_TARGET_SEC;
  const fraction = Math.min(1, seconds / SESSION_TARGET_SEC);
  const carryLive = draft.carry != null && draft.carry.timer.phase !== "idle";
  const groups: { pairId: string; items: typeof plan }[] = [];
  for (const item of plan) {
    const last = groups[groups.length - 1];
    if (!last || last.pairId !== item.pairId) groups.push({ pairId: item.pairId, items: [item] });
    else last.items.push(item);
  }

  return (
    <>
      <section className="workout-head">
        <div className="head-actions">
          <p className="eyebrow">{workout.day}</p>
          <button type="button" className="text-btn" data-testid="discard-workout" onClick={() => setConfirmDiscard(true)}>
            Discard
          </button>
        </div>
        <h1 data-testid="workout-name">{workout.name}</h1>
        <div className="session-line">
          <p className={overtime ? "session-time over" : "session-time"} data-testid="elapsed">
            {formatClock(seconds)} / {formatClock(SESSION_TARGET_SEC)}
          </p>
          <button
            type="button"
            className="text-btn"
            data-testid="elapsed-toggle"
            onClick={() =>
              dispatch(draft.pausedAt == null ? { type: "pause-elapsed", now: Date.now() } : { type: "resume-elapsed", now: Date.now() })
            }
          >
            {draft.pausedAt == null ? "Pause" : "Resume"}
          </button>
        </div>
        <div className={overtime ? "track over" : "track"} aria-hidden="true">
          <span style={{ width: `${fraction * 100}%` }} />
        </div>
        <p className="quiet" style={{ marginTop: 8 }}>
          {countDoneSets(draft)}/{countPlannedSets(draft)} sets
          {draft.pausedAt != null ? " · session paused" : ""}
        </p>
        <p className="up-next" data-testid="up-next">
          {upcoming
            ? `Up next · ${EXERCISES[upcoming.exerciseId].short} · set ${upcoming.setIndex + 1}`
            : draft.carry && carryIsOpen(draft)
              ? "Up next · Farmer carries"
              : "All sets logged"}
        </p>
      </section>

      {confirmDiscard && (
        <div className="confirm">
          <p>Discard this workout? Logged sets stay off history.</p>
          <div className="confirm-actions">
            <button
              type="button"
              className="danger"
              data-testid="confirm-discard"
              onClick={() => {
                dispatch({ type: "discard" });
                onExit();
              }}
            >
              Discard
            </button>
            <button type="button" className="ghost" onClick={() => setConfirmDiscard(false)}>
              Keep going
            </button>
          </div>
        </div>
      )}

      {carryLive && draft.carry && (
        <CarryPanel
          onStart={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        />
      )}

      <details className="warmup" open>
        <summary>Warm-up · optional 5 min</summary>
        <ul>
          {WARMUP.map((item) => {
            const on = !!draft.warmup[item.id];
            return (
              <li key={item.id}>
                <button type="button" className="check-line" aria-pressed={on} onClick={() => dispatch({ type: "toggle-warmup", id: item.id })}>
                  <span className="box" aria-hidden="true">
                    {on ? "✓" : ""}
                  </span>
                  {item.label}
                </button>
              </li>
            );
          })}
        </ul>
      </details>

      {groups.map((group) => (
        <section className="pair" key={group.pairId}>
          <div className="pair-head">
            <h2>Pair {group.pairId}</h2>
            {group.items.length > 1 && <p>Alternate {group.items.map((item) => item.slot).join(" ↔ ")}</p>}
          </div>
          {group.items.map((item) => {
            const log = draft.exercises[item.exercise.id];
            if (!log) return null;
            const isChoice = !!options?.some((option) => option.id === item.exercise.id);
            return (
              <ExerciseCard
                key={item.slot}
                slot={item.slot}
                exercise={item.exercise}
                log={log}
                nextIndex={upcoming?.exerciseId === item.exercise.id ? upcoming.setIndex : null}
                choice={isChoice && options ? { press: draft.fridayPress, options } : null}
              />
            );
          })}
        </section>
      ))}

      {draft.carry && !carryLive && (
        <div style={{ marginTop: 18 }}>
          <div className="pair-head">
            <h2>Finisher</h2>
          </div>
          <CarryPanel onStart={() => window.scrollTo({ top: 0, behavior: "smooth" })} />
        </div>
      )}

      {confirmFinish ? (
        <div className="confirm">
          <p>Save this workout to history?</p>
          <div className="confirm-actions">
            <button
              type="button"
              className="primary"
              data-testid="save-workout"
              onClick={() => {
                dispatch({ type: "finish", now: Date.now() });
                onExit();
              }}
            >
              Save
            </button>
            <button type="button" className="ghost" data-testid="cancel-finish" onClick={() => setConfirmFinish(false)}>
              Keep going
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="primary" style={{ marginTop: 18 }} data-testid="finish-workout" onClick={() => setConfirmFinish(true)}>
          Finish workout
        </button>
      )}
    </>
  );
}
