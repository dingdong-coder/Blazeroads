// tests/waystones.test.js — roadside waystones
// (src/world/waystones.js): seeded stones just off the verge, the
// (s, lat) touching distance, side guidance, and the once-per-
// stone tracker; stones never stand on kept ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  waystoneLayout, computeWaystone, waystoneSideLabel,
  waystoneLabel, waystoneKindName, createWaystoneTracker,
  WAYSTONE_BUCKET_M, WAYSTONE_MIN_LAT_M, WAYSTONE_MAX_LAT_M,
  WAYSTONE_TOUCH_M, WAYSTONE_HORIZON_M,
  HILLS_KINDS, OFFWORLD_KINDS,
} from '../src/world/waystones.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

function firstStone(seed = 7) {
  const stones = waystoneLayout(0, 30000, seed);
  assert.ok(stones.length > 0, 'seeded field must raise some stones');
  return stones[0];
}
const atStone = (overrides = {}) => {
  const ws = firstStone();
  return { seed: 7, s: ws.sAt, lat: ws.latM, ...overrides };
};

test('waystones: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = waystoneLayout(0, 60000, 7);
  const b = waystoneLayout(0, 60000, 7);
  assert.deepEqual(a, b, 'same seed, same stones');
  const other = waystoneLayout(0, 60000, 8);
  assert.notDeepEqual(a.map((x) => x.sAt), other.map((x) => x.sAt), 'a new seed re-seeds the verges');

  for (const ws of a) {
    assert.ok(ws.sAt >= WAYSTONE_BUCKET_M, 'the opening bucket runs stone-free');
    assert.ok(Math.abs(ws.latM) >= WAYSTONE_MIN_LAT_M && Math.abs(ws.latM) <= WAYSTONE_MAX_LAT_M,
      `stone ${ws.id} stands a short excursion off the centreline`);
    assert.equal(Math.sign(ws.latM), ws.side, 'side and latM agree');
    assert.ok(HILLS_KINDS.includes(ws.kind), 'hills kind is known');
    assert.ok(OFFWORLD_KINDS.includes(ws.offworldKind), 'offworld kind is known');
    assert.ok(ws.heightM > 1 && ws.heightM < 4, 'a cairn is car-talk height, not a tower');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one stone per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].sAt - a[i - 1].sAt >= 600, 'stones never crowd each other');
  }
  const shifted = waystoneLayout(137, 60137, 7).filter((x) => x.sAt >= 137);
  for (const ws of shifted) {
    assert.ok(a.some((q) => q.sAt === ws.sAt && q.latM === ws.latM),
      `${ws.id} present in both windows`);
  }
});

test('waystones: no stone ever stands over a bore, a deck, a village or the rails', () => {
  const stones = waystoneLayout(0, 60000, 11);
  assert.ok(stones.length > 0, 'the seed raises stones');
  const check = (ranges, name) => {
    for (const ws of stones) {
      for (const r of ranges) {
        assert.ok(!(r.s0 < ws.sAt + 25 && r.s1 > ws.sAt - 25),
          `stone ${ws.id} keeps clear of ${name} ${r.id ?? ''}`);
      }
    }
  };
  check(tunnelLayout(0, 60000, 11), 'bore');
  check(bridgeLayout(0, 60000, 11), 'bridge');
  check(villageLayout(0, 60000, 11), 'village');
  for (const ws of stones) {
    for (const r of crossingLayout(0, 60000, 11)) {
      assert.ok(Math.abs(ws.sAt - r.s) >= 25, `stone ${ws.id} keeps clear of the rails`);
    }
  }
});

