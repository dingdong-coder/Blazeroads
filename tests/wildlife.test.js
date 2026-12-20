// tests/wildlife.test.js — roadside wildlife herds (src/world/wildlife.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  wildlifeLayout, createWildlifeTracker, speciesFor,
  WILDLIFE_BUCKET_M, WILDLIFE_CHANCE, FLEE_LAT_MPS,
} from '../src/world/wildlife.js';
import { createRoad } from '../src/world/road.js';

const hw = () => 3.6;

test('wildlife: layout is seeded, stable and off the tarmac', () => {
  const a = wildlifeLayout(0, 5000, hw, 4242);
  const b = wildlifeLayout(0, 5000, hw, 4242);
  assert.deepEqual(a, b, 'same seed, same herds');
  assert.ok(a.length >= 3, `expect several herds over 5 km, saw ${a.length}`);
  for (const herd of a) {
    assert.ok(herd.animals.length >= 3 && herd.animals.length <= 7, 'a herd-sized group');
    for (const an of herd.animals) {
      assert.ok(Math.abs(an.lat) > 3.6, 'every animal starts off the road surface');
      assert.ok(Math.abs(an.lat) < 3.6 + 14, '…but keeps to the near verge');
      assert.ok(an.s >= herd.sMid - 20 && an.s <= herd.sMid + 20);
    }
  }
  // A different seed moves the herds.
  const c = wildlifeLayout(0, 5000, hw, 777);
  assert.notDeepEqual(c.map((h) => h.sMid), a.map((h) => h.sMid));
  // Garbage in, empty out — never throws.
  assert.deepEqual(wildlifeLayout(10, 5, hw, 1), []);
  assert.deepEqual(wildlifeLayout(0, 100, null, 1), []);
  assert.deepEqual(wildlifeLayout(0, 100, () => { throw new Error('x'); }, 1), []);
});

test('wildlife: species follows the biome and winter thins the herds', () => {
  assert.equal(speciesFor('hills'), 'deer');
  assert.equal(speciesFor('offworld'), 'grazer');
  assert.equal(speciesFor('nowhere'), 'deer');
  const off = wildlifeLayout(0, 8000, hw, 99, 'offworld');
  assert.ok(off.length > 0 && off.every((h) => h.species === 'grazer'));
  const summer = wildlifeLayout(0, 20000, hw, 99, 'hills', 'summer');
  const winter = wildlifeLayout(0, 20000, hw, 99, 'hills', 'winter');
  assert.ok(winter.length < summer.length, 'winter herds are scarcer');
  assert.ok(summer.length / (20000 / WILDLIFE_BUCKET_M) < WILDLIFE_CHANCE + 0.25);
});

test('wildlife tracker: herds graze, then alert as the car closes in', () => {
  const road = createRoad(20261220, 'normal');
  road.ensureAhead(0, 3000);
  const tracker = createWildlifeTracker(road.seed, { biome: 'hills' });
  // Find a real herd and park the car just outside its alert radius at rest
  // (the watch horizon at a standstill is ~110 m).
  const herds = wildlifeLayout(0, 3000, (s) => road.widthAt(s), road.seed, 'hills');
  assert.ok(herds.length > 2, 'road seed must have herds to meet');
  const herd = herds.find((h) => h.sMid > 400);
  const s0 = herd.sMid - 100;
  let snap = tracker.update({ s: s0, lat: 0, speedMps: 0, dt: 0.016, road });
  const near = snap.animals.filter((x) => x.herdId === herd.id);
  assert.ok(near.length >= 3, 'the herd is visible 100 m ahead');
  assert.ok(near.every((x) => x.state === 'graze'), 'too far to mind the car yet');
  assert.equal(snap.nearest?.herdId, herd.id, 'and it is the nearest herd ahead');
  assert.equal(snap.nearest.level, 'watch');

  // Roll up at speed: inside the alert radius heads come up, still grazing-place.
  snap = tracker.update({ s: herd.sMid - 90, lat: 0, speedMps: 25, dt: 0.016, road });
  const alerted = snap.animals.filter((x) => x.herdId === herd.id);
  assert.ok(alerted.some((x) => x.state === 'alert' || x.state === 'flee'), 'the herd notices the car');
  for (const an of alerted) {
    if (an.state === 'alert') {
      // Facing back across toward the road (latVel sign points at the tarmac).
      assert.ok(Math.abs(an.heading) > 1, 'alert animals face the road, not along it');
    }
  }
});

test('wildlife tracker: close approaches scatter animals off the verge, horn bolts them early', () => {
  const road = createRoad(20261220, 'normal');
  road.ensureAhead(0, 3000);
  const herds = wildlifeLayout(0, 3000, (s) => road.widthAt(s), road.seed, 'hills');
  const herd = herds.find((h) => h.sMid > 400);

  // Drive at the herd: every animal must end up further from the road
  // than it started, running away (sign of travel matches its side).
  const tracker = createWildlifeTracker(road.seed, { biome: 'hills' });
  const before = new Map(herd.animals.map((a) => [a.id, Math.abs(a.lat)]));
  let snap;
  for (let s = herd.sMid - 200; s < herd.sMid + 30; s += 8) {
    snap = tracker.update({ s, lat: 0, speedMps: 28, dt: 8 / 28, road });
  }
  const fled = snap.animals.filter((x) => x.herdId === herd.id);
  assert.ok(fled.length >= 3);
  assert.ok(snap.fleeing >= 1, 'animals fled the approaching car');
  for (const an of fled) {
    const start = before.get(an.id);
    if (an.state === 'flee') {
      assert.ok(Math.abs(an.lat) >= start, `${an.id} cleared the verge it started on`);
      assert.equal(Math.sign(an.latVel), Math.sign(herd.side), 'fleeing away from the road');
      assert.ok(Math.abs(an.latVel) > 5 && Math.abs(an.latVel) <= FLEE_LAT_MPS * 1.3);
    }
  }
  assert.equal(snap.nearest?.level, 'crossing', 'a scattering verge herd is a crossing warning');

  // The horn startles a herd from much further out than engine noise does.
  const horned = createWildlifeTracker(road.seed, { biome: 'hills' });
  const quiet = horned.update({ s: herd.sMid - 200, lat: 0, speedMps: 0, dt: 0.016, road, honking: true });
  const startled = quiet.animals.filter((x) => x.herdId === herd.id);
  assert.ok(startled.length >= 3 && startled.every((x) => x.state === 'flee'), 'honking bolts the herd at 200 m');
});

test('wildlife tracker: teleports and resets re-arm, garbage is quiet', () => {
  const tracker = createWildlifeTracker(1234);
  assert.deepEqual(tracker.update(null), { animals: [], nearest: null, fleeing: 0, count: 0 });
  assert.equal(tracker.update({ s: NaN }).count, 0);
  const a = tracker.update({ s: 100, speedMps: 10, dt: 0.016 });
  tracker.reset();
  const b = tracker.update({ s: 100, speedMps: 10, dt: 0.016 });
  assert.deepEqual(
    b.animals.map((x) => [x.id, x.s, x.lat]),
    a.animals.map((x) => [x.id, x.s, x.lat]),
    'after a reset the herds are back at their seeded places',
  );
  // A >250 m jump in one step (reset button / new drive) clears fled state.
  tracker.update({ s: 5000, speedMps: 20, dt: 0.5 });
  const c = tracker.update({ s: 5100, speedMps: 20, dt: 0.016 });
  assert.ok(c.animals.every((x) => x.state !== 'flee' || Math.abs(x.s - 5100) < 400));
});
