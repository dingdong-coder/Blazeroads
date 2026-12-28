// tests/hitchhikers.test.js — hitchhikers (src/world/hitchhikers.js):
// seeded travellers on the right verge with named destinations, never
// in bores/decks/villages/rails/pads, the stop-to-pick-up and
// stop-to-drop-off ride tracker, assist settle pace, missed riders,
// motorbikes carrying nobody, and invalid-input safety.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hitchhikerLayout, createHitchhikerTracker, hitchhikerLabel,
  riderName, destinationName,
  HITCHHIKER_MIN_RIDE_M, HITCHHIKER_PICKUP_WINDOW_M, HITCHHIKER_DWELL_S,
} from '../src/world/hitchhikers.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';
import { viewpointLayout } from '../src/world/viewpoints.js';

const HW = 3.6;

function allRiders(seed = 7, s1 = 120000) {
  const list = hitchhikerLayout(0, s1, seed);
  assert.ok(list.length > 0, 'seeded drive must grow some travellers');
  return list;
}

test('hitchhiker: layout is seeded, bucket-stable, right-verge and sane', () => {
  const a = allRiders();
  assert.deepEqual(a, allRiders(), 'same seed, same travellers, every window');
  assert.ok(a.length >= 15, `a 120 km seeded drive waits a proper set of thumbs (got ${a.length})`);
  for (const r of a) {
    assert.ok(r.s >= 2400, 'never in the opening bucket');
    assert.equal(r.side, 1, 'always the right-hand verge');
    assert.ok(r.latM > 0 && r.latM <= 3, 'stands just past the edge line');
    assert.ok(r.rideM >= HITCHHIKER_MIN_RIDE_M - 1, 'a proper carry, not a hop');
    assert.ok(r.destS > r.s, 'destination is down the road');
    assert.ok(r.name && r.offworldName, 'named in both biomes');
    assert.ok(r.destName && r.destOffworldName, 'destination named in both biomes');
    assert.ok(['village', 'viewpoint', 'landmark', 'roadside'].includes(r.destKind));
  }
  const shifted = hitchhikerLayout(137, 120137, 7);
  assert.equal(shifted.length, a.length, 'window shifts never move a traveller');
  assert.deepEqual(hitchhikerLayout(0, 0, 7), []);
  assert.deepEqual(hitchhikerLayout(NaN, 100, 7), []);
  assert.notDeepEqual(
    allRiders(99).map((r) => r.id + Math.round(r.s)),
    a.map((r) => r.id + Math.round(r.s)),
    'a different seed waits different travellers');
});

test('hitchhiker: no traveller ever waits in a bore, on a deck, in a village, on the rails or on a pad', () => {
  for (const seed of [7, 42, 1234]) {
    for (const r of hitchhikerLayout(0, 120000, seed)) {
      const clash = (list) => list.some((x) => x.s0 !== undefined
        ? (r.s >= x.s0 - 25 && r.s <= x.s1 + 25)
        : (Math.abs(r.s - x.s) <= 45));
      assert.ok(!clash(tunnelLayout(r.s - 60, r.s + 60, seed)), `hitch-${r.bucket} in a bore`);
      assert.ok(!clash(bridgeLayout(r.s - 60, r.s + 60, seed)), `hitch-${r.bucket} on a deck`);
      assert.ok(!clash(villageLayout(r.s - 60, r.s + 60, seed)), `hitch-${r.bucket} in a village`);
      assert.ok(!clash(crossingLayout(r.s - 60, r.s + 60, seed)), `hitch-${r.bucket} on the rails`);
      assert.ok(!viewpointLayout(r.s - 60, r.s + 60, seed)
        .some((v) => r.s >= v.s0 - 25 && r.s <= v.s1 + 25), `hitch-${r.bucket} on a viewpoint pad`);
    }
  }
});

test('hitchhiker: labels follow the biome', () => {
  assert.equal(hitchhikerLabel('hills'), 'HITCHHIKER');
  assert.equal(hitchhikerLabel('offworld'), 'STRANDED TRAVELLER');
  const r = allRiders()[0];
  assert.equal(riderName(r, 'hills'), r.name);
  assert.equal(riderName(r, 'offworld'), r.offworldName);
  assert.equal(destinationName(r, 'hills'), r.destName);
  assert.equal(destinationName(r, 'offworld'), r.destOffworldName);
  assert.equal(riderName(null, 'hills'), 'TRAVELLER');
});

test('hitchhiker: stopping beside the thumb in your own lane picks them up once', () => {
  const seed = 7;
  const rider = hitchhikerLayout(0, 20000, seed)[0];
  const tr = createHitchhikerTracker();
  // Approach: named ahead, assists easing to the crawl pace.
  let pic = tr.update({ s: rider.s - 300, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 14 });
  assert.equal(pic.rider.id, rider.id);
  assert.equal(pic.aboard, false);
  pic = tr.update({ s: rider.s - 120, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 5 });
  assert.equal(pic.assistActive, true);
  assert.ok(pic.mustWait && pic.stopSpeedMps >= 0 && pic.stopSpeedMps <= 5.8, 'assists settle at the thumb');
  // Rolling past in lane does not board them.
  pic = tr.update({ s: rider.s, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 8 });
  assert.equal(pic.aboard, false);
  assert.equal(pic.event, null);
  // Stopped beside them in the right lane: a beat, then aboard.
  let ev = null;
  for (let t = 0; t < 2; t += 0.1) {
    pic = tr.update({ s: rider.s + 2, lat: 1.8, seed, dt: 0.1, halfWidthM: HW, speedMps: 0 });
    if (pic.event) ev = pic.event;
  }
  assert.ok(ev && ev.kind === 'picked-up' && ev.rider.id === rider.id);
  assert.equal(pic.aboard, true);
  assert.ok(pic.destinationDistanceM > 1000, 'a real ride ahead');
});

