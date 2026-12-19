import { useRef, useState } from "react";
import { formatClock, formatShort, formatWeight, localDateKey } from "../format";
import { progressionFor } from "../logic";
import { EXERCISES, getWorkout } from "../program";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { exportText, parseBackup, serializeState } from "../storage";
import { useStore } from "../store";
import type { ExerciseId, Persisted, Session } from "../types";

const LIFT_ORDER: ExerciseId[] = ["reverse-lunge", "pullup", "bench", "curl", "deadlift", "close-grip"];

function readBackup(file: Blob): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("unreadable"));
    reader.readAsText(file);
  });
}

function setLine(session: Session, exerciseId: ExerciseId): string {
  const exercise = session.exercises.find((item) => item.exerciseId === exerciseId);
  if (!exercise) return "";
  const meta = EXERCISES[exerciseId];
  const done = exercise.sets.filter((set) => set.done);
  if (!done.length) return "";
  const chunks = done.map((set) => {
    const reps = set.reps == null ? "—" : String(set.reps);
    if (!meta.tracksWeight || set.weight == null) return `×${reps}`;
    return `${formatWeight(set.weight)}×${reps}`;
  });
  return chunks.join(", ") + (meta.perLeg ? "/leg" : "");
}

export function HistoryScreen() {
  const { state, dispatch } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Persisted | null>(null);
  const [pendingName, setPendingName] = useState("");
  const [notice, setNotice] = useState("");
  const sessions = [...state.sessions].sort((a, b) => b.finishedAt - a.finishedAt);

  const exportBackup = async () => {
    setError("");
    setNotice("");
    const result = await exportText(`garage-three-backup-${localDateKey(new Date())}.json`, serializeState(state));
    if (result === "shared") setNotice("Backup shared. Save it to Files or send it somewhere safe.");
    else if (result === "downloaded") setNotice("Backup downloaded.");
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    let text = "";
    try {
      text = await readBackup(file);
    } catch {
      setPending(null);
      setError("That file couldn't be read.");
      return;
    }
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      setPending(null);
      setError(parsed.error);
      return;
    }
    setError("");
    setNotice("");
    setPending(parsed.data);
    setPendingName(file.name);
  };

  const maxWeight = (id: ExerciseId) => {
    const points = progressionFor(state.sessions, id);
    const weights = points.map((point) => point.weight).filter((weight): weight is number => weight != null);
    return weights.length ? Math.max(...weights) : 0;
  };

  return (
    <>
      <section className="hero">
        <p className="eyebrow">History</p>
        <h1>Log & backup</h1>
        <p className="lede">
          Workouts stay on this phone. Export a JSON backup now and then, and before switching phones. On iPhone, Safari and
          the Home Screen app keep separate data — export from one and import into the other to move it.
        </p>
        <div className="backup-actions">
          <button type="button" className="primary" data-testid="export-backup" onClick={() => void exportBackup()}>
            Export JSON Backup
          </button>
          <button type="button" className="ghost" data-testid="import-backup" onClick={() => fileRef.current?.click()}>
            Import JSON Backup
          </button>
          <input
            ref={fileRef}
            className="file-input"
            data-testid="import-file"
            type="file"
            accept="application/json,.json,text/plain"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void onFile(file);
            }}
          />
        </div>
        {notice && (
          <p className="saved" role="status" data-testid="backup-notice" style={{ marginTop: 10 }}>
            {notice}
          </p>
        )}
        {error && (
          <p className="alert" role="alert" data-testid="import-error" style={{ marginTop: 10 }}>
            {error}
          </p>
        )}
        {pending && (
          <div className="confirm" role="alertdialog" aria-label="Restore backup">
            <p>
              Restore {pending.sessions.length} workouts and {pending.cardio.length} cardio logs from {pendingName}? This replaces what's on this phone, including an in-progress workout.
            </p>
            <div className="confirm-actions">
              <button
                type="button"
                className="primary"
                data-testid="confirm-import"
                onClick={() => {
                  dispatch({ type: "import", data: pending });
                  setPending(null);
                  setNotice(`Restored ${pending.sessions.length} workouts and ${pending.cardio.length} cardio logs.`);
                }}
              >
                Restore backup
              </button>
              <button type="button" className="ghost" data-testid="cancel-import" onClick={() => setPending(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="section-head">
        <h2>Workouts</h2>
      </div>
      {sessions.length === 0 ? (
        <p className="empty">No workouts saved yet.</p>
      ) : (
        sessions.map((session) => {
          const workout = getWorkout(session.workoutId);
          return (
            <article key={session.id} className="session" data-testid={`session-${session.id}`}>
              <div className="session-top">
                <h3>{workout.day}</h3>
                <p className="when">{formatShort(new Date(session.finishedAt))}</p>
              </div>
              <p className="when">
                {workout.name} · {formatClock(session.durationSec)}
              </p>
              <ul>
                {session.exercises.map((exercise) => {
                  const line = setLine(session, exercise.exerciseId);
                  if (!line) return null;
                  const showBump = progressionFor([session], exercise.exerciseId)[0]?.ready;
                  return (
                    <li key={exercise.exerciseId}>
                      <strong>{exercise.name}</strong> {line}
                      {exercise.note ? <em> · {exercise.note}</em> : null}
                      {showBump ? <em> · Ready to bump weight</em> : null}
                    </li>
                  );
                })}
                {session.carry && session.carry.rounds.some((round) => round.actualSeconds != null) && (
                  <li>
                    <strong>Farmer carries</strong>{" "}
                    {session.carry.implementWeight != null ? `${formatWeight(session.carry.implementWeight)} lb · ` : ""}
                    {session.carry.rounds.map((round) => (round.actualSeconds == null ? "—" : `${round.actualSeconds}s`)).join(", ")}
                  </li>
                )}
              </ul>
              <div className="session-actions">
                <ConfirmDelete
                  what={`${workout.day} workout from ${formatShort(new Date(session.finishedAt))}`}
                  testId={`delete-session-${session.id}`}
                  onConfirm={() => dispatch({ type: "delete-session", id: session.id })}
                />
              </div>
            </article>
          );
        })
      )}

      <div className="section-head">
        <h2>Weight progression</h2>
      </div>
      {LIFT_ORDER.every((id) => progressionFor(state.sessions, id).length === 0) ? (
        <p className="empty">Finish a workout and the loads show up here.</p>
      ) : (
        LIFT_ORDER.map((id) => {
          const points = progressionFor(state.sessions, id);
          if (!points.length) return null;
          const peak = maxWeight(id);
          const meta = EXERCISES[id];
          return (
            <article key={id} className="lift-card" data-testid={`progress-${id}`}>
              <h3>{meta.name}</h3>
              <div className="stack" style={{ marginTop: 8 }}>
                {points.slice(0, 8).map((point) => (
                  <div key={point.sessionId} className="bar-row">
                    <span>{formatShort(new Date(point.finishedAt))}</span>
                    <span className="bar" aria-hidden="true">
                      <span style={{ width: peak > 0 && point.weight != null ? `${(point.weight / peak) * 100}%` : "0%" }} />
                    </span>
                    <span>
                      {meta.tracksWeight ? (point.weight == null ? "BW" : `${formatWeight(point.weight)} lb`) : point.reps.join(", ")}
                      {point.ready ? " · bump" : ""}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          );
        })
      )}
    </>
  );
}
