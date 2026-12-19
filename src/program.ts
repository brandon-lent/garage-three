import type { ExerciseId, PressChoice, WorkoutId } from "./types";

export type Prescription = {
  id: ExerciseId;
  sets: number;
  repsLabel: string;
  /** Reps every set must reach before the "ready to bump" cue. Null for max-rep work. */
  bumpReps: number | null;
  detail?: string;
};

export type PairSlot =
  | { type: "fixed"; exercise: Prescription }
  | { type: "choice"; options: Prescription[] };

export type Pair = {
  id: "A" | "B";
  slots: PairSlot[];
};

export type Workout = {
  id: WorkoutId;
  day: string;
  name: string;
  minutes: number;
  pairs: Pair[];
  carryRounds: number | null;
};

export type ExerciseMeta = {
  name: string;
  short: string;
  tracksWeight: boolean;
  perLeg: boolean;
  noteHint: string;
};

export const EXERCISES: Record<ExerciseId, ExerciseMeta> = {
  "reverse-lunge": {
    name: "Dumbbell Reverse Lunges",
    short: "Reverse lunges",
    tracksWeight: true,
    perLeg: true,
    noteHint: "Knee feel",
  },
  pullup: {
    name: "Pull-ups",
    short: "Pull-ups",
    tracksWeight: false,
    perLeg: false,
    noteHint: "Assist band color",
  },
  bench: {
    name: "Bench Press",
    short: "Bench press",
    tracksWeight: true,
    perLeg: false,
    noteHint: "Note",
  },
  curl: {
    name: "Bicep Curls",
    short: "Curls",
    tracksWeight: true,
    perLeg: false,
    noteHint: "Note",
  },
  deadlift: {
    name: "Deadlifts",
    short: "Deadlifts",
    tracksWeight: true,
    perLeg: false,
    noteHint: "Note",
  },
  "close-grip": {
    name: "Close-Grip Bench Press",
    short: "Close-grip bench",
    tracksWeight: true,
    perLeg: false,
    noteHint: "Note",
  },
};

export const WARMUP: { id: string; label: string }[] = [
  { id: "march", label: "Easy march or bike — 90s" },
  { id: "squat", label: "Bodyweight squats — 10" },
  { id: "hinge", label: "Hip hinges — 8" },
  { id: "circles", label: "Arm circles — 8 each way" },
  { id: "scap", label: "Scap pull-ups or band pull-aparts — 8" },
];

const rx = (
  id: ExerciseId,
  sets: number,
  repsLabel: string,
  bumpReps: number | null,
  detail?: string,
): Prescription => ({ id, sets, repsLabel, bumpReps, detail });

export const WORKOUTS: Record<WorkoutId, Workout> = {
  monday: {
    id: "monday",
    day: "Monday",
    name: "Legs + Bench",
    minutes: 30,
    carryRounds: null,
    pairs: [
      {
        id: "A",
        slots: [
          { type: "fixed", exercise: rx("reverse-lunge", 4, "8/leg", 8, "heavy") },
          { type: "fixed", exercise: rx("pullup", 4, "max", null, "max or band-assisted") },
        ],
      },
      {
        id: "B",
        slots: [
          { type: "fixed", exercise: rx("bench", 4, "6", 6) },
          { type: "fixed", exercise: rx("curl", 3, "10", 10) },
        ],
      },
    ],
  },
  wednesday: {
    id: "wednesday",
    day: "Wednesday",
    name: "Deadlifts + Triceps & Carries",
    minutes: 30,
    carryRounds: 4,
    pairs: [
      {
        id: "A",
        slots: [
          { type: "fixed", exercise: rx("deadlift", 3, "5", 5) },
          { type: "fixed", exercise: rx("close-grip", 3, "8", 8) },
        ],
      },
    ],
  },
  friday: {
    id: "friday",
    day: "Friday",
    name: "Legs + Upper + Carries",
    minutes: 30,
    carryRounds: 3,
    pairs: [
      {
        id: "A",
        slots: [
          { type: "fixed", exercise: rx("reverse-lunge", 3, "10/leg", 10, "lighter/steady") },
          {
            type: "choice",
            options: [rx("bench", 3, "8", 8), rx("close-grip", 3, "8", 8)],
          },
        ],
      },
      {
        id: "B",
        slots: [
          { type: "fixed", exercise: rx("pullup", 3, "max", null, "max or band-assisted") },
          { type: "fixed", exercise: rx("curl", 3, "10–12", 12) },
        ],
      },
    ],
  },
};

export const WORKOUT_ORDER: WorkoutId[] = ["monday", "wednesday", "friday"];

export function getWorkout(id: WorkoutId): Workout {
  return WORKOUTS[id];
}

export function schemeLabel(exercise: Prescription): string {
  return exercise.detail ? `${exercise.sets} × ${exercise.repsLabel} · ${exercise.detail}` : `${exercise.sets} × ${exercise.repsLabel}`;
}

export type ActiveExercise = {
  pairId: "A" | "B";
  slot: string;
  exercise: Prescription;
};

export function resolveSlot(slot: PairSlot, press: PressChoice): Prescription {
  if (slot.type === "fixed") return slot.exercise;
  return slot.options.find((option) => option.id === press) ?? slot.options[0];
}

export function activePlan(workout: Workout, press: PressChoice): ActiveExercise[] {
  const plan: ActiveExercise[] = [];
  for (const pair of workout.pairs) {
    pair.slots.forEach((slot, index) => {
      plan.push({
        pairId: pair.id,
        slot: `${pair.id}${index + 1}`,
        exercise: resolveSlot(slot, press),
      });
    });
  }
  return plan;
}

export function exercisesUsed(workout: Workout): Prescription[] {
  const list: Prescription[] = [];
  for (const pair of workout.pairs) {
    for (const slot of pair.slots) {
      if (slot.type === "fixed") list.push(slot.exercise);
      else list.push(...slot.options);
    }
  }
  return list;
}

export function findPrescription(workoutId: WorkoutId, exerciseId: ExerciseId): Prescription | null {
  const workout = getWorkout(workoutId);
  for (const pair of workout.pairs) {
    for (const slot of pair.slots) {
      if (slot.type === "fixed" && slot.exercise.id === exerciseId) return slot.exercise;
      if (slot.type === "choice") {
        const match = slot.options.find((option) => option.id === exerciseId);
        if (match) return match;
      }
    }
  }
  return null;
}

export function choiceOptions(workout: Workout): Prescription[] | null {
  for (const pair of workout.pairs) {
    for (const slot of pair.slots) {
      if (slot.type === "choice") return slot.options;
    }
  }
  return null;
}
