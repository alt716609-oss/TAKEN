/**
 * Pure provably fair Upgrader odds and roll math.
 * Defaults to 88% RTP (12% house edge) and supports transparent, server-enforced
 * house edge settings (5%..60%) plus optional Titanic / Gargantuan overrides.
 * Every roll remains 100% honest SHA-256 provably fair with the exact shown odds.
 */

export type UpgraderDirection = 'under' | 'over';
export type UpgraderPresetKey = 'normal' | 'hard' | 'very_hard' | 'extreme';

export const UPGRADER_RTP = 0.88; // Default 88% RTP = 12% house edge
export const UPGRADER_HOUSE_EDGE_PCT = 12;
export const UPGRADER_MIN_HOUSE_EDGE_PCT = 5; // max 95% RTP
export const UPGRADER_MAX_HOUSE_EDGE_PCT = 60; // min 40% RTP
export const UPGRADER_MIN_CHANCE = 1.0; // 1.00%
export const UPGRADER_MAX_CHANCE = 75.0; // 75.00%
export const UPGRADER_MIN_MULTIPLIER = Number(((UPGRADER_RTP * 100) / UPGRADER_MAX_CHANCE).toFixed(2)); // 1.17x
export const UPGRADER_MAX_MULTIPLIER = Number(((UPGRADER_RTP * 100) / UPGRADER_MIN_CHANCE).toFixed(2)); // 88.00x
export const UPGRADER_MAX_TARGET_PETS = 10;

export const UPGRADER_DIFFICULTY_PRESETS: Record<
  UpgraderPresetKey,
  { mode: UpgraderPresetKey; label: string; houseEdgePct: number; description: string }
> = {
  normal: {
    mode: 'normal',
    label: 'Normal',
    houseEdgePct: 12,
    description: 'Standard 88% RTP balance for everyday upgrades.',
  },
  hard: {
    mode: 'hard',
    label: 'Hard',
    houseEdgePct: 25,
    description: 'Tougher 75% RTP odds for stronger house protection.',
  },
  very_hard: {
    mode: 'very_hard',
    label: 'Very Hard',
    houseEdgePct: 35,
    description: 'Challenging 65% RTP — noticeably harder to double up.',
  },
  extreme: {
    mode: 'extreme',
    label: 'Extreme',
    houseEdgePct: 50,
    description: 'Maximum 50% RTP preset for ultra-rare prizes.',
  },
};

export interface UpgraderEdgeSettingsLike {
  houseEdgePct: number;
  titanicHouseEdgePct?: number | null;
  gargantuanHouseEdgePct?: number | null;
}

export interface UpgraderOdds {
  valid: boolean;
  reason?: string;
  stakeValue: number;
  targetValue: number;
  multiplier: number;
  winChance: number; // percentage 1.00..75.00
  houseEdgePct: number;
  direction: UpgraderDirection;
  winThreshold: number; // For 'under': roll < winThreshold; for 'over': roll >= winThreshold
  minWinningRoll: number;
  maxWinningRoll: number;
  rangeLabel: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function clampUpgraderHouseEdgePct(
  raw: unknown,
  fallback: number = UPGRADER_HOUSE_EDGE_PCT
): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return Math.min(
      UPGRADER_MAX_HOUSE_EDGE_PCT,
      Math.max(UPGRADER_MIN_HOUSE_EDGE_PCT, Math.round(fallback))
    );
  }
  return Math.min(
    UPGRADER_MAX_HOUSE_EDGE_PCT,
    Math.max(UPGRADER_MIN_HOUSE_EDGE_PCT, Math.round(num))
  );
}

export function inferUpgraderModeFromEdge(
  houseEdgePct: number
): UpgraderPresetKey | 'custom' {
  const edge = clampUpgraderHouseEdgePct(houseEdgePct);
  if (edge === UPGRADER_DIFFICULTY_PRESETS.normal.houseEdgePct) return 'normal';
  if (edge === UPGRADER_DIFFICULTY_PRESETS.hard.houseEdgePct) return 'hard';
  if (edge === UPGRADER_DIFFICULTY_PRESETS.very_hard.houseEdgePct) return 'very_hard';
  if (edge === UPGRADER_DIFFICULTY_PRESETS.extreme.houseEdgePct) return 'extreme';
  return 'custom';
}

