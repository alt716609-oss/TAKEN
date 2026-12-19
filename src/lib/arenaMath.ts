import type {
  DiceColor,
  DuelRound,
  DuelRoundRoll,
  JackpotEntry,
  PetItem,
} from '../types';

export const PVP_TAX_RATE = 0.05; // 5% PvP fee → Owner-only Tax Inventory
export const FAIR_WIN_CHANCE = 0.5; // Strict unbiased 50/50, zero pattern
export const STREAMER_WIN_CHANCE = 0.7; // Streamer Mode win chance: 70/30

export function resolveBinaryOutcome(params: {
  forceWin?: boolean;
  isStreamer?: boolean;
  rng?: () => number;
}): boolean {
  if (params.forceWin) return true;
  const rng = params.rng || secureRandom;
  const chance = params.isStreamer ? STREAMER_WIN_CHANCE : FAIR_WIN_CHANCE;
  return rng() < chance;
}

export const DICE_COLORS: readonly DiceColor[] = [
  'Red',
  'Green',
  'Purple',
  'Blue',
  'Gold',
  'Cyan',
] as const;

export interface PvpTaxSplit {
  winnerGems: number;
  taxGems: number;
  winnerPets: PetItem[];
  taxPets: PetItem[];
  totalPotValue: number;
  taxValue: number;
}

/**
 * Computes PvP winnings payout and 5% house tax split for a completed PvP match.
 * Zero house bets: the site only collects the PvP tax into the Owner-only Tax Inventory.
 */
export function computePvpTaxSplit(
  totalGemPot: number,
  allPetPot: PetItem[],
  taxRate: number = PVP_TAX_RATE
): PvpTaxSplit {
  const safeGems = Math.max(0, Math.round(Number(totalGemPot) || 0));
  const safeRate = Math.min(0.2, Math.max(0, taxRate));
  const petsValue = allPetPot.reduce((acc, p) => acc + Math.max(0, Math.round(p.value || 0)), 0);
  const totalPotValue = safeGems + petsValue;

  const targetTaxValue = Math.floor(totalPotValue * safeRate);
  const taxGems =
    safeGems > 0 && targetTaxValue > 0 ? Math.min(safeGems, targetTaxValue) : 0;
  const winnerGems = Math.max(0, safeGems - taxGems);

  let winnerPets = [...allPetPot];
  const taxPets: PetItem[] = [];

  if (taxGems < targetTaxValue && allPetPot.length >= 3 && totalPotValue > 0) {
    let minIdx = -1;
    let minVal = Number.POSITIVE_INFINITY;
    for (let i = 0; i < allPetPot.length; i++) {
      const v = Math.max(0, Math.round(allPetPot[i].value || 0));
      if (v > 0 && v < minVal) {
        minVal = v;
        minIdx = i;
      }
    }
    const maxSinglePetTax = Math.floor(totalPotValue * 0.12);
    if (minIdx !== -1 && minVal <= maxSinglePetTax) {
      taxPets.push(allPetPot[minIdx]);
      winnerPets = allPetPot.filter((_, idx) => idx !== minIdx);
    }
  }

  const taxValue = taxGems + taxPets.reduce((acc, p) => acc + Math.max(0, Math.round(p.value || 0)), 0);
  return {
    winnerGems,
    taxGems,
    winnerPets,
    taxPets,
    totalPotValue,
    taxValue,
  };
}

export interface MatchPayoutSummary {
  grossPotValue: number;
  taxValue: number;
  netWinnerTotal: number;
  split: PvpTaxSplit;
}

export function computeMatchPayoutSummary(
  totalGemPot: number,
  allPetPot: PetItem[]
): MatchPayoutSummary {
  const split = computePvpTaxSplit(totalGemPot, allPetPot);
  const netWinnerTotal = Math.max(0, split.totalPotValue - split.taxValue);
  return {
    grossPotValue: split.totalPotValue,
    taxValue: split.taxValue,
    netWinnerTotal,
    split,
  };
}

/**
 * Cryptographically strong uniform float in [0, 1).
 * Falls back to Math.random only in environments without Web Crypto.
 */
export function secureRandom(): number {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

function rollDiePip(rng: () => number): number {
  return Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1));
}

