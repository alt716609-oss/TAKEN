import type { AltLoginAlert, RemovedUserEntry } from '../types';

const DEVICE_ID_RE = /^[a-zA-Z0-9_-]{12,96}$/;

export function normalizeClientDeviceId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return DEVICE_ID_RE.test(trimmed) ? trimmed : '';
}

export interface AltMatchCandidate {
  uid?: string;
  robloxId?: number;
  discordId?: string;
  deviceHash?: string;
  ipHash?: string;
}

export type AltMatchType = 'device_and_ip' | 'device' | 'ip' | 'account';

export function matchRemovedUserSignature(
  candidate: AltMatchCandidate,
  removedUsers: RemovedUserEntry[]
): { matched: RemovedUserEntry; matchType: AltMatchType } | null {
  if (!Array.isArray(removedUsers) || removedUsers.length === 0) return null;

  const deviceHash = typeof candidate.deviceHash === 'string' ? candidate.deviceHash.trim() : '';
  const ipHash = typeof candidate.ipHash === 'string' ? candidate.ipHash.trim() : '';
  const uid = typeof candidate.uid === 'string' ? candidate.uid.trim() : '';
  const discordId = typeof candidate.discordId === 'string' ? candidate.discordId.trim() : '';
  const robloxId = Math.max(0, Math.round(Number(candidate.robloxId) || 0));

  let ipOnlyFallback: RemovedUserEntry | null = null;

  for (const entry of removedUsers) {
    if (!entry || entry.restored) continue;

    const sameAccount =
      (uid && entry.uid === uid) ||
      (robloxId > 0 && entry.robloxId === robloxId) ||
      (discordId && Boolean(entry.discordId) && entry.discordId === discordId);

    const sameDevice =
      Boolean(deviceHash) &&
      Array.isArray(entry.deviceHashes) &&
      entry.deviceHashes.includes(deviceHash);

    const sameIp =
      Boolean(ipHash) &&
      Array.isArray(entry.ipHashes) &&
      entry.ipHashes.includes(ipHash);

    if (sameDevice && sameIp) {
      return { matched: entry, matchType: 'device_and_ip' };
    }
    if (sameDevice) {
      return { matched: entry, matchType: 'device' };
    }
    if (sameAccount) {
      return { matched: entry, matchType: 'account' };
    }
    if (sameIp && !ipOnlyFallback) {
      ipOnlyFallback = entry;
    }
  }

  if (ipOnlyFallback) {
    return { matched: ipOnlyFallback, matchType: 'ip' };
  }
  return null;
}

export function findRecentAltAlert(
  alerts: AltLoginAlert[],
  newUid: string,
  matchedRemovedUid: string,
  nowMs: number,
  dedupeWindowMs = 6 * 60 * 60 * 1000
): AltLoginAlert | null {
  if (!Array.isArray(alerts)) return null;
  return (
    alerts.find(
      (a) =>
        a.newUid === newUid &&
        a.matchedRemovedUid === matchedRemovedUid &&
        nowMs - (a.lastSeenAtMs || a.detectedAtMs) < dedupeWindowMs
    ) || null
  );
}
