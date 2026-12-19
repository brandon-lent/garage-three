import { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { playCue, unlockAudio } from "./audio";
import { cueLabel, cuesFromTransition } from "./logic";
import { reducer, type Action } from "./reducer";
import { loadState, saveState } from "./storage";
import type { Persisted } from "./types";

type StoreValue = {
  state: Persisted;
  dispatch: (action: Action) => void;
};

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  const [announcement, setAnnouncement] = useState("");
  const previous = useRef(state);

  useEffect(() => {
    saveState(state);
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
    dispatch({ type: "tick", now: Date.now() });
    const id = window.setInterval(() => dispatch({ type: "tick", now: Date.now() }), 250);
    const onVisible = () => dispatch({ type: "tick", now: Date.now() });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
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

  const value = useMemo(() => ({ state, dispatch }), [state]);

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
