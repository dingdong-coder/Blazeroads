// tests/fords.test.js — road fords (src/world/fords.js + spray.js +
// dynamics.js): stream suitability, seeded crossings kept clear of
// bores/decks/villages, the splash-in envelope with its grip cut,
// drag and sideways current, the ahead warning and assist pace, the
// bite through the tyre model, and the rooster tail off the wheels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fordSuitability, fordLayout, fordAt, computeFord,
  FORD_GRIP_CUT, FORD_DRAG, FORD_APPROACH_M, FORD_ASSIST_M,
  FORD_MIN_DEPTH_M, FORD_MAX_DEPTH_M,
} from '../src/world/fords.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';
import { computeSpray } from '../src/vehicle/spray.js';

function allFords(seed = 7, s1 = 60000) {
  const list = fordLayout(0, s1, seed);
  assert.ok(list.length > 0, 'seeded drive must grow some fords');
  return list;
}
const inFord = (overrides = {}) => {
  const p = allFords()[0];
  return { s: p.sMid, seed: 7, lat: 0, halfWidthM: 3.6, ...overrides };
};

test('fords: suitability — rain swells them, snowmelt feeds them, winter shallows them', () => {
  assert.equal(fordSuitability({ season: 'spring', precipitation: 'rain' }), 1);
  assert.equal(fordSuitability({ season: 'spring', precipitation: 'none' }), 0.85, 'snowmelt runs high');
  assert.equal(fordSuitability({ season: 'autumn', precipitation: 'none' }), 0.75);
  assert.equal(fordSuitability({ season: 'summer', precipitation: 'none' }), 0.55, 'a dry-summer trickle');
  assert.equal(fordSuitability({ season: 'winter', precipitation: 'none' }), 0.35, 'frozen shallows');
  assert.equal(fordSuitability({ season: 'winter', precipitation: 'snow' }), 0.5);
  assert.equal(fordSuitability({ season: 'summer', location: 'offworld', precipitation: 'none' }), 0.8,
    'offworld channels flow steadily');
  assert.equal(fordSuitability({}), 0.55, 'an unknown scene runs a summer trickle');
  assert.equal(fordSuitability(null), 0.6);
});

test('fords: layout is seeded, bucket-stable, spaced, and never in the opening stretch', () => {
  const a = allFords();
  const b = allFords();
  assert.deepEqual(a, b, 'same seed, same stream, every window');
  assert.ok(a.length >= 8, `a 60 km seeded drive grows a proper field of fords (got ${a.length})`);
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    assert.ok(p.s1 > p.s0 && p.lengthM >= 10 && p.lengthM <= 28, 'ford length sane');
    assert.ok(p.depthM >= FORD_MIN_DEPTH_M - 1e-9 && p.depthM <= FORD_MAX_DEPTH_M + 1e-9, 'depth sane');
    assert.ok(p.depth >= 0.5 && p.depth <= 1, 'relative depth sane');
    assert.ok(Math.abs(p.side) === 1, 'the current pushes one way or the other');
    assert.ok(p.thalwegFrac >= -0.45 && p.thalwegFrac <= 0.45, 'channel position sane');
    assert.ok(p.recommendedMps >= 6 && p.recommendedMps <= 10, 'pace sane');
    assert.ok(p.bucket >= 1, 'the opening bucket is always dry');
    if (i > 0) assert.ok(p.s0 >= a[i - 1].s1, 'fords never overlap');
  }
  const shifted = fordLayout(137, 60137, 7);
  assert.equal(shifted[0].id, a[0].id, 'window shifts never move a ford');
  const other = fordLayout(0, 60000, 99);
  assert.notDeepEqual(
    other.map((p) => p.id), a.map((p) => p.id).slice(0, other.length),
    'a different seed lays different streams',
  );
});

test('fords: no ford ever crosses a bore, a deck or a village', () => {
  for (const seed of [7, 42, 1234]) {
    const list = fordLayout(0, 60000, seed);
    assert.ok(list.length > 0);
    for (const p of list) {
      const dry = [
        ...tunnelLayout(p.s0, p.s1, seed),
        ...bridgeLayout(p.s0, p.s1, seed),
        ...villageLayout(p.s0, p.s1, seed),
      ];
      assert.ok(!dry.some((r) => r.s0 < p.s1 && r.s1 > p.s0),
        `${p.id} (${p.s0.toFixed(0)}..${p.s1.toFixed(0)}) must keep clear of dry ground`);
    }
  }
});

