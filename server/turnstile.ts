import crypto from 'node:crypto';
import type { TurnstilePublicConfig } from '../src/types.ts';

const CHALLENGE_PREFIX = 'gwtch1.';
const MIN_HUMAN_ELAPSED_MS = 900;
const CHALLENGE_TTL_MS = 10 * 60 * 1000;

const globalTurnstileRef = globalThis as typeof globalThis & {
  __ps99TurnstileSecret?: string;
  __ps99ConsumedNonces?: Map<string, number>;
  __ps99ConsumedCfTokens?: Map<string, number>;
};

function readCleanSecretEnv(name: string): string {
  const raw = (process.env[name] || '').trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

function getSigningKey(): Buffer {
  const configured =
    readCleanSecretEnv('CLOUDFLARE_TURNSTILE_SECRET_KEY') ||
    readCleanSecretEnv('OAUTH_STATE_SECRET') ||
    readCleanSecretEnv('DISCORD_CLIENT_SECRET');
  const base =
    configured ||
    (globalTurnstileRef.__ps99TurnstileSecret ??= crypto.randomBytes(32).toString('hex'));
  return crypto.createHash('sha256').update(`99flip-turnstile-v1:${base}`, 'utf8').digest();
}

function getConsumedMap(key: '__ps99ConsumedNonces' | '__ps99ConsumedCfTokens'): Map<string, number> {
  const map = (globalTurnstileRef[key] ??= new Map<string, number>());
  if (map.size > 500) {
    const now = Date.now();
    for (const [k, exp] of map.entries()) {
      if (exp <= now) map.delete(k);
    }
  }
  return map;
}

export function getTurnstileServerKeys(): { siteKey: string; secretKey: string } {
  return {
    siteKey: readCleanSecretEnv('CLOUDFLARE_TURNSTILE_SITE_KEY'),
    secretKey: readCleanSecretEnv('CLOUDFLARE_TURNSTILE_SECRET_KEY'),
  };
}

export function getTurnstilePublicConfig(): TurnstilePublicConfig {
  const { siteKey, secretKey } = getTurnstileServerKeys();
  const cloudflareConfigured = Boolean(siteKey && secretKey);
  return {
    mode: cloudflareConfigured ? 'cloudflare' : 'builtin',
    cloudflareConfigured,
    siteKey: cloudflareConfigured ? siteKey : null,
  };
}

interface ChallengePayload {
  uid: string;
  giveawayId: string;
  nonce: string;
  issuedAtMs: number;
  expiresAtMs: number;
}

export function createGiveawayHumanChallenge(params: {
  uid: string;
  giveawayId: string;
  nowMs?: number;
}): {
  challengeToken: string;
  issuedAtMs: number;
  minWaitMs: number;
  expiresAtMs: number;
} {
  const nowMs = Math.max(0, Math.round(params.nowMs ?? Date.now()));
  const expiresAtMs = nowMs + CHALLENGE_TTL_MS;
  const payload: ChallengePayload = {
    uid: String(params.uid || '').trim(),
    giveawayId: String(params.giveawayId || '').trim(),
    nonce: crypto.randomBytes(12).toString('hex'),
    issuedAtMs: nowMs,
    expiresAtMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(`${CHALLENGE_PREFIX}${encoded}`, 'utf8')
    .digest('base64url');
  return {
    challengeToken: `${CHALLENGE_PREFIX}${encoded}.${sig}`,
    issuedAtMs: nowMs,
    minWaitMs: MIN_HUMAN_ELAPSED_MS,
    expiresAtMs,
  };
}

export function verifySignedHumanChallenge(params: {
  challengeToken: unknown;
  uid: string;
  giveawayId: string;
  nowMs?: number;
}): { ok: boolean; error?: string } {
  const token = typeof params.challengeToken === 'string' ? params.challengeToken.trim() : '';
  if (!token.startsWith(CHALLENGE_PREFIX)) {
    return { ok: false, error: 'Complete the human verification check before entering.' };
  }

  const body = token.slice(CHALLENGE_PREFIX.length);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) {
    return { ok: false, error: 'Invalid verification token. Please retry the check.' };
  }

  const encoded = body.slice(0, dotIdx);
  const sig = body.slice(dotIdx + 1);
  if (!encoded || !sig) {
    return { ok: false, error: 'Invalid verification token. Please retry the check.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(`${CHALLENGE_PREFIX}${encoded}`, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, error: 'Verification signature mismatch. Please try again.' };
  }

  let payload: ChallengePayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ChallengePayload;
  } catch {
    return { ok: false, error: 'Malformed verification challenge. Please retry.' };
  }

  const nowMs = Math.max(0, Math.round(params.nowMs ?? Date.now()));
  if (payload.uid !== String(params.uid || '').trim()) {
    return { ok: false, error: 'Verification token does not match your account.' };
  }
  if (payload.giveawayId !== String(params.giveawayId || '').trim()) {
    return { ok: false, error: 'Verification token was issued for a different giveaway.' };
  }
  if (nowMs > payload.expiresAtMs) {
    return { ok: false, error: 'Verification check expired. Please re-verify.' };
  }
  if (nowMs - payload.issuedAtMs < MIN_HUMAN_ELAPSED_MS) {
    return { ok: false, error: 'Verification submitted too quickly. Wait 1 second and try again.' };
  }

  const consumed = getConsumedMap('__ps99ConsumedNonces');
  if (consumed.has(payload.nonce)) {
    return { ok: false, error: 'Verification check already used. Please re-verify.' };
  }
  consumed.set(payload.nonce, payload.expiresAtMs);
  return { ok: true };
}

export async function verifyGiveawayEntryVerification(params: {
  uid: string;
  giveawayId: string;
  turnstileToken?: unknown;
  challengeToken?: unknown;
  remoteIp?: string;
  nowMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; mode: 'cloudflare' | 'builtin'; error?: string }> {
  const { siteKey, secretKey } = getTurnstileServerKeys();
  const cloudflareActive = Boolean(siteKey && secretKey);

  if (cloudflareActive) {
    const token =
      typeof params.turnstileToken === 'string' ? params.turnstileToken.trim() : '';
    if (!token || token.length < 10) {
      return {
        ok: false,
        mode: 'cloudflare',
        error: 'Please complete the Cloudflare Turnstile check before joining.',
      };
    }

    const tokenDigest = crypto.createHash('sha256').update(token, 'utf8').digest('hex');
    const consumedCf = getConsumedMap('__ps99ConsumedCfTokens');
    if (consumedCf.has(tokenDigest)) {
      return {
        ok: false,
        mode: 'cloudflare',
        error: 'This Cloudflare verification token was already used. Please refresh and verify again.',
      };
    }

    const fetchFn = params.fetchImpl || globalThis.fetch;
    const body = new URLSearchParams();
    body.set('secret', secretKey);
    body.set('response', token);
    if (params.remoteIp) {
      body.set('remoteip', params.remoteIp);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: controller.signal,
      });
      const json = (await resp.json().catch(() => null)) as {
        success?: boolean;
        'error-codes'?: string[];
      } | null;
      if (!resp.ok || !json?.success) {
        return {
          ok: false,
          mode: 'cloudflare',
          error: 'Cloudflare Turnstile verification failed. Please retry the check.',
        };
      }
      consumedCf.set(tokenDigest, (params.nowMs ?? Date.now()) + CHALLENGE_TTL_MS);
      return { ok: true, mode: 'cloudflare' };
    } catch {
      return {
        ok: false,
        mode: 'cloudflare',
        error: 'Could not reach Cloudflare verification service. Please retry.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  const builtin = verifySignedHumanChallenge({
    challengeToken: params.challengeToken,
    uid: params.uid,
    giveawayId: params.giveawayId,
    nowMs: params.nowMs,
  });
  return {
    ok: builtin.ok,
    mode: 'builtin',
    error: builtin.error,
  };
}
