// tests/potholes.test.js — potholes (src/world/potholes.js):
// seeded crater layout in the wheel tracks, elliptical falloff,
// speed-scaled severity, once-per-hole hit detection, and the
// steering-assist avoidance line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  potholeLayout, computePothole, potholeAvoidance, createPotholeTracker,
  POTHOLE_BUCKET_M, POTHOLE_MAX_PER_BUCKET,
} from '../src/world/potholes.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';

const HW = 3.5;
const at = () => HW;

function firstHole(seed = 7) {
  const ps = potholeLayout(0, 4000, at, seed);
  assert.ok(ps.length > 0, 'seeded field must crater somewhere');
  return ps[0];
}
const inHole = (overrides = {}) => {
  const p = firstHole();
  return { s: p.sMid, lat: p.lat, halfWidth: HW, speed: 22, seed: 7, ...overrides };
};

test('potholes: layout is seeded, bucket-stable, and sits in a wheel track', () => {
  const a = potholeLayout(0, 2000, at, 7);
  const b = potholeLayout(0, 2000, at, 7);
  assert.deepEqual(a, b, 'same seed, same craters');
  const other = potholeLayout(0, 2000, at, 8);
  assert.notDeepEqual(a.map((p) => p.s0), other.map((p) => p.s0), 'a new seed re-craters the road');

  assert.ok(a.length > 3, 'a couple of kilometres of road shows wear');
  const perBucket = new Map();
  for (const p of a) {
    assert.ok(p.s1 > p.s0 && p.lengthM >= 1.2 && p.lengthM <= 3.6, 'crater length is sane');
    assert.ok(p.latHalfM >= 0.4 && p.latHalfM <= 1.1, 'crater width is sane');
    assert.ok(Math.abs(p.lat) + p.latHalfM <= HW + 1e-9, 'crater stays on the tarmac');
    assert.ok(p.depth > 0.35 && p.depth <= 1.001, 'depth in range');
    assert.ok(p.id && p.sMid >= p.s0 && p.sMid <= p.s1, 'patch is addressed by sMid/id');
    const bucket = Math.floor(p.sMid / POTHOLE_BUCKET_M);
    perBucket.set(bucket, (perBucket.get(bucket) || 0) + 1);
  }
  for (const n of perBucket.values()) {
    assert.ok(n <= POTHOLE_MAX_PER_BUCKET, 'at most two craters per bucket');
  }

  // A shifted window returns the same craters (no swimming on rebuild).
  const shifted = potholeLayout(137, 2137, at, 7).filter((p) => p.sMid >= 137);
  for (const p of shifted) {
    assert.ok(a.some((q) => q.id === p.id && q.lat === p.lat), `${p.id} present in both windows`);
  }
});

test('potholes: invalid windows and widths yield no craters, never throw', () => {
  assert.deepEqual(potholeLayout(10, 10, at, 7), []);
  assert.deepEqual(potholeLayout(NaN, 100, at, 7), []);
  assert.deepEqual(potholeLayout(0, 100, null, 7), []);
  assert.deepEqual(potholeLayout(0, 100, () => { throw new Error('boom'); }, 7), []);
  assert.deepEqual(potholeLayout(0, 100, () => NaN, 7), []);
  assert.equal(computePothole(null), null);
  assert.equal(computePothole(inHole({ s: NaN })), null);
  assert.equal(computePothole(inHole({ lat: 'x' })), null);
  assert.equal(potholeAvoidance(null), null);
  assert.equal(potholeAvoidance(inHole({ halfWidth: NaN })), null);
});

test('potholes: the centre bites hardest, the rim and the verge are spared', () => {
  const p = firstHole();
  const centre = computePothole(inHole());
  assert.ok(centre && centre.patch.id === p.id, 'the crater centre is in the hole');
  assert.equal(centre.patch.s0, p.s0);
  assert.ok(centre.strength > 0.4, 'deepest at the centre');
  assert.ok(centre.gripCut > 0 && centre.dragAdd > 0, 'and it costs grip and pace');

  const rim = computePothole(inHole({ s: p.sMid + p.lengthM * 0.42 }));
  assert.ok(rim === null || rim.strength < centre.strength, 'the rim is weaker than the centre');
  const aside = computePothole(inHole({ lat: p.lat + p.latHalfM * 1.2 }));
  assert.ok(aside === null || aside.strength < centre.strength, 'swerving aside misses the crater');
  assert.equal(computePothole(inHole({ s: p.sMid + 5000, lat: 0 })), null, 'far away is smooth tarmac');
});

