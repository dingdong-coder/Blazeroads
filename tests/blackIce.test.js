// tests/blackIce.test.js — black ice (src/world/blackIce.js): frosty-scene
// suitability, seeded glazed patches, grip loss that bites even crawling,
// the ahead warning, assist avoidance, and bite through dynamics.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blackIceSuitability, blackIceLayout, computeBlackIce, nextBlackIce,
  blackIceAvoidance, BLACK_ICE_GRIP_CUT, BLACK_ICE_DRAG,
} from '../src/world/blackIce.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';

const HW = 3.5;
const at = () => HW;
const CLEAR_WINTER = {
  season: 'winter', timeOfDay: 'sunrise', weather: 'clear',
  location: 'hills', precipitation: 'none',
};

function firstPatch(seed = 7, suitability = 1) {
  const ps = blackIceLayout(0, 4000, at, seed, suitability);
  assert.ok(ps.length > 0, 'seeded field must grow some patches');
  return ps[0];
}
const inPatch = (overrides = {}) => {
  const p = firstPatch();
  return {
    s: p.sMid, lat: p.lat, halfWidth: HW, speed: 22, seed: 7, suitability: 1, ...overrides,
  };
};

test('blackIce: suitability — clear cold dawns frost, cloud/wet/summer/offworld do not', () => {
  assert.equal(blackIceSuitability(CLEAR_WINTER), 1, 'clear winter sunrise is peak frost');
  assert.ok(blackIceSuitability({ ...CLEAR_WINTER, timeOfDay: 'midday' }) < 1,
    'a winter midday sun works the glaze off a little');
  assert.ok(blackIceSuitability({ ...CLEAR_WINTER, season: 'autumn' }) > 0.3,
    'a clear autumn dawn can frost');
  assert.ok(blackIceSuitability({ ...CLEAR_WINTER, season: 'spring', timeOfDay: 'midday' }) < 0.35,
    'a spring midday barely frosts');
  assert.equal(blackIceSuitability({ ...CLEAR_WINTER, season: 'summer' }), 0, 'summer never frosts');
  assert.equal(blackIceSuitability({ ...CLEAR_WINTER, weather: 'cloudy' }), 0,
    'cloud keeps the road warm — that weather is slush, not glaze');
  assert.equal(blackIceSuitability({ ...CLEAR_WINTER, precipitation: 'snow' }), 0,
    'falling snow is slush territory');
  assert.equal(blackIceSuitability({ ...CLEAR_WINTER, location: 'offworld' }), 0,
    'offworld roads have no frost season');
  assert.equal(blackIceSuitability(null), 0);
  assert.equal(blackIceSuitability({}), 0);
});

test('blackIce: layout is seeded, bucket-stable, wide, and stays on the road', () => {
  const a = blackIceLayout(0, 4000, at, 7, 1);
  const b = blackIceLayout(0, 4000, at, 7, 1);
  assert.deepEqual(a, b, 'same seed, same glaze, every window');
  assert.ok(a.length >= 3, 'a full-frost drive grows a field of patches');
  for (const p of a) {
    assert.ok(p.s1 > p.s0 && p.lengthM >= 16 && p.lengthM <= 44, 'patch length sane');
    assert.ok(Math.abs(p.lat) + p.latHalfM <= HW + 1e-9, 'patch stays on the tarmac');
    assert.ok(p.latHalfM >= 0.8, 'glaze is wider than a puddle');
    assert.ok(p.depth >= 0.5 && p.depth <= 1, 'depth sane');
  }
  const shifted = blackIceLayout(137, 4137, at, 7, 1);
  assert.equal(shifted[0].id, a[0].id, 'window shifts never move a patch');
  const other = blackIceLayout(0, 4000, at, 99, 1);
  assert.notDeepEqual(
    other.map((p) => p.id), a.map((p) => p.id).slice(0, other.length),
    'a different seed glazes different stretches',
  );
});

test('blackIce: milder scenes grow a sparser field, frost-free scenes none', () => {
  const full = blackIceLayout(0, 6000, at, 7, 1);
  const mild = blackIceLayout(0, 6000, at, 7, 0.3);
  assert.ok(mild.length > 0 && mild.length < full.length,
    `suitability thins the field: ${mild.length} of ${full.length}`);
  assert.deepEqual(blackIceLayout(0, 6000, at, 7, 0), [], 'no frost, no glaze');
});

test('blackIce: invalid windows, widths and inputs yield nothing, never throw', () => {
  assert.deepEqual(blackIceLayout(10, 10, at, 7, 1), []);
  assert.deepEqual(blackIceLayout(NaN, 100, at, 7, 1), []);
  assert.deepEqual(blackIceLayout(0, 100, null, 7, 1), []);
  assert.deepEqual(blackIceLayout(0, 100, at, 7, -1), []);
  assert.deepEqual(blackIceLayout(0, 100, () => { throw new Error('boom'); }, 7, 1), []);
  assert.equal(computeBlackIce(null), null);
  assert.equal(computeBlackIce(inPatch({ s: NaN })), null);
  assert.equal(computeBlackIce(inPatch({ suitability: 0 })), null);
  assert.equal(nextBlackIce(null), null);
  assert.equal(blackIceAvoidance(null), null);
});

test('blackIce: the centre is the slipperiest, the rim dries out, far patches do nothing', () => {
  const p = firstPatch();
  const centre = computeBlackIce(inPatch());
  assert.ok(centre && centre.gripCut > 0.2, 'the heart of the glaze really bites');
  assert.ok(centre.gripCut <= BLACK_ICE_GRIP_CUT + 1e-9, '…but never past the design cut');
  const rim = computeBlackIce(inPatch({ s: p.sMid + p.lengthM * 0.42 }));
  assert.ok(rim && rim.gripCut < centre.gripCut, 'the rim lets go more gently');
  assert.equal(computeBlackIce(inPatch({ s: p.sMid + 5000, lat: 0 })), null);
  assert.ok(centre.dragAdd <= BLACK_ICE_DRAG + 1e-9, 'ice drags barely at all');
});

