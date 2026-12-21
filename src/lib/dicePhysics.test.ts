import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDieSettlePose,
  computeDieTumblePose,
  snapAngleToNextFullTurn,
} from './dicePhysics.ts';

test('computeDieTumblePose is continuous with launch anticipation and airborne bounce', () => {
  const start = computeDieTumblePose(0, { index: 0, delayMs: 0 });
  const dip = computeDieTumblePose(0.055, { index: 0, delayMs: 0 });
  const airborne = computeDieTumblePose(0.28, { index: 0, delayMs: 0 });

  assert.equal(start.y, 0);
  assert.ok(dip.y < 0, 'expected downward launch anticipation dip');
  assert.ok(dip.squashY < 1, 'expected slight vertical compression on windup');
  assert.ok(airborne.y > 10, 'expected die to launch upward after anticipation');
  assert.ok(airborne.shadowScale < start.shadowScale, 'shadow should shrink when airborne');
});

test('snapAngleToNextFullTurn rolls forward cleanly to an exact 360-degree multiple', () => {
  assert.equal(snapAngleToNextFullTurn(0, 1), 360);
  assert.equal(snapAngleToNextFullTurn(145, 1), 720);
  assert.equal(snapAngleToNextFullTurn(361, 1), 1080);
  assert.equal(snapAngleToNextFullTurn(-145, 1), -720);
  assert.equal(snapAngleToNextFullTurn(500, 0) % 360, 0);
  assert.ok(snapAngleToNextFullTurn(500, 0) >= 500);
});

test('computeDieSettlePose preserves momentum from tumble pose and lands flat on winning face', () => {
  const from = computeDieTumblePose(0.85, { index: 1, delayMs: 90 });
  const targetRx = snapAngleToNextFullTurn(from.rx, 1);
  const targetRy = snapAngleToNextFullTurn(from.ry, 1);
  const targetRz = 0;

  const firstFrame = computeDieSettlePose(0, 900, from, targetRx, targetRy, targetRz, true);
  assert.equal(firstFrame.rx, from.rx);
  assert.equal(firstFrame.ry, from.ry);
  assert.equal(firstFrame.x, from.x);

  const midBounce = computeDieSettlePose(520, 900, from, targetRx, targetRy, targetRz, true);
  assert.ok(midBounce.y > 0, 'expected secondary bounce after first table hit');

  const settled = computeDieSettlePose(900, 900, from, targetRx, targetRy, targetRz, true);
  assert.equal(settled.y, 0);
  assert.equal(settled.x, 0);
  assert.equal(settled.rx, targetRx);
  assert.equal(settled.ry, targetRy);
  assert.equal(settled.rz, 0);
  assert.ok(settled.rx % 360 === 0);
  assert.ok(settled.ry % 360 === 0);
  assert.ok(settled.scale > 1.05);
});
