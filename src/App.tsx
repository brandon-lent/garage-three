import { useEffect, useState } from "react";
import "./index.css";
import { RestTimerBar } from "./components/RestTimerBar";
import { formatPretty } from "./format";
import { carryIsLive } from "./logic";
import { CardioScreen } from "./screens/CardioScreen";
import { HistoryScreen } from "./screens/HistoryScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { WorkoutScreen } from "./screens/WorkoutScreen";
import { StoreProvider, useStore } from "./store";
import type { Tab } from "./types";

function readTab(): Tab {
  const hash = window.location.hash.replace(/^#/, "");
  if (hash.startsWith("/workout")) return "workout";
  if (hash.startsWith("/cardio")) return "cardio";
  if (hash.startsWith("/history")) return "history";
  return "home";
}

function IconHome() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 11.5 12 4l8 7.5" />
      <path d="M7 10.5V20h10v-9.5" />
    </svg>
  );
}
function IconLift() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10" />
    </svg>
  );
}
function IconCardio() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 12h4l2-5 4 10 2-5h6" />
    </svg>
  );
}
function IconHistory() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v5l3 2" />
    </svg>
  );
}

export function Shell() {
  const { state, saveFailed } = useStore();
  const [tab, setTab] = useState<Tab>(() => readTab());

  useEffect(() => {
    const onHash = () => setTab(readTab());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    const titles: Record<Tab, string> = {
      home: "Garage Three",
      workout: "Garage Three · Workout",
      cardio: "Garage Three · Cardio",
      history: "Garage Three · History",
    };
    document.title = titles[tab];
  }, [tab]);

  const go = (next: Tab) => {
    const hash = next === "home" ? "#/" : `#/${next}`;
    if (window.location.hash !== hash) window.location.hash = hash;
    setTab(next);
    window.scrollTo(0, 0);
  };

  // The carry timer has its own get-ready/rest phases, so the lift rest bar steps aside while it runs.
  const showRest = !!state.draft && !carryIsLive(state.draft.carry);
  const showDock = !!state.draft && tab === "workout";
  const appClass = ["app", showRest ? "has-rest" : "", showDock ? "has-dock" : ""].filter(Boolean).join(" ");

  return (
    <div className={appClass}>
      <main className="screen">
        {saveFailed && (
          <p className="save-warning" role="alert" data-testid="save-warning">
            This phone isn't letting Garage Three save (private browsing or storage full). Export a backup from History before
            closing the app.
          </p>
        )}
        <header className="top">
          <button type="button" className="wordmark" onClick={() => go("home")}>
            Garage Three
          </button>
          <p className="date">{formatPretty(new Date())}</p>
        </header>
        {tab === "home" && <HomeScreen onOpenWorkout={() => go("workout")} />}
        {tab === "workout" && <WorkoutScreen onExit={() => go("home")} />}
        {tab === "cardio" && <CardioScreen />}
        {tab === "history" && <HistoryScreen />}
      </main>
      {showRest && <RestTimerBar />}
      <nav className="tab-bar" aria-label="Sections">
        <button type="button" data-testid="nav-home" aria-current={tab === "home" ? "page" : undefined} onClick={() => go("home")}>
          <IconHome />
          Home
        </button>
        <button type="button" data-testid="nav-workout" aria-current={tab === "workout" ? "page" : undefined} onClick={() => go("workout")}>
          <IconLift />
          Workout
          {state.draft && <span className="dot" aria-hidden="true" />}
          {state.draft && <span className="sr-only">(in progress)</span>}
        </button>
        <button type="button" data-testid="nav-cardio" aria-current={tab === "cardio" ? "page" : undefined} onClick={() => go("cardio")}>
          <IconCardio />
          Cardio
        </button>
        <button type="button" data-testid="nav-history" aria-current={tab === "history" ? "page" : undefined} onClick={() => go("history")}>
          <IconHistory />
          History
        </button>
      </nav>
    </div>
  );
}

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
