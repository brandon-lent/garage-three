import { formatWeekTitle } from "../format";
import { weekStrip, type DayMark } from "../logic";
import { getWorkout } from "../program";
import { useStore } from "../store";

function dayLabel(day: DayMark): string {
  const done = [
    ...day.lifts.map((id) => `${getWorkout(id).day} lift`),
    day.fightcamp ? "FightCamp" : "",
    day.run ? "run" : "",
    day.walk ? "walk" : "",
  ].filter(Boolean);
  return `${day.label} ${day.dayNum}${day.isToday ? ", today" : ""}: ${done.length ? done.join(", ") : "nothing logged"}`;
}

export function WeeklyStrip({ now = new Date() }: { now?: Date }) {
  const { state } = useStore();
  const days = weekStrip(now, state.sessions, state.cardio);
  return (
    <section aria-label="This week">
      <div className="week-head">
        <h2>This week</h2>
        <p className="quiet">{formatWeekTitle(now)}</p>
      </div>
      <div className="week" role="list">
        {days.map((day) => (
          <div
            key={day.date}
            role="listitem"
            className={day.isToday ? "day today" : "day"}
            data-testid={`day-${day.date}`}
            data-today={day.isToday ? "true" : "false"}
            aria-label={dayLabel(day)}
          >
            <span className="dow" aria-hidden="true">{day.label}</span>
            <span className="num" aria-hidden="true">{day.dayNum}</span>
            <span className="marks" aria-hidden="true">
              {day.lifts.length > 0 && (
                <span className="mark-pip lift" data-testid={`mark-${day.date}-lift`} >
                  L
                </span>
              )}
              {day.fightcamp && (
                <span className="mark-pip fight" data-testid={`mark-${day.date}-fightcamp`} >
                  F
                </span>
              )}
              {day.run && (
                <span className="mark-pip run" data-testid={`mark-${day.date}-run`} >
                  R
                </span>
              )}
              {day.walk && (
                <span className="mark-pip walk" data-testid={`mark-${day.date}-walk`} >
                  W
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
      <p className="legend" aria-hidden="true">
        <span><i className="mark-pip lift">L</i>Lift</span>
        <span><i className="mark-pip fight">F</i>FightCamp</span>
        <span><i className="mark-pip run">R</i>Run</span>
        <span><i className="mark-pip walk">W</i>Walk</span>
      </p>
    </section>
  );
}