test('hitchhiker: on the far lane or rolling through never boards; a passed traveller is missed', () => {
  const seed = 7;
  const rider = hitchhikerLayout(0, 20000, seed)[0];
  // Stopped on the oncoming side: no pickup.
  let tr = createHitchhikerTracker();
  let pic = tr.update({ s: rider.s, lat: -1.8, seed, dt: 0.1, halfWidthM: HW, speedMps: 0 });
  for (let t = 0; t < 1; t += 0.1) {
    pic = tr.update({ s: rider.s, lat: -1.8, seed, dt: 0.1, halfWidthM: HW, speedMps: 0 });
  }
  assert.equal(pic.aboard, false, 'wrong side of the road never boards');
  // Drive clean past: missed, and reversing back does not re-offer.
  tr = createHitchhikerTracker();
  tr.update({ s: rider.s - 200, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 15 });
  pic = tr.update({ s: rider.s + 80, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 15 });
  assert.notEqual(pic.rider?.id, rider.id, 'a passed thumb is passed for good');
  pic = tr.update({ s: rider.s, lat: 1.8, seed, dt: 0.1, halfWidthM: HW, speedMps: 0 });
  assert.notEqual(pic.rider?.id, rider.id);
});

test('hitchhiker: a full ride ends with a stopped drop-off at the destination', () => {
  const seed = 7;
  const rider = hitchhikerLayout(0, 20000, seed)[0];
  const tr = createHitchhikerTracker();
  tr.update({ s: rider.s - 100, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 10 });
  let pic = null;
  for (let t = 0; t < 1; t += 0.1) {
    pic = tr.update({ s: rider.s, lat: 1.8, seed, dt: 0.1, halfWidthM: HW, speedMps: 0 });
  }
  assert.equal(pic.aboard, true);
  // Mid-ride: rolling, no assist fuss far from the destination.
  pic = tr.update({ s: rider.s + 500, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 20 });
  assert.equal(pic.assistActive, false);
  // Nearing the destination: assists settle for the stop.
  pic = tr.update({ s: rider.destS - 100, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 6 });
  assert.equal(pic.mustWait, true);
  assert.ok(pic.stopSpeedMps >= 0 && pic.stopSpeedMps <= 5.8);
  // Rolling through the destination does not drop them…
  pic = tr.update({ s: rider.destS, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 9 });
  assert.equal(pic.aboard, true);
  // …stopping in the window does, once.
  let ev = null;
  for (let t = 0; t < 1.5; t += 0.1) {
    pic = tr.update({ s: rider.destS + 10, lat: 1.8, seed, dt: 0.1, halfWidthM: HW, speedMps: 0 });
    if (pic.event) ev = pic.event;
  }
  assert.ok(ev && ev.kind === 'dropped-off' && ev.rider.id === rider.id);
  assert.equal(tr.ridesCompleted, 1);
  assert.equal(pic.aboard, false);
});

test('hitchhiker: a motorbike carries nobody, and teleports never credit a ride', () => {
  const seed = 7;
  const rider = hitchhikerLayout(0, 20000, seed)[0];
  let tr = createHitchhikerTracker();
  let pic = tr.update({
    s: rider.s, lat: 1.8, seed, dt: 0.1, halfWidthM: HW, speedMps: 0, allowPickup: false,
  });
  assert.equal(pic.rider, null, 'no thumb waits for a bike');
  // Teleport landing stopped beside the thumb: no instant boarding;
  // driving off and back is required (dwell re-arms after the jump).
  tr = createHitchhikerTracker();
  tr.update({ s: 0, lat: 1.8, seed, dt: 0.016, halfWidthM: HW, speedMps: 20 });
  pic = tr.update({ s: rider.s, lat: 1.8, seed, dt: 0.1, halfWidthM: HW, speedMps: 0 });
  for (let t = 0; t < 1.5; t += 0.1) {
    pic = tr.update({ s: rider.s, lat: 1.8, seed, dt: 0.1, halfWidthM: HW, speedMps: 0 });
  }
  assert.equal(pic.aboard, false, 'landing beside a thumb is not a pickup');
  assert.ok(HITCHHIKER_DWELL_S > 0 && HITCHHIKER_PICKUP_WINDOW_M > 0);
  // Garbage in → quiet out.
  assert.equal(tr.update(null).rider, null);
  assert.equal(tr.update({ s: NaN }).aboard, false);
  tr.reset();
  assert.equal(tr.ridesCompleted, 0);
});
