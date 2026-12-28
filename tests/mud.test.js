// tests/mud.test.js — farm-gate mud slicks (src/world/mud.js):
// seeded one-lane smears kept clear of bores/decks/villages/rails,
// suitability by season and wetness, the grip cut/drag at the car's
// (s, lat), the ahead warning, the recommended pace, lane avoidance,
// and invalid-input safety.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mudSuitability, mudLayout, computeMud, nextMud, mudAvoidance,
  mudRecommendedMps, mudLabel,
} from '../src/world/mud.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

const HW = 3.6;
const atHw = () => HW;

function allSlicks(seed = 7, s1 = 120000) {
  const list = mudLayout(0, s1, atHw, seed, 1);
  assert.ok(list.length > 0, 'seeded drive must grow some slicks');
  return list;
}

test('mud: suitability follows wet fields, rain and snow, and offworld slurry', () => {
  assert.ok(mudSuitability({ season: 'spring', weather: 'clear', precipitation: 'none' }) > 0.7);
  assert.ok(mudSuitability({ season: 'autumn', weather: 'cloudy', precipitation: 'rain' }) > 0.85);
  assert.ok(mudSuitability({ season: 'summer', weather: 'clear', precipitation: 'none' }) < 0.5);
  assert.ok(mudSuitability({ season: 'spring', weather: 'cloudy', precipitation: 'snow' }) < 0.4,
    'falling snow locks the gates');
  assert.equal(mudSuitability({ location: 'offworld', precipitation: 'none' }), 0.45);
  assert.equal(mudSuitability({ location: 'offworld', precipitation: 'snow' }), 0.15);
  assert.equal(mudSuitability(null), 0);
  assert.deepEqual(mudLayout(0, 5000, atHw, 7, 0), [], 'no wet fields, no slicks');
});

test('mud: layout is seeded, bucket-stable, one lane wide, and sane', () => {
  const a = allSlicks();
  assert.deepEqual(a, allSlicks(), 'same seed, same slicks, every window');
  assert.ok(a.length >= 60, `a 120 km seeded drive grows a proper set of slicks (got ${a.length})`);
  for (const p of a) {
    assert.ok(p.s1 > p.s0 && p.lengthM >= 20 && p.lengthM <= 58, 'slick length sane');
    assert.ok(p.depth >= 0.45 && p.depth <= 1, 'depth sane');
    assert.ok(Math.abs(p.lat) <= HW - 0.55 + 1e-9, 'slick stays on the tarmac');
    assert.ok(p.latHalfM >= 0.8 && p.latHalfM <= HW, 'slick width sane');
    assert.equal(Math.sign(p.lat), p.side, 'slick dragged down one lane only');
  }
  const shifted = mudLayout(137, 120137, atHw, 7, 1);
  assert.equal(shifted.length, a.length, 'window shifts never move a slick');
  const other = mudLayout(0, 120000, atHw, 99, 1);
  assert.notDeepEqual(
    other.map((p) => p.id + Math.round(p.sMid)), a.map((p) => p.id + Math.round(p.sMid)),
    'a different seed lays different slicks');
});

test('mud: no slick ever lands in a bore, on a deck, in a village or on the rails', () => {
  for (const seed of [7, 42, 1234]) {
    for (const p of mudLayout(0, 120000, atHw, seed, 1)) {
      const kept = [
        ...tunnelLayout(p.s0 - 15, p.s1 + 15, seed),
        ...bridgeLayout(p.s0 - 15, p.s1 + 15, seed),
        ...villageLayout(p.s0 - 15, p.s1 + 15, seed),
      ];
      assert.ok(!kept.some((r) => r.s0 < p.s1 + 15 && r.s1 > p.s0 - 15),
        `${p.id} must keep clear of kept ground`);
      assert.ok(!crossingLayout(p.s0 - 15, p.s1 + 15, seed)
        .some((r) => r.s >= p.s0 - 5 && r.s <= p.s1 + 5),
        `${p.id} must keep clear of the rails`);
    }
  }
});

test('mud: invalid inputs yield empty pictures, never throw', () => {
  assert.deepEqual(mudLayout(10, 10, atHw, 7, 1), []);
  assert.deepEqual(mudLayout(NaN, 100, atHw, 7, 1), []);
  assert.deepEqual(mudLayout(0, 100, null, 7, 1), []);
  assert.equal(computeMud(null), null);
  assert.equal(computeMud({ s: NaN, lat: 0, halfWidth: HW, seed: 7, suitability: 1 }), null);
  assert.equal(computeMud({ s: 100, lat: 0, halfWidth: HW, seed: 7, suitability: 0 }), null);
  assert.equal(nextMud({ s: 0, halfWidth: NaN, seed: 7, suitability: 1 }), null);
  assert.equal(mudAvoidance({ s: 0, halfWidth: NaN, seed: 7, suitability: 1 }), null);
  assert.equal(mudLabel('hills'), 'MUD');
  assert.equal(mudLabel('offworld'), 'SLURRY');
  assert.equal(mudLabel(undefined), 'MUD');
});

