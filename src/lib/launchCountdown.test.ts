import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FOUR_HOURS_MS,
  ONE_HOUR_MS,
  applyLaunchDecision,
  computeCountdownBreakdown,
  createInitialLaunchCountdown,
  evaluateLaunchCountdownTick,
} from './launchCountdown.ts';

describe('launchCountdown pure state machine', () => {
  it('initializes an exact 4-hour (14,400,000 ms) countdown and flags start DM', () => {
    const t0 = 1_700_000_000_000;
    const init = createInitialLaunchCountdown(t0);

    assert.equal(init.status, 'counting');
    assert.equal(init.startedAtMs, t0);
    assert.equal(init.endsAtMs - init.startedAtMs, FOUR_HOURS_MS);
    assert.equal(FOUR_HOURS_MS, 4 * 60 * 60 * 1000);
    assert.equal(init.startDmSentAtMs, null);
    assert.equal(init.endDmSentAtMs, null);

    const tick0 = evaluateLaunchCountdownTick(init, t0);
    assert.equal(tick0.shouldSendStartDm, true);
    assert.equal(tick0.shouldSendEndDm, false);
    assert.equal(tick0.nextState.status, 'counting');

    const bdStart = computeCountdownBreakdown(init.startedAtMs, init.endsAtMs, t0);
    assert.equal(bdStart.hours, 4);
    assert.equal(bdStart.minutes, 0);
    assert.equal(bdStart.seconds, 0);
    assert.equal(bdStart.hoursStr, '04');
    assert.equal(bdStart.minutesStr, '00');
    assert.equal(bdStart.secondsStr, '00');
    assert.equal(bdStart.progressPercent, 0);
    assert.equal(bdStart.isComplete, false);
  });

  it('computes halfway breakdown accurately and transitions cleanly after 4 hours', () => {
    const t0 = 1_700_000_000_000;
    const init = createInitialLaunchCountdown(t0);
    const markedStart = { ...init, startDmSentAtMs: t0 + 150 };

    const tHalf = t0 + 2 * ONE_HOUR_MS + 15 * 60_000 + 30_000;
    const bdHalf = computeCountdownBreakdown(markedStart.startedAtMs, markedStart.endsAtMs, tHalf);
    assert.equal(bdHalf.hours, 1);
    assert.equal(bdHalf.minutes, 44);
    assert.equal(bdHalf.seconds, 30);
    assert.equal(bdHalf.hoursStr, '01');
    assert.equal(bdHalf.minutesStr, '44');
    assert.equal(bdHalf.secondsStr, '30');
    assert.equal(bdHalf.isComplete, false);

    const tickBefore = evaluateLaunchCountdownTick(markedStart, tHalf);
    assert.equal(tickBefore.changed, false);
    assert.equal(tickBefore.shouldSendStartDm, false);
    assert.equal(tickBefore.shouldSendEndDm, false);

    const tEnd = t0 + FOUR_HOURS_MS;
    const tickAtEnd = evaluateLaunchCountdownTick(markedStart, tEnd);
    assert.equal(tickAtEnd.changed, true);
    assert.equal(tickAtEnd.nextState.status, 'awaiting_release');
    assert.equal(tickAtEnd.shouldSendStartDm, false);
    assert.equal(tickAtEnd.shouldSendEndDm, true);

    const bdEnd = computeCountdownBreakdown(markedStart.startedAtMs, markedStart.endsAtMs, tEnd + 5000);
    assert.equal(bdEnd.totalMs, 0);
    assert.equal(bdEnd.hoursStr, '00');
    assert.equal(bdEnd.minutesStr, '00');
    assert.equal(bdEnd.secondsStr, '00');
    assert.equal(bdEnd.progressPercent, 100);
    assert.equal(bdEnd.isComplete, true);
  });

  it('handles owner release, hold, +1h extend, and 4h restart decisions cleanly', () => {
    const t0 = 1_700_000_000_000;
    const tEnd = t0 + FOUR_HOURS_MS;
    const expired = {
      ...createInitialLaunchCountdown(t0),
      status: 'awaiting_release' as const,
      startDmSentAtMs: t0 + 100,
      endDmSentAtMs: tEnd + 100,
    };

    const held = applyLaunchDecision(expired, 'hold', 'littlechimp_og', tEnd + 5000);
    assert.equal(held.status, 'held');
    assert.equal(held.releaseDecisionBy, 'littlechimp_og');

    const released = applyLaunchDecision(held, 'release', 'littlechimp_og', tEnd + 15000);
    assert.equal(released.status, 'released');
    assert.equal(released.releaseDecisionAtMs, tEnd + 15000);

    const extended = applyLaunchDecision(expired, 'extend_1h', 'littlechimp_og', tEnd + 2000);
    assert.equal(extended.status, 'counting');
    assert.equal(extended.endDmSentAtMs, null);
    assert.equal(extended.endsAtMs, tEnd + 2000 + ONE_HOUR_MS);

    const restarted = applyLaunchDecision(released, 'restart_4h', 'littlechimp_og', tEnd + 50000);
    assert.equal(restarted.status, 'counting');
    assert.equal(restarted.startedAtMs, tEnd + 50000);
    assert.equal(restarted.endsAtMs, tEnd + 50000 + FOUR_HOURS_MS);
    assert.equal(restarted.startDmSentAtMs, null);
    assert.equal(restarted.endDmSentAtMs, null);

    const kept = applyLaunchDecision(restarted, 'keep_counting', 'littlechimp_og', tEnd + 51000);
    assert.equal(kept.status, 'counting');
    assert.equal(kept.endsAtMs, tEnd + 50000 + FOUR_HOURS_MS);
  });
});
