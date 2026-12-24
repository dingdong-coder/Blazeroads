// tests/drifts.test.js — wind-blown drifts (src/world/drifts.js +
// spray.js + dynamics.js): scene suitability and kind, seeded piles
// kept clear of bores/decks/villages, the soft grip/drag/bump bite,
// the ahead warning, lane avoidance, and the plume off the tyres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  driftSuitability, driftKind, driftLabel, driftLayout,
  computeDrift, nextDrift, driftAvoidance,
  DRIFT_GRIP_CUT, DRIFT_DRAG, DRIFT_HORIZON_M,
  DRIFT_MIN_HEIGHT_M, DRIFT_MAX_HEIGHT_M,
} from '../src/world/drifts.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';
import { computeSpray } from '../src/vehicle/spray.js';

function allDrifts(seed = 7, s1 = 60000) {
  const list = driftLayout(0, s1, seed);
  assert.ok(list.length > 0, 'seeded drive must grow some drifts');
  return list;
}
const inDrift = (overrides = {}) => {
  const p = allDrifts()[0];
  return {
    s: p.sMid, seed: 7, lat: p.latFrac * 3.6, halfWidth: 3.6,
    speed: 12, suitability: 1, vehicleHalfWidth: 0.9, ...overrides,
  };
};

test('drifts: suitability and kind follow the scene — snow banks deepest, leaves in autumn, dust offworld', () => {
  assert.equal(driftSuitability({ season: 'winter', precipitation: 'snow' }), 1);
  assert.equal(driftSuitability({ season: 'winter', precipitation: 'none' }), 0.9, 'a fallen winter banks high');
  assert.equal(driftSuitability({ season: 'autumn', precipitation: 'none' }), 0.85, 'leaf-fall piles next');
  assert.equal(driftSuitability({ season: 'autumn', precipitation: 'rain' }), 0.5, 'rain compacts leaves down');
  assert.equal(driftSuitability({ season: 'spring', precipitation: 'none' }), 0.3, 'spring remnants');
  assert.equal(driftSuitability({ season: 'summer', precipitation: 'none' }), 0.06, 'a dry summer road is almost bare');
  assert.equal(driftSuitability({ season: 'summer', location: 'offworld', precipitation: 'none' }), 0.8,
    'offworld dust drifts in every season');
  assert.equal(driftSuitability({ season: 'summer', location: 'offworld', precipitation: 'rain' }), 0.8);
  assert.equal(driftSuitability(null), 0);

  assert.equal(driftKind({ season: 'winter', precipitation: 'none' }), 'snow');
  assert.equal(driftKind({ season: 'summer', precipitation: 'snow' }), 'snow', 'falling snow banks as snow');
  assert.equal(driftKind({ season: 'autumn', precipitation: 'rain' }), 'leaves');
  assert.equal(driftKind({ season: 'winter', location: 'offworld' }), 'dust');
  assert.equal(driftKind({ season: 'summer', precipitation: 'none' }), 'dust');
  assert.equal(driftLabel('snow'), 'SNOWDRIFT');
  assert.equal(driftLabel('leaves'), 'LEAF DRIFT');
  assert.equal(driftLabel('dust'), 'DUST DRIFT');
  assert.equal(driftLabel('whatever'), 'SNOWDRIFT', 'an unknown kind reads as the common case');
});

test('drifts: layout is seeded, bucket-stable, spaced, and never in the opening stretch', () => {
  const a = allDrifts();
  const b = allDrifts();
  assert.deepEqual(a, b, 'same seed, same piles, every window');
  assert.ok(a.length >= 25, `a 60 km seeded drive grows a proper field of drifts (got ${a.length})`);
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    assert.ok(p.s1 > p.s0 && p.lengthM >= 8 && p.lengthM <= 27, 'drift length sane');
    assert.ok(p.heightM >= DRIFT_MIN_HEIGHT_M - 1e-9 && p.heightM <= DRIFT_MAX_HEIGHT_M + 1e-9, 'crest height sane');
    assert.ok(p.depth >= 0.5 && p.depth <= 1, 'relative depth sane');
    assert.ok(p.latFrac >= -0.85 && p.latFrac <= 0.85, 'pile position sane');
    assert.ok(p.latHalfFrac >= 0.18 && p.latHalfFrac <= 0.42, 'pile width sane');
    assert.ok(p.recommendedMps >= 8 && p.recommendedMps <= 12, 'pace sane');
    assert.ok(p.bucket >= 1, 'the opening bucket is always clear');
    if (i > 0) assert.ok(p.s0 >= a[i - 1].s1, 'drifts never overlap');
  }
  const shifted = driftLayout(137, 60137, 7);
  assert.equal(shifted[0].id, a[0].id, 'window shifts never move a pile');
  const other = driftLayout(0, 60000, 99);
  assert.notDeepEqual(
    other.map((p) => p.id), a.map((p) => p.id).slice(0, other.length),
    'a different seed banks different drifts',
  );
});

