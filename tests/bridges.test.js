// tests/bridges.test.js — road bridges (src/world/bridges.js):
// seeded layout, gorge depth profile, signed pace for the assists,
// wind exposure, and the crossed-on/crossed-off tracker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bridgeLayout, computeBridge, bridgeName, bridgeDepthAt,
  createBridgeTracker,
  BRIDGE_BUCKET_M, BRIDGE_APPROACH_M, BRIDGE_ASSIST_M, BRIDGE_LIMITS_MPS,
  BRIDGE_MIN_DEPTH_M, BRIDGE_MAX_DEPTH_M,
} from '../src/world/bridges.js';
import { tunnelLayout } from '../src/world/tunnels.js';

function firstBridge(seed = 7) {
  const list = bridgeLayout(0, 20000, seed);
  assert.ok(list.length > 0, 'seeded field must span some bridges');
  return list[0];
}
const at = (overrides = {}) => {
  const b = firstBridge();
  return { s: b.sMid, seed: 7, ...overrides };
};

test('bridges: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = bridgeLayout(0, 20000, 7);
  const b = bridgeLayout(0, 20000, 7);
  assert.deepEqual(a, b, 'same seed, same bridges');
  const other = bridgeLayout(0, 20000, 8);
  assert.notDeepEqual(a.map((x) => x.s0), other.map((x) => x.s0), 'a new seed re-spans the gorges');

  for (const br of a) {
    assert.ok(br.s1 > br.s0 && br.lengthM >= 80 && br.lengthM <= 190, 'bridge length is sane');
    assert.ok(br.s0 >= BRIDGE_BUCKET_M, 'the opening bucket runs on solid ground');
    assert.ok(BRIDGE_LIMITS_MPS.includes(br.limitMps), 'the signed pace is 60 or 80 km/h');
    assert.ok(br.depthM >= BRIDGE_MIN_DEPTH_M && br.depthM <= BRIDGE_MAX_DEPTH_M, 'gorge depth is sane');
    assert.ok(br.name && br.offworldName, 'both biomes’ names are carried');
    assert.ok(br.side === 1 || br.side === -1, 'sign verge is seeded');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one bridge per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 - a[i - 1].s1 >= 800, 'bridges never crowd or overlap');
  }
  const shifted = bridgeLayout(137, 20137, 7).filter((x) => x.s0 >= 137);
  for (const br of shifted) {
    assert.ok(a.some((q) => q.s0 === br.s0 && q.name === br.name), `${br.id} present in both windows`);
  }
});

test('bridges: no bridge ever shares deck with a tunnel bore', () => {
  for (const seed of [7, 8, 19, 42, 1234]) {
    const bridges = bridgeLayout(0, 40000, seed);
    const tunnels = tunnelLayout(0, 40000, seed);
    for (const br of bridges) {
      for (const t of tunnels) {
        assert.ok(br.s1 < t.s0 - 40 || br.s0 > t.s1 + 40,
          `seed ${seed}: ${br.id} clears ${t.id}`);
      }
    }
  }
});

test('bridges: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(bridgeLayout(10, 10, 7), []);
  assert.deepEqual(bridgeLayout(NaN, 100, 7), []);
  assert.deepEqual(bridgeLayout(0, -50, 7), []);
  const empty = computeBridge(null);
  assert.equal(empty.bridge, null);
  assert.equal(empty.depthNowM, 0);
  assert.equal(empty.exposure, 0);
  assert.equal(computeBridge({ s: NaN, seed: 7 }).bridge, null);
  assert.equal(computeBridge({ s: -5, seed: 7 }).bridge, null);
  assert.equal(computeBridge({ s: undefined, seed: 7 }).bridge, null);
  assert.equal(bridgeDepthAt(NaN, 7), 0);
});

