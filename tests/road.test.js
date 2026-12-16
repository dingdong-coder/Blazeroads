// tests/road.test.js — road generation contract tests (src/world/road.js)
// Run via `npm test` (node --test tests/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoad } from '../src/world/road.js';

// Small deterministic FNV-1a (32-bit) hash over a string, hex output.
function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

test('determinism: same seed/style produces identical samples', () => {
  const a = createRoad(12345, 'normal');
  a.ensureAhead(0, 3000);
  const b = createRoad(12345, 'normal');
  b.ensureAhead(0, 3000);

  const jsonA = JSON.stringify(a.samples);
  const jsonB = JSON.stringify(b.samples);

  assert.equal(a.samples.length, b.samples.length, 'sample counts differ');
  assert.ok(a.samples.length > 0, 'no samples generated');
  assert.equal(hashString(jsonA), hashString(jsonB), 'sample hashes differ');
  assert.equal(jsonA, jsonB, 'samples JSON differ for identical seed/style');
});

test('different seeds produce different positions at s=1000', () => {
  const r1 = createRoad(111, 'normal');
  r1.ensureAhead(0, 2000);
  const r2 = createRoad(222, 'normal');
  r2.ensureAhead(0, 2000);

  const p1 = r1.sampleAt(1000);
  const p2 = r2.sampleAt(1000);

  const dist = Math.hypot(p1.x - p2.x, p1.z - p2.z);
  assert.ok(
    dist > 0.1,
    `positions at s=1000 should differ across seeds (dist=${dist}, p1=${JSON.stringify(p1)}, p2=${JSON.stringify(p2)})`,
  );
});

test('samples are monotonic in s, heading/slope finite, segment slope within limit', () => {
  const road = createRoad(4242, 'normal');
  road.ensureAhead(0, 3000);
  const samples = road.samples;

  assert.ok(samples.length > 10, 'not enough samples');
  for (let i = 1; i < samples.length; i++) {
    assert.ok(
      samples[i].s > samples[i - 1].s,
      `s not strictly increasing at i=${i}: ${samples[i - 1].s} -> ${samples[i].s}`,
    );
  }
  for (const smp of samples) {
    assert.ok(Number.isFinite(smp.heading), `non-finite heading at s=${smp.s}`);
  }

  // Finite-difference slope between consecutive samples: max |dy/ds|.
  const maxSlope = road.preset?.maxSlope ?? 0.09;
  let maxSegSlope = 0;
  for (let i = 1; i < samples.length; i++) {
    const ds = samples[i].s - samples[i - 1].s;
    if (ds > 0) {
      const seg = Math.abs(samples[i].y - samples[i - 1].y) / ds;
      if (seg > maxSegSlope) maxSegSlope = seg;
    }
  }
  assert.ok(
    maxSegSlope <= maxSlope * 1.6,
    `max segment slope ${maxSegSlope.toFixed(4)} exceeds limit ${(maxSlope * 1.6).toFixed(4)} (maxSlope=${maxSlope})`,
  );

  // sampleAt() slope / heading must also be finite at a few probe points.
  for (const s of [0, 250, 500, 1000, 2000, 2990]) {
    const pt = road.sampleAt(s);
    assert.ok(Number.isFinite(pt.heading), `sampleAt(${s}).heading not finite`);
    assert.ok(Number.isFinite(pt.slope), `sampleAt(${s}).slope not finite`);
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.z) && Number.isFinite(pt.y),
      `sampleAt(${s}) position not finite`);
  }
});

test('nearest: point offset 3m to the right reports lat≈3 and dist≈3', () => {
  const road = createRoad(777, 'normal');
  road.ensureAhead(0, 2000);

  const c = road.sampleAt(500);
  const px = c.x + c.rightX * 3;
  const pz = c.z + c.rightZ * 3;

  const near = road.nearest(px, pz, 500);
  assert.ok(near, 'nearest() returned nothing');
  assert.ok(
    Math.abs(near.lat - 3) <= 0.6,
    `expected lat≈3 (±0.6), got lat=${near.lat} (near=${JSON.stringify(near)})`,
  );
  assert.ok(
    Math.abs(near.dist - 3) <= 0.6,
    `expected dist≈3 (±0.6), got dist=${near.dist} (near=${JSON.stringify(near)})`,
  );
});

test('widthAt stays within ±20% of preset halfWidth', () => {
  const road = createRoad(999, 'casual');
  road.ensureAhead(0, 3000);

  const half = road.preset?.halfWidth;
  assert.ok(typeof half === 'number' && Number.isFinite(half) && half > 0,
    `preset.halfWidth missing/invalid: ${half}`);

  for (let s = 0; s <= 3000; s += 100) {
    const w = road.widthAt(s);
    assert.ok(Number.isFinite(w), `widthAt(${s}) not finite`);
    assert.ok(
      w >= half * 0.8 && w <= half * 1.2,
      `widthAt(${s})=${w} outside [${half * 0.8}, ${half * 1.2}]`,
    );
  }
});

test('pruneBefore does not disturb samples ahead of the prune point', () => {
  const road = createRoad(31337, 'winding');
  road.ensureAhead(0, 2000);

  const before = road.sampleAt(1600);
  road.pruneBefore(1500);
  const after = road.sampleAt(1600);

  assert.ok(after, 'sampleAt(1600) failed after pruneBefore(1500)');
  for (const key of ['x', 'y', 'z', 'heading']) {
    assert.ok(
      Math.abs(after[key] - before[key]) <= 1e-6,
      `sampleAt(1600).${key} changed after prune: ${before[key]} -> ${after[key]}`,
    );
  }
});
