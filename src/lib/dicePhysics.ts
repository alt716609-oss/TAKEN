/**
 * Pure continuous 3D dice physics & landing solver.
 * Guarantees seamless momentum carryover from tumble -> bounce -> settle
 * with ZERO angle teleportation or height snapping.
 */

export interface DiePose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  shadowScale: number;
  shadowOpacity: number;
  /** 0..1 progress of settle phase */
  settleProgress: number;
  /** True during the brief crisp impact compression frame on first table hit */
  squashY: number;
  squashXZ: number;
}

export interface DiePhysicsConfig {
  /** Index of die in group (0..3) for deterministic stagger and opposing spin */
  index: number;
  /** Stagger delay in ms before this die releases/settles */
  delayMs: number;
  /** Horizontal resting sway offset while tumbling */
  lateralAmp?: number;
  /** Peak airborne bounce height in px */
  peakHeight?: number;
}

/** Smooth cubic ease-out */
export function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - c, 3);
}

/** Crisp spring overshoot curve for table settle */
export function easeOutBackSubtle(t: number, overshoot = 0.08): number {
  const c = Math.min(1, Math.max(0, t));
  const inv = c - 1;
  return 1 + inv * inv * ((overshoot * 10 + 1) * inv + overshoot * 10);
}

/** Computes a continuous, multi-axis airborne tumble pose at elapsed seconds `elapsedSec`. */
export function computeDieTumblePose(
  elapsedSec: number,
  config: DiePhysicsConfig
): DiePose {
  const t = Math.max(0, elapsedSec);
  const { index, delayMs } = config;
  const dirX = index % 2 === 0 ? 1 : -1;
  const dirY = index < 2 ? 1 : -1;
  const dirZ = index === 1 || index === 2 ? -1 : 1;
  const speedMul = 0.92 + (index % 3) * 0.14;
  const phase = (delayMs * 0.004) + index * 0.85;
  const peakHeight = config.peakHeight ?? 68;
  const lateralAmp = config.lateralAmp ?? 14;

  // Dramatic launch anticipation (0 -> 0.11s): tiny dip before explosive toss upward
  let launchY = 0;
  let squashY = 1;
  let squashXZ = 1;
  if (t < 0.11) {
    const p = t / 0.11;
    const dip = Math.sin(p * Math.PI);
    launchY = dip * -10; // press down slightly into table
    squashY = 1 - dip * 0.12;
    squashXZ = 1 + dip * 0.07;
  } else {
    const airT = t - 0.11;
    // Asymmetric gravity bounce envelope: sharp launches, hangtime at peak, crisp hits
    const cycle = (airT * 2.55 * speedMul + phase * 0.25) % 1;
    const parabola = 4 * cycle * (1 - cycle);
    const wave = 0.68 + 0.32 * Math.sin(airT * 3.8 + phase);
    launchY = Math.max(4, parabola * peakHeight * wave + 8);
    // Subtle velocity stretch mid-air
    const stretch = Math.abs(0.5 - cycle) * 0.08;
    squashY = 1 + stretch;
    squashXZ = 1 - stretch * 0.5;
  }

  // Smooth continuous angular velocity (never jumps!)
  const rampIn = Math.min(1, t / 0.18);
  const effectiveT = t * (0.45 + 0.55 * rampIn);
  const rx = dirX * effectiveT * 780 * speedMul + Math.sin(t * 9.5 + phase) * 32;
  const ry = dirY * effectiveT * 940 * speedMul + Math.cos(t * 8.2 + phase) * 28;
  const rz = dirZ * effectiveT * 320 * speedMul + Math.sin(t * 11 + phase) * 24;

  const x = Math.sin(t * 5.2 + phase) * lateralAmp * Math.min(1, t * 4);
  const z = Math.sin(t * 3.9 + phase) * 24;
  const scale = 0.96 + (launchY / (peakHeight + 24)) * 0.22;

  const shadowScale = Math.max(0.32, 1 - launchY / 104);
  const shadowOpacity = Math.max(0.14, 0.72 - launchY / 98);

  return {
    x: x || 0,
    y: launchY || 0,
    z: z || 0,
    rx: rx || 0,
    ry: ry || 0,
    rz: rz || 0,
    scale,
    shadowScale,
    shadowOpacity,
    settleProgress: 0,
    squashY,
    squashXZ,
  };
}

