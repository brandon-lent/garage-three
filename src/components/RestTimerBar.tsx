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

  const remaining = rest.status === "running" && rest.endsAt != null ? countdownSeconds(rest.endsAt, now) : rest.status === "paused" ? Math.ceil(rest.pausedRemaining ?? 0) : 0;
  const raw = restRemaining(rest, now);
  const progress = rest.status === "idle" || rest.durationSec <= 0 ? 0 : Math.max(0, Math.min(1, raw / rest.durationSec));
  const label = rest.status === "done" ? "GO" : rest.status === "idle" ? "–:–" : formatClock(remaining);

  const start = (seconds: number) => {
    unlockAudio();
    dispatch({ type: "start-rest", seconds, now: Date.now() });
  };

  return (
    <div
      className={rest.status === "done" ? "rest-bar go" : "rest-bar"}
      data-testid="rest-timer"
      style={{ ["--p" as string]: String(progress) }}
      role="group"
      aria-label="Rest timer"
    >
      <div className="rest-main">
        <button
          type="button"
          className="auto-btn"
          aria-pressed={state.prefs.autoRest}
          data-testid="rest-auto"
          aria-label="Auto-start rest timer"
          onClick={() => dispatch({ type: "set-auto", on: !state.prefs.autoRest })}
        >
          Auto
        </button>
        <div className="rest-time" data-testid="rest-remaining" aria-live="polite">
          {label}
        </div>
      </div>
      <div className="rest-presets">
        {PRESETS.map((preset) => (
          <button
            key={preset.seconds}
            type="button"
            className="preset"
            data-testid={`rest-preset-${preset.seconds}`}
            aria-label={`Start ${preset.label} rest`}
            onClick={() => start(preset.seconds)}
          >
            {preset.label}
          </button>
        ))}
        <button type="button" className="preset" data-testid="rest-minus" aria-label="Subtract 15 seconds" onClick={() => dispatch({ type: "adjust-rest", delta: -15, now: Date.now() })}>
          -15
        </button>
        <button type="button" className="preset" data-testid="rest-plus" aria-label="Add 15 seconds" onClick={() => dispatch({ type: "adjust-rest", delta: 15, now: Date.now() })}>
          +15
        </button>
      </div>
      <div className="rest-end">
        {rest.status === "paused" ? (
          <button type="button" className="icon-btn" data-testid="rest-resume" aria-label="Resume rest timer" onClick={() => { unlockAudio(); dispatch({ type: "resume-rest", now: Date.now() }); }}>
            ▶
          </button>
        ) : (
          <button type="button" className="icon-btn" data-testid="rest-pause" aria-label="Pause rest timer" onClick={() => dispatch({ type: "pause-rest", now: Date.now() })}>
            ❚❚
          </button>
        )}
        <button type="button" className="icon-btn" data-testid="rest-skip" aria-label="Skip rest timer" onClick={() => dispatch({ type: "skip-rest" })}>
          Skip
        </button>
      </div>
      <span className="rest-progress" />
    </div>
  );
}