export function resolveEffectiveUpgraderEdge(
  settings: UpgraderEdgeSettingsLike | null | undefined,
  targetPets: ReadonlyArray<{ name?: string; rarity?: string }> = []
): { houseEdgePct: number; appliedTier: 'base' | 'titanic' | 'gargantuan' } {
  const baseEdge = clampUpgraderHouseEdgePct(
    settings?.houseEdgePct,
    UPGRADER_HOUSE_EDGE_PCT
  );
  const titanicOverride =
    settings?.titanicHouseEdgePct != null && Number.isFinite(Number(settings.titanicHouseEdgePct))
      ? clampUpgraderHouseEdgePct(settings.titanicHouseEdgePct, baseEdge)
      : null;
  const gargantuanOverride =
    settings?.gargantuanHouseEdgePct != null &&
    Number.isFinite(Number(settings.gargantuanHouseEdgePct))
      ? clampUpgraderHouseEdgePct(settings.gargantuanHouseEdgePct, baseEdge)
      : null;

  let effective = baseEdge;
  let appliedTier: 'base' | 'titanic' | 'gargantuan' = 'base';

  for (const pet of targetPets) {
    const label = `${pet?.name || ''} ${pet?.rarity || ''}`.toLowerCase();
    const isGarg = /\bgargantuan\b/.test(label);
    const isTit = !isGarg && /\btitanic\b/.test(label);
    if (isGarg && gargantuanOverride !== null && gargantuanOverride > effective) {
      effective = gargantuanOverride;
      appliedTier = 'gargantuan';
    } else if (isTit && titanicOverride !== null && titanicOverride > effective) {
      effective = titanicOverride;
      appliedTier = 'titanic';
    }
  }

  return { houseEdgePct: effective, appliedTier };
}

export function computeUpgraderRtp(houseEdgePct: number = UPGRADER_HOUSE_EDGE_PCT): number {
  const clamped = clampUpgraderHouseEdgePct(houseEdgePct);
  return (100 - clamped) / 100;
}

export function computeUpgraderMultiplierBounds(
  houseEdgePct: number = UPGRADER_HOUSE_EDGE_PCT
): { minMultiplier: number; maxMultiplier: number } {
  const rtp = computeUpgraderRtp(houseEdgePct);
  return {
    minMultiplier: Number(((rtp * 100) / UPGRADER_MAX_CHANCE).toFixed(2)),
    maxMultiplier: Number(((rtp * 100) / UPGRADER_MIN_CHANCE).toFixed(2)),
  };
}

export function computeUpgraderOdds(
  stakeValueRaw: number,
  targetValueRaw: number,
  direction: UpgraderDirection = 'under',
  houseEdgePctRaw: number = UPGRADER_HOUSE_EDGE_PCT
): UpgraderOdds {
  const stakeValue = Math.max(0, Math.round(Number(stakeValueRaw) || 0));
  const targetValue = Math.max(0, Math.round(Number(targetValueRaw) || 0));
  const houseEdgePct = clampUpgraderHouseEdgePct(houseEdgePctRaw);
  const rtp = computeUpgraderRtp(houseEdgePct);
  const { minMultiplier, maxMultiplier } = computeUpgraderMultiplierBounds(houseEdgePct);

  const baseInvalid = (reason: string): UpgraderOdds => ({
    valid: false,
    reason,
    stakeValue,
    targetValue,
    multiplier: 0,
    winChance: 0,
    houseEdgePct,
    direction,
    winThreshold: direction === 'under' ? 0 : 100,
    minWinningRoll: 0,
    maxWinningRoll: 0,
    rangeLabel: '—',
  });

  if (stakeValue <= 0) return baseInvalid('Add gems or pets to your stake.');
  if (targetValue <= 0) return baseInvalid('Pick a target or multiplier.');
  if (targetValue <= stakeValue) {
    return baseInvalid('Target value must be higher than your stake.');
  }

  const rawMultiplier = targetValue / stakeValue;
  const rawChance = (rtp * 100) / rawMultiplier;
  const winChance = round2(rawChance);
  const multiplier = round2(rawMultiplier);

  if (winChance > UPGRADER_MAX_CHANCE) {
    return baseInvalid(
      `Max win chance is ${UPGRADER_MAX_CHANCE.toFixed(0)}% (at least ${Math.max(1.01, minMultiplier).toFixed(2)}x).`
    );
  }
  if (winChance < UPGRADER_MIN_CHANCE) {
    return baseInvalid(
      `Min win chance is ${UPGRADER_MIN_CHANCE.toFixed(0)}% (max ${maxMultiplier.toFixed(0)}x).`
    );
  }

  const winThreshold =
    direction === 'under' ? winChance : round2(100 - winChance);
  const minWinningRoll = direction === 'under' ? 0 : winThreshold;
  const maxWinningRoll =
    direction === 'under' ? round2(Math.max(0, winChance - 0.01)) : 99.99;

  const rangeLabel =
    direction === 'under'
      ? `0.00 – ${maxWinningRoll.toFixed(2)}`
      : `${minWinningRoll.toFixed(2)} – 99.99`;

  return {
    valid: true,
    stakeValue,
    targetValue,
    multiplier,
    winChance,
    houseEdgePct,
    direction,
    winThreshold,
    minWinningRoll,
    maxWinningRoll,
    rangeLabel,
  };
}

