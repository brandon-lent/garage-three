import { describe, expect, it } from "vitest";
import viteSource from "../vite.config.ts?raw";
import htmlSource from "../index.html?raw";
import manifestSource from "../public/manifest.webmanifest?raw";
import workflowSource from "../.github/workflows/deploy.yml?raw";
import { localDateKey, sanitizeDecimal, startOfWeek } from "./format";
import {
  REST_BETWEEN_PAIRS,
  REST_WITHIN_PAIR,
  advanceCarry,
  beginCarry,
  carryElapsedSeconds,
  createDraft,
  cuesFromTransition,
  lastTimeLine,
  missedThisWeek,
  prefillSetValues,
  progressionFor,
  readyToBump,
  restSecondsAfterCheck,
  stopCarryEarly,
  suggestedWorkoutId,
  weekStrip,
  withCarryTarget,
} from "./logic";
import { WORKOUTS, findPrescription } from "./program";
import { reducer } from "./reducer";
import { emptyState } from "./logic";
import { loadState, parseBackup, serializeState } from "./storage";
import type { CarryState, Persisted, Session } from "./types";

function carry(rounds = 4, target: 30 | 40 = 40): CarryState {
  return {
    implementWeight: "40",
    selectedTarget: target,
    rounds: Array.from({ length: rounds }, () => ({ targetSeconds: target, actualSeconds: null })),
    timer: { phase: "idle", roundIndex: 0, phaseEndsAt: null },
  };
}

function session(partial: Partial<Session> & Pick<Session, "workoutId" | "finishedAt" | "exercises">): Session {
  return {
    id: partial.id ?? "s",
    workoutId: partial.workoutId,
    startedAt: partial.startedAt ?? partial.finishedAt - 1000,
    finishedAt: partial.finishedAt,
    durationSec: partial.durationSec ?? 1600,
    fridayPress: partial.fridayPress ?? null,
    exercises: partial.exercises,
    carry: partial.carry ?? null,
  };
}

describe("program", () => {
  it("matches the 3-day garage plan", () => {
    expect(WORKOUTS.monday.pairs[0].slots.map((slot) => (slot.type === "fixed" ? `${slot.exercise.id}:${slot.exercise.sets}x${slot.exercise.repsLabel}` : ""))).toEqual([
      "reverse-lunge:4x8/leg",
      "pullup:4xmax",
    ]);
    expect(WORKOUTS.monday.pairs[1].slots.map((slot) => (slot.type === "fixed" ? `${slot.exercise.sets}x${slot.exercise.repsLabel}:${slot.exercise.id}` : ""))).toEqual([
      "4x6:bench",
      "3x10:curl",
    ]);
    expect(WORKOUTS.wednesday.carryRounds).toBe(4);
    expect(WORKOUTS.friday.carryRounds).toBe(3);
    expect(WORKOUTS.monday.carryRounds).toBeNull();
    const fridayPress = WORKOUTS.friday.pairs[0].slots[1];
    expect(fridayPress.type).toBe("choice");
    if (fridayPress.type === "choice") {
      expect(fridayPress.options.map((option) => option.id)).toEqual(["bench", "close-grip"]);
      expect(fridayPress.options.every((option) => option.sets === 3 && option.repsLabel === "8")).toBe(true);
    }
    const curls = findPrescription("friday", "curl");
    expect(curls?.repsLabel).toBe("10–12");
    expect(curls?.bumpReps).toBe(12);
  });
});