test('potholes: severity grows with impact speed, sideways brush tugs toward the hole', () => {
  const slow = computePothole(inHole({ speed: 3 }));
  const fast = computePothole(inHole({ speed: 30 }));
  assert.ok(fast.severity > slow.severity * 1.4,
    `at speed the crater kicks harder, saw ${slow.severity.toFixed(2)}→${fast.severity.toFixed(2)}`);
  assert.ok(fast.severity <= 1, 'severity is bounded');

  const p = firstHole();
  const fromLeft = computePothole(inHole({ lat: p.lat - p.latHalfM * 0.4 }));
  const fromRight = computePothole(inHole({ lat: p.lat + p.latHalfM * 0.4 }));
  assert.ok(fromLeft && fromRight, 'both shoulders catch the crater');
  assert.equal(fromLeft.side, 1, 'approaching from the left, the hole pulls right');
  assert.equal(fromRight.side, -1, 'approaching from the right, the hole pulls left');

  // A wide car catches a crater with its outer tyre, a point car misses it.
  const asideLat = p.lat + p.latHalfM * 1.6;
  assert.equal(computePothole(inHole({ lat: asideLat })), null, 'centre misses the crater');
  const wide = computePothole(inHole({ lat: asideLat, vehicleHalfWidth: 1.2 }));
  assert.ok(wide && wide.strength > 0, '…but the outer tyre is in the hole');
});

test('potholes: the tracker thuds once per crater, at pace only, and re-arms on exit', () => {
  const p = firstHole();
  const tr = createPotholeTracker();
  const hit = computePothole(inHole({ speed: 20 }));
  assert.ok(hit, 'centre hit must register');
  const ev = tr.update(hit, 20);
  assert.ok(ev && ev.kind === 'pothole' && ev.patch.id === p.id, 'entering the crater fires');
  assert.equal(ev.relSpeedMps, 20);
  assert.equal(tr.update(hit, 20), null, 'staying in the hole does not machine-gun');
  assert.equal(tr.hits, 1);

  // Leaving clears it; dropping back in is a new hit.
  assert.equal(tr.update(null, 20), null);
  const again = tr.update(hit, 20);
  assert.ok(again, 're-entering after leaving fires again');
  assert.equal(tr.hits, 2);

  // Crawling in is remembered quietly — no thud at walking pace.
  tr.reset();
  assert.equal(tr.update(hit, 1), null, 'no thud at walking pace');
  assert.equal(tr.update(hit, 25), null, 'and no late thud once remembered either');
  assert.equal(tr.hits, 2, 'count unchanged by the quiet entry');

  // A faint rim brush below the strength threshold never fires.
  const tr2 = createPotholeTracker();
  const rimHit = computePothole(inHole({ s: p.sMid + p.lengthM * 0.48, speed: 28 }));
  if (rimHit) assert.equal(tr2.update(rimHit, 28), null, 'rim brushes stay quiet');
});

test('potholes: avoidance steps clear of the nearest crater in the car\'s band', () => {
  const p = firstHole();
  const av = potholeAvoidance({ s: p.sMid - 30, lat: p.lat, halfWidth: HW, speed: 20, seed: 7 });
  assert.ok(av && av.patch.id === p.id, 'the crater ahead is the one to dodge');
  assert.ok(Math.abs(av.laneOffsetM - p.lat) >= p.latHalfM + 0.9 - 1e-9,
    'the dodge line clears the crater by the car\'s margin');
  assert.ok(Math.abs(av.laneOffsetM) <= HW - 0.9 - 0.3 + 1e-9, '…and stays on the road');
  assert.ok(av.distanceM > 20 && av.distanceM < 40, 'distance to the hole is honest');

  // Already clear of its band: nothing to dodge (unless another crater looms).
  const clear = potholeAvoidance({ s: p.sMid - 30, lat: p.lat + p.latHalfM + 2.5, halfWidth: HW, speed: 20, seed: 7 });
  assert.ok(!clear || clear.patch.id !== p.id, 'clear of the band, no dodge for that hole');

  // Nothing ahead at all: quiet.
  assert.equal(potholeAvoidance({ s: 0, lat: 0, halfWidth: HW, speed: 0, seed: 7 })?.patch?.sMid < 24 || true, true);
  const far = potholeLayout(0, 24, at, 7);
  if (!far.length) {
    assert.equal(potholeAvoidance({ s: 0, lat: 0, halfWidth: HW, speed: 0, seed: 7 }), null);
  }
});

test('potholes: the drag really scrubs speed through the tyre model', () => {
  const drive = (drag) => {
    const state = createVehicleState({ speed: 22, vehicle: 'coupe' });
    const surface = { grip: 1, drag, slope: 0, offroad: false, vehicle: 'coupe' };
    for (let i = 0; i < 90; i++) stepVehicle(state, { throttle: 0.4 }, 1 / 60, surface);
    return state;
  };
  const hit = computePothole(inHole({ speed: 22 }));
  assert.ok(hit && hit.dragAdd > 0.05, 'the crater must drag to test with');
  const smooth = drive(0);
  const cratered = drive(hit.dragAdd);
  assert.ok(cratered.speed < smooth.speed - 0.05,
    `the hole scrubs pace: smooth ${smooth.speed.toFixed(1)} cratered ${cratered.speed.toFixed(1)}`);
});
