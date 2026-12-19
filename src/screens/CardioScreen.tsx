import { formatShort } from "../format";
import { useStore } from "../store";
import { CardioForm } from "../components/CardioForm";
import { ConfirmDelete } from "../components/ConfirmDelete";
import type { CardioEntry } from "../types";

function summary(entry: CardioEntry): string {
  const bits: string[] = [formatShort(new Date(`${entry.date}T12:00:00`))];
  if (entry.distanceMi != null) bits.push(`${entry.distanceMi} mi`);
  if (entry.minutes != null) bits.push(`${entry.minutes} min`);
  if (entry.steps != null) bits.push(`${entry.steps.toLocaleString("en-US")} steps`);
  if (entry.feel) bits.push(entry.feel);
  if (entry.note) bits.push(entry.note);
  return bits.join(" · ");
}

const LABELS = { fightcamp: "FightCamp", run: "Easy run", walk: "Walk" };

export function CardioScreen() {
  const { state, dispatch } = useStore();
  const entries = [...state.cardio].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  return (
    <>
      <section className="hero">
        <p className="eyebrow">Cardio & walks</p>
        <h1>Quick log</h1>
        <p className="lede">FightCamp, easy runs, and walks. They show up on the week strip.</p>
      </section>
      <div className="section-head">
        <h2>Log a session</h2>
      </div>
      <CardioForm />
      <div className="section-head">
        <h2>Recent</h2>
      </div>
      {state.cardio.length === 0 ? (
        <p className="empty">Nothing logged yet.</p>
      ) : (
        <div className="log-list">
          {entries.map((entry) => (
            <article key={entry.id} className="log-item" data-testid={`cardio-${entry.id}`}>
              <div>
                <strong>{LABELS[entry.kind]}</strong>
                <span>{summary(entry)}</span>
              </div>
              <ConfirmDelete
                what={`${LABELS[entry.kind]} on ${formatShort(new Date(`${entry.date}T12:00:00`))}`}
                testId={`delete-cardio-${entry.id}`}
                onConfirm={() => dispatch({ type: "delete-cardio", id: entry.id })}
              />
            </article>
          ))}
        </div>
      )}
    </>
  );
}
