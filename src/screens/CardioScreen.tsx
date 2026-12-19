import { formatShort } from "../format";
import { useStore } from "../store";
import { CardioForm } from "../components/CardioForm";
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
  return (
    <>
      <section className="hero">
        <p className="eyebrow">Cardio & walks</p>
        <h1>Quick log</h1>
        <p className="lede">FightCamp, easy runs, and walks. They show up on the week strip.</p>
      </section>
      <div style={{ height: 12 }} />
      <CardioForm />
      <div className="section-head">
        <h2>Recent</h2>
      </div>
      {state.cardio.length === 0 ? (
        <p className="empty">Nothing logged yet.</p>
      ) : (
        <div className="log-list">
          {state.cardio.map((entry) => (
            <article key={entry.id} className="log-item" data-testid={`cardio-${entry.id}`}>
              <div>
                <strong>{LABELS[entry.kind]}</strong>
                <span>{summary(entry)}</span>
              </div>
              <button type="button" className="text-btn danger" onClick={() => dispatch({ type: "delete-cardio", id: entry.id })}>
                Delete
              </button>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
