import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type CatalogPetRarity = 'Gargantuan' | 'Titanic' | 'Huge' | 'Exclusive';

export interface Ps99RapPet {
  id: string;
  name: string;
  rarity: CatalogPetRarity;
  value: number;
  variant?: string;
  imageUrl?: string;
}

type FallbackTuple = [
  name: string,
  rarityCode: 'G' | 'T' | 'H' | 'E',
  value: number,
  assetId: string,
];

let cachedFallbackPets: Ps99RapPet[] | null = null;

export function slugifyPetId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'ps99-pet';
}

export function extractRobloxAssetId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const match = raw.match(/(\d{5,15})/);
  return match ? match[1] : null;
}

export function resolvePetRarity(
  name: string,
  category?: unknown,
  configData?: Record<string, unknown> | null
): CatalogPetRarity {
  const cat = typeof category === 'string' ? category.trim().toLowerCase() : '';
  const lower = name.trim().toLowerCase();
  if (
    cat === 'gargantuan' ||
    Boolean(configData?.gargantuan) ||
    /^(golden |rainbow |shiny )*(gargantuan )/.test(lower)
  ) {
    return 'Gargantuan';
  }
  if (
    cat === 'titanic' ||
    Boolean(configData?.titanic) ||
    /^(golden |rainbow |shiny )*(titanic )/.test(lower)
  ) {
    return 'Titanic';
  }
  if (
    cat === 'huge' ||
    Boolean(configData?.huge) ||
    /^(golden |rainbow |shiny )*(huge )/.test(lower)
  ) {
    return 'Huge';
  }
  return 'Exclusive';
}

function decodeRarityCode(code: string): CatalogPetRarity {
  switch (code) {
    case 'G':
      return 'Gargantuan';
    case 'T':
      return 'Titanic';
    case 'H':
      return 'Huge';
    default:
      return 'Exclusive';
  }
}

export function loadFallbackPs99Catalog(): Ps99RapPet[] {
  if (cachedFallbackPets) return cachedFallbackPets;

  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const jsonPath = path.join(dir, 'ps99FallbackCatalog.json');
    const raw = fs.readFileSync(jsonPath, 'utf8');
    const tuples = JSON.parse(raw) as FallbackTuple[];
    if (Array.isArray(tuples) && tuples.length > 0) {
      const seenIds = new Set<string>();
      const pets: Ps99RapPet[] = [];
      for (const row of tuples) {
        if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
        const name = row[0].trim();
        if (!name) continue;
        const baseId = slugifyPetId(name);
        if (seenIds.has(baseId)) continue;
        seenIds.add(baseId);
        const assetId = extractRobloxAssetId(row[3]);
        pets.push({
          id: baseId,
          name,
          rarity: decodeRarityCode(row[1]),
          value: Math.max(0, Math.round(Number(row[2]) || 0)),
          variant: 'Normal',
          imageUrl: assetId ? `/api/ps99/image/${assetId}` : undefined,
        });
      }
      if (pets.length > 0) {
        cachedFallbackPets = pets;
        return pets;
      }
    }
  } catch {
    // Fall through to minimal safe seed
  }

  cachedFallbackPets = [
    {
      id: 'titanic-cat',
      name: 'Titanic Cat',
      rarity: 'Titanic',
      value: 14_500_000_000,
      variant: 'Normal',
      imageUrl: '/api/ps99/image/15281989079',
    },
    {
      id: 'huge-happy-rock',
      name: 'Huge Happy Rock',
      rarity: 'Huge',
      value: 45_000_000,
      variant: 'Normal',
      imageUrl: '/api/ps99/image/15281989661',
    },
    {
      id: 'huge-hell-rock',
      name: 'Huge Hell Rock',
      rarity: 'Huge',
      value: 52_000_000,
      variant: 'Normal',
      imageUrl: '/api/ps99/image/15281989477',
    },
  ];
  return cachedFallbackPets;
}