test('drifts: no drift ever crosses a bore, a deck or a village', () => {
  for (const seed of [7, 42, 1234]) {
    const list = driftLayout(0, 60000, seed);
    assert.ok(list.length > 0);
    for (const p of list) {
      const swept = [
        ...tunnelLayout(p.s0, p.s1, seed),
        ...bridgeLayout(p.s0, p.s1, seed),
        ...villageLayout(p.s0, p.s1, seed),
      ];
      assert.ok(!swept.some((r) => r.s0 < p.s1 && r.s1 > p.s0),
        `${p.id} (${p.s0.toFixed(0)}..${p.s1.toFixed(0)}) must keep clear of swept ground`);
    }
  }
});

test('drifts: invalid windows and inputs yield nothing, never throw', () => {
  assert.deepEqual(driftLayout(10, 10, 7), []);
  assert.deepEqual(driftLayout(NaN, 100, 7), []);
  assert.deepEqual(driftLayout(0, -5, 7), []);
  assert.equal(computeDrift(null), null);
  assert.equal(computeDrift({ s: NaN, lat: 0, halfWidth: 3.6, seed: 7, suitability: 1 }), null);
  assert.equal(computeDrift({ s: 100, lat: 0, halfWidth: NaN, seed: 7, suitability: 1 }), null);
  assert.equal(computeDrift(inDrift({ suitability: 0 })), null,
    'a bare summer road reports nothing at zero suitability');
  assert.equal(nextDrift({ s: NaN, halfWidth: 3.6, seed: 7, suitability: 1 }), null);
  assert.equal(driftAvoidance(null), null);
});

test('drifts: the heart is deepest, the feathered ends ease off, far road is inert', () => {
  const p = allDrifts()[0];
  const heart = computeDrift(inDrift());
  assert.ok(heart, 'the heart of the pile must bite to test with');
  assert.equal(heart.drift.id, p.id);
  assert.ok(heart.gripCut > 0.08, 'the pile really sheds grip');
  assert.ok(heart.gripCut <= DRIFT_GRIP_CUT + 1e-9, '…but never past the design cut');
  assert.ok(heart.dragAdd > 0.08 && heart.dragAdd <= DRIFT_DRAG + 1e-9, 'the pile drags like soft ground');
  assert.ok(heart.bumpM > 0.03 && heart.bumpM <= p.heightM + 1e-9, 'the crest lifts the wheels, capped');
  assert.ok(Math.abs(heart.recommendedMps - p.recommendedMps) < 1e-9, 'pace named honestly');

  const edge = computeDrift(inDrift({ s: p.s0 + 0.5 }));
  assert.ok(!edge || edge.strength < heart.strength * 0.5,
    'the first half-metre only brushes the feathered end');
  const offLine = computeDrift(inDrift({ lat: p.latFrac >= 0 ? -3.6 : 3.6 }));
  assert.ok(!offLine || offLine.strength < heart.strength,
    'the far verge line only clips the pile’s edge');
  const far = computeDrift(inDrift({ s: p.s1 + DRIFT_HORIZON_M + 500 }));
  assert.equal(far, null, 'road beyond every horizon stays quiet');

  // Suitability scales the whole bite: a summer dusting barely registers.
  const dusting = computeDrift(inDrift({ suitability: 0.1 }));
  assert.ok(!dusting || dusting.gripCut < heart.gripCut * 0.3, '…and a dusting only nicks the grip');
  assert.ok(!dusting || dusting.bumpM < heart.bumpM * 0.3, '…and barely lifts the wheels');
  // Pace wakes the pile up, but a crawl still feels it.
  const crawl = computeDrift(inDrift({ speed: 1 }));
  assert.ok(crawl && crawl.gripCut > 0, 'even crawling, the wheels are sunk');
  assert.ok(crawl.gripCut < heart.gripCut, '…just less than at pace');
});

