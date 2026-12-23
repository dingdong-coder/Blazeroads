// tests/villages.test.js — roadside villages (src/world/villages.js):
// seeded layout, tunnel/bridge/crossing clashes, the approach/inside
// picture with its signed pace and stop line, and the pedestrian
// tracker (step-out, kerb hold for a speeding car, hurry, re-arm).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  villageLayout, computeVillage, villageName, createVillageTracker,
  waitingPedestrians,
  VILLAGE_BUCKET_M, VILLAGE_APPROACH_M, VILLAGE_ASSIST_M,
  VILLAGE_LIMIT_MPS, VILLAGE_LIMIT_KMH, VILLAGE_CROSSING_TRIGGER_M,
  VILLAGE_STOP_LINE_M, VILLAGE_PED_COUNT, VILLAGE_PED_KERB_M,
  VILLAGE_HOUSE_MIN_LAT_M, VILLAGE_HOUSE_MAX_LAT_M,
} from '../src/world/villages.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { crossingLayout } from '../src/world/railCrossings.js';

function allVillages(seed = 7) {
  const list = villageLayout(0, 80000, seed);
  assert.ok(list.length > 3, 'seeded field must span several villages');
  return list;
}
function firstVillage(seed = 7) { return allVillages(seed)[0]; }

test('villages: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = allVillages(7);
  const b = villageLayout(0, 80000, 7);
  assert.deepEqual(a, b, 'same seed, same villages');
  const other = villageLayout(0, 80000, 8);
  assert.notDeepEqual(a.map((x) => x.s0), other.map((x) => x.s0), 'a new seed re-sites the villages');

  for (const v of a) {
    assert.ok(v.s0 >= VILLAGE_BUCKET_M + 400, 'the opening bucket stays uninterrupted');
    assert.ok(v.lengthM >= 280 && v.lengthM <= 430, 'village length is sane');
    assert.ok(Math.abs(v.s1 - (v.s0 + v.lengthM)) < 1e-9, 's1 closes the stretch');
    assert.ok(v.crossingS > v.s0 + 80 && v.crossingS < v.s1 - 80, 'zebra sits well inside the village');
    assert.equal(v.limitKmh, VILLAGE_LIMIT_KMH);
    assert.ok(Math.abs(v.limitMps - 30 / 3.6) < 1e-9, 'signed pace is 30 km/h');
    assert.ok(v.name && v.offworldName, 'both biomes’ names are carried');
    assert.ok(v.pedFromSide === 1 || v.pedFromSide === -1, 'pedestrian start kerb is seeded');
    assert.equal(v.pedOffsetsS.length, VILLAGE_PED_COUNT, 'both pedestrians have step-out offsets');
    assert.ok(v.houses.length >= 7 && v.houses.length <= 11, 'houses line the stretch');
    for (const h of v.houses) {
      assert.ok(h.dsM >= 16 && h.dsM <= v.lengthM - 16, 'house plot stays inside the village');
      assert.ok(h.side === 1 || h.side === -1, 'houses stand on both verges');
      assert.ok(h.latM >= VILLAGE_HOUSE_MIN_LAT_M && h.latM <= VILLAGE_HOUSE_MAX_LAT_M,
        'houses stand back from the tarmac');
      assert.ok(h.scale > 0, 'house scale is sane');
    }
    assert.ok(v.houses.some((h) => h.side === 1) && v.houses.some((h) => h.side === -1),
      'every village has houses on both sides');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one village per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 - a[i - 1].s1 >= 800, 'villages never crowd each other');
  }
  const shifted = villageLayout(137, 80137, 7).filter((x) => x.s1 >= 137);
  for (const v of shifted) {
    assert.ok(a.some((q) => q.s0 === v.s0 && q.name === v.name), `${v.id} present in both windows`);
  }
});

test('villages: never over a tunnel bore, a bridge deck or a level crossing', () => {
  for (const seed of [7, 8, 19, 42, 1234]) {
    const villages = villageLayout(0, 80000, seed);
    const tunnels = tunnelLayout(0, 80000, seed);
    const bridges = bridgeLayout(0, 80000, seed);
    const crossings = crossingLayout(0, 80000, seed);
    for (const v of villages) {
      for (const t of tunnels) {
        assert.ok(v.s1 < t.s0 - 40 || v.s0 > t.s1 + 40, `seed ${seed}: ${v.id} clears ${t.id}`);
      }
      for (const b of bridges) {
        assert.ok(v.s1 < b.s0 - 40 || v.s0 > b.s1 + 40, `seed ${seed}: ${v.id} clears ${b.id}`);
      }
      for (const c of crossings) {
        assert.ok(c.s < v.s0 - 60 || c.s > v.s1 + 60, `seed ${seed}: ${v.id} clears ${c.id}`);
      }
    }
  }
});

