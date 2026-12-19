import { formatGems } from '../data/mockData.ts';
import type { GiveawayParticipant, LiveGiveaway, PetItem } from '../types';

export const GIVEAWAY_ENDED_DISPLAY_MS = 10 * 60 * 1000;

function secureGiveawayRandom(): number {
  const arr = new Uint32Array(1);
  globalThis.crypto.getRandomValues(arr);
  return arr[0] / 4294967296;
}

export function formatGiveawayPrizeSummary(
  prizeGems: number,
  prizePets: readonly PetItem[]
): string {
  const parts: string[] = [];
  if (prizePets.length === 1) {
    parts.push(prizePets[0].name);
  } else if (prizePets.length === 2) {
    parts.push(`${prizePets[0].name} + ${prizePets[1].name}`);
  } else if (prizePets.length > 2) {
    parts.push(`${prizePets[0].name} +${prizePets.length - 1} more`);
  }

  const safeGems = Math.max(0, Math.round(Number(prizeGems) || 0));
  if (safeGems > 0) {
    parts.push(`${formatGems(safeGems)} Gems`);
  }

  return parts.length > 0 ? parts.join(' + ') : 'Mystery Prize';
}

export function formatGiveawayCountdown(endsAtMs: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isGiveawayVisibleOnSite(
  giveaway: LiveGiveaway | null | undefined,
  nowMs: number = Date.now()
): giveaway is LiveGiveaway {
  if (!giveaway) return false;
  if (giveaway.status === 'live') return true;
  if (giveaway.status === 'ended') {
    const endedAt = giveaway.endedAtMs || giveaway.endsAtMs || 0;
    return endedAt > 0 && nowMs - endedAt < GIVEAWAY_ENDED_DISPLAY_MS;
  }
  return false;
}

export function pickGiveawayWinner(
  participants: readonly GiveawayParticipant[],
  rng: () => number = secureGiveawayRandom
): GiveawayParticipant | null {
  if (participants.length === 0) return null;
  const idx = Math.min(
    participants.length - 1,
    Math.max(0, Math.floor(rng() * participants.length))
  );
  return participants[idx] || participants[0];
}

export function sanitizeMinWagerGems(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(1_000_000_000_000_000, Math.round(num));
}

export function formatGiveawayWagerRequirement(minWagerGems: number | undefined): string {
  const clean = sanitizeMinWagerGems(minWagerGems);
  if (clean <= 0) return 'No Wager Required (Free)';
  return `Min ${formatGems(clean)} Wagered`;
}

export function checkGiveawayEligibility(
  minWagerGems: number | undefined,
  userTotalWagered: number | undefined
): {
  eligible: boolean;
  requiredGems: number;
  currentWagered: number;
  remainingGems: number;
} {
  const requiredGems = sanitizeMinWagerGems(minWagerGems);
  const currentWagered = Math.max(0, Math.round(Number(userTotalWagered) || 0));
  const remainingGems = Math.max(0, requiredGems - currentWagered);
  return {
    eligible: currentWagered >= requiredGems,
    requiredGems,
    currentWagered,
    remainingGems,
  };
}

