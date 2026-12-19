import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWheelSegments,
  computeDonutArcPath,
  computeWinningWheelRotation,
} from './jackpotWheel';

test('buildWheelSegments returns empty array for empty or zero-value pot', () => {
  assert.deepEqual(buildWheelSegments([]), []);
  assert.deepEqual(
    buildWheelSegments([{ uid: 'u1', username: 'A', color: '#fff', totalValue: 0 }]),
    []
  );
});

test('buildWheelSegments partitions 360 degrees proportionally', () => {
  const segs = buildWheelSegments([
    { uid: 'u1', username: 'Alice', color: '#38bdf8', totalValue: 25 },
    { uid: 'u2', username: 'Bob', color: '#34d399', totalValue: 75 },
  ]);
  assert.equal(segs.length, 2);
  assert.equal(segs[0].startDeg, 0);
  assert.equal(segs[0].endDeg, 90);
  assert.equal(segs[0].midDeg, 45);
  assert.equal(segs[0].pct, 25);
  assert.equal(segs[1].startDeg, 90);
  assert.equal(segs[1].endDeg, 360);
  assert.equal(segs[1].midDeg, 225);
  assert.equal(segs[1].pct, 75);
});

test('computeWinningWheelRotation aligns winner midpoint to 0 deg top pointer', () => {
  const segs = buildWheelSegments([
    { uid: 'u1', username: 'Alice', color: '#38bdf8', totalValue: 25 },
    { uid: 'u2', username: 'Bob', color: '#34d399', totalValue: 75 },
  ]);
  const rotAlice = computeWinningWheelRotation(segs, 'u1', 5);
  assert.equal((segs[0].midDeg + rotAlice) % 360, 0);
  assert.equal(rotAlice, 5 * 360 + 315);

  const rotBob = computeWinningWheelRotation(segs, 'u2', 3);
  assert.equal((segs[1].midDeg + rotBob) % 360, 0);
  assert.equal(rotBob, 3 * 360 + 135);
});

test('computeDonutArcPath builds valid SVG path for partial and full circle', () => {
  const partial = computeDonutArcPath(100, 100, 70, 0, 90);
  assert.ok(partial.startsWith('M '));
  assert.ok(partial.includes(' A 70 70 0 0 1 '));

  const full = computeDonutArcPath(100, 100, 70, 0, 360);
  assert.equal((full.match(/A 70 70/g) || []).length, 2);
});
