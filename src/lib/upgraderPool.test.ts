import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyUpgraderPetTier,
  filterAllowedUpgraderPets,
  groupUpgraderPoolPets,
  isAllowedUpgraderPet,
  validateUpgraderPoolAvailability,
} from './upgraderPool';

test('classifyUpgraderPetTier accepts only Huge, Titanic, and Gargantuan by name', () => {
  assert.equal(classifyUpgraderPetTier('Huge Happy Rock', 'Huge'), 'Huge');
  assert.equal(classifyUpgraderPetTier('Golden Shiny Huge Hell Rock', 'Exclusive'), 'Huge');
  assert.equal(classifyUpgraderPetTier('Titanic Hippomelon', 'Titanic'), 'Titanic');
  assert.equal(classifyUpgraderPetTier('Rainbow Gargantuan Dragon', 'Gargantuan'), 'Gargantuan');
  // Spoofed rarity or smaller pets MUST be rejected
  assert.equal(classifyUpgraderPetTier('Exclusive Owl', 'Exclusive'), null);
  assert.equal(classifyUpgraderPetTier('Exclusive Party Cat', 'Huge'), null);
  assert.equal(classifyUpgraderPetTier('Rainbow Cat', 'Huge'), null);
  assert.equal(classifyUpgraderPetTier('Basic Dog'), null);
  assert.equal(isAllowedUpgraderPet({ name: 'Exclusive Dog', rarity: 'Huge' }), false);
  assert.equal(isAllowedUpgraderPet({ name: 'Huge Corgi', rarity: 'Huge' }), true);
});

test('filterAllowedUpgraderPets strips anything smaller than Huge and sorts highest value first', () => {
  const catalog = [
    { id: '1', name: 'Exclusive Owl', rarity: 'Exclusive', value: 500_000_000 },
    { id: '2', name: 'Huge Hell Rock', rarity: 'Huge', value: 55_000_000 },
    { id: '3', name: 'Titanic Cat', rarity: 'Titanic', value: 9_000_000_000 },
    { id: '4', name: 'Gargantuan Dragon', rarity: 'Gargantuan', value: 65_000_000_000 },
    { id: '5', name: 'Mythical Fox', rarity: 'Exclusive', value: 10_000_000 },
  ];
  const all = filterAllowedUpgraderPets(catalog, '', 'All');
  assert.deepEqual(
    all.map((p) => p.id),
    ['4', '3', '2']
  );
  const huges = filterAllowedUpgraderPets(catalog, 'rock', 'Huge');
  assert.deepEqual(huges.map((p) => p.id), ['2']);
});

test('groupUpgraderPoolPets combines identical pet stacks with accurate counts', () => {
  const grouped = groupUpgraderPoolPets([
    {
      stockId: 's1',
      id: 'huge-1',
      name: 'Huge Hell Rock',
      rarity: 'Huge',
      value: 50_000_000,
      accentColor: '#fff',
      addedAtMs: 1,
    },
    {
      stockId: 's2',
      id: 'huge-2',
      name: 'Huge Hell Rock',
      rarity: 'Huge',
      value: 50_000_000,
      accentColor: '#fff',
      addedAtMs: 2,
    },
    {
      stockId: 's3',
      id: 'tit-1',
      name: 'Titanic Cat',
      rarity: 'Titanic',
      value: 8_000_000_000,
      accentColor: '#fff',
      addedAtMs: 3,
    },
  ]);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].sample.name, 'Titanic Cat');
  assert.equal(grouped[0].quantity, 1);
  assert.equal(grouped[1].sample.name, 'Huge Hell Rock');
  assert.equal(grouped[1].quantity, 2);
});

test('validateUpgraderPoolAvailability blocks empty gem pool and out-of-stock pets', () => {
  const emptyPool = { gems: 0, pets: [] };
  assert.equal(validateUpgraderPoolAvailability(emptyPool, 100, []).ok, false);
  assert.equal(
    validateUpgraderPoolAvailability(emptyPool, 0, [{ id: 'p1', name: 'Huge Cat', value: 50 }]).ok,
    false
  );

  const stockedPool = {
    gems: 1_000_000_000,
    pets: [
      {
        stockId: 'stk-1',
        id: 'p-1',
        name: 'Huge Happy Rock',
        rarity: 'Huge' as const,
        value: 50_000_000,
        accentColor: '#fff',
        addedAtMs: 1,
      },
    ],
  };

  assert.equal(validateUpgraderPoolAvailability(stockedPool, 500_000_000, []).ok, true);
  assert.equal(validateUpgraderPoolAvailability(stockedPool, 2_000_000_000, []).ok, false);
  assert.equal(
    validateUpgraderPoolAvailability(stockedPool, 0, [
      { id: 'p-1', stockId: 'stk-1', name: 'Huge Happy Rock', value: 50_000_000 },
    ]).ok,
    true
  );
  // Requesting 2 copies when only 1 is stocked must fail
  assert.equal(
    validateUpgraderPoolAvailability(stockedPool, 0, [
      { id: 'p-1', name: 'Huge Happy Rock', value: 50_000_000 },
      { id: 'p-1', name: 'Huge Happy Rock', value: 50_000_000 },
    ]).ok,
    false
  );
});