test('drifts: approach names the next pile in the car’s band, and avoidance steps clear of a narrow one', () => {
  const p = allDrifts().find((x) => x.s0 > 1000);
  assert.ok(p);
  const s = p.s0 - 100;
  const ahead = nextDrift({
    s, lat: p.latFrac * 3.6, halfWidth: 3.6, seed: 7,
    vehicleHalfWidth: 0.9, suitability: 1,
  });
  assert.ok(ahead && ahead.drift.id === p.id, 'the next pile in band is named');
  assert.ok(Math.abs(ahead.distanceM - 100) < 1e-9, '…at its honest distance');
  const otherSide = nextDrift({
    s, lat: p.latFrac >= 0 ? -3.2 : 3.2, halfWidth: 3.6, seed: 7,
    vehicleHalfWidth: 0.9, suitability: 1,
  });
  assert.ok(!otherSide || otherSide.drift.id !== p.id,
    'a pile on the far verge is the other lane’s problem');

  // Avoidance: drive at a pile's own line inside the assist horizon
  // and get a lane that clears it (some piles are wide — brace-or-dodge
  // is per-pile, so find one that can be stepped around).
  let avoid = null;
  let aPile = null;
  for (const cand of allDrifts()) {
    const candAvoid = driftAvoidance({
      s: cand.s0 - 25, lat: cand.latFrac * 3.6, halfWidth: 3.6, speed: 12, seed: 7,
      vehicleHalfWidth: 0.9, suitability: 1,
    });
    if (candAvoid && candAvoid.drift.id === cand.id) { avoid = candAvoid; aPile = cand; break; }
  }
  assert.ok(avoid, 'some pile in the car’s line can be stepped around here');
  const latM = aPile.latFrac * 3.6;
  const latHalfM = Math.max(0.7, aPile.latHalfFrac * 3.6);
  assert.ok(Math.abs(avoid.laneOffsetM - latM) >= latHalfM + 0.9 + 0.45 - 1e-9,
    '…and the suggested lane really clears the band');
  assert.ok(Math.abs(avoid.laneOffsetM) <= 3.6 - 0.9 - 0.3 + 1e-9,
    '…while staying on the road');
  const clearAlready = driftAvoidance({
    s: aPile.s0 - 25, lat: aPile.latFrac >= 0 ? -3.2 : 3.2, halfWidth: 3.6,
    speed: 12, seed: 7, vehicleHalfWidth: 0.9, suitability: 1,
  });
  assert.ok(!clearAlready || clearAlready.drift.id !== aPile.id,
    'already clear of the pile, no dodge is offered for it');
});

test('drifts: the grip cut and drag really loosen and slow the car through the tyre model', () => {
  const hit = computeDrift(inDrift());
  assert.ok(hit.gripCut > 0.05 && hit.dragAdd > 0.05, 'the pile must bite to test with');
  const drive = (gripCut, dragAdd) => {
    const state = createVehicleState({ speed: 12, vehicle: 'coupe' });
    const surface = {
      grip: 1 * (1 - gripCut), drag: dragAdd, slope: 0, offroad: false, vehicle: 'coupe',
    };
    for (let i = 0; i < 60; i++) stepVehicle(state, { throttle: 0.5, steer: 0.6 }, 1 / 60, surface);
    return state;
  };
  const dry = drive(0, 0);
  const sunk = drive(hit.gripCut, hit.dragAdd);
  assert.ok(Math.abs(sunk.heading) < Math.abs(dry.heading) - 0.001,
    `less grip turns less: dry |θ|=${Math.abs(dry.heading).toFixed(3)} drift |θ|=${Math.abs(sunk.heading).toFixed(3)}`);
  // Coasting, the soft pile shows itself unmasked by the engine.
  const coast = (dragAdd) => {
    const state = createVehicleState({ speed: 12, vehicle: 'coupe' });
    const surface = { grip: 1, drag: dragAdd, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 180; i++) stepVehicle(state, { throttle: 0, steer: 0 }, 1 / 60, surface);
    return state;
  };
  assert.ok(coast(hit.dragAdd).speed < coast(0).speed - 0.1,
    'the soft pile scrubs speed the brakes never asked for');
});

test('drifts: tyres in the pile throw it up — powder for snow, litter for leaves — clean tarmac nothing', () => {
  const base = { speed: 10, onRoad: true, precipitation: 'none', season: 'winter' };
  const snow = computeSpray({ ...base, drift: 0.9, driftKind: 'snow' });
  assert.ok(snow && snow.kind === 'snow', 'a snowdrift boils up powder');
  assert.ok(snow.strength > 0.3, '…and at pace it really boils');
  assert.equal(snow.emitters, 'all', 'every tyre is in the pile');
  const leaves = computeSpray({ speed: 10, onRoad: true, precipitation: 'none', season: 'autumn', drift: 0.9, driftKind: 'leaves' });
  assert.ok(leaves && leaves.kind === 'dust', 'leaf litter throws up like dust');
  const shallow = computeSpray({ ...base, drift: 0.25, driftKind: 'snow' });
  assert.ok(shallow && shallow.strength < snow.strength, 'a shallow dusting throws less');
  const summer = { speed: 10, onRoad: true, precipitation: 'none', season: 'summer' };
  assert.equal(computeSpray({ ...summer, drift: 0 }), null, 'clean dry tarmac stays plume-free');
  assert.equal(computeSpray({ ...summer }), null, '…with no drift field at all, as before');
});
