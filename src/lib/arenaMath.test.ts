import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DICE_COLORS,
  FAIR_WIN_CHANCE,
  PVP_TAX_RATE,
  STREAMER_WIN_CHANCE,
  computeLevelProgress,
  computeMatchPayoutSummary,
  computePvpTaxSplit,
  filterAndSortRapPets,
  pickRandomForcedRoundTarget,
  pickRemainingColors,
  pickWeightedJackpotWinner,
  resolveBinaryOutcome,
  rollClassicDuelRound,
  rollColorDuelRound,
  rollForcedDuelRound,
} from './arenaMath.ts';
import type { JackpotEntry, PetItem } from '../types.ts';

test('computePvpTaxSplit takes exact 5% gem tax without over-taxing small pet pots', () => {
  const petA: PetItem = { id: 'p1', name: 'Huge Happy Rock', rarity: 'Huge', value: 50_000_000, accentColor: '#fff' };
  const petB: PetItem = { id: 'p2', name: 'Huge Hell Rock', rarity: 'Huge', value: 50_000_000, accentColor: '#fff' };

  const gemOnly = computePvpTaxSplit(20_000_000, []);
  assert.equal(gemOnly.taxGems, 1_000_000);
  assert.equal(gemOnly.winnerGems, 19_000_000);
  assert.equal(gemOnly.taxPets.length, 0);
  assert.equal(PVP_TAX_RATE, 0.05);

  const twoPetOnly = computePvpTaxSplit(0, [petA, petB]);
  assert.equal(twoPetOnly.taxGems, 0);
  assert.equal(twoPetOnly.taxPets.length, 0);
  assert.equal(twoPetOnly.winnerPets.length, 2);

  // Multi-pet pot with >= 3 pets and a small <= 12% pet sends that pet to Owner Tax Inventory
  const smallPet: PetItem = { id: 'p3', name: 'Exclusive Owl', rarity: 'Exclusive', value: 5_000_000, accentColor: '#fff' };
  const multiPet = computePvpTaxSplit(0, [petA, petB, smallPet]);
  assert.equal(multiPet.taxPets.length, 1);
  assert.equal(multiPet.taxPets[0].id, 'p3');
  assert.equal(multiPet.winnerPets.length, 2);
});

test('rollClassicDuelRound auto-rolls 2v2 dice and resolves ties cleanly', () => {
  // First attempt ties (6+1 = 7 vs 3+4 = 7), second attempt left wins (6+6 vs 1+2)
  const seq = [
    0.99, 0.01, 0.49, 0.65, // attempt 1: [6,1]=7 vs [3,4]=7 -> tie
    0.99, 0.99, 0.01, 0.25, // attempt 2: [6,6]=12 vs [1,2]=3 -> left
  ];
  let idx = 0;
  const rd = rollClassicDuelRound(1, () => seq[idx++] ?? 0.5);
  assert.equal(rd.roundNumber, 1);
  assert.equal(rd.rolls.length, 2);
  assert.equal(rd.rolls[0].winner, 'tie');
  assert.equal(rd.rolls[1].winner, 'left');
  assert.equal(rd.roundWinner, 'left');
});

test('rollColorDuelRound rolls 4 colored dice with 4 independent pips and accurate hits', () => {
  // Left picked Red, Green (indices 0, 1); Right picked Purple, Blue (indices 2, 3)
  // Roll 4 colors: Red (0.01 -> 0), Red (0.01 -> 0), Purple (0.4 -> 2), Gold (0.7 -> 4) => leftHits=2, rightHits=1 -> left wins
  // Pips: [2, 4] and [5, 1] -> rightValues[1] must be 1 (NOT leftHits=2)
  const seq = [
    0.01, 0.01, 0.4, 0.7, // 4 colors: Red, Red, Purple, Gold
    0.2, 0.55, 0.75, 0.01, // 4 pip faces: 2, 4, 5, 1
  ];
  let idx = 0;
  const rd = rollColorDuelRound(2, ['Red', 'Green'], ['Purple', 'Blue'], () => seq[idx++] ?? 0.1);
  assert.equal(rd.roundNumber, 2);
  assert.equal(rd.roundWinner, 'left');
  assert.equal(rd.rolls[0].leftHits, 2);
  assert.equal(rd.rolls[0].rightHits, 1);
  assert.deepEqual(rd.rolls[0].rolledColors, ['Red', 'Red', 'Purple', 'Gold']);
  assert.equal(rd.rolls[0].rolledColors?.length, 4);
  assert.deepEqual(rd.rolls[0].leftValues, [2, 4]);
  assert.deepEqual(rd.rolls[0].rightValues, [5, 1]);
});