function rollDieColor(rng: () => number): DiceColor {
  const idx = Math.min(DICE_COLORS.length - 1, Math.max(0, Math.floor(rng() * DICE_COLORS.length)));
  return DICE_COLORS[idx];
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pickRemainingColors(taken: readonly DiceColor[]): [DiceColor, DiceColor] {
  const takenSet = new Set(taken);
  const avail = DICE_COLORS.filter((c) => !takenSet.has(c));
  if (avail.length >= 2) return [avail[0], avail[1]];
  if (avail.length === 1) return [avail[0], DICE_COLORS.find((c) => c !== avail[0]) || 'Blue'];
  return ['Purple', 'Blue'];
}

/**
 * Generates one complete auto-rolled Classic Dice Duel round (2v2 highest sum, re-rolls ties).
 */
export function rollClassicDuelRound(
  roundNumber: number,
  rng: () => number = secureRandom
): DuelRound {
  const rolls: DuelRoundRoll[] = [];
  for (let attempt = 1; attempt <= 6; attempt++) {
    const l1 = rollDiePip(rng);
    const l2 = rollDiePip(rng);
    const r1 = rollDiePip(rng);
    const r2 = rollDiePip(rng);
    const leftSum = l1 + l2;
    const rightSum = r1 + r2;

    if (leftSum !== rightSum) {
      const winner: 'left' | 'right' = leftSum > rightSum ? 'left' : 'right';
      rolls.push({
        rollNumber: attempt,
        leftValues: [l1, l2],
        rightValues: [r1, r2],
        winner,
      });
      return { roundNumber, rolls, roundWinner: winner };
    }

    if (attempt < 6) {
      rolls.push({
        rollNumber: attempt,
        leftValues: [l1, l2],
        rightValues: [r1, r2],
        winner: 'tie',
      });
    } else {
      const winner: 'left' | 'right' = rng() < 0.5 ? 'left' : 'right';
      rolls.push({
        rollNumber: attempt,
        leftValues: [l1, l2],
        rightValues: [r1, r2],
        winner,
      });
      return { roundNumber, rolls, roundWinner: winner };
    }
  }

  return {
    roundNumber,
    rolls,
    roundWinner: rng() < 0.5 ? 'left' : 'right',
  };
}

/**
 * Generates one complete auto-rolled Color Dice Duel round.
 * Four colored arena dice are rolled each turn; each die matching a player's 2 picked colors
 * scores 1 hit for that player. Higher hit count wins the round (ties auto-reroll).
 */
export function rollColorDuelRound(
  roundNumber: number,
  leftColors: readonly DiceColor[],
  rightColors: readonly DiceColor[],
  rng: () => number = secureRandom
): DuelRound {
  const leftSet = new Set(leftColors);
  const rightSet = new Set(rightColors);
  const rolls: DuelRoundRoll[] = [];

  for (let attempt = 1; attempt <= 10; attempt++) {
    const c1 = rollDieColor(rng);
    const c2 = rollDieColor(rng);
    const c3 = rollDieColor(rng);
    const c4 = rollDieColor(rng);
    const rolledColors: DiceColor[] = [c1, c2, c3, c4];

    const p1 = rollDiePip(rng);
    const p2 = rollDiePip(rng);
    const p3 = rollDiePip(rng);
    const p4 = rollDiePip(rng);

    const leftHits = rolledColors.filter((c) => leftSet.has(c)).length;
    const rightHits = rolledColors.filter((c) => rightSet.has(c)).length;

    if (leftHits !== rightHits) {
      const winner: 'left' | 'right' = leftHits > rightHits ? 'left' : 'right';
      rolls.push({
        rollNumber: attempt,
        leftValues: [p1, p2],
        rightValues: [p3, p4],
        rolledColors,
        leftHits,
        rightHits,
        winner,
      });
      return { roundNumber, rolls, roundWinner: winner };
    }

    if (attempt < 10) {
      rolls.push({
        rollNumber: attempt,
        leftValues: [p1, p2],
        rightValues: [p3, p4],
        rolledColors,
        leftHits,
        rightHits,
        winner: 'tie',
      });
    } else {
      const winner: 'left' | 'right' = rng() < 0.5 ? 'left' : 'right';
      rolls.push({
        rollNumber: attempt,
        leftValues: [p1, p2],
        rightValues: [p3, p4],
        rolledColors,
        leftHits,
        rightHits,
        winner,
      });
      return { roundNumber, rolls, roundWinner: winner };
    }
  }

  return {
    roundNumber,
    rolls,
    roundWinner: rng() < 0.5 ? 'left' : 'right',
  };
}

/**
 * Decides the per-round target when Owner Force Win is active.
 * Guarantees 100/0 overall match win for forcedSide while letting earlier rounds
 * roll naturally (random 3-0, 3-1, 3-2 / 5-0..5-4 outcomes in unpredictable order).
 */
export function pickRandomForcedRoundTarget(
  leftScore: number,
  rightScore: number,
  firstTo: number,
  forcedSide: 'left' | 'right',
  rng: () => number = secureRandom
): 'left' | 'right' | null {
  const oppScore = forcedSide === 'left' ? rightScore : leftScore;
  if (oppScore >= firstTo - 1) {
    // Opponent is on match point: lock the round for the forced winner so they never lose
    return forcedSide;
  }
  // Mostly pure 50/50 natural rolls, with a mild randomized tilt so matches don't all drag to 3-2
  return rng() < 0.25 ? forcedSide : null;
}

/**
 * Rolls one duel round, optionally targeting a specific side via CSPRNG rejection sampling.
 * Even in extreme fallback edge cases (e.g. overlapping picked colors), every pip and color
 * order is randomized so Force Win never repeats identical canned rolls.
 */
export function rollForcedDuelRound(
  roundNumber: number,
  mode: 'classic' | 'color',
  targetSide: 'left' | 'right' | null,
  leftColors: readonly DiceColor[],
  rightColors: readonly DiceColor[],
  rng: () => number = secureRandom
): DuelRound {
  if (!targetSide) {
    return mode === 'color'
      ? rollColorDuelRound(roundNumber, leftColors, rightColors, rng)
      : rollClassicDuelRound(roundNumber, rng);
  }

  if (mode === 'classic') {
    for (let i = 0; i < 240; i++) {
      const candidate = rollClassicDuelRound(roundNumber, rng);
      if (candidate.roundWinner === targetSide) {
        return candidate;
      }
    }

    // Randomized non-repeating fallback (different pairs every time)
    const highSum = 8 + Math.floor(rng() * 5); // 8..12
    const lowSum = 2 + Math.floor(rng() * Math.max(1, highSum - 3)); // 2..(highSum-2)
    const splitSum = (sum: number): [number, number] => {
      const minA = Math.max(1, sum - 6);
      const maxA = Math.min(6, sum - 1);
      const a = minA + Math.floor(rng() * (maxA - minA + 1));
      return rng() < 0.5 ? [a, sum - a] : [sum - a, a];
    };
    const winPair = splitSum(highSum);
    const losePair = splitSum(lowSum);
    return {
      roundNumber,
      rolls: [
        {
          rollNumber: 1,
          leftValues: targetSide === 'left' ? winPair : losePair,
          rightValues: targetSide === 'right' ? winPair : losePair,
          winner: targetSide,
        },
      ],
      roundWinner: targetSide,
    };
  }

  for (let i = 0; i < 240; i++) {
    const candidate = rollColorDuelRound(roundNumber, leftColors, rightColors, rng);
    if (candidate.roundWinner === targetSide) {
      return candidate;
    }
  }

  const targetColors = targetSide === 'left' ? leftColors : rightColors;
  const oppColors = targetSide === 'left' ? rightColors : leftColors;
  const exclusiveTargets = targetColors.filter((c) => !oppColors.includes(c));
  const targetPool = exclusiveTargets.length > 0 ? exclusiveTargets : [...targetColors];
  const neutralPool = DICE_COLORS.filter(
    (c) => !leftColors.includes(c) && !rightColors.includes(c)
  );
  const pickFrom = (arr: readonly DiceColor[], fallback: DiceColor): DiceColor =>
    arr.length > 0 ? arr[Math.floor(rng() * arr.length)] : fallback;

  const winHitsDesired = rng() < 0.55 ? 2 : 3;
  const rawColors: DiceColor[] = [];
  for (let i = 0; i < winHitsDesired; i++) {
    rawColors.push(pickFrom(targetPool, targetColors[0] || 'Red'));
  }
  while (rawColors.length < 4) {
    rawColors.push(pickFrom(neutralPool, pickFrom(DICE_COLORS, 'Gold')));
  }
  const rolledColors = shuffleWithRng(rawColors, rng);
  const leftSet = new Set(leftColors);
  const rightSet = new Set(rightColors);
  const leftHits = rolledColors.filter((c) => leftSet.has(c)).length;
  const rightHits = rolledColors.filter((c) => rightSet.has(c)).length;

  return {
    roundNumber,
    rolls: [
      {
        rollNumber: 1,
        leftValues: [rollDiePip(rng), rollDiePip(rng)],
        rightValues: [rollDiePip(rng), rollDiePip(rng)],
        rolledColors,
        leftHits,
        rightHits,
        winner: targetSide,
      },
    ],
    roundWinner: targetSide,
  };
}

export function pickWeightedJackpotWinner(
  entries: JackpotEntry[],
  rng: () => number = secureRandom
): JackpotEntry {
  if (entries.length === 0) {
    throw new Error('Cannot draw winner from empty Jackpot pot.');
  }
  const total = entries.reduce((acc, e) => acc + Math.max(0, e.wagerValue), 0);
  let ticket = rng() * total;
  for (const e of entries) {
    ticket -= Math.max(0, e.wagerValue);
    if (ticket <= 0) return e;
  }
  return entries[entries.length - 1];
}

const VARIANT_PREFIX_RE = /^(golden |rainbow |shiny )/i;

export function filterAndSortRapPets(
  pets: PetItem[],
  search: string,
  rarity: 'All' | 'Gargantuan' | 'Titanic' | 'Huge' | 'Exclusive'
): PetItem[] {
  const q = search.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const wantsVariant = tokens.some(
    (t) => t === 'golden' || t === 'rainbow' || t === 'shiny'
  );

  const filtered = pets.filter((p) => {
    if (rarity !== 'All' && p.rarity !== rarity) return false;
    if (tokens.length > 0) {
      const nameLower = p.name.toLowerCase();
      const rarityLower = p.rarity.toLowerCase();
      for (const token of tokens) {
        if (!nameLower.includes(token) && !rarityLower.includes(token)) {
          return false;
        }
      }
    }
    return true;
  });

  if (tokens.length === 0) {
    return filtered.sort((a, b) => {
      const aIsBase = !VARIANT_PREFIX_RE.test(a.name);
      const bIsBase = !VARIANT_PREFIX_RE.test(b.name);
      if (aIsBase !== bIsBase) return aIsBase ? -1 : 1;
      return b.value - a.value || a.name.localeCompare(b.name);
    });
  }

  const scorePet = (p: PetItem): number => {
    const lower = p.name.toLowerCase();
    const isBase = !VARIANT_PREFIX_RE.test(p.name);
    let score = 0;
    if (lower === q) score += 1000;
    else if (
      lower === `huge ${q}` ||
      lower === `titanic ${q}` ||
      lower === `gargantuan ${q}`
    ) {
      score += 850;
    } else if (lower.startsWith(q)) {
      score += 500;
    } else if (
      lower.startsWith(`huge ${q}`) ||
      lower.startsWith(`titanic ${q}`) ||
      lower.startsWith(`gargantuan ${q}`)
    ) {
      score += 400;
    }
    if (!wantsVariant && isBase) score += 250;
    if (p.rarity === 'Gargantuan' || p.rarity === 'Titanic' || p.rarity === 'Huge') {
      score += 60;
    }
    return score;
  };

  return filtered.sort((a, b) => {
    const diff = scorePet(b) - scorePet(a);
    if (diff !== 0) return diff;
    return b.value - a.value || a.name.localeCompare(b.name);
  });
}

export interface LevelProgress {
  level: number;
  xpPercent: number;
  currentLevelThreshold: number;
  nextLevelThreshold: number;
  remainingToNext: number;
}

/**
 * Computes player level and XP progress dynamically from totalWagered (Gems/RAP),
 * keeping Firestore level/xpPercent fields rule-compliant while giving live progression.
 */
export function computeLevelProgress(totalWagered: number): LevelProgress {
  const safe = Math.max(0, Math.floor(Number(totalWagered) || 0));
  if (safe <= 0) {
    return {
      level: 1,
      xpPercent: 0,
      currentLevelThreshold: 0,
      nextLevelThreshold: 5_000_000,
      remainingToNext: 5_000_000,
    };
  }

  let level = 1;
  let threshold = 0;
  let step = 5_000_000;
  while (level < 200 && safe >= threshold + step) {
    threshold += step;
    level += 1;
    step = Math.round(step * 1.25);
  }

  const nextThreshold = threshold + step;
  const span = Math.max(1, nextThreshold - threshold);
  const progress = Math.max(0, safe - threshold);
  const xpPercent = level >= 200 ? 100 : Math.min(99, Math.floor((progress / span) * 100));
  const remainingToNext = level >= 200 ? 0 : Math.max(0, nextThreshold - safe);

  return {
    level,
    xpPercent,
    currentLevelThreshold: threshold,
    nextLevelThreshold: nextThreshold,
    remainingToNext,
  };
}
