import { countdownSeconds, formatClock } from "../format";
import { restRemaining } from "../logic";
import { unlockAudio } from "../audio";
import { useStore } from "../store";
import { useNow } from "../useNow";

const PRESETS = [
  { label: "45", seconds: 45 },
  { label: "60", seconds: 60 },
  { label: "75", seconds: 75 },
  { label: "90", seconds: 90 },
  { label: "2:00", seconds: 120 },
];

export function RestTimerBar() {
  const { state, dispatch } = useStore();
  const rest = state.draft?.rest;
  const running = rest?.status === "running";
  const now = useNow(running);
  if (!state.draft || !rest) return null;

  const active = rest.status === "running" || rest.status === "paused";
  const remaining =
    rest.status === "running" && rest.endsAt != null
      ? countdownSeconds(rest.endsAt, now)
      : rest.status === "paused"
        ? Math.ceil(rest.pausedRemaining ?? 0)
        : 0;
  const raw = restRemaining(rest, now);
  const progress = !active || rest.durationSec <= 0 ? 0 : Math.max(0, Math.min(1, raw / rest.durationSec));
  const label = rest.status === "done" ? "GO" : rest.status === "idle" ? "–:–" : formatClock(remaining);
  const spoken =
    rest.status === "done"
      ? "Rest done"
      : rest.status === "idle"
        ? "No rest running"
        : `${rest.status === "paused" ? "Paused, " : ""}${remaining} seconds left`;

  const start = (seconds: number) => {
    unlockAudio();
    dispatch({ type: "start-rest", seconds, now: Date.now() });
  };

  return (
    <div
      className={`rest-bar ${rest.status}`}
      data-testid="rest-timer"
      style={{ ["--p" as string]: String(progress) }}
      role="group"
      aria-label="Rest timer"
    >
      <button
        type="button"
        className="auto-btn"
        aria-pressed={state.prefs.autoRest}
        data-testid="rest-auto"
        aria-label={`Auto-start rest after each set: ${state.prefs.autoRest ? "on" : "off"}`}
        onClick={() => dispatch({ type: "set-auto", on: !state.prefs.autoRest })}
      >
        <span className="auto-label">Auto</span>
        <span className="auto-state" aria-hidden="true">
          {state.prefs.autoRest ? "on" : "off"}
        </span>
      </button>
      <div className="rest-time" data-testid="rest-remaining" aria-label={spoken} role="timer">
        {label}
      </div>
      {active ? (
        <div className="rest-controls">
          <button type="button" className="preset" data-testid="rest-minus" aria-label="Subtract 15 seconds" onClick={() => dispatch({ type: "adjust-rest", delta: -15, now: Date.now() })}>
            −15
          </button>
          <button type="button" className="preset" data-testid="rest-plus" aria-label="Add 15 seconds" onClick={() => dispatch({ type: "adjust-rest", delta: 15, now: Date.now() })}>
            +15
          </button>
          {rest.status === "paused" ? (
            <button
              type="button"
              className="preset"
              data-testid="rest-resume"
              aria-label="Resume rest timer"
              onClick={() => {
                unlockAudio();
                dispatch({ type: "resume-rest", now: Date.now() });
              }}
            >
              ▶
            </button>
          ) : (
            <button type="button" className="preset" data-testid="rest-pause" aria-label="Pause rest timer" onClick={() => dispatch({ type: "pause-rest", now: Date.now() })}>
              ❚❚
            </button>
          )}
          <button type="button" className="preset skip" data-testid="rest-skip" aria-label="Skip rest" onClick={() => dispatch({ type: "skip-rest" })}>
            Skip
          </button>
        </div>
      ) : (
        <div className="rest-controls presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.seconds}
              type="button"
              className="preset"
              data-testid={`rest-preset-${preset.seconds}`}
              aria-label={`Start ${preset.seconds} second rest`}
              onClick={() => start(preset.seconds)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}
      <span className="rest-progress" aria-hidden="true" />
    </div>
  );
}