test('default CSPRNG rolls genuine ~50/50 outcomes across 1,000 Classic & 4-Dice Color Duel rounds', () => {
  let classicLeftWins = 0;
  let colorLeftWins = 0;
  const trials = 1000;

  for (let i = 0; i < trials; i++) {
    const classic = rollClassicDuelRound(1);
    if (classic.roundWinner === 'left') classicLeftWins += 1;

    const color = rollColorDuelRound(1, ['Red', 'Green'], ['Purple', 'Blue']);
    const lastRoll = color.rolls[color.rolls.length - 1];
    assert.equal(lastRoll.rolledColors?.length, 4);
    if (color.roundWinner === 'left') colorLeftWins += 1;
  }

  assert.ok(
    classicLeftWins >= 420 && classicLeftWins <= 580,
    `Expected ~50/50 classic distribution, got ${classicLeftWins}/${trials}`
  );
  assert.ok(
    colorLeftWins >= 420 && colorLeftWins <= 580,
    `Expected ~50/50 4-dice color distribution, got ${colorLeftWins}/${trials}`
  );
});

test('Force Win wins 100/0 across 60 matches with randomized non-repetitive rounds and dice', () => {
  const classicOppScores = new Set<number>();
  const colorOppScores = new Set<number>();
  const classicRollSignatures = new Set<string>();
  const colorRollSignatures = new Set<string>();

  for (let m = 0; m < 60; m++) {
    const firstTo = m % 2 === 0 ? 3 : 5;
    const forcedSide: 'left' | 'right' = m % 3 === 0 ? 'left' : 'right';

    // Classic Duel match
    let lScore = 0;
    let rScore = 0;
    let roundNum = 1;
    while (lScore < firstTo && rScore < firstTo) {
      const target = pickRandomForcedRoundTarget(lScore, rScore, firstTo, forcedSide);
      const rd = rollForcedDuelRound(roundNum++, 'classic', target, ['Red', 'Green'], ['Purple', 'Blue']);
      const last = rd.rolls[rd.rolls.length - 1];
      classicRollSignatures.add(`${last.leftValues.join(',')}-${last.rightValues.join(',')}`);
      if (rd.roundWinner === 'left') lScore += 1;
      else rScore += 1;
    }
    const classicWinner = lScore >= firstTo ? 'left' : 'right';
    assert.equal(classicWinner, forcedSide);
    classicOppScores.add(forcedSide === 'left' ? rScore : lScore);

    // 4-Dice Color Duel match
    let clScore = 0;
    let crScore = 0;
    let cRoundNum = 1;
    while (clScore < firstTo && crScore < firstTo) {
      const target = pickRandomForcedRoundTarget(clScore, crScore, firstTo, forcedSide);
      const rd = rollForcedDuelRound(cRoundNum++, 'color', target, ['Red', 'Green'], ['Purple', 'Blue']);
      const last = rd.rolls[rd.rolls.length - 1];
      assert.equal(last.rolledColors?.length, 4);
      colorRollSignatures.add(`${last.rolledColors?.join(',')}:${last.leftValues.join(',')}`);
      if (rd.roundWinner === 'left') clScore += 1;
      else crScore += 1;
    }
    const colorWinner = clScore >= firstTo ? 'left' : 'right';
    assert.equal(colorWinner, forcedSide);
    colorOppScores.add(forcedSide === 'left' ? crScore : clScore);
  }

  assert.ok(
    classicOppScores.size >= 3,
    `Expected varied opponent scores across 60 forced matches, got ${[...classicOppScores].join(',')}`
  );
  assert.ok(
    colorOppScores.size >= 3,
    `Expected varied opponent scores in 4-dice Color Force Win, got ${[...colorOppScores].join(',')}`
  );
  assert.ok(classicRollSignatures.size >= 30, 'Classic Force Win rolls should vary widely');
  assert.ok(colorRollSignatures.size >= 30, 'Color Force Win rolls should vary widely');
});

test('pickRemainingColors avoids taken creator colors', () => {
  const picked = pickRemainingColors(['Red', 'Green']);
  assert.equal(picked.length, 2);
  assert.ok(!['Red', 'Green'].includes(picked[0]));
  assert.ok(!['Red', 'Green'].includes(picked[1]));
  assert.notEqual(picked[0], picked[1]);
  assert.equal(DICE_COLORS.length, 6);
});

test('pickWeightedJackpotWinner selects proportional winner from live PvP entries', () => {
  const entries: JackpotEntry[] = [
    { uid: 'u1', userId: 1, username: 'Alpha', color: '#f43f5e', wagerValue: 1_000_000, pets: [], gemAmount: 1_000_000 },
    { uid: 'u2', userId: 2, username: 'Beta', color: '#38bdf8', wagerValue: 9_000_000, pets: [], gemAmount: 9_000_000 },
  ];
  assert.equal(pickWeightedJackpotWinner(entries, () => 0.05).uid, 'u1');
  assert.equal(pickWeightedJackpotWinner(entries, () => 0.5).uid, 'u2');
});

