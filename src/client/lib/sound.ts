/**
 * Synthesized mechanical desk & press-stamp sound cues using Web Audio API.
 * Zero external audio files; gracefully no-ops if AudioContext is unavailable or muted.
 */

let audioCtx: AudioContext | null = null;
let muted = false;

function getContext(): AudioContext | null {
  if (muted || typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundMuted(): boolean {
  return muted;
}

export function toggleSoundMuted(): boolean {
  muted = !muted;
  return muted;
}

function playTone(freq: number, durationSec: number, type: OscillatorType, gainPeak: number, delaySec = 0): void {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // Ignore audio errors in restricted iframes
  }
}

export function playClickSound(): void {
  playTone(520, 0.045, "triangle", 0.05);
}

export function playCorrectSound(comboLevel: number): void {
  const lift = Math.min(comboLevel, 4) * 45;
  playTone(523.25 + lift, 0.11, "triangle", 0.09, 0);
  playTone(659.25 + lift, 0.16, "triangle", 0.09, 0.07);
}

export function playWrongSound(): void {
  playTone(210, 0.12, "sawtooth", 0.05, 0);
  playTone(165, 0.16, "sawtooth", 0.05, 0.08);
}

export function playCasefileCompleteSound(): void {
  playTone(440, 0.12, "triangle", 0.08, 0);
  playTone(554.37, 0.12, "triangle", 0.08, 0.09);
  playTone(659.25, 0.22, "triangle", 0.09, 0.18);
}
