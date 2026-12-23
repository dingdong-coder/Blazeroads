// tests/gravel.test.js — loose gravel stretches (src/world/gravel.js):
// scene suitability, seeded full-width stretches kept clear of bores,
// decks and villages, the crumble-in envelope with its grip cut and
// rolling drag, the ahead warning and assist pace, the bite through
// dynamics.js, and the dust plume in spray.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gravelSuitability, gravelLayout, gravelAt, computeGravel,
  GRAVEL_GRIP_CUT, GRAVEL_DRAG, GRAVEL_APPROACH_M, GRAVEL_ASSIST_M,
} from '../src/world/gravel.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';
import { computeSpray } from '../src/vehicle/spray.js';

function allStretches(seed = 7, s1 = 60000) {
  const list = gravelLayout(0, s1, seed);
  assert.ok(list.length > 0, 'seeded drive must grow some gravel stretches');
  return list;
}
const inStretch = (overrides = {}) => {
  const p = allStretches()[0];
  return { s: p.sMid, seed: 7, ...overrides };
};

test('gravel: suitability — snow buries it, winter packs it, the rest runs loose', () => {
  assert.equal(gravelSuitability({ season: 'summer', precipitation: 'none' }), 1);
  assert.equal(gravelSuitability({ season: 'spring', precipitation: 'rain' }), 1,
    'rain makes mud of the top dressing — still loose');
  assert.equal(gravelSuitability({ season: 'autumn', location: 'offworld', precipitation: 'none' }), 1,
    'offworld regolith is loose at the best of times');
  assert.equal(gravelSuitability({ season: 'winter', precipitation: 'none' }), 0.45,
    'a winter scene packs the surface down');
  assert.equal(gravelSuitability({ season: 'winter', precipitation: 'snow' }), 0,
    'falling snow buries the stones entirely');
  assert.equal(gravelSuitability({ precipitation: 'snow' }), 0);
  assert.equal(gravelSuitability({}), 1, 'an unknown scene runs loose');
  assert.equal(gravelSuitability(null), 1);
});

test('gravel: layout is seeded, bucket-stable, spaced, and never in the opening stretch', () => {
  const a = allStretches();
  const b = allStretches();
  assert.deepEqual(a, b, 'same seed, same stone, every window');
  assert.ok(a.length >= 8, `a 60 km seeded drive grows a proper field of stretches (got ${a.length})`);
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    assert.ok(p.s1 > p.s0 && p.lengthM >= 80, 'piece length sane');
    assert.ok(p.depth >= 0.5 && p.depth <= 1, 'depth sane');
    assert.ok(p.recommendedMps >= 10 && p.recommendedMps <= 15, 'pace sane');
    assert.ok(p.bucket >= 1, 'the opening bucket is always sealed');
    if (i > 0) assert.ok(p.s0 >= a[i - 1].s1, 'stretches never overlap');
  }
  const shifted = gravelLayout(137, 60137, 7);
  assert.equal(shifted[0].id, a[0].id, 'window shifts never move a stretch');
  const other = gravelLayout(0, 60000, 99);
  assert.notDeepEqual(
    other.map((p) => p.id), a.map((p) => p.id).slice(0, other.length),
    'a different seed lays different stretches',
  );
});

test('gravel: no stretch piece ever crosses a bore, a deck or a village', () => {
  for (const seed of [7, 42, 1234]) {
    const list = gravelLayout(0, 60000, seed);
    assert.ok(list.length > 0);
    for (const p of list) {
      const paved = [
        ...tunnelLayout(p.s0, p.s1, seed),
        ...bridgeLayout(p.s0, p.s1, seed),
        ...villageLayout(p.s0, p.s1, seed),
      ];
      assert.ok(!paved.some((r) => r.s0 < p.s1 && r.s1 > p.s0),
        `${p.id} (${p.s0.toFixed(0)}..${p.s1.toFixed(0)}) must keep clear of paved ground`);
    }
  }
});

test('gravel: invalid windows and inputs yield nothing, never throw', () => {
  assert.deepEqual(gravelLayout(10, 10, 7), []);
  assert.deepEqual(gravelLayout(NaN, 100, 7), []);
  assert.deepEqual(gravelLayout(0, -5, 7), []);
  assert.equal(computeGravel(null).phase, null);
  assert.equal(computeGravel({ s: NaN, seed: 7 }).phase, null);
  assert.equal(computeGravel({ s: -10, seed: 7 }).phase, null);
  assert.equal(computeGravel(inStretch({ suitability: 0 })).phase, null,
    'buried under snow, the stretch reports nothing');
  assert.equal(gravelAt(NaN, 7), null);
});

test('gravel: the heart is the loosest, the edges crumble in, far tarmac is inert', () => {
  const p = allStretches()[0];
  const heart = computeGravel(inStretch());
  assert.ok(heart.inside && heart.phase === 'inside');
  assert.ok(Math.abs(heart.exitDistanceM - (p.s1 - p.sMid)) < 1e-9, 'exit distance honest');
  assert.ok(heart.gripCut > 0.15, 'the heart of the loose stone really sheds grip');
  assert.ok(heart.gripCut <= GRAVEL_GRIP_CUT + 1e-9, '…but never past the design cut');
  assert.ok(heart.dragAdd > 0.15 && heart.dragAdd <= GRAVEL_DRAG + 1e-9,
    'loose stone drags like soft ground');
  assert.ok(heart.strength > 0.4 && heart.strength <= 1, 'strength sane');
  const edge = computeGravel(inStretch({ s: p.s0 + 4 }));
  assert.ok(edge.inside && edge.gripCut < heart.gripCut * 0.5,
    'the first metres only crumble — the seal lets go gradually');
  const tail = computeGravel(inStretch({ s: p.s1 - 4 }));
  assert.ok(tail.inside && tail.gripCut < heart.gripCut * 0.5, '…and gathers itself at the far edge');
  const far = computeGravel({ s: p.s1 + GRAVEL_APPROACH_M + 500, seed: 7 });
  assert.equal(far.phase, null, 'tarmac beyond every horizon stays quiet');
  assert.equal(far.gripCut, 0);
  assert.equal(far.dragAdd, 0);
});

