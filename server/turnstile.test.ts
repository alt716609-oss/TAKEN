import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  createGiveawayHumanChallenge,
  getTurnstilePublicConfig,
  verifyGiveawayEntryVerification,
  verifySignedHumanChallenge,
} from './turnstile.ts';

describe('server/turnstile anti-bot verification', () => {
  afterEach(() => {
    delete process.env['CLOUDFLARE_TURNSTILE_SITE_KEY'];
    delete process.env['CLOUDFLARE_TURNSTILE_SECRET_KEY'];
    (globalThis as Record<string, unknown>).__ps99ConsumedNonces = undefined;
    (globalThis as Record<string, unknown>).__ps99ConsumedCfTokens = undefined;
  });

  it('defaults to built-in signed challenge when Cloudflare keys are not configured', () => {
    const cfg = getTurnstilePublicConfig();
    assert.equal(cfg.mode, 'builtin');
    assert.equal(cfg.cloudflareConfigured, false);
    assert.equal(cfg.siteKey, null);
  });

  it('issues and validates single-use signed human challenges with timing and identity binding', () => {
    const baseNow = 1_750_000_000_000;
    const ch = createGiveawayHumanChallenge({
      uid: 'roblox_123',
      giveawayId: 'gw-999',
      nowMs: baseNow,
    });

    // Too fast (automated instant bot post) -> rejected
    const tooFast = verifySignedHumanChallenge({
      challengeToken: ch.challengeToken,
      uid: 'roblox_123',
      giveawayId: 'gw-999',
      nowMs: baseNow + 200,
    });
    assert.equal(tooFast.ok, false);

    // Wrong user -> rejected
    const wrongUser = verifySignedHumanChallenge({
      challengeToken: ch.challengeToken,
      uid: 'roblox_999',
      giveawayId: 'gw-999',
      nowMs: baseNow + 1500,
    });
    assert.equal(wrongUser.ok, false);

    // Valid after minimum delay -> accepted
    const valid = verifySignedHumanChallenge({
      challengeToken: ch.challengeToken,
      uid: 'roblox_123',
      giveawayId: 'gw-999',
      nowMs: baseNow + 1500,
    });
    assert.equal(valid.ok, true);

    // Replay of same challenge token -> rejected
    const replay = verifySignedHumanChallenge({
      challengeToken: ch.challengeToken,
      uid: 'roblox_123',
      giveawayId: 'gw-999',
      nowMs: baseNow + 2000,
    });
    assert.equal(replay.ok, false);
  });

  it('verifies Cloudflare Turnstile token via siteverify and blocks token replay', async () => {
    process.env['CLOUDFLARE_TURNSTILE_SITE_KEY'] = '0x4AAAAAAATestSiteKey';
    process.env['CLOUDFLARE_TURNSTILE_SECRET_KEY'] = '0x4AAAAAAATestSecretKey';

    const cfg = getTurnstilePublicConfig();
    assert.equal(cfg.mode, 'cloudflare');
    assert.equal(cfg.cloudflareConfigured, true);
    assert.equal(cfg.siteKey, '0x4AAAAAAATestSiteKey');

    const mockFetch: typeof fetch = async (_url, init) => {
      const bodyStr = String(init?.body || '');
      const ok = bodyStr.includes('response=cf-valid-token-123456');
      return new Response(JSON.stringify({ success: ok }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const missing = await verifyGiveawayEntryVerification({
      uid: 'u1',
      giveawayId: 'gw1',
      turnstileToken: '',
      fetchImpl: mockFetch,
    });
    assert.equal(missing.ok, false);
    assert.equal(missing.mode, 'cloudflare');

    const failed = await verifyGiveawayEntryVerification({
      uid: 'u1',
      giveawayId: 'gw1',
      turnstileToken: 'cf-bad-token-123456',
      fetchImpl: mockFetch,
    });
    assert.equal(failed.ok, false);

    const passed = await verifyGiveawayEntryVerification({
      uid: 'u1',
      giveawayId: 'gw1',
      turnstileToken: 'cf-valid-token-123456',
      remoteIp: '1.2.3.4',
      fetchImpl: mockFetch,
    });
    assert.equal(passed.ok, true);
    assert.equal(passed.mode, 'cloudflare');

    const replayed = await verifyGiveawayEntryVerification({
      uid: 'u1',
      giveawayId: 'gw1',
      turnstileToken: 'cf-valid-token-123456',
      fetchImpl: mockFetch,
    });
    assert.equal(replayed.ok, false);
  });
});