test('filterAndSortRapPets filters by multi-word token search, rarity, and base-first ranking', () => {
  const sample: PetItem[] = [
    { id: '1', name: 'Huge Happy Rock', rarity: 'Huge', value: 45_000_000, accentColor: '#fff' },
    { id: '2', name: 'Titanic Hippomelon', rarity: 'Titanic', value: 8_200_000_000, accentColor: '#fff' },
    { id: '3', name: 'Huge Hell Rock', rarity: 'Huge', value: 52_000_000, accentColor: '#fff' },
    { id: '4', name: 'Rainbow Shiny Huge Hell Rock', rarity: 'Huge', value: 650_000_000, accentColor: '#fff' },
    { id: '5', name: 'Gargantuan Super Dragon', rarity: 'Gargantuan', value: 45_000_000_000, accentColor: '#fff' },
  ];

  const hugeRock = filterAndSortRapPets(sample, 'rock', 'Huge');
  assert.equal(hugeRock.length, 3);
  assert.equal(hugeRock[0].name, 'Huge Hell Rock');

  const multiWord = filterAndSortRapPets(sample, 'huge hell', 'All');
  assert.equal(multiWord[0].name, 'Huge Hell Rock');

  const variantSearch = filterAndSortRapPets(sample, 'rainbow huge', 'All');
  assert.equal(variantSearch.length, 1);
  assert.equal(variantSearch[0].name, 'Rainbow Shiny Huge Hell Rock');

  const garg = filterAndSortRapPets(sample, '', 'Gargantuan');
  assert.equal(garg.length, 1);
  assert.equal(garg[0].name, 'Gargantuan Super Dragon');
});

test('computeLevelProgress calculates deterministic levels and XP bars from totalWagered', () => {
  const start = computeLevelProgress(0);
  assert.equal(start.level, 1);
  assert.equal(start.xpPercent, 0);
  assert.equal(start.remainingToNext, 5_000_000);

  const midFirst = computeLevelProgress(2_500_000);
  assert.equal(midFirst.level, 1);
  assert.equal(midFirst.xpPercent, 50);

  const higher = computeLevelProgress(1_000_000_000);
  assert.ok(higher.level > 5);
  assert.ok(higher.xpPercent >= 0 && higher.xpPercent <= 99);
});

test('computeMatchPayoutSummary computes gross pot, 5% tax, and net winner payout for mixed pots', () => {
  const pet: PetItem = { id: 'p-mix', name: 'Huge Hell Rock', rarity: 'Huge', value: 80_000_000, accentColor: '#fff' };
  const summary = computeMatchPayoutSummary(20_000_000, [pet]);
  assert.equal(summary.grossPotValue, 100_000_000);
  // 5% of 100M pot = 5M tax taken from the 20M gems
  assert.equal(summary.taxValue, 5_000_000);
  assert.equal(summary.split.taxGems, 5_000_000);
  assert.equal(summary.split.winnerGems, 15_000_000);
  assert.equal(summary.netWinnerTotal, 95_000_000);
});

test('resolveBinaryOutcome enforces 50/50 fair, 70% streamer, and 100/0 forceWin only', () => {
  assert.equal(FAIR_WIN_CHANCE, 0.5);
  assert.equal(STREAMER_WIN_CHANCE, 0.7);

  // Force Win is always 100/0
  for (const v of [0, 0.25, 0.5, 0.75, 0.9999]) {
    assert.equal(resolveBinaryOutcome({ forceWin: true, isStreamer: false, rng: () => v }), true);
  }

  // Boundary checks for 50/50 vs 70/30
  assert.equal(resolveBinaryOutcome({ isStreamer: false, rng: () => 0.49 }), true);
  assert.equal(resolveBinaryOutcome({ isStreamer: false, rng: () => 0.51 }), false);
  assert.equal(resolveBinaryOutcome({ isStreamer: true, rng: () => 0.69 }), true);
  assert.equal(resolveBinaryOutcome({ isStreamer: true, rng: () => 0.71 }), false);

  // Live CSPRNG statistical verification (no pattern)
  let fairWins = 0;
  let streamerWins = 0;
  const n = 2000;
  for (let i = 0; i < n; i++) {
    if (resolveBinaryOutcome({ isStreamer: false })) fairWins += 1;
    if (resolveBinaryOutcome({ isStreamer: true })) streamerWins += 1;
  }
  assert.ok(fairWins >= 880 && fairWins <= 1120, `Expected ~50% fair wins, got ${fairWins}/${n}`);
  assert.ok(
    streamerWins >= 1260 && streamerWins <= 1540,
    `Expected ~70% streamer wins, got ${streamerWins}/${n}`
  );
});