test('blackIce: unlike aquaplaning, the bite is already there at a crawl', () => {
  const slow = computeBlackIce(inPatch({ speed: 2 }));
  const fast = computeBlackIce(inPatch({ speed: 32 }));
  assert.ok(slow && slow.gripCut > 0.15,
    `a crawling car still slides on ice (got ${slow?.gripCut})`);
  assert.ok(fast.gripCut >= slow.gripCut, '…and a touch harder still at speed');
});

test('blackIce: exposed decks freeze first — exposure deepens the cut', () => {
  const sheltered = computeBlackIce(inPatch());
  const exposed = computeBlackIce(inPatch({ exposure: 1 }));
  assert.ok(exposed.gripCut > sheltered.gripCut,
    `midspan exposure ${exposed.gripCut.toFixed(3)} beats sheltered ${sheltered.gripCut.toFixed(3)}`);
});

test('blackIce: a wide car catches a patch with its outer tyre, a point car misses it', () => {
  const p = firstPatch();
  const asideLat = p.lat + p.latHalfM * 1.6;
  assert.equal(computeBlackIce(inPatch({ lat: asideLat })), null, 'centre misses the glaze');
  const wide = computeBlackIce(inPatch({ lat: asideLat, vehicleHalfWidth: 1.2 }));
  assert.ok(wide && wide.gripCut > 0, '…but the outer tyre is on the ice');
});

test('blackIce: nextBlackIce names the next patch in the car\'s band only', () => {
  const all = blackIceLayout(0, 4000, at, 7, 1);
  assert.ok(all.length > 1);
  const fromS = Math.max(0, all[0].s0 - 5);
  const next = nextBlackIce({ s: fromS, halfWidth: HW, seed: 7, suitability: 1 });
  assert.ok(next, 'a patch lies ahead on a frosty seed');
  assert.equal(next.patch.id, all[0].id);
  assert.ok(Math.abs(next.distanceM - (all[0].s0 - fromS)) < 1e-9, 'distance is to the patch start');
  // A car pinned to the far verge only hears about patches crossing its band.
  const banded = nextBlackIce({
    s: fromS, lat: -HW, halfWidth: HW, seed: 7, suitability: 1, vehicleHalfWidth: 0.9,
  });
  if (banded) {
    assert.ok(Math.abs(-HW - banded.patch.lat) <= banded.patch.latHalfM + 0.9 + 0.3,
      'banded warnings cross the car\'s band');
  }
  assert.equal(nextBlackIce({ s: 0, halfWidth: HW, seed: 7, suitability: 1, horizonM: 1 }),
    null, 'beyond the horizon stays silent');
  assert.equal(nextBlackIce({
    s: all[0].sMid, halfWidth: HW, seed: 7, suitability: 1, horizonM: 3,
  })?.patch.id, undefined, 'a patch already under the car is not "ahead"');
});

test('blackIce: avoidance steps clear of a narrow patch, braces through a wide one', () => {
  // Find a patch narrow enough, and central enough, to step around.
  const narrow = blackIceLayout(0, 20000, at, 7, 1)
    .find((p) => p.latHalfM <= 1.1 && Math.abs(p.lat) <= 1.0);
  assert.ok(narrow, 'the seeded field has a step-around-able patch');
  const avoid = blackIceAvoidance({
    s: narrow.s0 - 30, lat: narrow.lat, halfWidth: HW, speed: 20, seed: 7,
    suitability: 1, vehicleHalfWidth: 0.9,
  });
  assert.ok(avoid, 'the assist finds a line clear of it');
  assert.ok(Math.abs(avoid.laneOffsetM - narrow.lat) >= narrow.latHalfM + 0.9 + 0.45 - 1e-9,
    'the suggested lane clears the glaze');
  assert.ok(Math.abs(avoid.laneOffsetM) <= HW - 0.9 - 0.3, '…while staying on the road');
  // On a narrow road no lane clears the glaze: null, and the assist braces.
  const braced = blackIceAvoidance({
    s: narrow.s0 - 10, lat: narrow.lat, halfWidth: 2.0, speed: 10, seed: 7,
    suitability: 1, vehicleHalfWidth: 1.2,
  });
  assert.equal(braced, null, 'no clear line on a narrow road — brace, don\'t swerve');
});

test('blackIce: the grip cut really loosens the car through the tyre model', () => {
  const drive = (grip) => {
    const state = createVehicleState({ speed: 22, vehicle: 'coupe' });
    const surface = { grip, drag: 0, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 60; i++) stepVehicle(state, { throttle: 0.5, steer: 0.6 }, 1 / 60, surface);
    return state;
  };
  const dry = drive(1);
  const ice = computeBlackIce(inPatch({ speed: 22 }));
  const glazed = drive(1 * (1 - ice.gripCut));
  assert.ok(ice.gripCut > 0.15, 'the patch must actually cut grip to test with');
  assert.ok(Math.abs(glazed.heading) < Math.abs(dry.heading) - 0.002,
    `less grip turns less: dry |θ|=${Math.abs(dry.heading).toFixed(3)} ice |θ|=${Math.abs(glazed.heading).toFixed(3)}`);
  assert.ok(glazed.x < dry.x - 0.5,
    `and the car arcs wider on the glaze: dry x=${dry.x.toFixed(2)} ice x=${glazed.x.toFixed(2)}`);
});