describe("rest between supersets", () => {
  it("uses 75s inside a pair and 2:00 when the pair is done but work remains", () => {
    let state = reducer(emptyState(), { type: "start", workoutId: "monday", now: 1_000 });
    state = reducer(state, { type: "toggle-set", exerciseId: "reverse-lunge", setIndex: 0, now: 2_000 });
    expect(state.draft?.rest.durationSec).toBe(REST_WITHIN_PAIR);
    expect(state.draft?.rest.status).toBe("running");

    const draft = createDraft("monday", 0, []);
    for (const id of ["reverse-lunge", "pullup"] as const) {
      draft.exercises[id]?.sets.forEach((set) => {
        set.done = true;
      });
    }
    expect(restSecondsAfterCheck(draft, "pullup")).toBe(REST_BETWEEN_PAIRS);
  });

  it("does not rest after the last set of the day", () => {
    const draft = createDraft("monday", 0, []);
    for (const log of Object.values(draft.exercises)) log?.sets.forEach((set) => (set.done = true));
    expect(restSecondsAfterCheck(draft, "bench")).toBeNull();
  });

  it("ignores the Friday press that is not selected", () => {
    const draft = createDraft("friday", 0, []);
    draft.fridayPress = "close-grip";
    draft.exercises["reverse-lunge"]?.sets.forEach((set) => (set.done = true));
    draft.exercises["close-grip"]?.sets.forEach((set, index) => {
      set.done = index < 2;
    });
    expect(restSecondsAfterCheck(draft, "close-grip")).toBe(REST_WITHIN_PAIR);
    draft.exercises["close-grip"]?.sets.forEach((set) => (set.done = true));
    expect(restSecondsAfterCheck(draft, "close-grip")).toBe(REST_BETWEEN_PAIRS);
  });

  it("stays quiet when auto-start is off", () => {
    let state = reducer(emptyState(), { type: "set-auto", on: false });
    state = reducer(state, { type: "start", workoutId: "monday", now: 1 });
    state = reducer(state, { type: "toggle-set", exerciseId: "reverse-lunge", setIndex: 0, now: 2 });
    expect(state.draft?.rest.status).toBe("idle");
  });
});

describe("prefill and bump cue", () => {
  it("prefills weight and reps from the last session of that lift", () => {
    const previous = session({
      workoutId: "monday",
      finishedAt: 500,
      exercises: [
        {
          exerciseId: "bench",
          name: "Bench Press",
          note: "old note",
          sets: [
            { weight: 95, reps: 6, done: true },
            { weight: 95, reps: 5, done: true },
          ],
        },
      ],
    });
    const values = prefillSetValues([previous], "bench", 4);
    expect(values.map((set) => set.weight)).toEqual(["95", "95", "95", "95"]);
    expect(values.map((set) => set.reps)).toEqual(["6", "5", "5", "5"]);
    const draft = createDraft("monday", 900, [previous]);
    expect(draft.exercises.bench?.sets[0]).toMatchObject({ weight: "95", reps: "6", done: false });
    expect(draft.exercises.bench?.note).toBe("");
    expect(draft.carry).toBeNull();
    const friday = createDraft("friday", 900, [
      session({
        workoutId: "wednesday",
        finishedAt: 800,
        carry: { implementWeight: 40, rounds: [] },
        exercises: [],
      }),
    ]);
    expect(friday.carry?.implementWeight).toBe("40");
    expect(friday.carry?.rounds).toHaveLength(3);
  });

  it("shows ready to bump only when every set hits the top of the target", () => {
    const curls = findPrescription("friday", "curl")!;
    const hit = [
      { done: true, reps: 12 },
      { done: true, reps: 12 },
      { done: true, reps: 12 },
    ];
    expect(readyToBump(curls, hit)).toBe(true);
    expect(readyToBump(curls, hit.map((set, index) => (index === 2 ? { ...set, reps: 11 } : set)))).toBe(false);
    expect(readyToBump(findPrescription("monday", "pullup")!, [
      { done: true, reps: 12 },
      { done: true, reps: 12 },
      { done: true, reps: 12 },
      { done: true, reps: 12 },
    ])).toBe(false);
    expect(readyToBump(findPrescription("monday", "bench")!, [
      { done: true, reps: 6 },
      { done: true, reps: 6 },
      { done: true, reps: 6 },
      { done: true, reps: 5 },
    ])).toBe(false);
  });
});