test('fords: invalid windows and inputs yield nothing, never throw', () => {
  assert.deepEqual(fordLayout(10, 10, 7), []);
  assert.deepEqual(fordLayout(NaN, 100, 7), []);
  assert.deepEqual(fordLayout(0, -5, 7), []);
  assert.equal(computeFord(null).phase, null);
  assert.equal(computeFord({ s: NaN, seed: 7 }).phase, null);
  assert.equal(computeFord({ s: -10, seed: 7 }).phase, null);
  assert.equal(computeFord(inFord({ suitability: 0 })).phase, null,
    'a dry-season ford reports nothing at zero suitability');
  assert.equal(fordAt(NaN, 7), null);
});

test('fords: the heart is deepest, the edges splash in, far road is inert', () => {
  const p = allFords()[0];
  const heart = computeFord(inFord());
  assert.ok(heart.inside && heart.phase === 'inside');
  assert.ok(Math.abs(heart.exitDistanceM - (p.s1 - p.sMid)) < 1e-9, 'exit distance honest');
  assert.ok(heart.gripCut > 0.1, 'the heart of the ford really sheds grip');
  assert.ok(heart.gripCut <= FORD_GRIP_CUT + 1e-9, '…but never past the design cut');
  assert.ok(heart.dragAdd > 0.1 && heart.dragAdd <= FORD_DRAG + 1e-9, 'the water drags hard');
  assert.ok(heart.currentAccelMps2 !== 0 && Math.abs(heart.currentAccelMps2) <= 0.9 + 1e-9,
    'the current shoves sideways, capped');
  assert.equal(Math.sign(heart.currentAccelMps2), p.side, '…in the ford’s own direction');
  assert.ok(heart.localDepthM > 0.05 && heart.localDepthM <= heart.depthM + 1e-9, 'local depth sane');
  const edge = computeFord(inFord({ s: p.s0 + 1 }));
  assert.ok(edge.inside && edge.gripCut < heart.gripCut * 0.5,
    'the first metre only splashes — the bite builds gradually');
  const tail = computeFord(inFord({ s: p.s1 - 1 }));
  assert.ok(tail.inside && tail.gripCut < heart.gripCut * 0.5, '…and eases off at the far bank');
  const far = computeFord({ s: p.s1 + FORD_APPROACH_M + 500, seed: 7 });
  assert.equal(far.phase, null, 'road beyond every horizon stays quiet');
  assert.equal(far.gripCut, 0);
  assert.equal(far.dragAdd, 0);
  assert.equal(far.currentAccelMps2, 0);
});

test('fords: deeper water asks for a slower pace, runs deeper in the channel, and suitability scales the bite', () => {
  const list = allFords();
  for (const p of list) {
    const c = computeFord({ s: p.sMid, seed: 7, lat: p.thalwegFrac * 3.6, halfWidthM: 3.6 });
    assert.ok(Math.abs(c.recommendedMps - p.recommendedMps) < 1e-9);
    assert.ok(c.gripCut <= p.depth * FORD_GRIP_CUT + 1e-9, 'bite never exceeds the depth');
    assert.ok(Math.abs(c.localDepthM - c.depthM * c.strength) < 0.35,
      'in the channel the local depth is the ford’s depth, enveloped');
  }
  // Shallow bank line vs the channel line on the same ford.
  const p = list[0];
  const chan = computeFord({ s: p.sMid, seed: 7, lat: p.thalwegFrac * 3.6, halfWidthM: 3.6 });
  const bankLat = p.thalwegFrac >= 0 ? -3.6 : 3.6;
  const bank = computeFord({ s: p.sMid, seed: 7, lat: bankLat, halfWidthM: 3.6 });
  assert.ok(bank.localDepthM < chan.localDepthM, 'the banks run shallower than the channel');
  const trickle = computeFord(inFord({ suitability: 0.35 }));
  const swollen = computeFord(inFord({ suitability: 1 }));
  assert.ok(trickle.gripCut < swollen.gripCut * 0.6, 'a winter trickle only mostly bites');
  assert.ok(trickle.dragAdd < swollen.dragAdd * 0.6);
  assert.ok(Math.abs(trickle.currentAccelMps2) < Math.abs(swollen.currentAccelMps2));
  assert.ok(trickle.localDepthM < swollen.localDepthM, '…and runs shallower');
});

