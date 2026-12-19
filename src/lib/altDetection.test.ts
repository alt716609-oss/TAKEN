import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findRecentAltAlert,
  matchRemovedUserSignature,
  normalizeClientDeviceId,
} from './altDetection';
import type { AltLoginAlert, RemovedUserEntry } from '../types';

test('normalizeClientDeviceId validates safe length and charset', () => {
  assert.equal(normalizeClientDeviceId('abc_123-def456'), 'abc_123-def456');
  assert.equal(normalizeClientDeviceId('short'), '');
  assert.equal(normalizeClientDeviceId('bad id with spaces!!'), '');
  assert.equal(normalizeClientDeviceId(null), '');
});

test('matchRemovedUserSignature detects alt logins by device, IP, or both without false positives', () => {
  const removed: RemovedUserEntry[] = [
    {
      uid: 'roblox_111',
      robloxId: 111,
      username: 'ScammerGuy',
      reason: 'Scamming',
      removedBy: 'littlechimp_og',
      removedAtMs: 1000,
      deviceHashes: ['dev_hash_a'],
      ipHashes: ['ip_hash_a'],
    },
    {
      uid: 'roblox_222',
      robloxId: 222,
      username: 'OldRestored',
      reason: 'Test',
      removedBy: 'littlechimp_og',
      removedAtMs: 1000,
      deviceHashes: ['dev_hash_b'],
      ipHashes: ['ip_hash_b'],
      restored: true,
    },
  ];

  // Same device + IP on a brand new account
  const both = matchRemovedUserSignature(
    { uid: 'roblox_999', robloxId: 999, deviceHash: 'dev_hash_a', ipHash: 'ip_hash_a' },
    removed
  );
  assert.equal(both?.matched.username, 'ScammerGuy');
  assert.equal(both?.matchType, 'device_and_ip');

  // Same device, changed IP
  const devOnly = matchRemovedUserSignature(
    { uid: 'roblox_998', robloxId: 998, deviceHash: 'dev_hash_a', ipHash: 'other_ip' },
    removed
  );
  assert.equal(devOnly?.matchType, 'device');

  // Same IP, incognito/different device
  const ipOnly = matchRemovedUserSignature(
    { uid: 'roblox_997', robloxId: 997, deviceHash: 'other_dev', ipHash: 'ip_hash_a' },
    removed
  );
  assert.equal(ipOnly?.matchType, 'ip');

  // Restored entry should NOT trigger an alert
  const restored = matchRemovedUserSignature(
    { uid: 'roblox_996', robloxId: 996, deviceHash: 'dev_hash_b', ipHash: 'ip_hash_b' },
    removed
  );
  assert.equal(restored, null);

  // Completely unrelated visitor
  const clean = matchRemovedUserSignature(
    { uid: 'roblox_555', robloxId: 555, deviceHash: 'fresh_dev', ipHash: 'fresh_ip' },
    removed
  );
  assert.equal(clean, null);
});

test('findRecentAltAlert deduplicates repeat alerts within cooldown window', () => {
  const alerts: AltLoginAlert[] = [
    {
      id: 'alt-1',
      newUid: 'roblox_999',
      newUsername: 'NewAlt',
      newRobloxId: 999,
      matchedRemovedUid: 'roblox_111',
      matchedRemovedUsername: 'ScammerGuy',
      matchedRemovedReason: 'Scamming',
      matchType: 'device',
      detectedAtMs: 1_000_000,
      lastSeenAtMs: 1_000_000,
      seenCount: 1,
    },
  ];
  assert.ok(findRecentAltAlert(alerts, 'roblox_999', 'roblox_111', 1_000_000 + 60_000));
  assert.equal(findRecentAltAlert(alerts, 'roblox_999', 'roblox_111', 1_000_000 + 7 * 3600_000), null);
});