describe("farmer carry timer", () => {
  it("walks get ready → carry → rest and stops before a phantom extra round", () => {
    let state = beginCarry(carry(2, 40), 0);
    expect(state.timer).toMatchObject({ phase: "ready", phaseEndsAt: 5_000 });
    state = advanceCarry(state, 4_000);
    expect(state.timer.phase).toBe("ready");
    state = advanceCarry(state, 5_000);
    expect(state.timer).toMatchObject({ phase: "work", phaseEndsAt: 45_000 });
    state = advanceCarry(state, 45_000);
    expect(state.rounds[0]).toEqual({ targetSeconds: 40, actualSeconds: 40 });
    expect(state.timer.phase).toBe("rest");
    state = advanceCarry(state, 45_000 + 60_000);
    expect(state.timer).toMatchObject({ phase: "ready", roundIndex: 1 });
  });

  it("saves the seconds actually held and leaves the selected target on open rounds", () => {
    let state = beginCarry(carry(4, 40), 0);
    state = advanceCarry(state, 5_000);
    const stoppedAt = 5_000 + 18_000;
    expect(carryElapsedSeconds(state, stoppedAt)).toBe(18);
    state = stopCarryEarly(state, stoppedAt);
    expect(state.rounds[0]).toEqual({ targetSeconds: 40, actualSeconds: 18 });
    expect(state.rounds.slice(1).every((round) => round.targetSeconds === 40 && round.actualSeconds == null)).toBe(true);
    expect(state.timer.phase).toBe("rest");
    state = withCarryTarget(state, 30);
    expect(state.rounds[0]).toEqual({ targetSeconds: 40, actualSeconds: 18 });
    expect(state.rounds.slice(1).every((round) => round.targetSeconds === 30 && round.actualSeconds == null)).toBe(true);
    expect(state.selectedTarget).toBe(30);
  });

  it("does not rewrite the round you are already carrying", () => {
    let state = beginCarry(carry(3, 40), 0);
    state = advanceCarry(state, 5_000);
    state = withCarryTarget(state, 30);
    expect(state.rounds[0].targetSeconds).toBe(40);
    expect(state.rounds[1].targetSeconds).toBe(30);
    expect(state.rounds[2].targetSeconds).toBe(30);
  });

  it("ends on the last round instead of starting another rest", () => {
    const state = advanceCarry(
      {
        ...carry(1, 30),
        timer: { phase: "work", roundIndex: 0, phaseEndsAt: 1_000 },
      },
      1_000,
    );
    expect(state.timer.phase).toBe("done");
    expect(state.rounds[0].actualSeconds).toBe(30);
  });
});