test('bridges: the gorge is deepest at midspan and shallows to the abutments', () => {
  const b = firstBridge();
  const mid = computeBridge(at({ s: b.sMid }));
  assert.ok(mid.inside && mid.phase === 'on', 'midspan is on the deck');
  assert.ok(Math.abs(mid.depthNowM - b.depthM) < 0.6, 'midspan carries the full gorge depth');
  assert.ok(mid.exposure > 0.95, 'midspan is fully exposed to the wind');
  assert.ok(mid.progress > 0.4 && mid.progress < 0.6, 'progress runs 0..1 across the deck');
  assert.ok(Math.abs(mid.exitDistanceM - (b.s1 - b.sMid)) < 1, 'metres to solid ground are named');

  const lip = computeBridge(at({ s: b.s0 + 2 }));
  assert.ok(lip.inside, 'still on the deck at the abutment');
  assert.ok(lip.depthNowM < b.depthM * 0.15, 'the gorge shallows away at the lip');
  assert.ok(lip.exposure < mid.exposure, 'and the deck shelters there');

  const exitLip = computeBridge(at({ s: b.s1 - 2 }));
  assert.ok(exitLip.depthNowM < b.depthM * 0.15, 'solid ground returns at the far abutment');

  assert.ok(Math.abs(bridgeDepthAt(b.sMid, 7) - b.depthM) < 0.6, 'terrain carve matches the physics depth');
  assert.equal(bridgeDepthAt(b.s0 - 300, 7), 0, 'no gorge before the abutment');
  assert.equal(bridgeDepthAt(b.s1 + 300, 7), 0, 'no gorge past the far abutment');

  const before = computeBridge(at({ s: Math.max(0, b.s0 - 200) }));
  assert.ok(before.approaching && !before.inside, 'ahead of the abutment is an approach');
  assert.ok(before.distanceM > 150 && before.distanceM <= 210, 'distance to the bridge is named');
  assert.equal(before.depthNowM, 0, 'solid ground before the bridge');
  assert.equal(before.recommendedMps, b.limitMps, 'the signed pace is known before entering');
});

test('bridges: assists are asked to hold the signed pace only near or on the deck', () => {
  const b = firstBridge();
  const now = computeBridge(at({ s: b.s0 - 100 }));
  assert.ok(now.assistActive && now.approaching, '100m out the assists already know');
  const soon = computeBridge(at({ s: b.s0 - BRIDGE_ASSIST_M - 20 }));
  assert.ok(!soon.assistActive, `${BRIDGE_ASSIST_M + 20}m out is still the driver’s own pace`);
  const inside = computeBridge(at({ s: b.sMid }));
  assert.ok(inside.assistActive, 'on deck, the pace is the bridge’s');
  assert.ok(inside.recommendedMps === b.limitMps, 'and it is the signed limit, not a token');
  const far = computeBridge(at({ s: b.s0 - BRIDGE_APPROACH_M - 400 }));
  assert.ok(!far.inside || far.bridge.id !== b.id, 'well before the abutment is open road');
});

test('bridges: names follow the biome and the tracker fires once per crossing', () => {
  const b = firstBridge();
  assert.equal(bridgeName(b, 'hills'), b.name);
  assert.equal(bridgeName(b, 'offworld'), b.offworldName);
  assert.equal(bridgeName(null, 'hills'), 'BRIDGE');

  const tracker = createBridgeTracker();
  const outside = computeBridge(at({ s: Math.max(0, b.s0 - 300) }));
  const inside = computeBridge(at({ s: b.sMid }));
  const outAgain = computeBridge(at({ s: b.s1 + 300 }));

  assert.equal(tracker.update(outside), null, 'approaching is not crossing on');
  const on = tracker.update(inside);
  assert.equal(on.kind, 'crossed-on', 'rolling onto the deck fires once');
  assert.equal(on.bridge.id, b.id);
  assert.equal(tracker.update(inside), null, 'staying on deck stays quiet');
  const off = tracker.update(outAgain);
  assert.equal(off.kind, 'crossed-off', 'rolling off the far abutment fires once');
  assert.equal(off.bridge.id, b.id);
  assert.equal(tracker.bridgesCrossed, 1);
  assert.equal(tracker.update(outAgain), null, 'and quiet thereafter');

  // A reset landing on the deck is not a crossing.
  tracker.reset();
  assert.equal(tracker.update(inside), null, 'teleporting onto a deck does not count as crossing');
  assert.equal(tracker.update(outAgain).kind, 'crossed-off', 'but rolling off still reads as leaving');
  // …and after that clean exit, a fresh crossing fires again.
  assert.equal(tracker.update(inside).kind, 'crossed-on');
});
