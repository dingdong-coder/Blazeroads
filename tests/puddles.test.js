// tests/puddles.test.js — standing-water patches (src/world/puddles.js):
// seeded layout in the wheel tracks, elliptical falloff, aquaplaning
// grip loss that grows with speed, and its bite through dynamics.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  puddleKind, puddleLayout, computePuddle,
  PUDDLE_GRIP_CUT, SLUSH_GRIP_CUT, PUDDLE_BUCKET_M,
} from '../src/world/puddles.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';

const HW = 3.5;
const at = () => HW;

// First patch centre for a seed/kind, so tests drive into real water.
function firstPatch(seed = 7, kind = 'water') {
  const ps = puddleLayout(0, 4000, at, seed, kind);
  assert.ok(ps.length > 0, 'seeded field must grow some patches');
  return ps[0];
}
const inPatch = (overrides = {}) => {
  const p = firstPatch();
  return {
    s: p.sMid, lat: p.lat, halfWidth: HW, speed: 22, seed: 7, kind: 'water', ...overrides,
  };
};

test('puddles: kind follows precipitation — rain pools, snow slushes, dry roads stay dry', () => {
  assert.equal(puddleKind({ precipitation: 'rain', season: 'spring' }), 'water');
  assert.equal(puddleKind({ precipitation: 'snow', season: 'winter' }), 'slush');
  assert.equal(puddleKind({ precipitation: 'none', season: 'summer' }), null);
  assert.equal(puddleKind({ precipitation: 'rain' }), 'water', 'rain pools whatever the season label');
  assert.equal(puddleKind(null), null);
  assert.equal(puddleKind({}), null);
});

test('puddles: layout is seeded, bucket-stable, and sits in a wheel track', () => {
  const a = puddleLayout(0, 2000, at, 7, 'water');
  const b = puddleLayout(0, 2000, at, 7, 'water');
  assert.deepEqual(a, b, 'same seed, same patches');
  const other = puddleLayout(0, 2000, at, 8, 'water');
  assert.notDeepEqual(a.map((p) => p.s0), other.map((p) => p.s0), 'a new seed re-seeds the water');
  for (const p of a) {
    assert.ok(p.s1 > p.s0 && p.lengthM >= 10 && p.lengthM <= 32, 'patch length is sane');
    assert.ok(Math.abs(p.lat) <= HW * 0.5 + 1e-9, 'patch centre stays in a wheel track');
    assert.ok(Math.abs(p.lat) + p.latHalfM <= HW + 0.6, 'patch never spills far off the road');
    assert.ok(p.depth > 0.4 && p.depth <= 1.001, 'depth in range');
  }
  // A shifted window returns the same patches (no swimming on rebuild).
  const shifted = puddleLayout(137, 2137, at, 7, 'water')
    .filter((p) => p.s0 >= 137);
  for (const p of shifted) {
    assert.ok(a.some((q) => q.s0 === p.s0 && q.lat === p.lat), `${p.s0} present in both windows`);
  }
  // Sparse, not a lake: at most one patch per bucket.
  const buckets = a.map((p) => Math.floor(p.s0 / PUDDLE_BUCKET_M));
  assert.equal(new Set(buckets).size, buckets.length);
  assert.ok(a.length < 2000 / PUDDLE_BUCKET_M, 'patches are patches, not a flood');
});

test('puddles: invalid windows, kinds and widths yield no patches, never throw', () => {
  assert.deepEqual(puddleLayout(10, 10, at, 7, 'water'), []);
  assert.deepEqual(puddleLayout(NaN, 100, at, 7, 'water'), []);
  assert.deepEqual(puddleLayout(0, 100, null, 7, 'water'), []);
  assert.deepEqual(puddleLayout(0, 100, at, 7, null), []);
  assert.deepEqual(puddleLayout(0, 100, at, 7, 'oil'), []);
  assert.deepEqual(puddleLayout(0, 100, () => { throw new Error('boom'); }, 7, 'water'), []);
  assert.deepEqual(puddleLayout(0, 100, () => NaN, 7, 'water'), []);
  assert.equal(computePuddle(null), null);
  assert.equal(computePuddle(inPatch({ s: NaN })), null);
  assert.equal(computePuddle(inPatch({ kind: null })), null);
});