describe("week and suggestion", () => {
  const saturday = new Date(2026, 11, 19, 12, 0, 0);

  it("knows the sample week", () => {
    expect(saturday.getDay()).toBe(6);
    expect(localDateKey(startOfWeek(saturday))).toBe("2026-12-14");
  });

  it("picks the next calendar lift day and wraps after Friday", () => {
    expect(suggestedWorkoutId(saturday, [])).toBe("monday");
    expect(suggestedWorkoutId(new Date(2026, 11, 18, 12), [])).toBe("friday");
    expect(suggestedWorkoutId(new Date(2026, 11, 17, 12), [])).toBe("friday");
    const fridayDone = session({
      id: "fri",
      workoutId: "friday",
      finishedAt: new Date(2026, 11, 18, 18).getTime(),
      exercises: [],
    });
    expect(suggestedWorkoutId(new Date(2026, 11, 18, 20), [fridayDone])).toBe("monday");
    const mondayDone = session({
      id: "mon",
      workoutId: "monday",
      finishedAt: new Date(2026, 11, 14, 18).getTime(),
      exercises: [],
    });
    expect(suggestedWorkoutId(new Date(2026, 11, 14, 20), [mondayDone])).toBe("wednesday");
    expect(missedThisWeek(new Date(2026, 11, 17, 12), [])).toEqual(["monday", "wednesday"]);
  });

  it("marks lifts and cardio on the weekly strip", () => {
    const days = weekStrip(
      saturday,
      [session({ workoutId: "wednesday", finishedAt: new Date(2026, 11, 16, 12).getTime(), exercises: [] })],
      [
        { id: "c1", kind: "fightcamp", date: "2026-12-15", minutes: 20, distanceMi: null, steps: null, note: "", feel: "", createdAt: 1 },
        { id: "c2", kind: "run", date: "2026-12-19", minutes: 25, distanceMi: 2, steps: null, note: "", feel: "good", createdAt: 2 },
        { id: "c3", kind: "walk", date: "2026-12-19", minutes: null, distanceMi: null, steps: 4000, note: "", feel: "", createdAt: 3 },
      ],
    );
    expect(days.find((day) => day.date === "2026-12-16")?.lifts).toEqual(["wednesday"]);
    expect(days.find((day) => day.date === "2026-12-15")?.fightcamp).toBe(true);
    const today = days.find((day) => day.date === "2026-12-19");
    expect(today).toMatchObject({ isToday: true, run: true, walk: true, fightcamp: false });
  });
});

describe("backup", () => {
  it("round-trips sessions, cardio, draft, and the auto-rest preference", () => {
    const state: Persisted = {
      ...emptyState(),
      prefs: { autoRest: false },
      cardio: [{ id: "c", kind: "walk", date: "2026-12-19", minutes: 30, distanceMi: null, steps: null, note: "", feel: "", createdAt: 3 }],
      draft: createDraft("wednesday", 10, []),
    };
    const parsed = parseBackup(serializeState(state));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.prefs.autoRest).toBe(false);
    expect(parsed.data.cardio).toHaveLength(1);
    expect(parsed.data.draft?.workoutId).toBe("wednesday");
    expect(parsed.data.sessions).toEqual([]);
  });

  it("rejects files that are not a backup", () => {
    expect(parseBackup("nope").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ version: 2, sessions: [], cardio: [] })).ok).toBe(false);
  });
});

describe("cues", () => {
  it("chimes when a running rest finishes and when a carry phase changes", () => {
    const base = emptyState();
    const running = reducer(reducer(base, { type: "start", workoutId: "wednesday", now: 0 }), {
      type: "start-rest",
      seconds: 75,
      now: 0,
    });
    const done = reducer(running, { type: "tick", now: 80_000 });
    expect(cuesFromTransition(running, done)).toEqual(["rest-done"]);
    const started = reducer(base, { type: "start", workoutId: "wednesday", now: 0 });
    const going = reducer(started, { type: "start-carry", now: 0 });
    const working = reducer(going, { type: "tick", now: 5_000 });
    expect(cuesFromTransition(going, working)).toEqual(["carry-go"]);
  });
});

describe("progression", () => {
  it("uses the heaviest completed set", () => {
    const points = progressionFor(
      [
        session({
          id: "a",
          workoutId: "monday",
          finishedAt: 100,
          exercises: [
            {
              exerciseId: "bench",
              name: "Bench Press",
              note: "",
              sets: [
                { weight: 95, reps: 6, done: true },
                { weight: 105, reps: 4, done: true },
                { weight: 115, reps: 3, done: false },
              ],
            },
          ],
        }),
      ],
      "bench",
    );
    expect(points[0].weight).toBe(105);
    expect(points[0].ready).toBe(false);
  });
});