test('waystones: compute finds by true (s, lat) distance and names the veer', () => {
  const ws = firstStone();
  const ahead = computeWaystone({ seed: 7, s: ws.sAt - 180, lat: 0 });
  assert.ok(ahead && ahead.waystone.id === ws.id, 'the stone ahead is named');
  assert.ok(Math.abs(ahead.alongM - 180) < 1e-9, 'along-road distance reads down the road');
  assert.ok(Math.abs(ahead.distanceM - Math.hypot(180, ws.latM)) < 1e-9,
    'true distance includes the excursion off the verge');
  assert.equal(ahead.touching, false, '180 m out is not a find');
  assert.equal(ahead.sideToGo, ws.latM > 0 ? 'RIGHT' : 'LEFT', 'the HUD steers to the right verge');

  const onRoadFar = computeWaystone({ seed: 7, s: ws.sAt, lat: 0 });
  assert.ok(onRoadFar && !onRoadFar.touching,
    'passing on the tarmac abeam a stone does not find it — you must go to it');

  const touching = computeWaystone(atStone());
  assert.ok(touching && touching.touching, 'standing at the stone is touching distance');
  assert.ok(touching.distanceM <= WAYSTONE_TOUCH_M);
  assert.equal(touching.sideToGo, 'HERE');

  const nearMiss = computeWaystone({ seed: 7, s: ws.sAt, lat: ws.latM - WAYSTONE_TOUCH_M - 2 });
  assert.ok(nearMiss && nearMiss.waystone.id === ws.id && !nearMiss.touching,
    'just outside touching distance is not yet a find');
  assert.equal(nearMiss.sideToGo, 'RIGHT', 'a near miss still says which way to veer');

  const beyond = computeWaystone({ seed: 7, s: Math.max(0, ws.sAt - WAYSTONE_HORIZON_M - 200), lat: 0 });
  assert.ok(!beyond || beyond.waystone.id !== ws.id, 'beyond the horizon the stone is not named yet');

  assert.equal(computeWaystone(null), null);
  assert.equal(computeWaystone({ s: NaN, seed: 7 }), null);
  assert.equal(computeWaystone({ s: -5, seed: 7 }), null);
  assert.deepEqual(waystoneLayout(10, 10, 7), [], 'empty window, empty verge');
  assert.deepEqual(waystoneLayout(NaN, 100, 7), [], 'garbage window, empty verge');
});

test('waystones: a found stone drops out of the aim and stays dim for the view', () => {
  const ws = firstStone();
  const tracker = createWaystoneTracker();
  const hit = computeWaystone(atStone());
  assert.ok(tracker.update(hit), 'rolling up to the stone finds it');
  assert.equal(tracker.found, 1);
  assert.ok(tracker.has(ws.id), 'the view can dim the found stone');
  assert.ok(tracker.collectedIds().has(ws.id));

  const next = computeWaystone({ ...atStone(), collectedIds: tracker.collectedIds() });
  assert.ok(!next || next.waystone.id !== ws.id, 'a found stone is no longer the aim');
  assert.equal(tracker.update(hit), null, 'and feeding the old hit again does not recount it'
    + ' — wait, the tracker guards by its own set');
});

test('waystones: tracker fires once per stone, and a landing is no find', () => {
  const tracker = createWaystoneTracker();
  const hit = computeWaystone(atStone());
  assert.ok(hit && hit.touching, 'setup: the car is at the stone');

  const event = tracker.update(hit);
  assert.ok(event && event.waystone.id === hit.waystone.id, 'touching fires once');
  assert.equal(event.kind, 'waystone-found');
  assert.equal(tracker.found, 1);
  assert.equal(tracker.update(hit), null, 'still standing at it stays quiet');

  tracker.reset();
  assert.equal(tracker.lastEvent, null);
  assert.equal(tracker.update(hit), null, 'landing on a stone is not finding it');
  assert.equal(tracker.found, 1, 'the landing does not inflate the tally');
  assert.equal(tracker.update(null), null, 'leaving the landing spot clears the hold');
  // The stone was already found before the reset, so it stays found.
  assert.equal(tracker.update(hit), null, 'an already-found stone stays found across a reset');

  const fresh = createWaystoneTracker();
  fresh.reset();
  assert.equal(fresh.update(hit), null, 'a fresh tracker held by a landing stays quiet');
  assert.equal(fresh.found, 0);
  assert.equal(fresh.update(null), null, 'leaving clears the hold');
  assert.ok(fresh.update(hit), 'a later honest roll-up to the stone finds it');
  assert.equal(fresh.found, 1);

  assert.equal(fresh.update(undefined), null, 'garbage in, quiet out');
  assert.equal(fresh.update({}), null, 'stone-less hit, quiet out');
});

test('waystones: labels and sides read right for both biomes', () => {
  assert.equal(waystoneLabel('hills'), 'WAYSTONE');
  assert.equal(waystoneLabel('offworld'), 'STAR SHARD');
  assert.equal(waystoneLabel(undefined), 'WAYSTONE');
  const ws = firstStone();
  assert.ok(['Cairn', 'Marker Stone', 'Shrine Stone'].includes(waystoneKindName(ws, 'hills')));
  assert.ok(['Star Shard', 'Spirelet'].includes(waystoneKindName(ws, 'offworld')));
  assert.equal(waystoneSideLabel(null), 'HERE');
  assert.equal(waystoneSideLabel(ws), ws.latM > 0 ? 'RIGHT' : 'LEFT', 'no car lat: the verge it stands on');
  assert.equal(waystoneSideLabel(ws, ws.latM), 'HERE', 'at the stone: no veer');
  assert.equal(waystoneSideLabel(ws, ws.latM + 30), 'LEFT', 'past it to the right: veer back left');
  const field = waystoneLayout(0, 60000, 7);
  assert.ok(field.length > 5, 'the seeded verges are properly stoned');
});