test('mud: driving through a slick sheds grip and drags, harder wet and fast', () => {
  const p = allSlicks().find((x) => x.depth > 0.8);
  assert.ok(p);
  const slow = computeMud({
    s: p.sMid, lat: p.lat, halfWidth: HW, speed: 3, seed: 7, suitability: 1,
  });
  assert.ok(slow, 'on the slick there is a picture');
  assert.equal(slow.patch.id, p.id);
  assert.ok(slow.strength > 0.5, '…at its heart');
  assert.ok(slow.gripCut > 0.1 && slow.gripCut <= 0.5, '…with an honest grip cut');
  assert.ok(slow.dragAdd > 0.05, '…and wet earth drags');
  assert.ok(slow.exitDistanceM > 0 && slow.exitDistanceM <= p.lengthM, '…with metres to cross');
  assert.ok(slow.recommendedMps >= 8.3 && slow.recommendedMps <= 13.9, '…and a pace to aim for');

  const fast = computeMud({
    s: p.sMid, lat: p.lat, halfWidth: HW, speed: 25, seed: 7, suitability: 1,
  });
  assert.ok(fast.gripCut > slow.gripCut, 'wet mud bites harder at pace');
  const dry = computeMud({
    s: p.sMid, lat: p.lat, halfWidth: HW, speed: 25, seed: 7, suitability: 0.05,
  });
  // A trace-suitability scene still lays the same slick (chance aside,
  // suitability 0.05 may roll it dry — only compare when it survives).
  if (dry) assert.ok(dry.gripCut < fast.gripCut, '…and a drier smear grips better');

  const offLane = computeMud({
    s: p.sMid, lat: -p.lat * 2, halfWidth: HW, speed: 10, seed: 7, suitability: 1,
    vehicleHalfWidth: 0.2,
  });
  assert.equal(offLane, null, 'the clean lane stays clean');
  assert.equal(mudRecommendedMps(0), 13.9);
  assert.equal(mudRecommendedMps(1), 8.3);
  assert.equal(mudRecommendedMps(NaN), mudRecommendedMps(0.5));
});

test('mud: the next slick ahead is named only inside the horizon and in band', () => {
  const p = allSlicks()[0];
  const ahead = nextMud({
    s: p.s0 - 100, lat: p.lat, halfWidth: HW, seed: 7, suitability: 1,
    vehicleHalfWidth: 0.9,
  });
  assert.ok(ahead && ahead.patch.id === p.id, 'the slick ahead is the next slick');
  assert.equal(Math.round(ahead.distanceM), 100);
  assert.equal(ahead.recommendedMps, mudRecommendedMps(p.depth));
  const wrongBand = nextMud({
    s: p.s0 - 100, lat: -p.lat * 2, halfWidth: HW, seed: 7, suitability: 1,
    vehicleHalfWidth: 0.2, horizonM: 1000,
  });
  assert.ok(!wrongBand || wrongBand.patch.id !== p.id,
    'a slick on the far lane is not this car\u2019s warning');
  assert.equal(nextMud({
    s: p.s0 - 100, lat: p.lat, halfWidth: HW, seed: 7, suitability: 1, horizonM: 50,
  }), null, 'beyond the horizon stays silent');
});

test('mud: avoidance finds the clean lane, or braces when the slick sprawls', () => {
  const a = mudLayout(0, 120000, atHw, 7, 1);
  let found = null;
  for (const p of a) {
    const r = mudAvoidance({
      s: p.s0 - 30, lat: p.lat, halfWidth: HW, speed: 12, seed: 7,
      suitability: 1, vehicleHalfWidth: 0.9,
    });
    if (r) { found = { r, p }; break; }
  }
  assert.ok(found, 'some slick can be stepped around');
  const { r, p } = found;
  assert.ok(Math.abs(r.laneOffsetM - p.lat) >= p.latHalfM + 0.9 - 1e-9,
    'the suggested lane really clears the slick');
  assert.ok(Math.abs(r.laneOffsetM) <= HW - 0.9 - 0.3 + 1e-9, '…and stays on the road');
  assert.equal(mudAvoidance({
    s: p.s0 - 30, lat: -p.lat * 2, halfWidth: HW, speed: 12, seed: 7,
    suitability: 1, vehicleHalfWidth: 0.9,
  }), null, 'no slick in band, no swerve');
});
