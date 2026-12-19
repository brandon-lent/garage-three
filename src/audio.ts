import type { CueKind } from "./types";

type AudioCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
let unlocked = false;
let lastKey = "";
let lastAt = 0;

const listeners = new Set<(kind: CueKind) => void>();

function ctor(): AudioCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as typeof window & { webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function getCtx(): AudioContext | null {
  if (ctx) return ctx;
  const AudioContextCtor = ctor();
  if (!AudioContextCtor) return null;
  ctx = new AudioContextCtor();
  return ctx;
}

/**
 * iOS Safari will not play a later chime unless the AudioContext is created
 * and resumed inside a user gesture. Call this from pointerdown / the tap
 * that starts a timer.
 */
function wake(context: AudioContext): void {
  // iOS reports "interrupted" (not just "suspended") after a call, Siri, or backgrounding.
  if (context.state !== "running") void context.resume().catch(() => {});
}

/** Resume an already-created context (e.g. when the app comes back to the foreground). */
export function resumeAudio(): void {
  if (ctx) wake(ctx);
}

export function unlockAudio(): void {
  let context: AudioContext | null = null;
  try {
    context = getCtx();
  } catch {
    return;
  }
  if (!context) return;
  wake(context);
  if (unlocked) return;
  const buffer = context.createBuffer(1, 1, 22050);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  try {
    source.start(0);
  } catch {
    // A second unlock in the same gesture can throw. The context is still live.
  }
  unlocked = true;
}

function tone(context: AudioContext, when: number, freq: number, duration: number, peak = 0.22): void {
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, when);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(peak, when + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  osc.connect(gain);
  gain.connect(context.destination);
  osc.start(when);
  osc.stop(when + duration + 0.03);
}

function sound(kind: CueKind): void {
  const context = getCtx();
  if (!context) return;
  wake(context);
  const now = context.currentTime + 0.01;
  if (kind === "rest-done") {
    tone(context, now, 880, 0.12, 0.2);
    tone(context, now + 0.15, 1318, 0.2, 0.22);
  } else if (kind === "carry-go") {
    tone(context, now, 523, 0.1, 0.2);
    tone(context, now + 0.12, 784, 0.16, 0.22);
  } else if (kind === "carry-stop") {
    tone(context, now, 494, 0.16, 0.22);
    tone(context, now + 0.18, 370, 0.26, 0.2);
  } else {
    tone(context, now, 660, 0.14, 0.2);
  }
}

function vibrate(kind: CueKind): void {
  const pattern =
    kind === "rest-done"
      ? [120, 60, 120]
      : kind === "carry-go"
        ? [70]
        : kind === "carry-stop"
          ? [180, 70, 180]
          : [80, 40, 80];
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate(pattern);
  }
}

export function playCue(kind: CueKind): void {
  const now = Date.now();
  if (lastKey === kind && now - lastAt < 400) return;
  lastKey = kind;
  lastAt = now;
  try {
    sound(kind);
  } catch {
    // Audio is optional. The visual cue still lands.
  }
  try {
    vibrate(kind);
  } catch {
    // Vibration isn't available on every browser.
  }
  listeners.forEach((listener) => listener(kind));
}

export function onCue(listener: (kind: CueKind) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetCueDedupe(): void {
  lastKey = "";
  lastAt = 0;
}