test('puddles: the centre is wettest, the rim dries out, far patches do nothing', () => {
  const p = firstPatch();
  const centre = computePuddle(inPatch());
  assert.ok(centre && centre.kind === 'water', 'the patch centre is water');
  assert.equal(centre.patch.s0, p.s0);
  assert.ok(centre.strength > 0.5, 'deepest at the centre');
  assert.ok(centre.gripCut > 0.05 && centre.gripCut <= PUDDLE_GRIP_CUT + 1e-9);

  const rim = computePuddle(inPatch({ s: p.sMid + p.lengthM * 0.42 }));
  assert.ok(rim === null || rim.strength < centre.strength, 'the rim is weaker than the centre');
  const aside = computePuddle(inPatch({ lat: p.lat + p.latHalfM * 0.9 }));
  assert.ok(aside === null || aside.strength < centre.strength, 'swerving aside dries the tyres');
  // Wherever the patch is, a kilometre away is dry tarmac.
  assert.equal(computePuddle(inPatch({ s: p.sMid + 5000, lat: 0 })), null);
});

test('puddles: aquaplaning bites with speed, slush bites less but drags', () => {
  const slow = computePuddle(inPatch({ speed: 3 }));
  const fast = computePuddle(inPatch({ speed: 32 }));
  assert.ok(fast.gripCut > slow.gripCut * 1.5, `at speed the water takes the tyres, saw ${slow.gripCut}→${fast.gripCut}`);
  assert.ok(fast.dragAdd > slow.dragAdd, 'and it pushes back harder too');

  const slush = computePuddle(inPatch({ kind: 'slush' }));
  assert.ok(slush && slush.kind === 'slush', 'snow grows slush in the same tracks');
  assert.ok(slush.gripCut <= SLUSH_GRIP_CUT + 1e-9, 'slush sheds less grip than deep water');
  assert.ok(slush.gripCut > 0, 'but it still costs grip');
  assert.ok(slush.dragAdd > 0, 'and it drags');
});

test('puddles: a wide car catches a patch with its outer tyre, a point car misses it', () => {
  const p = firstPatch();
  const asideLat = p.lat + p.latHalfM * 1.6; // centre well clear of the ellipse
  assert.equal(computePuddle(inPatch({ lat: asideLat })), null, 'centre misses the patch');
  const wide = computePuddle(inPatch({ lat: asideLat, vehicleHalfWidth: 1.2 }));
  assert.ok(wide && wide.gripCut > 0, '…but the outer tyre is in the water');
});

test('puddles: the grip cut really loosens the car through the tyre model', () => {
  // Same car, same inputs: a patch's cut grip must turn less willingly.
  const drive = (grip) => {
    const state = createVehicleState({ speed: 22, vehicle: 'coupe' });
    const surface = { grip, drag: 0, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 60; i++) stepVehicle(state, { throttle: 0.5, steer: 0.6 }, 1 / 60, surface);
    return state;
  };
  const dry = drive(1);
  const wet = computePuddle(inPatch({ speed: 22 }));
  const pooled = drive(1 * (1 - wet.gripCut));
  assert.ok(wet.gripCut > 0.08, 'the patch must actually cut grip to test with');
  assert.ok(Math.abs(pooled.heading) < Math.abs(dry.heading) - 0.002,
    `less grip turns less: dry |θ|=${Math.abs(dry.heading).toFixed(3)} wet |θ|=${Math.abs(pooled.heading).toFixed(3)}`);
  assert.ok(pooled.x < dry.x - 0.5,
    `and the car bends a wider arc through the water: dry x=${dry.x.toFixed(2)} wet x=${pooled.x.toFixed(2)}`);
});
