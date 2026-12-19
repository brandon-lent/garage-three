import { countdownSeconds, formatClock, sanitizeDecimal } from "../format";
import { CARRY_REST_SEC, READY_SEC } from "../logic";
import { unlockAudio } from "../audio";
import { useStore } from "../store";
import { useNow } from "../useNow";
import type { CarryTarget } from "../types";

export function CarryPanel({ onStart }: { onStart?: () => void }) {
  const { state, dispatch } = useStore();
  const carry = state.draft?.carry;
  const phase = carry?.timer.phase ?? "idle";
  const live = phase === "ready" || phase === "work" || phase === "rest";
  const now = useNow(live);
  if (!carry) return null;

  const remaining =
    live && carry.timer.phaseEndsAt != null ? countdownSeconds(carry.timer.phaseEndsAt, now) : phase === "idle" ? READY_SEC : 0;
  const total = phase === "ready" ? READY_SEC : phase === "rest" ? CARRY_REST_SEC : phase === "work" ? carry.rounds[carry.timer.roundIndex]?.targetSeconds ?? carry.selectedTarget : 1;
  const progress = live ? Math.max(0, Math.min(1, remaining / total)) : 0;
  const roundNo = carry.timer.roundIndex + 1;
  const phaseText =
    phase === "ready"
      ? `Get ready · round ${roundNo} of ${carry.rounds.length}`
      : phase === "work"
        ? `Carry · round ${roundNo} of ${carry.rounds.length}`
        : phase === "rest"
          ? `Rest · next round ${Math.min(roundNo + 1, carry.rounds.length)} of ${carry.rounds.length}`
          : phase === "done"
            ? "Carries done"
            : "Farmer carries";

  const setTarget = (seconds: CarryTarget) => dispatch({ type: "set-carry-target", seconds });

  return (
    <section className={phase === "idle" ? "panel" : "panel carry-live"} data-testid="carry-panel" aria-label="Farmer carries">
      <div className="carry-top">
        <p className={`phase ${phase}`} data-testid="carry-phase">
          {phaseText}
        </p>
        <p className="quiet">{carry.rounds.length} rounds</p>
      </div>
      {phase === "idle" && <p className="hint">Heavy, for example 40 lb kettlebells or dumbbells. 5s get ready, then the carry, then 60s rest.</p>}
      {live && (
        <>
          <div className="carry-clock" data-testid="carry-clock">
            {formatClock(remaining)}
          </div>
          <div className="track" aria-hidden="true">
            <span style={{ width: `${progress * 100}%` }} />
          </div>
        </>
      )}
      <div className="choice-row" role="group" aria-label="Carry length">
        {([30, 40] as CarryTarget[]).map((seconds) => (
          <button
            key={seconds}
            type="button"
            className="choice"
            aria-pressed={carry.selectedTarget === seconds}
            disabled={phase === "work"}
            data-testid={`carry-target-${seconds}`}
            onClick={() => setTarget(seconds)}
          >
            {seconds}s
          </button>
        ))}
      </div>
      {phase === "idle" && (
        <label className="field">
          Implement weight (lb)
          <input
            data-testid="carry-weight"
            inputMode="decimal"
            value={carry.implementWeight}
            placeholder="40"
            onChange={(event) => dispatch({ type: "set-carry-weight", weight: sanitizeDecimal(event.target.value) })}
          />
        </label>
      )}
      {phase === "idle" && (
        <button
          type="button"
          className="primary"
          data-testid="carry-start"
          onClick={() => {
            unlockAudio();
            dispatch({ type: "start-carry", now: Date.now() });
            onStart?.();
          }}
        >
          Start carries
        </button>
      )}
      {phase === "work" && (
        <button
          type="button"
          className="primary"
          data-testid="carry-stop"
          onClick={() => {
            unlockAudio();
            dispatch({ type: "stop-carry", now: Date.now() });
          }}
        >
          Stop early
        </button>
      )}
      <ol className="rounds">
        {carry.rounds.map((round, index) => (
          <li key={index} data-testid={`carry-round-${index}`}>
            <span>Round {index + 1}</span>
            <strong>
              {round.actualSeconds == null
                ? `${round.targetSeconds}s target`
                : `${round.targetSeconds}s target · ${round.actualSeconds}s held`}
            </strong>
          </li>
        ))}
      </ol>
      {(phase === "idle" || phase === "done") && carry.rounds.some((round) => round.actualSeconds != null) && (
        <button type="button" className="text-btn" data-testid="carry-reset" onClick={() => dispatch({ type: "reset-carry" })}>
          Reset carries
        </button>
      )}
    </section>
  );
}
