import assert from 'node:assert/strict';
import test from 'node:test';
import {
  UPGRADER_DIFFICULTY_PRESETS,
  UPGRADER_HOUSE_EDGE_PCT,
  UPGRADER_RTP,
  clampUpgraderHouseEdgePct,
  computeNeedleStopAngle,
  computeRollFromSeedHex,
  computeTargetFromChance,
  computeTargetFromMultiplier,
  computeUpgraderOdds,
  evaluateUpgraderOutcome,
  inferUpgraderModeFromEdge,
  resolveEffectiveUpgraderEdge,
} from './upgraderMath.ts';

test('upgrader applies 12% house edge (88% RTP) accurately', () => {
  assert.equal(UPGRADER_RTP, 0.88);
  assert.equal(UPGRADER_HOUSE_EDGE_PCT, 12);

  const odds2x = computeUpgraderOdds(1_000_000, 2_000_000, 'under');
  assert.equal(odds2x.valid, true);
  assert.equal(odds2x.multiplier, 2);
  assert.equal(odds2x.winChance, 44);
  assert.equal(odds2x.winThreshold, 44);
  assert.equal(odds2x.rangeLabel, '0.00 – 43.99');

  const odds3x = computeUpgraderOdds(1_000_000, 3_000_000, 'over');
  assert.equal(odds3x.valid, true);
  assert.equal(odds3x.winChance, 29.33);
  assert.equal(odds3x.winThreshold, 70.67);
  assert.equal(odds3x.rangeLabel, '70.67 – 99.99');

  const odds10x = computeUpgraderOdds(500_000, 5_000_000, 'under');
  assert.equal(odds10x.valid, true);
  assert.equal(odds10x.winChance, 8.8);

  const odds50x = computeUpgraderOdds(100_000, 5_000_000, 'under');
  assert.equal(odds50x.valid, true);
  assert.equal(odds50x.winChance, 1.76);
});

test('upgrader rejects invalid stakes, targets, and out-of-range odds', () => {
  assert.equal(computeUpgraderOdds(0, 1000).valid, false);
  assert.equal(computeUpgraderOdds(1000, 0).valid, false);
  assert.equal(computeUpgraderOdds(1000, 1000).valid, false);
  assert.equal(computeUpgraderOdds(1000, 900).valid, false);
  // 1.05x implies ~83.81% win chance > 75% cap
  assert.equal(computeUpgraderOdds(1_000_000, 1_050_000).valid, false);
  // 100x implies 0.88% win chance < 1% floor
  assert.equal(computeUpgraderOdds(1_000_000, 100_000_000).valid, false);
});

test('computeTargetFromMultiplier and computeTargetFromChance invert cleanly', () => {
  const target2x = computeTargetFromMultiplier(250_000, 2);
  assert.equal(target2x, 500_000);

  const target44 = computeTargetFromChance(1_000_000, 44);
  assert.equal(target44, 2_000_000);

  const clampedHigh = computeTargetFromMultiplier(100_000, 150);
  assert.equal(clampedHigh, 8_800_000);
});

test('evaluateUpgraderOutcome enforces exact Roll Under / Roll Over boundaries', () => {
  // Roll Under 44.00% -> 0.00..43.99 win, 44.00..99.99 lose
  assert.equal(evaluateUpgraderOutcome(0.0, 44, 'under'), true);
  assert.equal(evaluateUpgraderOutcome(43.99, 44, 'under'), true);
  assert.equal(evaluateUpgraderOutcome(44.0, 44, 'under'), false);
  assert.equal(evaluateUpgraderOutcome(99.99, 44, 'under'), false);

  // Roll Over 44.00% -> 56.00..99.99 win, 0.00..55.99 lose
  assert.equal(evaluateUpgraderOutcome(55.99, 44, 'over'), false);
  assert.equal(evaluateUpgraderOutcome(56.0, 44, 'over'), true);
  assert.equal(evaluateUpgraderOutcome(99.99, 44, 'over'), true);
});

test('computeRollFromSeedHex maps deterministically to [0.00, 99.99]', () => {
  assert.equal(computeRollFromSeedHex('00000000abcdef'), 0);
  assert.equal(computeRollFromSeedHex('0000270fabcdef'), 99.99);
  const sample = computeRollFromSeedHex('a9b8c7d6e5f43210');
  assert.ok(sample >= 0 && sample <= 99.99);
  assert.equal(sample, computeRollFromSeedHex('a9b8c7d6e5f43210'));
});

