// tests/fallenTrees.test.js — fallen trees (src/world/fallenTrees.js):
// seeded trunks across a lane, scene suitability, segment strike
// geometry, the tip-side avoidance lane, recommended pace and the
// once-per-tree tracker; trees never cross kept ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fallenTreeSuitability, fallenTreeLayout, fallenTreeEndpoints,
  computeFallenTree, nextFallenTree, fallenTreeAvoidance,
  fallenTreeRecommendedMps, fallenTreeLabel, createFallenTreeTracker,
  FALLEN_TREE_BUCKET_M, FALLEN_TREE_HORIZON_M, FALLEN_TREE_MIN_SUITABILITY,
  FALLEN_TREE_ROOT_PAST_M,
} from '../src/world/fallenTrees.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';

const STORMY = { season: 'autumn', timeOfDay: 'midday', weather: 'cloudy', precipitation: 'rain' };
const CALM = { season: 'summer', timeOfDay: 'midday', weather: 'clear' };
const HW = 3.6;

function firstTree(seed = 7) {
  const trees = fallenTreeLayout(0, 12000, seed);
  assert.ok(trees.length > 0, 'seeded field must grow some trees');
  return trees[0];
}
const atTree = (overrides = {}) => {
  const t = firstTree();
  return { seed: 7, suitability: 1, halfWidth: HW, ...overrides, s: t.sCross };
};

test('fallen trees: suitability follows storm woods — wet cloudy days fell trees, clear summer noon does not', () => {
  assert.ok(fallenTreeSuitability(STORMY) > 0.85, 'cloudy wet autumn is prime falling weather');
  assert.ok(fallenTreeSuitability(CALM) < FALLEN_TREE_MIN_SUITABILITY,
    `clear summer noon keeps its woods (${fallenTreeSuitability(CALM).toFixed(3)})`);
  assert.ok(fallenTreeSuitability({ ...STORMY, weather: 'clear' }) < fallenTreeSuitability(STORMY),
    'dead-calm air rarely fells a tree');
  assert.ok(fallenTreeSuitability({ ...STORMY, season: 'winter' }) >= fallenTreeSuitability({ ...STORMY, season: 'summer' }),
    'bare winter woods give way before summer');
  assert.ok(fallenTreeSuitability({ ...STORMY, precipitation: 'rain' })
    > fallenTreeSuitability({ ...STORMY, precipitation: undefined }),
    'sodden ground loosens roots');
  assert.ok(fallenTreeSuitability({ ...STORMY, timeOfDay: 'night' }) < fallenTreeSuitability(STORMY),
    'night storms run a little quieter');
  const off = fallenTreeSuitability({ location: 'offworld', timeOfDay: 'midday', weather: 'cloudy', season: 'summer' });
  assert.ok(off > 0.3 && off < 0.9, `offworld trunks fall steadily (${off.toFixed(2)})`);
  assert.equal(fallenTreeSuitability(null), 0);
  assert.equal(fallenTreeSuitability({}), 0);
  assert.equal(fallenTreeSuitability({ timeOfDay: 'brunch' }), 0, 'unknown scene, no storm');
});

test('fallen trees: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = fallenTreeLayout(0, 14000, 7);
  const b = fallenTreeLayout(0, 14000, 7);
  assert.deepEqual(a, b, 'same seed, same trees');
  const other = fallenTreeLayout(0, 14000, 8);
  assert.notDeepEqual(a.map((x) => x.sCross), other.map((x) => x.s0 || x.sCross), 'a new seed re-seeds the woods');

  for (const tree of a) {
    assert.ok(tree.sCross >= FALLEN_TREE_BUCKET_M, 'the opening bucket stays timber-free');
    assert.ok(tree.lengthM >= 5.4 && tree.lengthM <= 8.7, 'trunk length is sane');
    assert.ok(tree.side === 1 || tree.side === -1, 'root verge is seeded');
    assert.ok(tree.radiusM >= 0.3 && tree.radiusM <= 0.6, 'trunk girth is sane');
    assert.ok(tree.severity >= 0.5 && tree.severity <= 1.001, 'severity in range');
    assert.ok(Math.abs(tree.angleRad) <= 0.41, 'tilt along the road stays modest');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one tree per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].sCross - a[i - 1].sCross >= 600, 'trees never crowd or overlap');
  }
  const shifted = fallenTreeLayout(137, 14137, 7).filter((x) => x.sCross >= 137);
  for (const tree of shifted) {
    assert.ok(a.some((q) => q.sCross === tree.sCross && q.lengthM === tree.lengthM), `${tree.id} present in both windows`);
  }
});