test('villages: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(villageLayout(10, 10, 7), []);
  assert.deepEqual(villageLayout(NaN, 100, 7), []);
  assert.deepEqual(villageLayout(0, -50, 7), []);
  const empty = computeVillage(null);
  assert.equal(empty.village, null);
  assert.equal(empty.phase, null);
  assert.equal(empty.mustWait, false);
  assert.equal(computeVillage({ s: NaN, seed: 7 }).village, null);
  assert.equal(computeVillage({ s: -5, seed: 7 }).village, null);
  assert.equal(villageName(null, 'hills'), 'VILLAGE');
});

test('villages: approach → inside picture carries the signed pace and stop line', () => {
  const v = firstVillage();
  const at = (overrides = {}) => ({ s: v.s0, seed: 7, halfWidthM: 3.6, ...overrides });

  const before = computeVillage(at({ s: v.s0 - 300 }));
  assert.ok(before.approaching && !before.inside, '300 m out is an approach');
  assert.equal(before.village.id, v.id);
  assert.ok(Math.abs(before.distanceM - 300) < 1);
  assert.equal(before.recommendedMps, VILLAGE_LIMIT_MPS, 'signed pace known on approach');
  assert.equal(before.assistActive, false, 'assists are not capped 300 m out');
  assert.ok(Math.abs(before.crossingDistanceM - (v.crossingS - (v.s0 - 300))) < 1);

  const assistEdge = computeVillage(at({ s: v.s0 - VILLAGE_ASSIST_M + 5 }));
  assert.equal(assistEdge.assistActive, true, 'assists ease to the pace inside the assist band');
  const quietEdge = computeVillage(at({ s: v.s0 - VILLAGE_APPROACH_M - 120 }));
  assert.ok(!quietEdge.approaching || quietEdge.village.id !== v.id,
    'beyond the warning horizon this village is not yet named');

  const inside = computeVillage(at());
  assert.ok(inside.inside && inside.phase === 'inside');
  assert.equal(inside.distanceM, 0);
  assert.ok(Math.abs(inside.exitDistanceM - v.lengthM) < 1, 'metres to the far end are named');
  assert.equal(inside.assistActive, true);
  assert.equal(inside.pedestrians.length, VILLAGE_PED_COUNT, 'stateless picture shows both pedestrians');
  assert.ok(inside.pedestrians.every((p) => !p.crossing && !p.moving), 'stateless pedestrians wait at the kerb');
  const kerb = 3.6 + VILLAGE_PED_KERB_M;
  assert.ok(inside.pedestrians.every((p) => Math.abs(Math.abs(p.latM) - kerb) < 1e-9),
    'waiting pedestrians stand past the edge line');
  assert.equal(inside.pedOnRoad, false);
  assert.equal(inside.mustWait, false);
  assert.equal(inside.stopSpeedMps, null);

  // A crossing pair ahead (from the tracker) makes the car wait at the
  // line; past the zebra it is waved through.
  const stepOut = [
    { latM: 0, crossing: true, moving: true },
    { latM: v.pedFromSide * kerb, crossing: true, moving: false },
  ];
  const waitPic = computeVillage(at({ s: v.crossingS - 60, pedestrians: stepOut }));
  assert.equal(waitPic.pedOnRoad, true);
  assert.equal(waitPic.mustWait, true, 'a pedestrian on the road ahead means wait');
  assert.ok(waitPic.stopSpeedMps > 0 && waitPic.stopSpeedMps < VILLAGE_LIMIT_MPS,
    'stop pace eases toward the line');
  const atLine = computeVillage(at({ s: v.crossingS - VILLAGE_STOP_LINE_M, pedestrians: stepOut }));
  assert.equal(atLine.stopSpeedMps, 0, 'at the stop line the pace settles to a standstill');
  const past = computeVillage(at({ s: v.crossingS + 40, pedestrians: stepOut }));
  assert.equal(past.mustWait, false, 'already past the zebra: keep clearing, no waiting');
  assert.equal(past.stopSpeedMps, null);

  const gone = computeVillage(at({ s: v.s1 + 900 }));
  assert.ok(!gone.inside || gone.village.id !== v.id, 'well past is no longer inside');
});

test('villages: names follow the biome and waiting helpers agree with the layout', () => {
  const v = firstVillage();
  assert.equal(villageName(v, 'hills'), v.name);
  assert.equal(villageName(v, 'offworld'), v.offworldName);
  const waiting = waitingPedestrians(v, 3.6);
  assert.equal(waiting.length, VILLAGE_PED_COUNT);
  assert.ok(waiting.every((p) => Math.sign(p.latM) === v.pedFromSide), 'pair waits on their start kerb');
});

