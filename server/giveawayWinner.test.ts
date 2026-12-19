import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Isolate persisted store for deterministic unit tests
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), '99flip-gw-winner-'));
process.env['PS99_DATA_DIR'] = tmpDir;

const {
  cancelOrClearGiveawayServer,
  finalizeExpiredGiveawayServer,
  findStoredUserByUid,
  getLiveGiveawayPublicServer,
  joinLiveGiveawayServer,
  setLiveGiveawayWinnerServer,
  startLiveGiveawayServer,
  upsertRegisteredUserSnapshot,
} = await import('./discordStore.ts');

test('giveaway supports custom end time, private owner chosen winner, switching to random, and awarding prize', () => {
  const now = 1_750_000_000_000;
  const alice = upsertRegisteredUserSnapshot({
    uid: 'rbx_alice_gw',
    robloxId: 90101,
    robloxUsername: 'alice_ps99',
    isVerified: true,
    gems: 0,
  });
  const bob = upsertRegisteredUserSnapshot({
    uid: 'rbx_bob_gw',
    robloxId: 90102,
    robloxUsername: 'bob_ps99',
    isVerified: true,
    gems: 0,
  });

  // Launch with custom endsAtMs (2 hours ahead) and pre-chosen winner Bob
  const customEnd = now + 2 * 60 * 60_000;
  const launched = startLiveGiveawayServer(
    { uid: 'owner_1', username: 'littlechimp_og' },
    {
      title: 'Custom End + Chosen Winner Test',
      prizeGems: 500_000_000,
      endsAtMs: customEnd,
      chosenWinnerUid: bob.uid,
      chosenWinnerUsername: bob.robloxUsername,
    },
    now
  );

  assert.equal(launched.endsAtMs, customEnd);
  assert.equal(launched.durationMinutes, 120);
  assert.equal(launched.chosenWinnerUsername, 'bob_ps99');

  // Regular players must NOT see chosenWinner fields
  const publicView = getLiveGiveawayPublicServer(alice.uid, now + 1000, false);
  assert.ok(publicView);
  assert.equal(publicView.chosenWinnerUid, undefined);
  assert.equal(publicView.chosenWinnerUsername, undefined);

  // Owner view sees chosenWinner
  const ownerView = getLiveGiveawayPublicServer('owner_1', now + 1000, true);
  assert.equal(ownerView?.chosenWinnerUsername, 'bob_ps99');

  // Both enter
  joinLiveGiveawayServer({ uid: alice.uid, username: alice.robloxUsername }, now + 2000);
  joinLiveGiveawayServer({ uid: bob.uid, username: bob.robloxUsername }, now + 3000);

  // Finalizing awards Bob cleanly
  const fin = finalizeExpiredGiveawayServer(false, customEnd + 100);
  assert.equal(fin.finalized, true);
  assert.equal(fin.giveaway?.winnerUid, bob.uid);
  assert.equal(fin.giveaway?.winnerUsername, 'bob_ps99');
  assert.equal(findStoredUserByUid(bob.uid)?.gems, 500_000_000);
  assert.equal(findStoredUserByUid(alice.uid)?.gems, 0);

  cancelOrClearGiveawayServer();

  // Now test switching from chosen -> random, and overriding via Draw
  const gw2 = startLiveGiveawayServer(
    { uid: 'owner_1', username: 'littlechimp_og' },
    {
      title: 'Switch Mode Test',
      prizeGems: 100_000_000,
      durationMinutes: 10,
      chosenWinnerUid: bob.uid,
    },
    now + 10_000_000
  );
  assert.equal(gw2.chosenWinnerUid, bob.uid);

  const switchedToRandom = setLiveGiveawayWinnerServer(
    { winnerUid: null, winnerUsername: null },
    now + 10_001_000
  );
  assert.equal(switchedToRandom?.chosenWinnerUid, null);
  assert.equal(switchedToRandom?.chosenWinnerUsername, null);

  // Alice enters and gets drawn randomly (only entrant)
  joinLiveGiveawayServer({ uid: alice.uid, username: alice.robloxUsername }, now + 10_002_000);
  const fin2 = finalizeExpiredGiveawayServer(true, now + 10_003_000, { winnerUid: '__random__' });
  assert.equal(fin2.finalized, true);
  assert.equal(fin2.giveaway?.winnerUid, alice.uid);
  assert.equal(findStoredUserByUid(alice.uid)?.gems, 100_000_000);

  cancelOrClearGiveawayServer();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