test('fallen trees: no tree ever crosses a bore, a deck, a village or the rails', () => {
  const trees = fallenTreeLayout(0, 60000, 11);
  assert.ok(trees.length > 0, 'the seed grows trees');
  const check = (ranges, name, at) => {
    for (const tree of trees) {
      for (const r of ranges) {
        const lo = at(r);
        assert.ok(!(lo < tree.sCross + 20 && r.s1 > tree.sCross - 20),
          `tree ${tree.id} keeps clear of ${name} ${r.id ?? ''}`);
      }
    }
  };
  check(tunnelLayout(0, 60000, 11), 'bore', (r) => r.s0);
  check(bridgeLayout(0, 60000, 11), 'bridge', (r) => r.s0);
  check(villageLayout(0, 60000, 11), 'village', (r) => r.s0);
  const rails = crossingLayout(0, 60000, 11);
  for (const tree of trees) {
    for (const r of rails) {
      assert.ok(!(Math.abs(tree.sCross - r.s) < 20), `tree ${tree.id} keeps clear of the rails`);
    }
  }
});

test('fallen trees: endpoints root past the verge and reach across, midpoint at sCross', () => {
  const tree = firstTree();
  const ends = fallenTreeEndpoints(tree, HW);
  assert.ok(ends, 'endpoints resolve on a sane road');
  assert.equal(ends.root.lat, tree.side * (HW + FALLEN_TREE_ROOT_PAST_M), 'root stands just past the root verge line');
  assert.ok(Math.abs((ends.root.s + ends.tip.s) / 2 - tree.sCross) < 1e-9, 'midpoint is sCross');
  assert.ok(Math.abs(ends.tip.lat - ends.root.lat) < tree.lengthM, 'lateral reach is under the trunk length (tilt)');
  assert.ok(ends.tip.lat * tree.side < ends.root.lat * tree.side, 'the tip reaches across toward the far side');
  assert.ok(ends.latMin <= tree.side * HW || tree.side < 0, 'the trunk covers road on the root side');
  assert.equal(fallenTreeEndpoints(tree, NaN), null);
  assert.equal(fallenTreeEndpoints(null, HW), null);
  assert.equal(fallenTreeEndpoints(tree, 0.2), null);
});

test('fallen trees: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(fallenTreeLayout(10, 10, 7), []);
  assert.deepEqual(fallenTreeLayout(NaN, 100, 7), []);
  assert.deepEqual(fallenTreeLayout(0, -50, 7), []);
  assert.equal(computeFallenTree(null), null);
  assert.equal(computeFallenTree({ s: NaN, lat: 0, halfWidth: HW, seed: 7, suitability: 1 }), null);
  assert.equal(computeFallenTree({ s: -5, lat: 0, halfWidth: HW, seed: 7, suitability: 1 }), null);
  assert.equal(computeFallenTree({ s: 3000, lat: NaN, halfWidth: HW, seed: 7, suitability: 1 }), null);
  assert.equal(computeFallenTree(atTree({ suitability: 0 })), null, 'quiet woods strike nothing');
  const calm = computeFallenTree({ ...atTree(), suitability: undefined, ...CALM });
  assert.equal(calm, null, 'a clear summer noon grows no strikes from the same tree');
  assert.equal(nextFallenTree(null), null);
  assert.equal(fallenTreeAvoidance(null), null);
  assert.equal(fallenTreeAvoidance({ s: 3000, halfWidth: NaN, seed: 7, suitability: 1 }), null);
});

