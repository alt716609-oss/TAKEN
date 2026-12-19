import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractRobloxAssetId,
  loadFallbackPs99Catalog,
  mergeBigGamesCatalog,
} from './ps99Catalog';

test('loadFallbackPs99Catalog loads every recorded PS99 base pet without 150-pet truncation', () => {
  const catalog = loadFallbackPs99Catalog();
  assert.ok(catalog.length >= 3000, `Expected 3000+ recorded PS99 pets, got ${catalog.length}`);

  const huges = catalog.filter((p) => p.rarity === 'Huge');
  const titanics = catalog.filter((p) => p.rarity === 'Titanic');
  const gargantuans = catalog.filter((p) => p.rarity === 'Gargantuan');
  const exclusives = catalog.filter((p) => p.rarity === 'Exclusive');

  assert.ok(huges.length >= 1000, `Expected 1000+ Huges, got ${huges.length}`);
  assert.ok(titanics.length >= 350, `Expected 350+ Titanics, got ${titanics.length}`);
  assert.ok(gargantuans.length >= 80, `Expected 80+ Gargantuans, got ${gargantuans.length}`);
  assert.ok(exclusives.length >= 1500, `Expected 1500+ Exclusives/standard pets, got ${exclusives.length}`);
});

test('mergeBigGamesCatalog retains more than 150 pets including Huges without icons and variants', () => {
  const fakeCollection = Array.from({ length: 240 }, (_, i) => ({
    configName: `Huge Test Pet ${i + 1}`,
    category: 'Huge',
    configData: i < 200 ? { thumbnail: `rbxassetid://${15000000000 + i}` } : {},
  }));
  fakeCollection.push({
    configName: 'Gargantuan Test Dragon',
    category: 'Gargantuan',
    configData: { thumbnail: 'rbxassetid://16000000001' },
  });

  const fakeRap = [
    {
      category: 'Pet',
      configData: { id: 'Huge Test Pet 220' },
      value: 75_000_000,
    },
    {
      category: 'Pet',
      configData: { id: 'Huge Test Pet 1', pt: 2, sh: false },
      value: 210_000_000,
    },
    {
      category: 'Pet',
      configData: { id: 'Huge Brand New Unlisted' },
      value: 99_000_000,
    },
  ];

  const merged = mergeBigGamesCatalog(fakeRap, fakeCollection, []);
  assert.ok(merged.length >= 243);
  assert.ok(merged.some((p) => p.name === 'Huge Test Pet 220' && p.value === 75_000_000));
  assert.ok(merged.some((p) => p.name === 'Rainbow Huge Test Pet 1' && p.value === 210_000_000));
  assert.ok(merged.some((p) => p.name === 'Huge Brand New Unlisted' && p.rarity === 'Huge'));
  assert.ok(merged.some((p) => p.name === 'Gargantuan Test Dragon' && p.rarity === 'Gargantuan'));
  assert.equal(extractRobloxAssetId('rbxassetid://15281989661'), '15281989661');
});
