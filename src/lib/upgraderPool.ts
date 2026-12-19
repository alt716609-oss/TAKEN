import type { PetItem } from '../types';

export type UpgraderAllowedRarity = 'Gargantuan' | 'Titanic' | 'Huge';

export const UPGRADER_ALLOWED_RARITIES: readonly UpgraderAllowedRarity[] = [
  'Gargantuan',
  'Titanic',
  'Huge',
] as const;

/**
 * Strictly classifies a pet into Gargantuan / Titanic / Huge or returns null
 * for anything smaller than Huge (Exclusive, Mythical, Legendary, Basic, etc.).
 * Checks the pet name first so callers cannot spoof a smaller pet by passing rarity='Huge'.
 */
export function classifyUpgraderPetTier(
  name: string,
  rarity?: string
): UpgraderAllowedRarity | null {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName) return null;

  if (/\bgargantuan\b/i.test(cleanName)) return 'Gargantuan';
  if (/\btitanic\b/i.test(cleanName)) return 'Titanic';
  if (/\bhuge\b/i.test(cleanName)) return 'Huge';

  // Reject anything that does not explicitly identify as Huge, Titanic, or Gargantuan.
  // Also reject explicit non-eligible rarity hints defensively.
  if (rarity && !UPGRADER_ALLOWED_RARITIES.includes(rarity as UpgraderAllowedRarity)) {
    return null;
  }
  return null;
}

export function isAllowedUpgraderPet(pet: { name?: string; rarity?: string } | null | undefined): boolean {
  if (!pet) return false;
  return classifyUpgraderPetTier(pet.name || '', pet.rarity) !== null;
}

export function filterAllowedUpgraderPets<T extends { name: string; rarity?: string; value?: number }>(
  pets: T[],
  query = '',
  rarityFilter: 'All' | UpgraderAllowedRarity = 'All'
): T[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return pets
    .filter((pet) => {
      const tier = classifyUpgraderPetTier(pet.name, pet.rarity);
      if (!tier) return false;
      if ((Number(pet.value) || 0) <= 0) return false;
      if (rarityFilter !== 'All' && tier !== rarityFilter) return false;
      if (tokens.length > 0) {
        const hay = pet.name.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      }
      return true;
    })
    .sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0));
}

export interface UpgraderStockPetEntry extends PetItem {
  stockId: string;
  addedAtMs: number;
  addedBy?: string;
}

export interface GroupedUpgraderStockPet {
  groupKey: string;
  sample: UpgraderStockPetEntry;
  stockIds: string[];
  quantity: number;
}

export function groupUpgraderPoolPets(pets: UpgraderStockPetEntry[]): GroupedUpgraderStockPet[] {
  const map = new Map<string, GroupedUpgraderStockPet>();
  for (const pet of pets) {
    const key = `${pet.name.trim().toLowerCase()}|${Math.round(pet.value || 0)}|${pet.rarity}`;
    const existing = map.get(key);
    if (existing) {
      existing.stockIds.push(pet.stockId);
      existing.quantity += 1;
    } else {
      map.set(key, {
        groupKey: key,
        sample: pet,
        stockIds: [pet.stockId],
        quantity: 1,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.sample.value - a.sample.value);
}

export function validateUpgraderPoolAvailability(
  pool: { gems: number; pets: UpgraderStockPetEntry[] },
  targetGemsRaw: number,
  targetPets: Array<{ id?: string; stockId?: string; name: string; value: number }>
): { ok: boolean; error?: string; matchedStockIds: string[] } {
  const poolGems = Math.max(0, Math.round(Number(pool?.gems) || 0));
  const poolPets = Array.isArray(pool?.pets) ? pool.pets : [];
  const targetGems = Math.max(0, Math.round(Number(targetGemsRaw) || 0));

  if (targetGems > 0 && targetPets.length === 0) {
    if (poolGems <= 0) {
      return {
        ok: false,
        error: 'The Upgrader gem pool is empty. Wait for the Owner to restock.',
        matchedStockIds: [],
      };
    }
    if (targetGems > poolGems) {
      return {
        ok: false,
        error: `Not enough gems in the Upgrader pool (${poolGems.toLocaleString()} available).`,
        matchedStockIds: [],
      };
    }
    return { ok: true, matchedStockIds: [] };
  }

  if (targetGems > poolGems) {
    return {
      ok: false,
      error: `Not enough gems in the Upgrader pool (${poolGems.toLocaleString()} available).`,
      matchedStockIds: [],
    };
  }

  const used = new Set<string>();
  const matchedStockIds: string[] = [];

  for (const target of targetPets) {
    const byStockId = target.stockId
      ? poolPets.find((p) => p.stockId === target.stockId && !used.has(p.stockId))
      : undefined;
    const byId =
      !byStockId && target.id
        ? poolPets.find((p) => (p.stockId === target.id || p.id === target.id) && !used.has(p.stockId))
        : undefined;
    const byNameVal =
      !byStockId && !byId
        ? poolPets.find(
            (p) =>
              !used.has(p.stockId) &&
              p.name.trim().toLowerCase() === target.name.trim().toLowerCase() &&
              Math.round(p.value) === Math.round(target.value)
          )
        : undefined;

    const match = byStockId || byId || byNameVal;
    if (!match) {
      return {
        ok: false,
        error: `"${target.name}" is out of stock in the Upgrader pool.`,
        matchedStockIds: [],
      };
    }
    used.add(match.stockId);
    matchedStockIds.push(match.stockId);
  }

  return { ok: true, matchedStockIds };
}