export function computeTargetFromMultiplier(
  stakeValueRaw: number,
  multiplierRaw: number,
  houseEdgePctRaw: number = UPGRADER_HOUSE_EDGE_PCT
): number {
  const stake = Math.max(0, Math.round(Number(stakeValueRaw) || 0));
  const mult = Number(multiplierRaw) || 0;
  if (stake <= 0 || mult <= 1) return 0;
  const { minMultiplier, maxMultiplier } = computeUpgraderMultiplierBounds(houseEdgePctRaw);
  const clampedMult = Math.min(maxMultiplier, Math.max(Math.max(1.01, minMultiplier), mult));
  return Math.max(stake + 1, Math.round(stake * clampedMult));
}

export function computeTargetFromChance(
  stakeValueRaw: number,
  winChancePctRaw: number,
  houseEdgePctRaw: number = UPGRADER_HOUSE_EDGE_PCT
): number {
  const stake = Math.max(0, Math.round(Number(stakeValueRaw) || 0));
  const chance = Number(winChancePctRaw) || 0;
  if (stake <= 0 || chance <= 0) return 0;
  const rtp = computeUpgraderRtp(houseEdgePctRaw);
  const clampedChance = Math.min(UPGRADER_MAX_CHANCE, Math.max(UPGRADER_MIN_CHANCE, chance));
  const mult = (rtp * 100) / clampedChance;
  if (mult <= 1) return 0;
  return Math.max(stake + 1, Math.round(stake * mult));
}

/**
 * Maps a SHA-256 hex digest deterministically to [0.00, 99.99] with 2 decimals.
 */
export function computeRollFromSeedHex(hexDigest: string): number {
  const clean = (hexDigest || '').replace(/[^0-9a-fA-F]/g, '');
  if (clean.length < 8) return 0;
  const bucket = parseInt(clean.slice(0, 8), 16) >>> 0;
  return (bucket % 10000) / 100;
}

/**
 * Evaluates whether a roll in [0.00, 99.99] wins for a given winChance and direction.
 */
export function evaluateUpgraderOutcome(
  roll: number,
  winChance: number,
  direction: UpgraderDirection
): boolean {
  const r = round2(Math.min(99.99, Math.max(0, roll)));
  const c = round2(Math.min(UPGRADER_MAX_CHANCE, Math.max(0, winChance)));
  if (c <= 0) return false;
  if (direction === 'under') {
    return r < c;
  }
  const threshold = round2(100 - c);
  return r >= threshold;
}

/**
 * Computes the clockwise dial rotation angle (degrees from 12 o'clock)
 * so the pointer lands smoothly on `roll` (0..100).
 */
export function computeNeedleStopAngle(roll: number, spinTurns = 6): number {
  const clampedRoll = Math.min(99.99, Math.max(0, roll));
  return spinTurns * 360 + (clampedRoll / 100) * 360;
}

/**
 * Pure smooth deceleration curve for the Upgrader dial spin.
 * Maps elapsed progress [0, 1] -> { angleDeg, liveRoll, easedProgress, velocityNorm }.
 * Uses quintic ease-out with a subtle suspenseful tail crawl so the final stop feels weighty.
 */
export function computeUpgraderSpinFrame(
  rawProgress: number,
  startAngleDeg: number,
  targetAngleDeg: number,
  finalRoll: number
): { angleDeg: number; liveRoll: number; eased: number; velocityNorm: number } {
  const t = Math.min(1, Math.max(0, rawProgress));
  if (t >= 1) {
    return {
      angleDeg: targetAngleDeg,
      liveRoll: Math.min(99.99, Math.max(0, round2(finalRoll))),
      eased: 1,
      velocityNorm: 0,
    };
  }
  // Dramatic fast launch -> long hypnotic deceleration -> crisp hairline settle
  const inv = 1 - t;
  const eased = 1 - Math.pow(inv, 4.4);
  const angleDeg = startAngleDeg + (targetAngleDeg - startAngleDeg) * eased;
  const normalized = ((angleDeg % 360) + 360) % 360;
  const liveRoll = round2(Math.min(99.99, (normalized / 360) * 100));
  const velocityNorm = Math.min(1, Math.pow(inv, 2.2));
  return { angleDeg, liveRoll, eased, velocityNorm };
}