export function mergeBigGamesCatalog(
  rapEntries: unknown[] | null | undefined,
  collectionEntries: unknown[] | null | undefined,
  seedCatalog: readonly Ps99RapPet[] = loadFallbackPs99Catalog()
): Ps99RapPet[] {
  const byName = new Map<string, Ps99RapPet>();
  const colMeta = new Map<
    string,
    {
      name: string;
      rarity: CatalogPetRarity;
      normalThumb?: string;
      goldenThumb?: string;
    }
  >();

  // 1. Seed recorded PS99 snapshot so partial upstream outages never lose known pets/icons
  for (const pet of seedCatalog) {
    const key = pet.name.toLowerCase();
    byName.set(key, { ...pet });
    const thumbMatch = extractRobloxAssetId(pet.imageUrl);
    colMeta.set(key, {
      name: pet.name,
      rarity: pet.rarity,
      normalThumb: thumbMatch || undefined,
    });
  }

  // 2. Overlay every recorded pet from Big Games PS99 Collection API (3,450+ pets)
  if (Array.isArray(collectionEntries)) {
    for (const rawItem of collectionEntries) {
      const item = rawItem as Record<string, any> | null;
      if (!item) continue;
      const configData = (item.configData || {}) as Record<string, any>;
      const rawName = String(item.configName || configData.name || '').trim();
      if (!rawName) continue;
      const key = rawName.toLowerCase();
      const rarity = resolvePetRarity(rawName, item.category, configData);
      const normalThumb =
        extractRobloxAssetId(configData.thumbnail) ||
        extractRobloxAssetId(configData.icon) ||
        extractRobloxAssetId(configData.hugeThumbnail) ||
        undefined;
      const goldenThumb = extractRobloxAssetId(configData.goldenThumbnail) || undefined;

      colMeta.set(key, {
        name: rawName,
        rarity,
        normalThumb: normalThumb || goldenThumb || colMeta.get(key)?.normalThumb,
        goldenThumb,
      });

      const existing = byName.get(key);
      const imageUrl =
        normalThumb || goldenThumb
          ? `/api/ps99/image/${normalThumb || goldenThumb}`
          : existing?.imageUrl;

      byName.set(key, {
        id: existing?.id || slugifyPetId(rawName),
        name: rawName,
        rarity,
        value: existing?.value ?? 0,
        variant: 'Normal',
        imageUrl,
      });
    }
  }

  // 3. Apply live RAP values for ALL base pets + Golden/Rainbow/Shiny variants for Gargantuan/Titanic/Huge
  if (Array.isArray(rapEntries)) {
    for (const rawEntry of rapEntries) {
      const entry = rawEntry as Record<string, any> | null;
      if (!entry || entry.category !== 'Pet') continue;
      const configData = (entry.configData || {}) as Record<string, any>;
      const baseName = String(configData.id || '').trim();
      const val = Math.round(Number(entry.value) || 0);
      if (!baseName || !Number.isFinite(val) || val <= 0) continue;

      const pt = Number(configData.pt || 0);
      const sh = Boolean(configData.sh);
      const meta = colMeta.get(baseName.toLowerCase());
      const rarity = meta?.rarity || resolvePetRarity(baseName, undefined, configData);

      if (pt === 0 && !sh) {
        const key = baseName.toLowerCase();
        const existing = byName.get(key);
        const imageUrl =
          existing?.imageUrl ||
          (meta?.normalThumb ? `/api/ps99/image/${meta.normalThumb}` : undefined);
        byName.set(key, {
          id: existing?.id || slugifyPetId(baseName),
          name: meta?.name || baseName,
          rarity,
          value: Math.max(val, existing?.value ?? 0),
          variant: 'Normal',
          imageUrl,
        });
      } else if (rarity === 'Gargantuan' || rarity === 'Titanic' || rarity === 'Huge') {
        const variantParts: string[] = [];
        if (pt === 1) variantParts.push('Golden');
        if (pt === 2) variantParts.push('Rainbow');
        if (sh) variantParts.push('Shiny');
        const variantLabel = variantParts.join(' ');
        const fullName = `${variantLabel} ${meta?.name || baseName}`;
        const key = fullName.toLowerCase();
        const thumbId =
          pt === 1 && meta?.goldenThumb ? meta.goldenThumb : meta?.normalThumb;
        const existing = byName.get(key);
        byName.set(key, {
          id: existing?.id || slugifyPetId(fullName),
          name: fullName,
          rarity,
          value: Math.max(val, existing?.value ?? 0),
          variant: variantLabel || 'Variant',
          imageUrl: thumbId ? `/api/ps99/image/${thumbId}` : existing?.imageUrl,
        });
      }
    }
  }

  return Array.from(byName.values()).sort((a, b) => {
    const aIsBase = !a.variant || a.variant === 'Normal';
    const bIsBase = !b.variant || b.variant === 'Normal';
    if (aIsBase !== bIsBase) return aIsBase ? -1 : 1;
    if (b.value !== a.value) return b.value - a.value;
    return a.name.localeCompare(b.name);
  });
}