test('computeNeedleStopAngle places roll precisely around dial circumference', () => {
  assert.equal(computeNeedleStopAngle(0, 6), 2160);
  assert.equal(computeNeedleStopAngle(25, 6), 2250);
  assert.equal(computeNeedleStopAngle(50, 6), 2340);
  assert.equal(computeNeedleStopAngle(75, 6), 2430);
});

test('configurable house edge presets clamp and recalculate exact honest odds', () => {
  assert.equal(clampUpgraderHouseEdgePct(1), 5);
  assert.equal(clampUpgraderHouseEdgePct(95), 60);
  assert.equal(clampUpgraderHouseEdgePct('bad', 25), 25);

  assert.equal(inferUpgraderModeFromEdge(UPGRADER_DIFFICULTY_PRESETS.normal.houseEdgePct), 'normal');
  assert.equal(inferUpgraderModeFromEdge(UPGRADER_DIFFICULTY_PRESETS.hard.houseEdgePct), 'hard');
  assert.equal(inferUpgraderModeFromEdge(UPGRADER_DIFFICULTY_PRESETS.very_hard.houseEdgePct), 'very_hard');
  assert.equal(inferUpgraderModeFromEdge(UPGRADER_DIFFICULTY_PRESETS.extreme.houseEdgePct), 'extreme');
  assert.equal(inferUpgraderModeFromEdge(28), 'custom');

  // 2x odds across difficulty presets:
  assert.equal(computeUpgraderOdds(1_000_000, 2_000_000, 'under', 12).winChance, 44);
  assert.equal(computeUpgraderOdds(1_000_000, 2_000_000, 'under', 25).winChance, 37.5);
  assert.equal(computeUpgraderOdds(1_000_000, 2_000_000, 'under', 35).winChance, 32.5);
  assert.equal(computeUpgraderOdds(1_000_000, 2_000_000, 'under', 50).winChance, 25);
  assert.equal(computeUpgraderOdds(1_000_000, 2_000_000, 'under', 50).houseEdgePct, 50);

  // Target from chance respects higher house edge (25% chance at 50% edge => 2x)
  assert.equal(computeTargetFromChance(1_000_000, 25, 50), 2_000_000);
});

test('resolveEffectiveUpgraderEdge applies Titanic and Gargantuan overrides cleanly', () => {
  const settings = {
    houseEdgePct: 12,
    titanicHouseEdgePct: 40,
    gargantuanHouseEdgePct: 55,
  };

  assert.deepEqual(resolveEffectiveUpgraderEdge(settings, []), {
    houseEdgePct: 12,
    appliedTier: 'base',
  });
  assert.deepEqual(
    resolveEffectiveUpgraderEdge(settings, [{ name: 'Huge Hell Rock', rarity: 'Huge' }]),
    { houseEdgePct: 12, appliedTier: 'base' }
  );
  assert.deepEqual(
    resolveEffectiveUpgraderEdge(settings, [
      { name: 'Huge Hell Rock', rarity: 'Huge' },
      { name: 'Titanic Cat', rarity: 'Titanic' },
    ]),
    { houseEdgePct: 40, appliedTier: 'titanic' }
  );
  assert.deepEqual(
    resolveEffectiveUpgraderEdge(settings, [
      { name: 'Titanic Cat', rarity: 'Titanic' },
      { name: 'Gargantuan Dragon', rarity: 'Gargantuan' },
    ]),
    { houseEdgePct: 55, appliedTier: 'gargantuan' }
  );
  // If base edge is already stricter than Titanic override, base edge wins
  assert.deepEqual(
    resolveEffectiveUpgraderEdge(
      { houseEdgePct: 50, titanicHouseEdgePct: 30, gargantuanHouseEdgePct: null },
      [{ name: 'Titanic Cat', rarity: 'Titanic' }]
    ),
    { houseEdgePct: 50, appliedTier: 'base' }
  );
});

test('computeUpgraderSpinFrame smoothly decelerates to the exact final roll angle', async () => {
  const { computeUpgraderSpinFrame } = await import('./upgraderMath.ts');
  const target = computeNeedleStopAngle(42.5, 6);
  const startFrame = computeUpgraderSpinFrame(0, 0, target, 42.5);
  const midFrame = computeUpgraderSpinFrame(0.5, 0, target, 42.5);
  const endFrame = computeUpgraderSpinFrame(1, 0, target, 42.5);

  assert.equal(startFrame.angleDeg, 0);
  assert.ok(midFrame.angleDeg > target * 0.85, 'ease-out should cover most travel by halfway');
  assert.ok(midFrame.velocityNorm < startFrame.velocityNorm);
  assert.equal(endFrame.angleDeg, target);
  assert.equal(endFrame.liveRoll, 42.5);
  assert.equal(endFrame.velocityNorm, 0);
});