test('villages tracker: pedestrians step out on approach, cross, and clear the road', () => {
  const v = firstVillage();
  const tracker = createVillageTracker();
  const step = (s, dt = 1 / 60, speedMps = VILLAGE_LIMIT_MPS) => tracker.update({
    s, seed: 7, dt, halfWidthM: 3.6, speedMps,
  });

  // Driving up through the village at the signed pace: nothing happens
  // until the trigger band, then the pair step out and cross.
  let pic = step(v.crossingS - VILLAGE_CROSSING_TRIGGER_M - 80);
  assert.equal(pic.pedCrossing, false, 'too far out: still waiting at the kerb');
  pic = step(v.crossingS - 60);
  assert.equal(pic.pedCrossing, true, 'inside the trigger band the pair step out');
  assert.equal(pic.mustWait, true, 'assists must wait at the line while they cross');
  assert.ok(pic.stopSpeedMps >= 0 && pic.stopSpeedMps <= VILLAGE_LIMIT_MPS);

  const startLat = pic.pedestrians[0].latM;
  assert.equal(Math.sign(startLat), v.pedFromSide, 'first pedestrian starts from their kerb');
  let lastLat = startLat;
  let crossed = false;
  for (let i = 0; i < 60 * 14; i++) {
    pic = step(v.crossingS - 60);
    lastLat = pic.pedestrians[0].latM;
    if (i > 60 && Math.sign(lastLat) === -v.pedFromSide) crossed = true;
  }
  assert.ok(crossed, 'the pair reach the far kerb without the car needing to move');
  assert.equal(pic.pedOnRoad, false, 'road is clear again once they are across');
  assert.equal(pic.mustWait, false);
});

test('villages tracker: a car barrelling in over the pace holds them at the kerb', () => {
  const v = firstVillage();
  const tracker = createVillageTracker();
  const fast = 22; // ~79 km/h, well over the signed 30
  let pic = tracker.update({
    s: v.crossingS - 30, seed: 7, dt: 1 / 60, halfWidthM: 3.6, speedMps: fast,
  });
  // They stepped out (triggered), but hold while the fast car closes.
  for (let i = 0; i < 120; i++) {
    pic = tracker.update({
      s: v.crossingS - 30 + i * 0.2, seed: 7, dt: 1 / 60, halfWidthM: 3.6, speedMps: fast,
    });
  }
  assert.equal(pic.pedOnRoad, false, 'nobody steps onto the road in front of the speeding car');
  assert.ok(pic.pedestrians.every((p) => Math.abs(p.latM) > 3.6),
    'both pedestrians are still on their kerb side');

  // Ease back to the signed pace and they cross after all.
  for (let i = 0; i < 60 * 12; i++) {
    pic = tracker.update({
      s: v.crossingS - 20, seed: 7, dt: 1 / 60, halfWidthM: 3.6, speedMps: VILLAGE_LIMIT_MPS,
    });
  }
  assert.ok(pic.pedestrians.every((p) => Math.sign(p.latM) === -v.pedFromSide),
    'once the car eases off, the pair complete the crossing');
});

test('villages tracker: entries fire once, and resets/teleports re-arm instead of bursting', () => {
  const v = firstVillage();
  const tracker = createVillageTracker();
  const step = (s, dt = 1 / 60) => tracker.update({
    s, seed: 7, dt, halfWidthM: 3.6, speedMps: VILLAGE_LIMIT_MPS,
  });

  let pic = step(v.s0 - 200);
  assert.equal(pic.inside, false);
  step(v.s0 - 100); // (<120 m per step, like the real sim — no teleport)
  pic = step(v.s0 + 10);
  assert.equal(pic.inside, true);
  assert.equal(pic.event?.kind, 'entered', 'rolling in fires once');
  assert.equal(tracker.villagesEntered, 1);
  pic = step(v.s0 + 30);
  assert.equal(pic.event, null, 'staying inside stays quiet');

  // A reset landing inside the village is not an entry, and nobody
  // steps out into the freshly-landed car.
  tracker.reset();
  pic = step(v.s0 + 30);
  assert.equal(pic.event, null, 'teleporting in does not count as entering');
  assert.equal(tracker.villagesEntered, 1);

  // Back away and drive in again properly: entry fires once more and
  // the pair are back at their kerb ready for the next approach.
  step(v.s0 - 400);
  step(v.s0 - 200);
  step(v.s0 - 100);
  pic = step(v.s0 + 5);
  assert.equal(pic.event?.kind, 'entered');
  assert.equal(tracker.villagesEntered, 2);
});
