import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GIVEAWAY_ENDED_DISPLAY_MS,
  checkGiveawayEligibility,
  formatGiveawayCountdown,
  formatGiveawayPrizeSummary,
  formatGiveawayWagerRequirement,
  isGiveawayVisibleOnSite,
  pickGiveawayWinner,
  sanitizeMinWagerGems,
} from './giveawayUtils';
import type { GiveawayParticipant, LiveGiveaway, PetItem } from '../types';

test('formatGiveawayPrizeSummary formats Gargantuan, Titanic, Gems, and mixed prizes cleanly', () => {
  const garg: PetItem = {
    id: 'gargantuan-super-dragon',
    name: 'Gargantuan Super Dragon',
    rarity: 'Gargantuan',
    value: 50_000_000_000,
    accentColor: '#f43f5e',
  };
  const titanic: PetItem = {
    id: 'titanic-cat',
    name: 'Titanic Cat',
    rarity: 'Titanic',
    value: 14_000_000_000,
    accentColor: '#38bdf8',
  };

  assert.equal(formatGiveawayPrizeSummary(0, [garg]), 'Gargantuan Super Dragon');
  assert.equal(formatGiveawayPrizeSummary(25_000_000_000, []), '25B Gems');
  assert.equal(
    formatGiveawayPrizeSummary(10_000_000_000, [garg, titanic]),
    'Gargantuan Super Dragon + Titanic Cat + 10B Gems'
  );
});

test('formatGiveawayCountdown renders MM:SS and HH:MM:SS accurately', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatGiveawayCountdown(now + 95_000, now), '01:35');
  assert.equal(formatGiveawayCountdown(now + 3_665_000, now), '1:01:05');
  assert.equal(formatGiveawayCountdown(now - 5_000, now), '00:00');
});

test('isGiveawayVisibleOnSite keeps live giveaways and recent ended winners visible cleanly', () => {
  const now = 1_700_000_000_000;
  const base: LiveGiveaway = {
    id: 'gw-1',
    title: 'Owner Drop',
    status: 'live',
    hostUid: 'roblox_1',
    hostUsername: 'littlechimp_og',
    prizeGems: 1_000_000_000,
    prizePets: [],
    durationMinutes: 5,
    createdAtMs: now - 60_000,
    endsAtMs: now + 240_000,
    participants: [],
    participantsCount: 0,
  };
  assert.equal(isGiveawayVisibleOnSite(base, now), true);

  const recentlyEnded: LiveGiveaway = {
    ...base,
    status: 'ended',
    endedAtMs: now - 60_000,
  };
  assert.equal(isGiveawayVisibleOnSite(recentlyEnded, now), true);

  const staleEnded: LiveGiveaway = {
    ...base,
    status: 'ended',
    endedAtMs: now - GIVEAWAY_ENDED_DISPLAY_MS - 1_000,
  };
  assert.equal(isGiveawayVisibleOnSite(staleEnded, now), false);
});

test('pickGiveawayWinner draws fairly across all participants using CSPRNG', () => {
  const participants: GiveawayParticipant[] = Array.from({ length: 4 }, (_, i) => ({
    uid: `u${i}`,
    username: `player_${i}`,
    joinedAtMs: 1000 + i,
  }));

  assert.equal(pickGiveawayWinner([]), null);
  assert.equal(pickGiveawayWinner(participants, () => 0.0)?.uid, 'u0');
  assert.equal(pickGiveawayWinner(participants, () => 0.74)?.uid, 'u2');
  assert.equal(pickGiveawayWinner(participants, () => 0.99)?.uid, 'u3');

  const counts = new Map<string, number>();
  for (let i = 0; i < 400; i++) {
    const w = pickGiveawayWinner(participants);
    assert.ok(w);
    counts.set(w.uid, (counts.get(w.uid) || 0) + 1);
  }
  assert.equal(counts.size, 4);
});

test('checkGiveawayEligibility enforces minimum wager requirements and formats labels accurately', () => {
  assert.equal(sanitizeMinWagerGems(-500), 0);
  assert.equal(sanitizeMinWagerGems('abc'), 0);
  assert.equal(sanitizeMinWagerGems(100_000_000), 100_000_000);

  assert.equal(formatGiveawayWagerRequirement(0), 'No Wager Required (Free)');
  assert.equal(formatGiveawayWagerRequirement(250_000_000), 'Min 250M Wagered');

  const freeRes = checkGiveawayEligibility(0, 0);
  assert.equal(freeRes.eligible, true);
  assert.equal(freeRes.remainingGems, 0);

  const lockedRes = checkGiveawayEligibility(500_000_000, 120_000_000);
  assert.equal(lockedRes.eligible, false);
  assert.equal(lockedRes.requiredGems, 500_000_000);
  assert.equal(lockedRes.currentWagered, 120_000_000);
  assert.equal(lockedRes.remainingGems, 380_000_000);

  const metRes = checkGiveawayEligibility(500_000_000, 500_000_000);
  assert.equal(metRes.eligible, true);
  assert.equal(metRes.remainingGems, 0);
});