test('fords: approach names the next crossing and arms the assist inside its window', () => {
  const p = allFords().find((x) => x.s0 > 1000);
  assert.ok(p);
  const near = computeFord({ s: p.s0 - Math.min(100, FORD_ASSIST_M - 10), seed: 7 });
  assert.equal(near.phase, 'approach');
  assert.equal(near.approaching, true);
  assert.ok(near.assistActive, 'the assist starts easing off inside the window');
  assert.ok(near.distanceM <= FORD_ASSIST_M);
  assert.ok(near.recommendedMps != null, 'the ford pace is named while approaching');
  assert.equal(near.gripCut, 0, 'dry tarmac out here');
  assert.ok(near.currentAccelMps2 === 0, 'no shove until the wheels are wet');
  const beyond = computeFord({ s: Math.max(0, p.s0 - FORD_APPROACH_M - 30), seed: 7 });
  assert.ok(beyond.phase === null || beyond.ford.id !== p.id,
    'beyond the warning horizon the ford is not named');
});

test('fords: the grip cut, drag and current really loosen, slow and shove the car through the tyre model', () => {
  const hit = computeFord(inFord());
  assert.ok(hit.gripCut > 0.1 && hit.dragAdd > 0.1 && hit.currentAccelMps2 !== 0,
    'the ford must bite to test with');
  const drive = (gripCut, dragAdd, crosswind) => {
    const state = createVehicleState({ speed: 12, vehicle: 'coupe' });
    const surface = {
      grip: 1 * (1 - gripCut), drag: dragAdd, slope: 0, offroad: false,
      vehicle: 'coupe', crosswind,
    };
    for (let i = 0; i < 60; i++) stepVehicle(state, { throttle: 0.5, steer: 0.6 }, 1 / 60, surface);
    return state;
  };
  const dry = drive(0, 0, 0);
  const wet = drive(hit.gripCut, hit.dragAdd, 0);
  assert.ok(Math.abs(wet.heading) < Math.abs(dry.heading) - 0.001,
    `less grip turns less: dry |θ|=${Math.abs(dry.heading).toFixed(3)} ford |θ|=${Math.abs(wet.heading).toFixed(3)}`);
  // Coasting, the water drag shows itself unmasked by the engine.
  const coast = (dragAdd) => {
    const state = createVehicleState({ speed: 12, vehicle: 'coupe' });
    const surface = { grip: 1, drag: dragAdd, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 180; i++) stepVehicle(state, { throttle: 0, steer: 0 }, 1 / 60, surface);
    return state;
  };
  assert.ok(coast(hit.dragAdd).speed < coast(0).speed - 0.1,
    'water resistance scrubs speed the brakes never asked for');
  // The current, fed as a lateral force like a gust, drifts the car.
  // (Steering-free run so the push shows unmasked by the turn above.)
  const straight = (crosswind) => {
    const state = createVehicleState({ speed: 12, vehicle: 'coupe' });
    const surface = { grip: 1, drag: 0, slope: 0, offroad: false, vehicle: 'coupe', crosswind };
    for (let i = 0; i < 60; i++) stepVehicle(state, { throttle: 0.3, steer: 0 }, 1 / 60, surface);
    return state;
  };
  const pushed = straight(hit.currentAccelMps2);
  const still = straight(0);
  assert.ok(Math.abs(pushed.latSpeed || 0) > Math.abs(still.latSpeed || 0) + 0.05,
    `the current shoves the car sideways: pushed latSpeed=${(pushed.latSpeed || 0).toFixed(2)} still=${(still.latSpeed || 0).toFixed(2)}`);
});

test('fords: tyres in the water throw a rooster tail, clean tarmac throws nothing', () => {
  const base = { speed: 10, onRoad: true, precipitation: 'none', season: 'summer' };
  const inWater = computeSpray({ ...base, ford: 0.9 });
  assert.ok(inWater && inWater.kind === 'water', 'ford water boils up a bright rooster tail');
  assert.ok(inWater.strength > 0.3, '…and at pace it really boils');
  assert.equal(inWater.emitters, 'all', 'every tyre is in the stream');
  const trickle = computeSpray({ ...base, ford: 0.25 });
  assert.ok(trickle && trickle.strength < inWater.strength, 'a shallow trickle splashes less');
  assert.equal(computeSpray({ ...base, ford: 0 }), null, 'clean dry tarmac stays plume-free');
  assert.equal(computeSpray({ ...base }), null, '…with no ford field at all, as before');
  const onStone = computeSpray({ ...base, ford: 0.9, gravel: 0.9 });
  assert.ok(onStone && onStone.kind === 'water', 'ford water beats gravel dust: the wetter surface owns the plume');
});
