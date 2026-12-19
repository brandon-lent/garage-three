import { useState } from "react";
import { localDateKey, parseNum, sanitizeDecimal, sanitizeInt, uid } from "../format";
import { useStore } from "../store";
import type { CardioEntry, CardioKind } from "../types";

const KINDS: { id: CardioKind; label: string }[] = [
  { id: "fightcamp", label: "FightCamp" },
  { id: "run", label: "Easy run" },
  { id: "walk", label: "Walk" },
];

export function CardioForm() {
  const { dispatch } = useStore();
  const [kind, setKind] = useState<CardioKind>("fightcamp");
  const [date, setDate] = useState(() => localDateKey(new Date()));
  const [minutes, setMinutes] = useState("");
  const [distance, setDistance] = useState("");
  const [steps, setSteps] = useState("");
  const [note, setNote] = useState("");
  const [feel, setFeel] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const save = () => {
    const mins = parseNum(minutes);
    const miles = parseNum(distance);
    const stepCount = parseNum(steps);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError("Add a date.");
      setSaved("");
      return;
    }
    if (kind === "fightcamp" && (mins == null || mins <= 0)) {
      setError("Add minutes.");
      setSaved("");
      return;
    }
    if (kind === "run" && !(miles != null && miles > 0) && !(mins != null && mins > 0)) {
      setError("Add distance or minutes.");
      setSaved("");
      return;
    }
    if (kind === "walk" && !(mins != null && mins > 0) && !(stepCount != null && stepCount > 0)) {
      setError("Add minutes or steps.");
      setSaved("");
      return;
    }
    const entry: CardioEntry = {
        id: uid(),
        kind,
        date,
        minutes: mins != null && mins > 0 ? mins : null,
        distanceMi: kind === "run" && miles != null && miles > 0 ? miles : null,
        steps: kind === "walk" && stepCount != null && stepCount > 0 ? Math.round(stepCount) : null,
        note: kind === "fightcamp" ? note.trim() : "",
        feel: kind === "run" ? feel.trim() : "",
        createdAt: Date.now(),
    };
    dispatch({ type: "add-cardio", entry });
    setMinutes("");
    setDistance("");
    setSteps("");
    setNote("");
    setFeel("");
    setError("");
    const label = KINDS.find((item) => item.id === kind)?.label ?? "Session";
    setSaved(`Logged ${label}.`);
  };

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="kinds" role="group" aria-label="Cardio type">
        {KINDS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="kind"
            aria-pressed={kind === item.id}
            data-testid={`cardio-kind-${item.id}`}
            onClick={() => {
              setKind(item.id);
              setError("");
              setSaved("");
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <label className="field">
        Date
        <input data-testid="cardio-date" type="date" value={date} max={localDateKey(new Date())} onChange={(event) => setDate(event.target.value)} />
      </label>
      {kind === "run" && (
        <label className="field">
          Distance (mi)
          <input
            data-testid="cardio-distance"
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            value={distance}
            placeholder="2.5"
            onChange={(event) => setDistance(sanitizeDecimal(event.target.value))}
          />
        </label>
      )}
      {kind !== "walk" && (
        <label className="field">
          Minutes
          <input
            data-testid="cardio-minutes"
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            value={minutes}
            placeholder={kind === "fightcamp" ? "20" : "30"}
            onChange={(event) => setMinutes(sanitizeDecimal(event.target.value))}
          />
        </label>
      )}
      {kind === "walk" && (
        <div className="two">
          <label className="field">
            Minutes
            <input
              data-testid="cardio-minutes"
              inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
              value={minutes}
              placeholder="25"
              onChange={(event) => setMinutes(sanitizeDecimal(event.target.value))}
            />
          </label>
          <label className="field">
            Steps
            <input
              data-testid="cardio-steps"
              inputMode="numeric"
              pattern="[0-9]*"
              enterKeyHint="done"
              autoComplete="off"
              value={steps}
              placeholder="4000"
              onChange={(event) => setSteps(sanitizeInt(event.target.value))}
            />
          </label>
        </div>
      )}
      {kind === "fightcamp" && (
        <label className="field">
          Note
          <input
            data-testid="cardio-note"
            value={note}
            placeholder="Bag work, felt sharp"
            maxLength={200}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
      )}
      {kind === "run" && (
        <label className="field">
          Knee / leg feel
          <input
            data-testid="cardio-feel"
            value={feel}
            placeholder="Easy, knees quiet"
            maxLength={200}
            onChange={(event) => setFeel(event.target.value)}
          />
        </label>
      )}
      {error && (
        <p className="alert" role="alert" data-testid="cardio-error">
          {error}
        </p>
      )}
      {saved && (
        <p className="saved" role="status" data-testid="cardio-saved">
          {saved}
        </p>
      )}
      <button className="primary" type="submit" data-testid="cardio-save">
        Log {KINDS.find((item) => item.id === kind)?.label}
      </button>
    </form>
  );
}