describe("deploy files", () => {
  it("pins the GitHub Pages base path, manifest, and workflow actions", () => {
    const vite = viteSource;
    const html = htmlSource;
    const manifest = manifestSource;
    const workflow = workflowSource;
    expect(vite).toContain('base: "/garage-three/"');
    expect(html).toContain('name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"');
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="apple-mobile-web-app-status-bar-style" content="black-translucent"');
    expect(manifest).toContain('"/garage-three/"');
    for (const action of [
      "actions/checkout@v4",
      "actions/setup-node@v4",
      "actions/configure-pages@v5",
      "actions/upload-pages-artifact@v3",
      "actions/deploy-pages@v4",
    ]) {
      expect(workflow).toContain(action);
    }
    expect(workflow).toContain("path: dist");
  });
});

describe("wall-clock timers after Safari sleeps", () => {
  it("anchors each carry phase to the previous phase's end, not to a late tick", () => {
    let state = beginCarry(carry(2, 40), 0);
    // The tick lands 1.2s late (throttled tab). Work must still end 40s after the ready phase ended.
    state = advanceCarry(state, 6_200);
    expect(state.timer).toMatchObject({ phase: "work", phaseEndsAt: 45_000 });
  });

  it("walks every phase that passed while the phone was locked", () => {
    const start = beginCarry(carry(3, 30), 0);
    // ready 0–5s, work 5–35s, rest 35–95s, ready 95–100s, work 100–130s → asleep until 110s.
    const woke = advanceCarry(start, 110_000);
    expect(woke.rounds[0].actualSeconds).toBe(30);
    expect(woke.timer).toMatchObject({ phase: "work", roundIndex: 1, phaseEndsAt: 130_000 });
    const later = advanceCarry(start, 10 * 60_000);
    expect(later.timer.phase).toBe("done");
    expect(later.rounds.map((round) => round.actualSeconds)).toEqual([30, 30, 30]);
  });

  it("cues the phase you wake up in, and never cues across different workouts", () => {
    let state = reducer(emptyState(), { type: "start", workoutId: "friday", now: 0 });
    state = reducer(state, { type: "start-carry", now: 0 });
    const woke = reducer(state, { type: "tick", now: 110_000 });
    expect(woke.draft?.carry?.timer.phase).toBe("work");
    expect(cuesFromTransition(state, woke)).toEqual(["carry-go"]);
    const running = reducer(reducer(emptyState(), { type: "start", workoutId: "monday", now: 0 }), {
      type: "start-rest",
      seconds: 60,
      now: 0,
    });
    const replaced = reducer(running, { type: "start", workoutId: "monday", now: 1 });
    expect(cuesFromTransition(running, { ...replaced, draft: { ...replaced.draft!, rest: { ...replaced.draft!.rest, status: "done" } } })).toEqual([]);
  });

  it("clears a leftover lift rest when carries start and ignores reset mid-carry", () => {
    let state = reducer(emptyState(), { type: "start", workoutId: "wednesday", now: 0 });
    state = reducer(state, { type: "start-rest", seconds: 120, now: 0 });
    state = reducer(state, { type: "start-carry", now: 1_000 });
    expect(state.draft?.rest.status).toBe("idle");
    expect(state.draft?.carry?.timer.phase).toBe("ready");
    expect(reducer(state, { type: "reset-carry" })).toBe(state);
    expect(reducer(state, { type: "start-carry", now: 2_000 })).toBe(state);
  });
});

