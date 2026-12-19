import type { FocusEvent } from "react";
import { sanitizeDecimal, sanitizeInt } from "../format";
import { readyToBump, targetReps } from "../logic";
import { EXERCISES, schemeLabel, type Prescription } from "../program";
import { useStore } from "../store";
import type { ExerciseLog, PressChoice } from "../types";

/** Tapping a prefilled number selects it, so typing replaces "45" instead of making "4550". */
function selectAll(event: FocusEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  // iOS Safari ignores select() during focus unless it runs after the tap settles.
  window.setTimeout(() => {
    try {
      if (document.activeElement === input) input.setSelectionRange(0, input.value.length);
    } catch {
      // Some input types don't support selection ranges.
    }
  }, 0);
}

export function setRowId(exerciseId: string, index: number): string {
  return `set-${exerciseId}-${index}`;
}

export function ExerciseCard({
  slot,
  exercise,
  log,
  nextIndex,
  lastTime,
  choice,
}: {
  slot: string;
  exercise: Prescription;
  log: ExerciseLog;
  nextIndex: number | null;
  lastTime: { line: string; ready: boolean; otherDay: string | null } | null;
  choice: { press: PressChoice; options: Prescription[] } | null;
}) {
  const { dispatch } = useStore();
  const meta = EXERCISES[exercise.id];
  const bump = readyToBump(exercise, log.sets);
  const sets = log.sets.slice(0, exercise.sets);
  const doneCount = sets.filter((set) => set.done).length;
  const complete = doneCount === sets.length;
  const status = complete ? "complete" : nextIndex != null ? "current" : "";
  const repsHint = targetReps(exercise) || "max";
  return (
    <article className={`ex ${status}`} data-testid={`exercise-${exercise.id}`} aria-labelledby={`ex-title-${exercise.id}`}>
      <div className="ex-top">
        <p className="slot">{slot}</p>
        <p className={complete ? "ex-count done" : "ex-count"} aria-label={`${doneCount} of ${sets.length} sets done`}>
          {complete ? "✓ Done" : `${doneCount}/${sets.length}`}
        </p>
      </div>
      <h3 id={`ex-title-${exercise.id}`}>{meta.name}</h3>
      <p className="scheme">{schemeLabel(exercise)}</p>
      {lastTime && (
        <p className="last-time" data-testid={`last-${exercise.id}`}>
          Last{lastTime.otherDay ? ` (${lastTime.otherDay})` : ""}: {lastTime.line}
          {lastTime.ready && <strong> · go heavier today</strong>}
        </p>
      )}
      {choice && (
        <div className="choice-row" role="group" aria-label="Bench variation">
          {choice.options.map((option) => (
            <button
              key={option.id}
              type="button"
              className="choice"
              aria-pressed={choice.press === option.id}
              data-testid={`press-${option.id}`}
              onClick={() => dispatch({ type: "set-press", press: option.id as PressChoice })}
            >
              {option.id === "close-grip" ? "Close-Grip Bench" : "Bench Press"}
            </button>
          ))}
        </div>
      )}
      {bump && (
        <p className="bump" data-testid={`bump-${exercise.id}`}>
          Ready to bump weight
        </p>
      )}
      <div className={meta.tracksWeight ? "set-head" : "set-head no-weight"} aria-hidden="true">
        <span>#</span>
        {meta.tracksWeight && <span>Weight</span>}
        <span>{meta.perLeg ? "Reps / leg" : "Reps"}</span>
        <span>Done</span>
      </div>
      {sets.map((set, index) => {
        const isNext = nextIndex === index;
        const rowClass = ["set-row", meta.tracksWeight ? "" : "no-weight", isNext ? "next" : "", set.done ? "done" : ""]
          .filter(Boolean)
          .join(" ");
        return (
          <div key={index} id={setRowId(exercise.id, index)} className={rowClass} data-next={isNext ? "true" : "false"}>
            <span className="set-num" aria-hidden="true">
              {index + 1}
            </span>
            {meta.tracksWeight && (
              <label className="num">
                <input
                  aria-label={`${meta.name} set ${index + 1} weight in pounds`}
                  data-testid={`weight-${exercise.id}-${index}`}
                  inputMode="decimal"
                  enterKeyHint="done"
                  autoComplete="off"
                  placeholder="—"
                  value={set.weight}
                  onFocus={selectAll}
                  onChange={(event) =>
                    dispatch({
                      type: "edit-set",
                      exerciseId: exercise.id,
                      setIndex: index,
                      field: "weight",
                      value: sanitizeDecimal(event.target.value),
                    })
                  }
                />
                <em aria-hidden="true">lb</em>
              </label>
            )}
            <label className="num">
              <input
                aria-label={`${meta.name} set ${index + 1} reps${meta.perLeg ? " per leg" : ""}`}
                data-testid={`reps-${exercise.id}-${index}`}
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                autoComplete="off"
                placeholder={repsHint}
                value={set.reps}
                onFocus={selectAll}
                onChange={(event) =>
                  dispatch({
                    type: "edit-set",
                    exerciseId: exercise.id,
                    setIndex: index,
                    field: "reps",
                    value: sanitizeInt(event.target.value),
                  })
                }
              />
            </label>
            <button
              type="button"
              className={set.done ? "check on" : "check"}
              aria-pressed={set.done}
              aria-label={`${meta.name} set ${index + 1} done`}
              data-testid={`set-done-${exercise.id}-${index}`}
              onClick={() => dispatch({ type: "toggle-set", exerciseId: exercise.id, setIndex: index, now: Date.now() })}
            >
              ✓
            </button>
          </div>
        );
      })}
      <label className="field note">
        <span className="sr-only">Note</span>
        <input
          aria-label={`${meta.name} note`}
          data-testid={`note-${exercise.id}`}
          placeholder={meta.noteHint === "Note" ? "Note (optional)" : `Note · ${meta.noteHint.toLowerCase()}`}
          enterKeyHint="done"
          value={log.note}
          maxLength={200}
          onChange={(event) => dispatch({ type: "edit-note", exerciseId: exercise.id, note: event.target.value })}
        />
      </label>
    </article>
  );
}
