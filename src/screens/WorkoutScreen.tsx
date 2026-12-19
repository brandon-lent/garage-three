import { useEffect, useRef, useState } from "react";
import { unlockAudio } from "../audio";
import { CarryPanel } from "../components/CarryPanel";
import { ExerciseCard, setRowId } from "../components/ExerciseCard";
import { countdownSeconds, formatClock, formatShort } from "../format";
import {
  SESSION_TARGET_SEC,
  carryIsLive,
  carryIsOpen,
  countDoneSets,
  countPlannedSets,
  draftLastActivity,
  elapsedSeconds,
  hasLoggedWork,
  isStaleDraft,
  lastPerformance,
  lastTimeLine,
  nextSet,
  readyToBump,
} from "../logic";
import { EXERCISES, WARMUP, WORKOUT_ORDER, activePlan, choiceOptions, findPrescription, getWorkout } from "../program";
import { useStore } from "../store";
import { useNow } from "../useNow";
import type { Draft } from "../types";

function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ behavior: "smooth", block: "center" });
}

function timeOfDay(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Fixed bottom bar in the thumb zone: always shows the one thing to do next. */
function NextUpDock({ draft, onFinish }: { draft: Draft; onFinish: () => void }) {
  const { dispatch } = useStore();
  const carry = draft.carry;
  const live = carryIsLive(carry);
  const now = useNow(live);
  const upcoming = nextSet(draft);

  if (live && carry) {
    const phase = carry.timer.phase;
    const left = carry.timer.phaseEndsAt != null ? countdownSeconds(carry.timer.phaseEndsAt, now) : 0;
    const label = phase === "ready" ? "Get ready" : phase === "work" ? "Carry" : "Rest";
    return (
      <div className={`dock carry-${phase}`} data-testid="next-dock" role="region" aria-label="Up next">
        <button type="button" className="dock-info" onClick={() => scrollToId("carry-panel")}>
          <span className="dock-kicker">
            Farmer carries · round {carry.timer.roundIndex + 1}/{carry.rounds.length}
          </span>
          <span className="dock-title">
            {label} <span className="dock-clock">{formatClock(left)}</span>
          </span>
        </button>
        {phase === "work" && (
          <button
            type="button"
            className="dock-action"
            data-testid="dock-carry-stop"
            onClick={() => {
              unlockAudio();
              dispatch({ type: "stop-carry", now: Date.now() });
            }}
          >
            Stop
          </button>
        )}
      </div>
    );
  }

  if (upcoming) {
    const meta = EXERCISES[upcoming.exerciseId];
    const set = draft.exercises[upcoming.exerciseId]?.sets[upcoming.setIndex];
    const plan = activePlan(getWorkout(draft.workoutId), draft.fridayPress);
    const item = plan.find((entry) => entry.exercise.id === upcoming.exerciseId);
    const total = item?.exercise.sets ?? 0;
    const load = [
      meta.tracksWeight && set?.weight ? `${set.weight} lb` : null,
      set?.reps ? (meta.perLeg ? `${set.reps}/leg` : `${set.reps} reps`) : item ? (meta.perLeg ? item.exercise.repsLabel : `${item.exercise.repsLabel} reps`) : null,
    ]
      .filter(Boolean)
      .join(" × ");
    return (
      <div className="dock" data-testid="next-dock" role="region" aria-label="Up next">
        <button
          type="button"
          className="dock-info"
          data-testid="dock-jump"
          onClick={() => scrollToId(setRowId(upcoming.exerciseId, upcoming.setIndex))}
        >
          <span className="dock-kicker">
            Up next · {item?.slot} · set {upcoming.setIndex + 1}/{total}
          </span>
          <span className="dock-title">{meta.short}</span>
          {load && <span className="dock-load">{load}</span>}
        </button>
        <button
          type="button"
          className="dock-action"
          data-testid="dock-done"
          aria-label={`Log ${meta.name} set ${upcoming.setIndex + 1} done`}
          onClick={() => {
            unlockAudio();
            dispatch({ type: "toggle-set", exerciseId: upcoming.exerciseId, setIndex: upcoming.setIndex, now: Date.now() });
          }}
        >
          ✓ Done
        </button>
      </div>
    );
  }

  if (carry && carryIsOpen(draft)) {
    return (
      <div className="dock" data-testid="next-dock" role="region" aria-label="Up next">
        <button type="button" className="dock-info" onClick={() => scrollToId("carry-panel")}>
          <span className="dock-kicker">Finisher</span>
          <span className="dock-title">Farmer carries</span>
          <span className="dock-load">
            {carry.rounds.filter((round) => round.actualSeconds == null).length} rounds × {carry.selectedTarget}s
          </span>
        </button>
        <button
          type="button"
          className="dock-action"
          data-testid="dock-carry-start"
          onClick={() => {
            unlockAudio();
            dispatch({ type: "start-carry", now: Date.now() });
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          Start
        </button>
      </div>
    );
  }

  return (
    <div className="dock all-done" data-testid="next-dock" role="region" aria-label="Up next">
      <div className="dock-info static">
        <span className="dock-kicker">All sets logged</span>
        <span className="dock-title">Nice work</span>
      </div>
      <button type="button" className="dock-action" data-testid="dock-finish" onClick={onFinish}>
        Finish
      </button>
    </div>
  );
}

export function WorkoutScreen({ onExit }: { onExit: () => void }) {
  const { state, dispatch } = useStore();
  const draft = state.draft;
  const now = useNow(!!draft && draft.pausedAt == null);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [warmupOpen, setWarmupOpen] = useState(() => !draft || (countDoneSets(draft) === 0 && !Object.values(draft.warmup).every(Boolean)));
  const finishRef = useRef<HTMLDivElement>(null);
  const draftId = draft?.id;

  useEffect(() => {
    setConfirmFinish(false);
    setConfirmDiscard(false);
  }, [draftId]);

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
              data-testid={`pick-${id}`}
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
  const carryLive = carryIsLive(draft.carry);
  const done = countDoneSets(draft);
  const planned = countPlannedSets(draft);
  const logged = hasLoggedWork(draft);
  const stale = isStaleDraft(draft, Date.now());
  const groups: { pairId: string; items: typeof plan }[] = [];
  for (const item of plan) {
    const last = groups[groups.length - 1];
    if (!last || last.pairId !== item.pairId) groups.push({ pairId: item.pairId, items: [item] });
    else last.items.push(item);
  }
  const carryRoundsToSave = draft.carry
    ? draft.carry.rounds.filter((round) => round.actualSeconds != null).length + (draft.carry.timer.phase === "work" ? 1 : 0)
    : 0;
  const warmupDone = WARMUP.filter((item) => draft.warmup[item.id]).length;

  const openFinish = () => {
    setConfirmFinish(true);
    window.setTimeout(() => finishRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" }), 0);
  };

  return (
    <>
      <section className="workout-head">
        <div className="head-actions">
          <p className="eyebrow">{workout.day} · ~{workout.minutes} min</p>
          <button type="button" className="text-btn" data-testid="discard-workout" onClick={() => setConfirmDiscard(true)}>
            Discard
          </button>
        </div>
        <h1 data-testid="workout-name">{workout.name}</h1>
        <div className="session-line">
          <p className={overtime ? "session-time over" : "session-time"} data-testid="elapsed">
            {formatClock(seconds)} <span className="quiet-inline">/ {formatClock(SESSION_TARGET_SEC)}</span>
          </p>
          <button
            type="button"
            className="text-btn"
            data-testid="elapsed-toggle"
            aria-label={draft.pausedAt == null ? "Pause session clock" : "Resume session clock"}
            onClick={() =>
              dispatch(draft.pausedAt == null ? { type: "pause-elapsed", now: Date.now() } : { type: "resume-elapsed", now: Date.now() })
            }
          >
            {draft.pausedAt == null ? "Pause clock" : "Resume clock"}
          </button>
        </div>
        <div className={overtime ? "track over" : "track"} aria-hidden="true">
          <span style={{ width: `${fraction * 100}%` }} />
        </div>
        <p className="quiet" style={{ marginTop: 8 }}>
          {done}/{planned} sets
          {draft.carry ? ` · ${draft.carry.rounds.filter((round) => round.actualSeconds != null).length}/${draft.carry.rounds.length} carries` : ""}
          {draft.pausedAt != null ? " · clock paused" : ""}
        </p>
        <p className="up-next" data-testid="up-next">
          {carryLive
            ? "Now · Farmer carries"
            : upcoming
            ? `Up next · ${EXERCISES[upcoming.exerciseId].short} · set ${upcoming.setIndex + 1}`
            : draft.carry && carryIsOpen(draft)
              ? "Up next · Farmer carries"
              : "All sets logged"}
        </p>
        {stale && (
          <p className="missed" data-testid="stale-note" style={{ marginTop: 8 }}>
            Started {formatShort(new Date(draft.startedAt))}. Finishing saves it to {formatShort(new Date(draftLastActivity(draft)))} at{" "}
            {timeOfDay(draftLastActivity(draft))}.
          </p>
        )}
      </section>

      {confirmDiscard && (
        <div className="confirm" role="alertdialog" aria-label="Discard workout">
          <p>
            Discard this workout?{" "}
            {logged ? `The ${done} logged ${done === 1 ? "set" : "sets"} won't be saved.` : "Nothing has been logged yet."}
          </p>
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
            <button type="button" className="ghost" data-testid="cancel-discard" onClick={() => setConfirmDiscard(false)}>
              Keep going
            </button>
          </div>
        </div>
      )}

      {carryLive && <CarryPanel />}

      <details className="warmup" open={warmupOpen} onToggle={(event) => setWarmupOpen(event.currentTarget.open)}>
        <summary>
          <span>Warm-up · optional 5 min</span>
          <span className="quiet">
            {warmupDone}/{WARMUP.length}
          </span>
        </summary>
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
        <section className="pair" key={group.pairId} aria-label={`Pair ${group.pairId}`}>
          <div className="pair-head">
            <h2>Pair {group.pairId}</h2>
            {group.items.length > 1 && <p>Superset · alternate {group.items.map((item) => item.slot).join(" ↔ ")}</p>}
          </div>
          {group.items.map((item) => {
            const log = draft.exercises[item.exercise.id];
            if (!log) return null;
            const isChoice = !!options?.some((option) => option.id === item.exercise.id);
            const last = lastPerformance(state.sessions, item.exercise.id, draft.workoutId);
            const lastLine = lastTimeLine(state.sessions, item.exercise.id, draft.workoutId);
            const sameDay = last?.workoutId === draft.workoutId;
            const lastRx = last ? findPrescription(last.workoutId, item.exercise.id) : null;
            return (
              <ExerciseCard
                key={item.slot}
                slot={item.slot}
                exercise={item.exercise}
                log={log}
                nextIndex={upcoming?.exerciseId === item.exercise.id ? upcoming.setIndex : null}
                lastTime={
                  last && lastLine
                    ? {
                        line: lastLine,
                        ready: sameDay && !!lastRx && readyToBump(lastRx, last.sets),
                        otherDay: sameDay ? null : getWorkout(last.workoutId).day,
                      }
                    : null
                }
                choice={isChoice && options ? { press: draft.fridayPress, options } : null}
              />
            );
          })}
        </section>
      ))}

      {draft.carry && !carryLive && (
        <section className="pair" aria-label="Finisher">
          <div className="pair-head">
            <h2>Finisher</h2>
          </div>
          <CarryPanel onStart={() => window.scrollTo({ top: 0, behavior: "smooth" })} />
        </section>
      )}

      <div ref={finishRef} className="finish-zone">
        {confirmFinish ? (
          <div className="confirm" role="alertdialog" aria-label="Finish workout">
            {logged ? (
              <p>
                Save {done}/{planned} sets
                {carryRoundsToSave ? ` and ${carryRoundsToSave} carry ${carryRoundsToSave === 1 ? "round" : "rounds"}` : ""} to history?
                {done < planned ? " Unchecked sets are skipped." : ""}
              </p>
            ) : (
              <p data-testid="finish-empty">Nothing logged yet. Check off at least one set first, or discard the workout.</p>
            )}
            <div className="confirm-actions">
              <button
                type="button"
                className="primary"
                data-testid="save-workout"
                disabled={!logged}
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
          <button type="button" className="primary" data-testid="finish-workout" onClick={openFinish}>
            Finish workout
          </button>
        )}
      </div>

      <NextUpDock draft={draft} onFinish={openFinish} />
    </>
  );
}
