import { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { playCue, resumeAudio, unlockAudio } from "./audio";
import { cueLabel, cuesFromTransition } from "./logic";
import { reducer, type Action } from "./reducer";
import { loadState, requestPersistentStorage, saveState } from "./storage";
import type { Persisted } from "./types";
import { useWakeLock } from "./useWakeLock";

type StoreValue = {
  state: Persisted;
  dispatch: (action: Action) => void;
  /** True when the last write to localStorage failed (private mode / full storage). */
  saveFailed: boolean;
};

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  const [announcement, setAnnouncement] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  const previous = useRef(state);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    setSaveFailed(!saveState(state));
  }, [state]);

  useEffect(() => {
    const cues = cuesFromTransition(previous.current, state);
    previous.current = state;
    if (!cues.length) return;
    for (const cue of cues) playCue(cue);
    const label = cueLabel(cues[cues.length - 1]);
    setAnnouncement((current) => (current === label ? `${label}.` : label));
  }, [state]);

  useEffect(() => {
    requestPersistentStorage();
    const tick = () => dispatch({ type: "tick", now: Date.now() });
    tick();
    const id = window.setInterval(tick, 250);
    // Safari throttles or freezes timers in the background. Every timer is stored as a
    // wall-clock end time, so catching up is just one tick as soon as we're visible again.
    const onWake = () => {
      if (document.visibilityState === "hidden") {
        saveState(latest.current);
        return;
      }
      resumeAudio();
      tick();
    };
    const onHide = () => saveState(latest.current);
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("pageshow", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("pageshow", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("pagehide", onHide);
    };
  }, []);

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("touchend", unlock, true);
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("touchend", unlock, true);
    };
  }, []);

  // Keep the screen on while a workout is open so the rest timer stays visible between sets.
  useWakeLock(state.draft != null);

  const value = useMemo(() => ({ state, dispatch, saveFailed }), [state, saveFailed]);

  return (
    <StoreContext.Provider value={value}>
      {children}
      <div className="sr-only" aria-live="assertive" data-testid="announcer">
        {announcement}
      </div>
    </StoreContext.Provider>
  );
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error("Store missing");
  return value;
}
