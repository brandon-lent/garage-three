import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { onCue, resetCueDedupe } from "./audio";
import { localDateKey } from "./format";
import { createDraft, draftToSession } from "./logic";
import cssSource from "./index.css?raw";
import { STORAGE_KEY, serializeState } from "./storage";
import type { CueKind, Persisted } from "./types";

function seed(state: Persisted) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

describe("Garage Three app", () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = "#/";
    resetCueDedupe();
  });

  it("logs a set, starts a 75s rest, and keeps the draft after reload", async () => {
    const user = userEvent.setup();
    const view = render(<App />);
    await user.click(screen.getByTestId("start-monday"));
    expect(screen.getByTestId("workout-name")).toHaveTextContent("Legs + Bench");
    const check = screen.getByTestId("set-done-reverse-lunge-0");
    await user.clear(screen.getByTestId("weight-reverse-lunge-0"));
    await user.type(screen.getByTestId("weight-reverse-lunge-0"), "40");
    await user.click(check);
    expect(check).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("rest-remaining").textContent).toMatch(/^1:1[45]$/);
    await waitFor(() => expect(localStorage.getItem(STORAGE_KEY)).toContain('"done":true'));
    view.unmount();
    render(<App />);
    expect(screen.getByTestId("set-done-reverse-lunge-0")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("weight-reverse-lunge-0")).toHaveValue("40");
  });

  it("lets auto-start be turned off and still accepts a manual preset", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("start-monday"));
    await user.click(screen.getByTestId("rest-auto"));
    await user.click(screen.getByTestId("set-done-reverse-lunge-0"));
    expect(screen.getByTestId("rest-remaining")).toHaveTextContent("–:–");
    await user.click(screen.getByTestId("rest-preset-45"));
    expect(screen.getByTestId("rest-remaining").textContent).toMatch(/^0:4[45]$/);
  });

  it("stops a farmer carry early without changing the other rounds' target", async () => {
    const now = Date.now();
    const draft = createDraft("wednesday", now, []);
    draft.carry!.timer = { phase: "work", roundIndex: 0, phaseEndsAt: now + 25_000 };
    seed({ version: 1, sessions: [], cardio: [], draft, prefs: { autoRest: true } });
    window.location.hash = "#/workout";
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("carry-stop"));
    expect(screen.getByTestId("carry-round-0").textContent).toMatch(/40s target · \d+s held/);
    expect(screen.getByTestId("carry-round-1")).toHaveTextContent("40s target");
    expect(screen.getByTestId("carry-round-1").textContent).not.toMatch(/held/);
    expect(screen.getByTestId("carry-round-3")).toHaveTextContent("40s target");
    await user.click(screen.getByTestId("carry-target-30"));
    expect(screen.getByTestId("carry-round-0").textContent).toMatch(/40s target · \d+s held/);
    expect(screen.getByTestId("carry-round-1")).toHaveTextContent("30s target");
    expect(screen.getByTestId("carry-round-2")).toHaveTextContent("30s target");
    expect(screen.getByTestId("carry-round-3")).toHaveTextContent("30s target");
  });

  it("logs FightCamp, an easy run, and a walk onto today's strip", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByTestId("cardio-minutes"), "20");
    await user.type(screen.getByTestId("cardio-note"), "heavy bag");
    await user.click(screen.getByTestId("cardio-save"));
    await user.click(screen.getByTestId("cardio-kind-run"));
    await user.type(screen.getByTestId("cardio-distance"), "3.1");
    await user.type(screen.getByTestId("cardio-minutes"), "28");
    await user.type(screen.getByTestId("cardio-feel"), "knees quiet");
    await user.click(screen.getByTestId("cardio-save"));
    await user.click(screen.getByTestId("cardio-kind-walk"));
    await user.type(screen.getByTestId("cardio-steps"), "4200");
    await user.click(screen.getByTestId("cardio-save"));
    const today = screen.getByTestId(`day-${localDateKey(new Date())}`);
    expect(within(today).getByTestId(`mark-${localDateKey(new Date())}-fightcamp`)).toBeInTheDocument();
    expect(within(today).getByTestId(`mark-${localDateKey(new Date())}-run`)).toBeInTheDocument();
    expect(within(today).getByTestId(`mark-${localDateKey(new Date())}-walk`)).toBeInTheDocument();
  });

  it("exports a JSON backup and restores it after the phone is cleared", async () => {
    const user = userEvent.setup();
    const blobs: Blob[] = [];
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return "blob:garage-three";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const view = render(<App />);
    await user.type(screen.getByTestId("cardio-minutes"), "15");
    await user.click(screen.getByTestId("cardio-save"));
    await user.click(screen.getByTestId("nav-history"));
    await user.click(screen.getByTestId("export-backup"));
    await waitFor(() => expect(blobs.length).toBeGreaterThan(0));
    const backup = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blobs[0]);
    });
    expect(backup).toContain("fightcamp");
    expect(backup).toContain('"version": 1');
    view.unmount();
    localStorage.clear();
    window.location.hash = "#/";
    render(<App />);
    expect(screen.queryByTestId(`mark-${localDateKey(new Date())}-fightcamp`)).not.toBeInTheDocument();
    await user.click(screen.getByTestId("nav-history"));
    const file = new File([backup], "garage-three-backup.json", { type: "application/json" });
    await user.upload(screen.getByTestId("import-file"), file);
    await user.click(screen.getByTestId("confirm-import"));
    await user.click(screen.getByTestId("nav-home"));
    expect(screen.getByTestId(`mark-${localDateKey(new Date())}-fightcamp`)).toBeInTheDocument();
    createObjectURL.mockRestore();
    vi.restoreAllMocks();
  });

  it("shows a bump cue when every set hits the target", async () => {
    const draft = createDraft("monday", Date.now(), []);
    draft.exercises["reverse-lunge"]!.sets = draft.exercises["reverse-lunge"]!.sets.map(() => ({
      weight: "50",
      reps: "8",
      done: true,
    }));
    seed({ version: 1, sessions: [], cardio: [], draft, prefs: { autoRest: true } });
    window.location.hash = "#/workout";
    render(<App />);
    expect(screen.getByTestId("bump-reverse-lunge")).toHaveTextContent("Ready to bump weight");
  });

  it("toggles Friday bench and close-grip without losing the other log", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("start-friday"));
    expect(screen.getByRole("heading", { name: "Bench Press" })).toBeInTheDocument();
    await user.type(screen.getByTestId("weight-bench-0"), "65");
    await user.click(screen.getByTestId("press-close-grip"));
    expect(screen.getByRole("heading", { name: "Close-Grip Bench Press" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Bench Press" })).not.toBeInTheDocument();
    await user.click(screen.getByTestId("press-bench"));
    expect(screen.getByTestId("weight-bench-0")).toHaveValue("65");
  });

  it("chimes when a rest timer is already due on reload", async () => {
    const heard: CueKind[] = [];
    const stop = onCue((kind) => heard.push(kind));
    const draft = createDraft("monday", Date.now() - 90_000, []);
    draft.rest = { status: "running", durationSec: 75, endsAt: Date.now() - 1_000, pausedRemaining: null };
    seed({ version: 1, sessions: [], cardio: [], draft, prefs: { autoRest: true } });
    render(<App />);
    await waitFor(() => expect(heard).toContain("rest-done"));
    expect(screen.getByTestId("announcer").textContent).toMatch(/Rest done/);
    stop();
  });

  it("rejects a file that is not a backup", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("nav-history"));
    const file = new File(["hello"], "notes.txt", { type: "application/json" });
    await user.upload(screen.getByTestId("import-file"), file);
    expect(await screen.findByTestId("import-error")).toHaveTextContent(/isn't valid JSON|isn't a Garage Three backup|couldn't be read/);
    expect(serializeState({ version: 1, sessions: [], cardio: [], draft: null, prefs: { autoRest: true } })).toContain("exportedAt");
  });

  it("logs the next set from the thumb-zone dock and follows the superset order", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("start-monday"));
    const dock = screen.getByTestId("next-dock");
    expect(dock).toHaveTextContent(/A1 · set 1\/4/);
    expect(dock).toHaveTextContent("Reverse lunges");
    expect(screen.getByTestId("exercise-reverse-lunge")).toHaveClass("current");
    await user.click(screen.getByTestId("dock-done"));
    expect(screen.getByTestId("set-done-reverse-lunge-0")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("rest-remaining").textContent).toMatch(/^1:1[45]$/);
    expect(screen.getByTestId("next-dock")).toHaveTextContent(/A2 · set 1\/4/);
    expect(screen.getByTestId("next-dock")).toHaveTextContent("Pull-ups");
    expect(screen.getByTestId("exercise-pullup")).toHaveClass("current");
  });

  it("won't save an empty workout and offers discard instead", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("start-wednesday"));
    await user.click(screen.getByTestId("finish-workout"));
    expect(screen.getByTestId("finish-empty")).toBeInTheDocument();
    expect(screen.getByTestId("save-workout")).toBeDisabled();
    await user.click(screen.getByTestId("cancel-finish"));
    await user.click(screen.getByTestId("set-done-deadlift-0"));
    await user.click(screen.getByTestId("finish-workout"));
    expect(screen.getByTestId("save-workout")).toBeEnabled();
    await user.click(screen.getByTestId("save-workout"));
    expect(screen.getByTestId("start-workout")).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Persisted;
    expect(stored.sessions).toHaveLength(1);
    expect(stored.draft).toBeNull();
  });

  it("needs two taps to delete a saved workout", async () => {
    const draft = createDraft("monday", Date.now() - 60_000, []);
    draft.exercises.bench!.sets[0] = { weight: "135", reps: "6", done: true };
    seed({ version: 1, sessions: [draftToSession(draft, Date.now())], cardio: [], draft: null, prefs: { autoRest: true } });
    window.location.hash = "#/history";
    const user = userEvent.setup();
    render(<App />);
    const id = draft.id;
    await user.click(screen.getByTestId(`delete-session-${id}`));
    expect(screen.getByTestId(`session-${id}`)).toBeInTheDocument();
    await user.click(screen.getByTestId(`delete-session-${id}-cancel`));
    expect(screen.getByTestId(`session-${id}`)).toBeInTheDocument();
    await user.click(screen.getByTestId(`delete-session-${id}`));
    await user.click(screen.getByTestId(`delete-session-${id}-confirm`));
    expect(screen.queryByTestId(`session-${id}`)).not.toBeInTheDocument();
  });

  it("hands the bottom bar to the carry timer while carries run", async () => {
    const now = Date.now();
    const draft = createDraft("friday", now - 20 * 60_000, []);
    for (const log of Object.values(draft.exercises)) log?.sets.forEach((set) => (set.done = true));
    seed({ version: 1, sessions: [], cardio: [], draft, prefs: { autoRest: true } });
    window.location.hash = "#/workout";
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByTestId("next-dock")).toHaveTextContent("Farmer carries");
    expect(screen.getByTestId("rest-timer")).toBeInTheDocument();
    await user.click(screen.getByTestId("dock-carry-start"));
    expect(screen.getByTestId("carry-phase")).toHaveTextContent(/Get ready · round 1 of 3/);
    expect(screen.queryByTestId("rest-timer")).not.toBeInTheDocument();
    expect(screen.getByTestId("next-dock")).toHaveTextContent(/Get ready/);
  });

  it("shows what you lifted last time on the same day", async () => {
    const old = createDraft("monday", Date.now() - 7 * 86_400_000, []);
    old.exercises.bench!.sets = old.exercises.bench!.sets.map(() => ({ weight: "135", reps: "6", done: true }));
    seed({ version: 1, sessions: [draftToSession(old, Date.now() - 7 * 86_400_000 + 1_800_000)], cardio: [], draft: null, prefs: { autoRest: true } });
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("start-monday"));
    expect(screen.getByTestId("last-bench")).toHaveTextContent("Last: 135 lb × 6, 6, 6, 6 · go heavier today");
    expect(screen.getByTestId("weight-bench-0")).toHaveValue("135");
  });

  it("warns loudly when the phone refuses to save", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    render(<App />);
    expect(await screen.findByTestId("save-warning")).toHaveTextContent(/Export a backup/);
    setItem.mockRestore();
  });

  it("uses numeric keypads and no-zoom inputs for every number field", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("start-friday"));
    const numberFields = screen.getAllByRole("textbox").filter((input) => /^(weight|reps|carry-weight)/.test(input.getAttribute("data-testid") ?? ""));
    expect(numberFields.length).toBeGreaterThan(10);
    for (const input of numberFields) {
      expect(["decimal", "numeric"]).toContain(input.getAttribute("inputmode"));
    }
    expect(cssSource).toMatch(/input:not\(\[type="file"\]\) \{[^}]*font-size: 16px/);
    expect(cssSource).toContain("env(safe-area-inset-bottom");
    expect(cssSource).toContain("env(safe-area-inset-top)");
  });
});