test('fallen trees: the trunk strikes at its heart, misses clear of the tip, and shoves away from the bark', () => {
  const tree = firstTree();
  const ends = fallenTreeEndpoints(tree, HW);
  const midLat = (ends.root.lat + ends.tip.lat) / 2;
  const hit = computeFallenTree(atTree({ lat: midLat, speed: 18, vehicleHalfWidth: 0.9 }));
  assert.ok(hit, 'dead on the trunk is a strike');
  assert.ok(hit.strength > 0.8, `the heart of the trunk is solid (${hit.strength.toFixed(2)})`);
  assert.ok(hit.severity > 0.25, 'and it bites at pace');
  assert.ok(hit.gripCut > 0 && hit.dragAdd > 0, 'bark sheds grip and drags while scraping');
  assert.equal(hit.tree.id, tree.id);

  // Clear past the tip on the far side of the road: no strike.
  const farLat = ends.latMin - (tree.radiusM + 2.5);
  const miss = computeFallenTree(atTree({ lat: farLat, speed: 18, vehicleHalfWidth: 0.9 }));
  assert.equal(miss, null, 'clear of the tip is clear, full stop');

  // Slow brush: strength without the bite.
  const slow = computeFallenTree(atTree({ lat: midLat, speed: 1.5, vehicleHalfWidth: 0.9 }));
  assert.ok(slow && slow.severity < hit.severity, 'the same trunk at a crawl barely registers');

  // Push side: a car on the tip side of the bark is shoved tip-ward.
  const tipSideHit = computeFallenTree(atTree({ lat: midLat - tree.side * 0.2, speed: 18, vehicleHalfWidth: 0.9 }));
  assert.ok(tipSideHit, 'still on the trunk');
  assert.equal(tipSideHit.pushSide, midLat - tree.side * 0.2 >= midLat ? 1 : -1, 'shove follows the car’s side of the bark');
});

test('fallen trees: the next tree ahead warns with distance and pace only within the horizon', () => {
  const tree = firstTree();
  const ends = fallenTreeEndpoints(tree, HW);
  const midLat = (ends.root.lat + ends.tip.lat) / 2;
  const soon = nextFallenTree({ s: tree.sCross - 120, lat: midLat, halfWidth: HW, seed: 7, suitability: 1 });
  assert.ok(soon && soon.tree.id === tree.id, 'the tree in the band is named ahead');
  assert.ok(Math.abs(soon.distanceM - 120) < 2, 'distance to the trunk is named');
  assert.ok(soon.recommendedMps >= 5.5 && soon.recommendedMps <= 8.7, 'the pace past it is a gentle one');
  assert.ok(soon.assistActive, '120m out the assists already know');
  assert.ok(FALLEN_TREE_HORIZON_M > 300, 'envelope and horizon constants sane');

  const far = nextFallenTree({ s: Math.max(0, tree.sCross - FALLEN_TREE_HORIZON_M - 400), lat: midLat, halfWidth: HW, seed: 7, suitability: 1 });
  assert.ok(!far || far.tree.id !== tree.id, 'beyond the horizon the tree is not named yet');

  const clearLane = nextFallenTree({ s: tree.sCross - 120, lat: ends.latMin - 3.2, halfWidth: HW, seed: 7, suitability: 1, vehicleHalfWidth: 0.9 });
  assert.ok(!clearLane || clearLane.tree.id !== tree.id, 'a lane already clear of the tip is not warned about this tree');
});

test('fallen trees: avoidance steps past the tip when a line exists and braces only when none does', () => {
  const trees = fallenTreeLayout(0, 40000, 7);
  let stepped = 0;
  let braced = 0;
  for (const tree of trees) {
    const ends = fallenTreeEndpoints(tree, HW);
    const midLat = (ends.root.lat + ends.tip.lat) / 2;
    const vehHalf = 0.9;
    const av = fallenTreeAvoidance({ s: tree.sCross - 60, lat: midLat, halfWidth: HW, speed: 15, seed: 7, vehicleHalfWidth: vehHalf, suitability: 1 });
    const clear = tree.radiusM + vehHalf + 0.55;
    const limit = HW - vehHalf - 0.3;
    const anyLine = [ends.latMin - clear, ends.latMax + clear]
      .some((c) => c >= -limit && c <= limit);
    if (anyLine) {
      assert.ok(av, `tree ${tree.id}: a clear line past the trunk exists`);
      assert.ok(Math.abs(av.laneOffsetM) <= limit + 1e-9, 'the stepped lane stays on the road');
      assert.ok(
        av.laneOffsetM + vehHalf < ends.latMin - tree.radiusM
          || av.laneOffsetM - vehHalf > ends.latMax + tree.radiusM,
        'the stepped lane is clear of the bark');
      stepped++;
    } else {
      assert.equal(av, null, `tree ${tree.id}: whole-road span braces, no swerve`);
      braced++;
    }
    // Nothing to avoid when the car is already clear of the band.
    const clearAv = fallenTreeAvoidance({ s: tree.sCross - 60, lat: ends.latMin - 3.4, halfWidth: HW, speed: 15, seed: 7, vehicleHalfWidth: vehHalf, suitability: 1 });
    assert.ok(!clearAv || clearAv.tree.id !== tree.id, 'an already-clear lane needs no step');
  }
  assert.ok(stepped > 0, 'most trees leave a line past the tip');
});

