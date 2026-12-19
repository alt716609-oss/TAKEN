// Synthesized Web Audio API sound effects for 99flip arena interactions.

const SFX_STORAGE_KEY = 'ps99flip_sfx_muted';

let audioCtx: AudioContext | null = null;
let muted = false;

try {
  if (typeof window !== 'undefined') {
    muted = window.localStorage.getItem(SFX_STORAGE_KEY) === '1';
  }
} catch {
  // Ignore storage restrictions
}

export function isSfxMuted(): boolean {
  return muted;
}

export function setSfxMuted(nextMuted: boolean): boolean {
  muted = Boolean(nextMuted);
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SFX_STORAGE_KEY, muted ? '1' : '0');
    }
  } catch {
    // Ignore storage restrictions
  }
  return muted;
}

function getCtx(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    try {
      audioCtx = new AudioContextClass();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationMs: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.06,
  delaySec = 0,
  freqEnd?: number
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (freqEnd) {
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + durationMs / 1000);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationMs / 1000 + 0.02);
}

export function playClick(): void {
  playTone(540, 55, 'triangle', 0.035, 0, 410);
}

export function playDiceClatter(): void {
  playTone(320, 48, 'square', 0.03, 0, 190);
  playTone(430, 45, 'square', 0.028, 0.07, 230);
  playTone(290, 55, 'square', 0.03, 0.14, 165);
  playTone(380, 50, 'triangle', 0.032, 0.22, 210);
}

export function playCoinTick(step = 0): void {
  const base = 760 + Math.min(step, 8) * 55;
  playTone(base, 48, 'sine', 0.04, 0, base * 1.18);
}

export function playWinFanfare(): void {
  playTone(523.25, 130, 'triangle', 0.065, 0);
  playTone(659.25, 140, 'triangle', 0.065, 0.08);
  playTone(783.99, 170, 'triangle', 0.065, 0.16);
  playTone(1046.5, 290, 'sine', 0.07, 0.24);
}

export function playLossThud(): void {
  playTone(250, 160, 'sawtooth', 0.04, 0, 160);
  playTone(175, 240, 'sawtooth', 0.035, 0.11, 110);
}

export function playGemGrant(): void {
  playTone(880, 100, 'sine', 0.055, 0);
  playTone(1174.66, 120, 'sine', 0.055, 0.06);
  playTone(1567.98, 220, 'sine', 0.05, 0.12);
}

export function playSuccessChime(): void {
  playTone(660, 110, 'triangle', 0.055, 0);
  playTone(990, 180, 'sine', 0.055, 0.08);
}