test('gravel: deeper stone asks for a slower pace, and suitability scales the bite', () => {
  const list = allStretches();
  for (const p of list) {
    const c = computeGravel({ s: p.sMid, seed: 7 });
    assert.ok(Math.abs(c.recommendedMps - p.recommendedMps) < 1e-9);
    assert.ok(c.gripCut <= p.depth * GRAVEL_GRIP_CUT + 1e-9, 'bite never exceeds the depth');
  }
  const packed = computeGravel(inStretch({ suitability: 0.45 }));
  const loose = computeGravel(inStretch({ suitability: 1 }));
  assert.ok(packed.gripCut < loose.gripCut * 0.6, 'packed winter stone only mostly crumbles');
  assert.ok(packed.dragAdd < loose.dragAdd * 0.6);
});

test('gravel: approach names the next stretch and arms the assist inside its window', () => {
  const p = allStretches().find((x) => x.s0 > 1000);
  assert.ok(p);
  const near = computeGravel({ s: p.s0 - Math.min(100, GRAVEL_ASSIST_M - 10), seed: 7 });
  assert.equal(near.phase, 'approach');
  assert.equal(near.approaching, true);
  assert.ok(near.assistActive, 'the assist starts easing off inside the window');
  assert.ok(near.distanceM <= GRAVEL_ASSIST_M);
  assert.ok(near.recommendedMps != null, 'the stretch pace is named while approaching');
  assert.equal(near.gripCut, 0, 'tarmac is still tarmac out here');
  const far = computeGravel({ s: Math.max(0, p.s0 - GRAVEL_ASSIST_M - 30), seed: 7 });
  if (far.stretch && far.stretch.id === p.id) {
    assert.equal(far.assistActive, false, 'beyond the assist window the cruise is left alone');
  }
  const beyond = computeGravel({ s: Math.max(0, p.s0 - GRAVEL_APPROACH_M - 30), seed: 7 });
  assert.ok(beyond.phase === null || beyond.stretch.id !== p.id,
    'beyond the warning horizon the stretch is not named');
});

test('gravel: the grip cut and drag really loosen and slow the car through the tyre model', () => {
  const hit = computeGravel(inStretch());
  assert.ok(hit.gripCut > 0.15 && hit.dragAdd > 0.15, 'the stretch must bite to test with');
  const drive = (gripCut, dragAdd) => {
    const state = createVehicleState({ speed: 22, vehicle: 'coupe' });
    const surface = { grip: 1 * (1 - gripCut), drag: dragAdd, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 60; i++) stepVehicle(state, { throttle: 0.5, steer: 0.6 }, 1 / 60, surface);
    return state;
  };
  const tarmac = drive(0, 0);
  const loose = drive(hit.gripCut, hit.dragAdd);
  assert.ok(Math.abs(loose.heading) < Math.abs(tarmac.heading) - 0.002,
    `less grip turns less: dry |θ|=${Math.abs(tarmac.heading).toFixed(3)} gravel |θ|=${Math.abs(loose.heading).toFixed(3)}`);
  assert.ok(loose.x < tarmac.x - 0.5,
    `and the car arcs wider on the stone: dry x=${tarmac.x.toFixed(2)} gravel x=${loose.x.toFixed(2)}`);
  // Coasting, the rolling resistance shows itself unmasked by the engine.
  const coast = (dragAdd) => {
    const state = createVehicleState({ speed: 22, vehicle: 'coupe' });
    const surface = { grip: 1, drag: dragAdd, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 180; i++) stepVehicle(state, { throttle: 0, steer: 0 }, 1 / 60, surface);
    return state;
  };
  const coastTarmac = coast(0);
  const coastGravel = coast(hit.dragAdd);
  assert.ok(coastGravel.speed < coastTarmac.speed - 0.05,
    `rolling resistance scrubs speed the brakes never asked for: ${coastGravel.speed.toFixed(2)} < ${coastTarmac.speed.toFixed(2)}`);
});

test('gravel: tyres on loose stone throw a dust plume, clean tarmac throws nothing', () => {
  const base = { speed: 12, onRoad: true, precipitation: 'none', season: 'summer' };
  const onStone = computeSpray({ ...base, gravel: 0.8 });
  assert.ok(onStone && onStone.kind === 'dust', 'loose stone boils up tan dust');
  assert.ok(onStone.strength > 0.2, '…and at pace it really boils');
  assert.equal(onStone.emitters, 'all', 'every tyre is on the stone');
  const slow = computeSpray({ ...base, speed: 4, gravel: 0.8 });
  assert.ok(slow && slow.strength < onStone.strength, 'the plume builds with pace');
  assert.equal(computeSpray({ ...base, gravel: 0 }), null, 'clean dry tarmac stays plume-free');
  assert.equal(computeSpray({ ...base }), null, '…with no gravel field at all, as before');
  const inRain = computeSpray({ ...base, gravel: 0.8, precipitation: 'rain' });
  assert.ok(inRain && inRain.kind === 'dust', 'stone beats rain mist: the surface under the tyre owns the plume');
});