test('fallen trees: tracker fires once per tree at pace, re-arms on leaving, and resets clean', () => {
  const tracker = createFallenTreeTracker();
  const tree = firstTree();
  const ends = fallenTreeEndpoints(tree, HW);
  const midLat = (ends.root.lat + ends.tip.lat) / 2;
  const hit = computeFallenTree(atTree({ lat: midLat, speed: 18, vehicleHalfWidth: 0.9 }));
  const ev = tracker.update(hit, 18);
  assert.ok(ev && ev.tree.id === tree.id, 'meeting the trunk at pace fires once');
  assert.equal(ev.kind, 'fallentree');
  assert.equal(tracker.hits, 1);
  assert.equal(tracker.update(hit, 18), null, 'still on the same trunk stays quiet');
  assert.equal(tracker.update(null, 18), null, 'leaving re-arms quietly');
  const slowHit = computeFallenTree(atTree({ lat: midLat, speed: 1.2, vehicleHalfWidth: 0.9 }));
  assert.equal(tracker.update(slowHit, 1.2), null, 'a slow brush does not thud');
  tracker.reset();
  assert.equal(tracker.lastHit, null);
  const again = tracker.update(computeFallenTree(atTree({ lat: midLat, speed: 20, vehicleHalfWidth: 0.9 })), 20);
  assert.ok(again, 'after reset the next meeting fires again');
  assert.equal(tracker.update(null, 0), null);
  assert.equal(tracker.update(undefined, undefined), null, 'garbage in, quiet out');
});

test('fallen trees: bulkier trees ask slower paces and recommended pace is monotonic and sane', () => {
  assert.ok(fallenTreeRecommendedMps(0) > fallenTreeRecommendedMps(0.5), 'bulkier timber, slower pace');
  assert.ok(fallenTreeRecommendedMps(0.5) > fallenTreeRecommendedMps(1), 'monotonic across the band');
  assert.equal(fallenTreeRecommendedMps(NaN), fallenTreeRecommendedMps(0.5), 'garbage reads as a middling tree');
  const trees = fallenTreeLayout(0, 40000, 7);
  for (const t of trees) {
    const p = fallenTreeRecommendedMps(t.severity);
    assert.ok(p >= 5.5 && p <= 8.7, 'pace stays in a drivable band');
  }
  const thin = trees.reduce((lo, c) => (c.severity < lo.severity ? c : lo), trees[0]);
  const thick = trees.reduce((hi, c) => (c.severity > hi.severity ? c : hi), trees[0]);
  const thinEnds = fallenTreeEndpoints(thin, HW);
  const thinHit = computeFallenTree({ s: thin.sCross, lat: (thinEnds.root.lat + thinEnds.tip.lat) / 2, halfWidth: HW, speed: 18, seed: 7, vehicleHalfWidth: 0.9, suitability: 1 });
  const thickEnds = fallenTreeEndpoints(thick, HW);
  const thickHit = computeFallenTree({ s: thick.sCross, lat: (thickEnds.root.lat + thickEnds.tip.lat) / 2, halfWidth: HW, speed: 18, seed: 7, vehicleHalfWidth: 0.9, suitability: 1 });
  if (thinHit && thickHit) {
    assert.ok(thickHit.severity >= thinHit.severity, 'the bulkier trunk bites at least as hard');
  }
  assert.equal(fallenTreeLabel('hills'), 'FALLEN TREE');
  assert.equal(fallenTreeLabel('offworld'), 'FALLEN TRUNK');
});
