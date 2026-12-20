import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';
import {
  buildPs99LuauAutoBotScript,
  claimBotWithdrawalServer,
  completeBotWithdrawalServer,
  failBotWithdrawalServer,
  listPendingBotWithdrawalsServer,
  processAutoDepositFromBotServer,
  resolveBotIncomingPets,
  validateBotOfferServer,
} from './autoBotHelpers.ts';
import {
  consumeAutoBotPresenceTransitionServer,
  findStoredUserByRobloxAccount,
  findStoredUserByUid,
  getAutoBotConfigServer,
  getEffectiveAutoBotSecretServer,
  getPublicAutoBotStatusServer,
  getTradeTicket,
  listAutoBotLogsServer,
  recordAutoBotHeartbeatServer,
  rotateAutoBotSecretServer,
  saveTradeTicket,
  setAutoBotOfflineServer,
  updateAutoBotConfigServer,
  upsertRobloxProfile,
  verifyAutoBotSecretServer,
} from './discordStore.ts';
import type { Ps99RapPet } from './ps99Catalog.ts';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps99flip-autobot-test-'));

function resetStoreDiskAndMemory() {
  (globalThis as Record<string, unknown>).__ps99DiscordStore = undefined;
  if (fs.existsSync(tmpDir)) {
    for (const entry of fs.readdirSync(tmpDir)) {
      fs.rmSync(path.join(tmpDir, entry), { recursive: true, force: true });
    }
  }
}