describe("prefill per training day", () => {
  const lunges = (workoutId: "monday" | "friday", finishedAt: number, weight: number, reps: number, sets: number) =>
    session({
      id: `${workoutId}-${finishedAt}`,
      workoutId,
      finishedAt,
      exercises: [
        {
          exerciseId: "reverse-lunge",
          name: "Dumbbell Reverse Lunges",
          note: "",
          sets: Array.from({ length: sets }, () => ({ weight, reps, done: true })),
        },
      ],
    });

  it("keeps Monday heavy and Friday light lunges apart", () => {
    const history = [lunges("monday", 100, 50, 8, 4), lunges("friday", 200, 30, 10, 3)];
    const monday = createDraft("monday", 300, history);
    expect(monday.exercises["reverse-lunge"]?.sets.map((set) => set.weight)).toEqual(["50", "50", "50", "50"]);
    const friday = createDraft("friday", 300, history);
    expect(friday.exercises["reverse-lunge"]?.sets.map((set) => [set.weight, set.reps])).toEqual([
      ["30", "10"],
      ["30", "10"],
      ["30", "10"],
    ]);
  });

  it("borrows the weight from the other day but starts reps at today's target", () => {
    const friday = createDraft("friday", 300, [lunges("monday", 100, 50, 8, 4)]);
    expect(friday.exercises["reverse-lunge"]?.sets[0]).toMatchObject({ weight: "50", reps: "10" });
    const fresh = createDraft("monday", 0, []);
    expect(fresh.exercises.bench?.sets[0]).toMatchObject({ weight: "", reps: "6" });
    expect(fresh.exercises.pullup?.sets[0]).toMatchObject({ reps: "" });
  });

  it("ignores sets that were prefilled but never checked off", () => {
    const skipped = session({
      id: "skipped",
      workoutId: "monday",
      finishedAt: 500,
      exercises: [{ exerciseId: "bench", name: "Bench Press", note: "", sets: [{ weight: 300, reps: 6, done: false }] }],
    });
    const real = session({
      id: "real",
      workoutId: "monday",
      finishedAt: 400,
      exercises: [{ exerciseId: "bench", name: "Bench Press", note: "", sets: [{ weight: 135, reps: 6, done: true }] }],
    });
    expect(prefillSetValues([skipped, real], "bench", 2, { workoutId: "monday", prescription: findPrescription("monday", "bench")! })[0]).toEqual({
      weight: "135",
      reps: "6",
    });
    expect(lastTimeLine([skipped, real], "bench", "monday")).toBe("135 lb × 6");
  });
});

describe("finishing", () => {
  it("dates a workout left open overnight at the last set, not the next morning", () => {
    const evening = new Date(2026, 11, 14, 18, 0).getTime();
    let state = reducer(emptyState(), { type: "start", workoutId: "monday", now: evening });
    state = reducer(state, { type: "toggle-set", exerciseId: "reverse-lunge", setIndex: 0, now: evening + 5 * 60_000 });
    const nextMorning = evening + 14 * 60 * 60_000;
    state = reducer(state, { type: "finish", now: nextMorning });
    expect(state.sessions[0].finishedAt).toBe(evening + 5 * 60_000);
    expect(state.sessions[0].durationSec).toBe(5 * 60);
    expect(localDateKey(new Date(state.sessions[0].finishedAt))).toBe("2026-12-14");
  });

  it("keeps the seconds of a carry that is still running when you save", () => {
    let state = reducer(emptyState(), { type: "start", workoutId: "wednesday", now: 0 });
    state = reducer(state, { type: "start-carry", now: 0 });
    state = reducer(state, { type: "tick", now: 5_000 });
    state = reducer(state, { type: "finish", now: 5_000 + 22_000 });
    expect(state.sessions[0].carry?.rounds[0].actualSeconds).toBe(22);
  });

  it("ignores a toggle for a set that doesn't exist", () => {
    const state = reducer(emptyState(), { type: "start", workoutId: "monday", now: 0 });
    expect(reducer(state, { type: "toggle-set", exerciseId: "curl", setIndex: 9, now: 1 })).toBe(state);
    expect(reducer(state, { type: "toggle-set", exerciseId: "deadlift", setIndex: 0, now: 1 })).toBe(state);
  });

  it("accepts a comma decimal from the iOS keypad", () => {
    expect(sanitizeDecimal("22,5")).toBe("22.5");
    expect(sanitizeDecimal("1,234")).toBe("1.23");
  });
});

