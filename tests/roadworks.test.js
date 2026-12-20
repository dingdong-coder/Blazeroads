// tests/roadworks.test.js — temporary roadworks (src/world/roadworks.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  roadworkLayout, roadworkAt, computeRoadwork,
  ROADWORK_BUCKET_M, ROADWORK_CHANCE, ROADWORK_APPROACH_M,
  ROADWORK_LANE_ACTIVE_M, ROADWORKS_LANE_SHIFT_M,
} from '../src/world/roadworks.js';

test('roadworks: layout is seeded, spaced and never in the opening stretch', () => {
  const a = roadworkLayout(0, 40000, 4242);
  const b = roadworkLayout(0, 40000, 4242);
  assert.deepEqual(a, b, 'same seed, same sites');
  assert.ok(a.length >= 5, `expect several sites over 40 km, saw ${a.length}`);
  for (const w of a) {
    assert.ok(w.s0 >= ROADWORK_BUCKET_M, 'no site in the first bucket');
    assert.ok(w.lengthM >= 180 && w.lengthM <= 300, 'a stretch of roadworks, not a moment');
    assert.ok(w.s1 > w.s0 && Math.abs(w.sMid - (w.s0 + w.s1) / 2) < 1e-9);
    assert.ok([30, 40].includes(w.limitKmh), 'a signed temporary limit');
    assert.ok(Math.abs(w.limitMps * 3.6 - w.limitKmh) < 1e-9);
    assert.ok(w.side === 1 || w.side === -1, 'one closed verge');
  }
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 > a[i - 1].s1, 'sites never overlap');
  }
  assert.ok(a.length / (40000 / ROADWORK_BUCKET_M) < ROADWORK_CHANCE + 0.25);
  // A different seed moves the sites.
  const c = roadworkLayout(0, 40000, 777);
  assert.notDeepEqual(c.map((w) => [w.s0, w.side]), a.map((w) => [w.s0, w.side]));
  // Garbage in, empty out — never throws.
  assert.deepEqual(roadworkLayout(10, 5, 1), []);
  assert.deepEqual(roadworkLayout(NaN, 100, 1), []);
  assert.equal(roadworkAt(NaN, 1), null);
});

test('roadworks: approach names the limit, inside reports the site, clear ground is quiet', () => {
  const sites = roadworkLayout(0, 20000, 99);
  assert.ok(sites.length >= 3, 'seed 99 must have sites to meet');
  const site = sites[0];

  // Too far out: no warning.
  let snap = computeRoadwork({ s: site.s0 - ROADWORK_APPROACH_M - 80, seed: 99 });
  assert.equal(snap.phase, null, 'beyond the warning horizon is quiet');

  // Approaching: named with its distance and limit, lane not yet active.
  snap = computeRoadwork({ s: site.s0 - 200, seed: 99 });
  assert.equal(snap.phase, 'approach');
  assert.equal(snap.site.id, site.id);
  assert.ok(Math.abs(snap.distanceM - 200) < 1);
  assert.equal(snap.limitKmh, site.limitKmh);
  assert.equal(snap.laneActive, false, 'no lane shift needed 200 m out');

  // Close in: the lane shift for the assists arms.
  snap = computeRoadwork({ s: site.s0 - ROADWORK_LANE_ACTIVE_M + 5, seed: 99 });
  assert.equal(snap.laneActive, true);

  // Inside: reported as inside for the whole stretch, then quiet again.
  snap = computeRoadwork({ s: site.sMid, seed: 99 });
  assert.equal(snap.phase, 'inside');
  assert.equal(snap.inside, true);
  assert.equal(snap.site.id, site.id);
  snap = computeRoadwork({ s: site.s1 + 20, seed: 99 });
  assert.equal(snap.phase, null, 'past the exit taper boards the site is done');
});

test('roadworks: the advised lane steps away from the closed verge and stays on the road', () => {
  const sites = roadworkLayout(0, 20000, 99);
  for (const site of sites) {
    const snap = computeRoadwork({ s: site.sMid, seed: 99, halfWidthM: 3.6 });
    assert.equal(snap.laneShiftM, -site.side * ROADWORKS_LANE_SHIFT_M,
      'the shift is away from the closed side');
    assert.ok(Math.abs(snap.laneOffsetM) <= 3.6 - 1.6 + 1e-9,
      'the advised lane centre stays a car-width inside the edge lines');
    if (site.side > 0) assert.ok(snap.laneOffsetM < 1.75, 'right-side works: step left');
    else assert.ok(snap.laneOffsetM > 1.75 || snap.laneOffsetM <= 3.6 - 1.6,
      'left-side works: step right, clamped on narrow roads');
  }
  // Without a width the nominal right lane shifted by the step.
  const right = sites.find((w) => w.side > 0);
  if (right) {
    const snap = computeRoadwork({ s: right.sMid, seed: 99 });
    assert.ok(Math.abs(snap.laneOffsetM - (1.75 - ROADWORKS_LANE_SHIFT_M)) < 1e-9);
  }
  // Garbage updates are quiet and never throw.
  assert.equal(computeRoadwork(null).phase, null);
  assert.equal(computeRoadwork({ s: NaN }).phase, null);
  assert.equal(computeRoadwork({ s: -5 }).phase, null);
  assert.equal(computeRoadwork({}).site, null);
});
