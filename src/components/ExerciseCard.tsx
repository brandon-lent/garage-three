import { sanitizeDecimal, sanitizeInt } from "../format";
import { readyToBump } from "../logic";
import { EXERCISES, schemeLabel, type Prescription } from "../program";
import { useStore } from "../store";
import type { ExerciseLog, PressChoice } from "../types";

export function ExerciseCard({
  slot,
  exercise,
  log,
  nextIndex,
  choice,
}: {
  slot: string;
  exercise: Prescription;
  log: ExerciseLog;
  nextIndex: number | null;
  choice: { press: PressChoice; options: Prescription[] } | null;
}) {
  const { dispatch } = useStore();
  const meta = EXERCISES[exercise.id];
  const bump = readyToBump(exercise, log.sets);
  return (
    <article className="ex" data-testid={`exercise-${exercise.id}`}>
      <div className="ex-top">
        <p className="slot">{slot}</p>
      </div>
      <h3>{meta.name}</h3>
      <p className="scheme">{schemeLabel(exercise)}</p>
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
      {log.sets.map((set, index) => (
        <div key={index} className={nextIndex === index ? "set-row next" : meta.tracksWeight ? "set-row" : "set-row no-weight"} data-next={nextIndex === index ? "true" : "false"}>
          <span className="set-num">{index + 1}</span>
          {meta.tracksWeight && (
            <label className="num">
              <input
                aria-label={`${meta.name} set ${index + 1} weight pounds`}
                data-testid={`weight-${exercise.id}-${index}`}
                inputMode="decimal"
                value={set.weight}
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
              <em>lb</em>
            </label>
          )}
          <label className={meta.perLeg ? "num wide" : "num"}>
            <input
              aria-label={`${meta.name} set ${index + 1} reps`}
              data-testid={`reps-${exercise.id}-${index}`}
              inputMode="numeric"
              value={set.reps}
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
            <em>{meta.perLeg ? "/leg" : "reps"}</em>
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
      ))}
      <label className="field note">
        Note
        <input
          aria-label={`${meta.name} note`}
          data-testid={`note-${exercise.id}`}
          placeholder={meta.noteHint}
          value={log.note}
          maxLength={200}
          onChange={(event) => dispatch({ type: "edit-note", exerciseId: exercise.id, note: event.target.value })}
        />
      </label>
    </article>
  );
}