describe("backup hardening", () => {
  it("drops malformed rows instead of crashing History", () => {
    const parsed = parseBackup(
      JSON.stringify({
        version: 1,
        sessions: [
          null,
          { workoutId: "tuesday", finishedAt: 1 },
          { id: "ok", workoutId: "monday", finishedAt: 10, exercises: [{ exerciseId: "bogus" }, { exerciseId: "bench", sets: [{ weight: "x", reps: 6, done: true }] }] },
          { id: "ok", workoutId: "monday", finishedAt: 11, exercises: [] },
          { id: "newer", workoutId: "friday", finishedAt: 20 },
        ],
        cardio: [{ kind: "swim", date: "2026-12-01" }, { id: "w", kind: "walk", date: "2026-12-01", steps: 4000 }, { kind: "run", date: "yesterday" }],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.sessions.map((s) => s.id)).toEqual(["newer", "ok"]);
    expect(parsed.data.sessions[1].exercises).toEqual([
      { exerciseId: "bench", name: "Bench Press", note: "", sets: [{ weight: null, reps: 6, done: true }] },
    ]);
    expect(parsed.data.cardio.map((c) => c.id)).toEqual(["w"]);
  });

  it("rebuilds a partial in-progress workout against the program", () => {
    const parsed = parseBackup(
      JSON.stringify({
        version: 1,
        sessions: [],
        cardio: [],
        draft: {
          id: "d",
          workoutId: "friday",
          startedAt: 1000,
          exercises: { "reverse-lunge": { sets: [{ weight: 30, reps: "10", done: true }] } },
          carry: { rounds: [{ targetSeconds: 30, actualSeconds: 28 }], timer: { phase: "work" } },
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const draft = parsed.data.draft!;
    expect(draft.exercises["reverse-lunge"]?.sets).toHaveLength(3);
    expect(draft.exercises["reverse-lunge"]?.sets[0]).toEqual({ weight: "30", reps: "10", done: true });
    expect(draft.exercises.curl?.sets).toHaveLength(3);
    expect(draft.exercises["close-grip"]).toBeDefined();
    expect(draft.rest.status).toBe("idle");
    expect(draft.carry?.rounds).toHaveLength(3);
    expect(draft.carry?.rounds[0]).toEqual({ targetSeconds: 30, actualSeconds: 28 });
    // A live phase without an end time can't be resumed safely.
    expect(draft.carry?.timer.phase).toBe("idle");
    expect(Object.keys(draft.warmup)).toHaveLength(5);
  });

  it("parks unreadable saved data instead of overwriting it", () => {
    localStorage.clear();
    localStorage.setItem("garage-three", "{broken");
    expect(loadState()).toEqual(emptyState());
    const parked = Object.keys(localStorage).filter((key) => key.startsWith("garage-three-unreadable-"));
    expect(parked).toHaveLength(1);
    expect(localStorage.getItem(parked[0])).toBe("{broken");
    localStorage.clear();
  });
});

describe("pausing carries between rounds", () => {
  it("parks the sequence during rest and resumes at the next open round", () => {
    let state = reducer(emptyState(), { type: "start", workoutId: "wednesday", now: 0 });
    state = reducer(state, { type: "start-carry", now: 0 });
    state = reducer(state, { type: "tick", now: 45_000 });
    expect(state.draft?.carry?.timer.phase).toBe("rest");
    state = reducer(state, { type: "pause-carry" });
    expect(state.draft?.carry?.timer.phase).toBe("idle");
    expect(state.draft?.carry?.rounds[0].actualSeconds).toBe(40);
    // Time passing while paused must not advance anything.
    expect(reducer(state, { type: "tick", now: 10 * 60_000 })).toBe(state);
    state = reducer(state, { type: "start-carry", now: 600_000 });
    expect(state.draft?.carry?.timer).toMatchObject({ phase: "ready", roundIndex: 1, phaseEndsAt: 605_000 });
    // Mid-carry the only way out is "stop early", which records what you held.
    const working = reducer(state, { type: "tick", now: 605_000 });
    expect(reducer(working, { type: "pause-carry" })).toBe(working);
  });
});