describe('server/autoBotHelpers auto-deposit, auto-withdraw, and Luau script builder', () => {
  beforeEach(() => {
    process.env['PS99_DATA_DIR'] = tmpDir;
    resetStoreDiskAndMemory();
  });

  after(() => {
    (globalThis as Record<string, unknown>).__ps99DiscordStore = undefined;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('resolves PS99 pet RAP values and credits auto-deposits idempotently', () => {
    const player = upsertRobloxProfile(123456, {
      robloxUsername: 'AutoDepositor99',
      gems: 500_000,
      isVerified: true,
    });
    const uid = player.canonicalUid!;

    const sampleCatalog: Ps99RapPet[] = [
      {
        id: 'titanic-cat',
        name: 'Titanic Cat',
        rarity: 'Titanic',
        value: 15_000_000_000,
        variant: 'Normal',
        imageUrl: '/api/ps99/image/15281989079',
      },
    ];

    const resolved = resolveBotIncomingPets([{ name: 'Titanic Cat', value: 1 }], sampleCatalog);
    assert.equal(resolved.length, 1);
    assert.equal(resolved[0].value, 15_000_000_000);
    assert.equal(resolved[0].rarity, 'Titanic');

    // Open a pending deposit ticket first
    saveTradeTicket({
      id: 'tr-pending-dep-1',
      uid,
      discordId: '',
      discordUsername: 'AutoDepositor99',
      robloxId: 123456,
      robloxUsername: 'AutoDepositor99',
      type: 'deposit',
      items: [],
      gemAmount: 25_000_000,
      status: 'pending',
      settledInFirebase: true,
      createdAtMs: 1_750_000_000_000,
      updatedAtMs: 1_750_000_000_000,
    });

    const res1 = processAutoDepositFromBotServer({
      externalId: 'mail_uuid_abc123',
      robloxId: 123456,
      robloxUsername: 'AutoDepositor99',
      gemAmount: 25_000_000,
      pets: [{ name: 'Titanic Cat' }],
      source: 'mailbox',
      catalog: sampleCatalog,
      nowMs: 1_750_000_010_000,
    });

    assert.equal(res1.ok, true);
    if (res1.ok) {
      assert.equal(res1.idempotentReplay, false);
      assert.equal(res1.matchedPendingTrade, true);
      assert.equal(res1.trade.id, 'tr-pending-dep-1');
      assert.equal(res1.trade.status, 'completed');
      assert.equal(res1.user.gems, 25_500_000);
      assert.equal(res1.user.inventory.length, 1);
      assert.equal(res1.user.inventory[0].value, 15_000_000_000);
    }

    // Replaying the same externalId MUST NOT double-credit Gems or Pets
    const replay = processAutoDepositFromBotServer({
      externalId: 'mail_uuid_abc123',
      robloxId: 123456,
      robloxUsername: 'AutoDepositor99',
      gemAmount: 25_000_000,
      pets: [{ name: 'Titanic Cat' }],
      source: 'mailbox',
      catalog: sampleCatalog,
      nowMs: 1_750_000_015_000,
    });
    assert.equal(replay.ok, true);
    if (replay.ok) {
      assert.equal(replay.idempotentReplay, true);
    }
    const finalUser = findStoredUserByUid(uid)!;
    assert.equal(finalUser.gems, 25_500_000);
    assert.equal(finalUser.inventory.length, 1);
  });

  it('claims, completes, re-queues, and refunds auto-withdrawals atomically', () => {
    const player = upsertRobloxProfile(654321, {
      robloxUsername: 'WithdrawPlayer',
      gems: 100_000_000,
      isVerified: true,
    });
    const uid = player.canonicalUid!;

    saveTradeTicket({
      id: 'tr-wd-1',
      uid,
      discordId: '',
      discordUsername: 'WithdrawPlayer',
      robloxId: 654321,
      robloxUsername: 'WithdrawPlayer',
      type: 'withdraw_gems',
      items: [],
      gemAmount: 40_000_000,
      status: 'pending',
      settledInFirebase: true,
      createdAtMs: 1_750_000_000_000,
      updatedAtMs: 1_750_000_000_000,
    });

    const pending1 = listPendingBotWithdrawalsServer(1_750_000_005_000);
    assert.equal(pending1.enabled, true);
    assert.equal(pending1.withdrawals.length, 1);

    const claim1 = claimBotWithdrawalServer('tr-wd-1', 1_750_000_006_000);
    assert.equal(claim1.ok, true);
    assert.equal(claim1.trade?.status, 'in_trade');

    const claimDup = claimBotWithdrawalServer('tr-wd-1', 1_750_000_007_000);
    assert.equal(claimDup.ok, false);

    const failRetry = failBotWithdrawalServer(
      'tr-wd-1',
      { refund: false, reason: 'Roblox rate limit' },
      1_750_000_008_000
    );
    assert.equal(failRetry.ok, true);
    assert.equal(getTradeTicket('tr-wd-1')?.status, 'pending');

    assert.equal(claimBotWithdrawalServer('tr-wd-1', 1_750_000_009_000).ok, true);
    const done = completeBotWithdrawalServer('tr-wd-1', 'ps99_mail_999', 1_750_000_010_000);
    assert.equal(done.ok, true);
    assert.equal(done.trade?.status, 'completed');

    saveTradeTicket({
      id: 'tr-wd-2',
      uid,
      discordId: '',
      discordUsername: 'WithdrawPlayer',
      robloxId: 654321,
      robloxUsername: 'WithdrawPlayer',
      type: 'withdraw_gems',
      items: [],
      gemAmount: 25_000_000,
      status: 'pending',
      settledInFirebase: true,
      createdAtMs: 1_750_000_011_000,
      updatedAtMs: 1_750_000_011_000,
    });
    const refunded = failBotWithdrawalServer(
      'tr-wd-2',
      { refund: true, reason: 'Invalid username' },
      1_750_000_012_000
    );
    assert.equal(refunded.ok, true);
    assert.equal(refunded.trade?.status, 'declined');
    assert.equal(findStoredUserByUid(uid)?.gems, 125_000_000);
    assert.ok(listAutoBotLogsServer().length >= 4);
  });

  it('validates bot secrets, rotation, toggles, and generates Solara Direct-Remote Luau script', () => {
    const initialSecret = getEffectiveAutoBotSecretServer();
    assert.ok(initialSecret.startsWith('99flip_bot_'));
    assert.equal(verifyAutoBotSecretServer(initialSecret), true);
    assert.equal(verifyAutoBotSecretServer('wrong-secret'), false);

    const rotated = rotateAutoBotSecretServer();
    assert.notEqual(rotated.secret, initialSecret);
    assert.equal(verifyAutoBotSecretServer(initialSecret), false);
    assert.equal(verifyAutoBotSecretServer(rotated.secret), true);

    const updated = updateAutoBotConfigServer({
      autoFulfillWithdrawals: false,
      maxAutoWithdrawGems: 100_000_000,
    });
    assert.equal(updated.autoFulfillWithdrawals, false);
    assert.equal(updated.maxAutoWithdrawGems, 100_000_000);
    assert.equal(getAutoBotConfigServer().autoFulfillWithdrawals, false);

    const script = buildPs99LuauAutoBotScript({
      apiBaseUrl: 'https://99flip.gg/',
      botSecret: rotated.secret,
      holderRobloxUsername: 'littlechimp_og',
    });
    assert.ok(script.includes('API_BASE = "https://99flip.gg"'));
    assert.ok(script.includes(`BOT_SECRET = "${rotated.secret}"`));
    assert.ok(script.includes('/api/bot/auto-deposit'));
    assert.ok(script.includes('/api/bot/withdrawals/pending'));
    assert.ok(script.includes('/api/bot/validate-offer'));
    assert.ok(script.includes('/api/bot/offline'));
    assert.ok(script.includes('Set3dRenderingEnabled'));
    assert.ok(script.includes('setfpscap'));
    assert.ok(script.includes('VirtualUser'));
    assert.ok(script.includes('pendingDepositQueue'));
    assert.ok(script.includes('invokeNet("Mailbox: Get")'));
    assert.ok(script.includes('invokeNet("Mailbox: Claim", mailUuid)'));
    assert.ok(script.includes('invokeNet("Trading: SetReady"'));
    assert.ok(script.includes('invokeNet("Trading: SetConfirmed"'));
    assert.ok(script.includes('tryClickTradeAcceptGui'));
    assert.ok(script.includes('status_code'));
    assert.ok(script.includes('HTML page'));
    assert.ok(script.includes('boostThreadIdentity'));
    assert.ok(script.includes('httpQueue'));
    assert.ok(script.indexOf('sendHeartbeat(true)') < script.indexOf('require(Library.Client.Network)'));
    assert.ok(!script.includes('discord.com/api/webhooks'));
  });

  it('switches automatically between auto and manual mode, tracks live server join links, and blocks displayName spoofing', () => {
    assert.equal(getAutoBotConfigServer().effectiveMode, 'manual');

    upsertRobloxProfile(888888, {
      robloxUsername: 'RealUsername88',
      displayName: 'SpoofedTarget',
      gems: 0,
      isVerified: true,
    });
    assert.equal(findStoredUserByRobloxAccount(0, 'SpoofedTarget'), null);
    assert.equal(findStoredUserByRobloxAccount(0, 'realusername88')?.robloxId, 888888);

    const now = Date.now();
    const online = recordAutoBotHeartbeatServer(now, {
      placeId: 8737899170,
      jobId: 'abc12345-6789-0000-1111-222233334444',
    });
    assert.equal(online.isOnline, true);
    assert.equal(online.effectiveMode, 'auto');
    assert.ok(online.activeJoinUrl?.includes('placeId=8737899170'));
    assert.ok(online.activeDeepLinkUrl?.startsWith('roblox://experiences/start?'));
    const pub = getPublicAutoBotStatusServer(now);
    assert.equal(pub.mode, 'auto');
    assert.equal(pub.activePlaceId, 8737899170);
    assert.equal(consumeAutoBotPresenceTransitionServer(now), 'online');
    assert.equal(consumeAutoBotPresenceTransitionServer(now), null);

    // Simulate PC shutting off (heartbeat expired >45s ago)
    const expiredConfig = getAutoBotConfigServer(now + 60_000);
    assert.equal(expiredConfig.isOnline, false);
    assert.equal(expiredConfig.effectiveMode, 'manual');
    assert.equal(expiredConfig.activeJoinUrl, null);
    assert.equal(consumeAutoBotPresenceTransitionServer(now + 60_000), 'offline');

    // Clean stop flips immediately to manual and clears live server link
    recordAutoBotHeartbeatServer(now, {
      placeId: 8737899170,
      jobId: 'abc12345-6789-0000-1111-222233334444',
    });
    const offline = setAutoBotOfflineServer();
    assert.equal(offline.isOnline, false);
    assert.equal(offline.effectiveMode, 'manual');
    assert.equal(offline.activeJobId, null);
  });

  it('validates Huge+/Gems offers and resolves reversed variant ordering', () => {
    const catalog: Ps99RapPet[] = [
      {
        id: 'huge-cat',
        name: 'Huge Cat',
        rarity: 'Huge',
        value: 500_000_000,
        variant: 'Normal',
        imageUrl: '/api/ps99/image/1',
      },
      {
        id: 'exclusive-dog',
        name: 'Exclusive Dog',
        rarity: 'Exclusive',
        value: 2_000_000,
        variant: 'Normal',
        imageUrl: '/api/ps99/image/2',
      },
      {
        id: 'shiny-golden-huge-cat',
        name: 'Shiny Golden Huge Cat',
        rarity: 'Huge',
        value: 2_500_000_000,
        variant: 'Shiny Golden',
        imageUrl: '/api/ps99/image/99',
      },
    ];
    assert.equal(
      validateBotOfferServer({ gemAmount: 0, pets: [{ name: 'Huge Cat' }], catalog }).accepted,
      true
    );
    assert.equal(
      validateBotOfferServer({ gemAmount: 0, pets: [{ name: 'Exclusive Dog' }], catalog }).accepted,
      false
    );
    assert.equal(
      validateBotOfferServer({
        gemAmount: 50_000_000,
        pets: [{ name: 'Huge Cat' }, { name: 'Exclusive Dog' }],
        catalog,
      }).accepted,
      false
    );
    assert.equal(
      validateBotOfferServer({ gemAmount: 10_000_000, pets: [], catalog }).accepted,
      true
    );
    const resolvedRev = resolveBotIncomingPets(
      [{ name: 'Huge Cat', variant: 'Golden Shiny' }],
      catalog
    );
    assert.equal(resolvedRev[0].value, 2_500_000_000);
    assert.equal(resolvedRev[0].name, 'Shiny Golden Huge Cat');
  });
});
