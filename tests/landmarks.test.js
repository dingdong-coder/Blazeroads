// tests/landmarks.test.js — roadside landmarks (src/world/landmarks.js):
// seeded layout, horizon/abeam picture, biome names, and the
// once-per-landmark passed tracker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  landmarkLayout, computeLandmark, landmarkName, createLandmarkTracker,
  LANDMARK_BUCKET_M, LANDMARK_HORIZON_M, LANDMARK_ABEAM_M,
  LANDMARK_MIN_LAT_M, LANDMARK_MAX_LAT_M, HILLS_KINDS, OFFWORLD_KINDS,
} from '../src/world/landmarks.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';

function firstLandmark(seed = 7) {
  const list = landmarkLayout(0, 30000, seed);
  assert.ok(list.length > 0, 'seeded field must span some landmarks');
  return list[0];
}
const at = (overrides = {}) => {
  const lm = firstLandmark();
  return { s: lm.sMid, seed: 7, ...overrides };
};

test('landmarks: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = landmarkLayout(0, 40000, 7);
  const b = landmarkLayout(0, 40000, 7);
  assert.deepEqual(a, b, 'same seed, same landmarks');
  const other = landmarkLayout(0, 40000, 8);
  assert.notDeepEqual(a.map((x) => x.sMid), other.map((x) => x.sMid), 'a new seed re-sites the landmarks');

  for (const lm of a) {
    assert.ok(lm.sMid >= LANDMARK_BUCKET_M + 600, 'the opening bucket stays unannounced');
    assert.ok(lm.side === 1 || lm.side === -1, 'verge is seeded');
    assert.ok(lm.lateralM >= LANDMARK_MIN_LAT_M && lm.lateralM <= LANDMARK_MAX_LAT_M,
      'landmarks stand well back from the tarmac');
    assert.ok(HILLS_KINDS.includes(lm.kind), 'hills kind is known');
    assert.ok(OFFWORLD_KINDS.includes(lm.offworldKind), 'offworld kind is known');
    assert.ok(lm.heightM >= 7 && lm.heightM <= 30, 'silhouette height is sane');
    assert.ok(lm.name && lm.offworldName, 'both biomes’ names are carried');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one landmark per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].sMid - a[i - 1].sMid >= 1200, 'landmarks never crowd the horizon');
  }
  const shifted = landmarkLayout(137, 40137, 7).filter((x) => x.sMid >= 137);
  for (const lm of shifted) {
    assert.ok(a.some((q) => q.sMid === lm.sMid && q.name === lm.name), `${lm.id} present in both windows`);
  }
});

test('landmarks: never abeam a tunnel portal or a bridge deck', () => {
  for (const seed of [7, 8, 19, 42, 1234]) {
    const lms = landmarkLayout(0, 60000, seed);
    const tunnels = tunnelLayout(0, 60000, seed);
    const bridges = bridgeLayout(0, 60000, seed);
    for (const lm of lms) {
      for (const t of tunnels) {
        assert.ok(lm.sMid < t.s0 - LANDMARK_ABEAM_M - 120 || lm.sMid > t.s1 + LANDMARK_ABEAM_M + 120,
          `seed ${seed}: ${lm.id} clears ${t.id}`);
      }
      for (const b of bridges) {
        assert.ok(lm.sMid < b.s0 - LANDMARK_ABEAM_M - 120 || lm.sMid > b.s1 + LANDMARK_ABEAM_M + 120,
          `seed ${seed}: ${lm.id} clears ${b.id}`);
      }
    }
  }
});

test('landmarks: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(landmarkLayout(10, 10, 7), []);
  assert.deepEqual(landmarkLayout(NaN, 100, 7), []);
  assert.deepEqual(landmarkLayout(0, -50, 7), []);
  const empty = computeLandmark(null);
  assert.equal(empty.landmark, null);
  assert.equal(empty.phase, null);
  assert.equal(computeLandmark({ s: NaN, seed: 7 }).landmark, null);
  assert.equal(computeLandmark({ s: -5, seed: 7 }).landmark, null);
});

test('landmarks: approach → abeam → gone, with the horizon named in between', () => {
  const lm = firstLandmark();
  const abeam = computeLandmark(at());
  assert.ok(abeam.inside && abeam.phase === 'abeam', 'at sMid the landmark is abeam');
  assert.equal(abeam.landmark.id, lm.id);
  assert.equal(abeam.distanceM, 0);

  const edge = computeLandmark(at({ s: lm.sMid - LANDMARK_ABEAM_M }));
  assert.ok(edge.inside, 'the abeam band edge still counts as level');

  const before = computeLandmark(at({ s: lm.sMid - 400 }));
  assert.ok(before.approaching && !before.inside, '400 m out is an approach');
  assert.equal(before.landmark.id, lm.id);
  assert.ok(Math.abs(before.distanceM - 400) < 1, 'distance to the abeam point is named');

  const horizon = computeLandmark(at({ s: lm.sMid - LANDMARK_HORIZON_M + 10 }));
  assert.ok(horizon.approaching, 'just inside the horizon it is named');
  const beyond = computeLandmark(at({ s: lm.sMid - LANDMARK_HORIZON_M - 300 }));
  assert.ok(!beyond.approaching || beyond.landmark.id !== lm.id,
    'beyond the horizon this landmark is not yet named');

  const past = computeLandmark(at({ s: lm.sMid + LANDMARK_ABEAM_M + 300 }));
  assert.ok(!past.inside || past.landmark.id !== lm.id, 'well past is no longer abeam');
});

test('landmarks: names follow the biome and the tracker fires once per pass', () => {
  const lm = firstLandmark();
  assert.ok(landmarkName(lm, 'hills').startsWith(lm.name), 'hills name leads');
  assert.ok(landmarkName(lm, 'offworld').startsWith(lm.offworldName), 'offworld name leads');
  assert.equal(landmarkName(null, 'hills'), 'LANDMARK');

  const tracker = createLandmarkTracker();
  const approach = computeLandmark(at({ s: lm.sMid - 400 }));
  const abeam = computeLandmark(at());
  const past = computeLandmark(at({ s: lm.sMid + 400 }));

  assert.equal(tracker.update(approach), null, 'approaching is not passing');
  const ev = tracker.update(abeam);
  assert.equal(ev.kind, 'passed', 'drawing abeam fires once');
  assert.equal(ev.landmark.id, lm.id);
  assert.equal(tracker.update(abeam), null, 'staying abeam stays quiet');
  assert.equal(tracker.update(past), null, 'leaving the band is quiet');
  assert.equal(tracker.landmarksPassed, 1);

  // A reset landing abeam is not a pass.
  tracker.reset();
  assert.equal(tracker.update(abeam), null, 'teleporting abeam does not count as passing');
  assert.equal(tracker.update(past), null);
  const again = tracker.update(abeam);
  assert.equal(again.kind, 'passed', 'but driving level again does');
  assert.equal(tracker.landmarksPassed, 2);
});
