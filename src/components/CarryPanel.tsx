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
  const total =
    phase === "ready"
      ? READY_SEC
      : phase === "rest"
        ? CARRY_REST_SEC
        : phase === "work"
          ? (carry.rounds[carry.timer.roundIndex]?.targetSeconds ?? carry.selectedTarget)
          : 1;
  const progress = live ? Math.max(0, Math.min(1, remaining / total)) : 0;
  const roundNo = carry.timer.roundIndex + 1;
  const nextOpen = carry.rounds.findIndex((round) => round.actualSeconds == null);
  const phaseText =
    phase === "ready"
      ? `Get ready · round ${roundNo} of ${carry.rounds.length}`
      : phase === "work"
        ? `Carry · round ${roundNo} of ${carry.rounds.length}`
        : phase === "rest"
          ? `Rest · next round ${nextOpen < 0 ? roundNo : nextOpen + 1} of ${carry.rounds.length}`
          : phase === "done"
            ? "Carries done"
            : "Farmer carries";
  const anyHeld = carry.rounds.some((round) => round.actualSeconds != null);

  const setTarget = (seconds: CarryTarget) => dispatch({ type: "set-carry-target", seconds });

  return (
    <section className={`panel carry ${phase}`} data-testid="carry-panel" aria-label="Farmer carries" id="carry-panel">
      <div className="carry-top">
        <p className={`phase ${phase}`} data-testid="carry-phase">
          {phaseText}
        </p>
        <p className="quiet">
          {carry.rounds.length} rounds{carry.implementWeight ? ` · ${carry.implementWeight} lb` : ""}
        </p>
      </div>
      {phase === "idle" && (
        <p className="hint">
          Heavy — e.g. 40 lb kettlebells or dumbbells. 5s to get ready, then the carry, then 60s rest. It advances on its own.
        </p>
      )}
      {live && (
        <>
          <div className="carry-clock" data-testid="carry-clock" role="timer" aria-label={`${phaseText}, ${remaining} seconds`}>
            {formatClock(remaining)}
          </div>
          <div className="track" aria-hidden="true">
            <span style={{ width: `${progress * 100}%` }} />
          </div>
        </>
      )}
      {phase !== "done" && (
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
              {seconds}s hold
            </button>
          ))}
        </div>
      )}
      {(phase === "idle" || phase === "done") && (
        <label className="field">
          Weight per hand (lb)
          <input
            data-testid="carry-weight"
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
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
          {anyHeld ? "Resume carries" : "Start carries"}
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
          Set down · stop early
        </button>
      )}
      {(phase === "ready" || phase === "rest") && (
        <button type="button" className="ghost wide" data-testid="carry-pause" onClick={() => dispatch({ type: "pause-carry" })}>
          Pause carries
        </button>
      )}
      <ol className="rounds">
        {carry.rounds.map((round, index) => {
          const current = live && index === carry.timer.roundIndex && phase !== "rest";
          return (
            <li key={index} data-testid={`carry-round-${index}`} className={current ? "current" : round.actualSeconds != null ? "held" : ""}>
              <span>Round {index + 1}</span>
              <strong>
                {round.actualSeconds == null
                  ? `${round.targetSeconds}s target`
                  : `${round.targetSeconds}s target · ${round.actualSeconds}s held`}
              </strong>
            </li>
          );
        })}
      </ol>
      {(phase === "idle" || phase === "done") && anyHeld && (
        <button type="button" className="text-btn" data-testid="carry-reset" onClick={() => dispatch({ type: "reset-carry" })}>
          Reset carries
        </button>
      )}
    </section>
  );
}
