/**
 * Pure provably fair Upgrader odds and roll math.
 * Configured with an 88% RTP (12% house edge) so upgrades are genuinely challenging
 * and profitable for the platform while staying 100% transparent to players.
 */

export type UpgraderDirection = 'under' | 'over';

export const UPGRADER_RTP = 0.88; // 88% RTP = 12% house edge
export const UPGRADER_HOUSE_EDGE_PCT = 12;
export const UPGRADER_MIN_CHANCE = 1.0; // 1.00%
export const UPGRADER_MAX_CHANCE = 75.0; // 75.00%
export const UPGRADER_MIN_MULTIPLIER = Number(((UPGRADER_RTP * 100) / UPGRADER_MAX_CHANCE).toFixed(2)); // 1.17x
export const UPGRADER_MAX_MULTIPLIER = Number(((UPGRADER_RTP * 100) / UPGRADER_MIN_CHANCE).toFixed(2)); // 88.00x
export const UPGRADER_MAX_TARGET_PETS = 10;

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

export function computeUpgraderOdds(
  stakeValueRaw: number,
  targetValueRaw: number,
  direction: UpgraderDirection = 'under'
): UpgraderOdds {
  const stakeValue = Math.max(0, Math.round(Number(stakeValueRaw) || 0));
  const targetValue = Math.max(0, Math.round(Number(targetValueRaw) || 0));

  const baseInvalid = (reason: string): UpgraderOdds => ({
    valid: false,
    reason,
    stakeValue,
    targetValue,
    multiplier: 0,
    winChance: 0,
    houseEdgePct: UPGRADER_HOUSE_EDGE_PCT,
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
  const rawChance = (UPGRADER_RTP * 100) / rawMultiplier;
  const winChance = round2(rawChance);
  const multiplier = round2(rawMultiplier);

  if (winChance > UPGRADER_MAX_CHANCE) {
    return baseInvalid(
      `Max win chance is ${UPGRADER_MAX_CHANCE.toFixed(0)}% (at least ${UPGRADER_MIN_MULTIPLIER.toFixed(2)}x).`
    );
  }
  if (winChance < UPGRADER_MIN_CHANCE) {
    return baseInvalid(
      `Min win chance is ${UPGRADER_MIN_CHANCE.toFixed(0)}% (max ${UPGRADER_MAX_MULTIPLIER.toFixed(0)}x).`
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
    houseEdgePct: UPGRADER_HOUSE_EDGE_PCT,
    direction,
    winThreshold,
    minWinningRoll,
    maxWinningRoll,
    rangeLabel,
  };
}

export function computeTargetFromMultiplier(
  stakeValueRaw: number,
  multiplierRaw: number
): number {
  const stake = Math.max(0, Math.round(Number(stakeValueRaw) || 0));
  const mult = Number(multiplierRaw) || 0;
  if (stake <= 0 || mult <= 1) return 0;
  const clampedMult = Math.min(UPGRADER_MAX_MULTIPLIER, Math.max(UPGRADER_MIN_MULTIPLIER, mult));
  return Math.max(stake + 1, Math.round(stake * clampedMult));
}

export function computeTargetFromChance(
  stakeValueRaw: number,
  winChancePctRaw: number
): number {
  const stake = Math.max(0, Math.round(Number(stakeValueRaw) || 0));
  const chance = Number(winChancePctRaw) || 0;
  if (stake <= 0 || chance <= 0) return 0;
  const clampedChance = Math.min(UPGRADER_MAX_CHANCE, Math.max(UPGRADER_MIN_CHANCE, chance));
  const mult = (UPGRADER_RTP * 100) / clampedChance;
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
