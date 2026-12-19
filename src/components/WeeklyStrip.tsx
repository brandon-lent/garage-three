import { formatWeekTitle } from "../format";
import { weekStrip } from "../logic";
import { useStore } from "../store";

export function WeeklyStrip({ now = new Date() }: { now?: Date }) {
  const { state } = useStore();
  const days = weekStrip(now, state.sessions, state.cardio);
  return (
    <section aria-label="This week">
      <div className="week-head">
        <h2>This week</h2>
        <p className="quiet">{formatWeekTitle(now)}</p>
      </div>
      <div className="week">
        {days.map((day) => (
          <div key={day.date} className={day.isToday ? "day today" : "day"} data-testid={`day-${day.date}`} data-today={day.isToday ? "true" : "false"}>
            <span className="dow">{day.label}</span>
            <span className="num">{day.dayNum}</span>
            <span className="marks">
              {day.lifts.length > 0 && (
                <span className="mark-pip lift" data-testid={`mark-${day.date}-lift`} aria-label="Lift completed">
                  L
                </span>
              )}
              {day.fightcamp && (
                <span className="mark-pip fight" data-testid={`mark-${day.date}-fightcamp`} aria-label="FightCamp">
                  F
                </span>
              )}
              {day.run && (
                <span className="mark-pip run" data-testid={`mark-${day.date}-run`} aria-label="Easy run">
                  R
                </span>
              )}
              {day.walk && (
                <span className="mark-pip walk" data-testid={`mark-${day.date}-walk`} aria-label="Walk">
                  W
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
      <p className="legend">
        <span><i className="mark-pip lift">L</i>Lift</span>
        <span><i className="mark-pip fight">F</i>FightCamp</span>
        <span><i className="mark-pip run">R</i>Run</span>
        <span><i className="mark-pip walk">W</i>Walk</span>
      </p>
    </section>
  );
}