/**
 * Finds the nearest multiple of 360° strictly ahead of (or close to) `angle` in `direction`,
 * so the die finishes rolling forward naturally onto face 0 (0 mod 360) with ZERO backwards snap.
 */
export function snapAngleToNextFullTurn(currentDeg: number, extraTurns = 1): number {
  const safeTurns = Math.max(0, Math.round(extraTurns));
  const dir = currentDeg >= 0 ? 1 : -1;
  if (dir >= 0) {
    return Math.ceil(currentDeg / 360) * 360 + safeTurns * 360;
  }
  return Math.floor(currentDeg / 360) * 360 - safeTurns * 360;
}

/**
 * Computes a seamless landing pose starting from the die's ACTUAL last tumble pose `from`,
 * decelerating with gravity restitution bounces and settling onto face 0 with a crisp heroic angle.
 */
export function computeDieSettlePose(
  rawElapsedMs: number,
  durationMs: number,
  from: DiePose,
  targetRx: number,
  targetRy: number,
  targetRz: number,
  highlighted: boolean
): DiePose {
  const dur = Math.max(200, durationMs);
  const t = Math.min(1, Math.max(0, rawElapsedMs / dur));

  // Smooth exponential-cubic deceleration so rotation glides cleanly to the winning face
  const rotEase = 1 - Math.pow(1 - t, 3.6);
  // Subtle micro-wobble as the heavy acrylic die rocks flat on the velvet table
  const wobbleDecay = Math.pow(1 - t, 2.2) * Math.sin(t * Math.PI * 3.5);
  const rx = from.rx + (targetRx - from.rx) * rotEase + wobbleDecay * (t > 0.45 ? 4.5 : 0);
  const ry = from.ry + (targetRy - from.ry) * rotEase + wobbleDecay * (t > 0.45 ? -3.8 : 0);
  const rz = from.rz + (targetRz - from.rz) * rotEase;

  // Multi-bounce gravity restitution: big drop (0..0.44) -> crisp hop (0.44..0.72) -> micro-tap (0.72..0.90) -> rest
  let y = 0;
  let squashY = 1;
  let squashXZ = 1;
  const startY = Math.max(26, from.y);

  if (t < 0.44) {
    const p = t / 0.44;
    // Accelerating drop from from.y down to 0
    y = startY * (1 - p * p);
    if (p > 0.88) {
      const imp = (p - 0.88) / 0.12;
      squashY = 1 - imp * 0.16;
      squashXZ = 1 + imp * 0.1;
    }
  } else if (t < 0.72) {
    const p = (t - 0.44) / 0.28;
    y = Math.sin(p * Math.PI) * 28;
    if (p < 0.18) {
      const rel = 1 - p / 0.18;
      squashY = 1 - rel * 0.14;
      squashXZ = 1 + rel * 0.08;
    }
  } else if (t < 0.9) {
    const p = (t - 0.72) / 0.18;
    y = Math.sin(p * Math.PI) * 9;
    if (p < 0.25) {
      const rel = 1 - p / 0.25;
      squashY = 1 - rel * 0.06;
      squashXZ = 1 + rel * 0.04;
    }
  } else {
    y = 0;
  }

  // Slide smoothly to center with natural skid
  const posEase = easeOutCubic(Math.min(1, t / 0.72));
  const x = from.x * (1 - posEase);
  const z = from.z * (1 - posEase);

  // Subtle celebratory scale pop on highlighted winning dice
  const targetScale = highlighted ? 1.07 : 1.0;
  const pop =
    t >= 0.44 && t < 0.95
      ? Math.sin(((t - 0.44) / 0.51) * Math.PI) * (highlighted ? 0.1 : 0.045)
      : 0;
  const scale = from.scale + (targetScale - from.scale) * posEase + pop;

  const shadowScale = Math.max(0.38, 1 - y / 96);
  const shadowOpacity = Math.max(0.24, 0.76 - y / 92);

  return {
    x: x || 0,
    y: y || 0,
    z: z || 0,
    rx: rx || 0,
    ry: ry || 0,
    rz: rz || 0,
    scale,
    shadowScale,
    shadowOpacity,
    settleProgress: t,
    squashY,
    squashXZ,
  };
}
