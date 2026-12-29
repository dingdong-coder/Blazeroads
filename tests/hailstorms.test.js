// tests/hailstorms.test.js — localized hailstorms (src/world/hailstorms.js):
// seeded cells, scene suitability, edge envelope, grip/drag on the
// stones, recommended pace and the assist window; cells never in a bore.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hailSuitability, hailLayout, hailCellAt, computeHail, hailRecommendedMps, hailLabel,
  HAIL_BUCKET_M, HAIL_APPROACH_M, HAIL_EDGE_M, HAIL_MIN_SUITABILITY,
  HAIL_GRIP_CUT, HAIL_STONE_MIN_MM, HAIL_STONE_MAX_MM,
} from '../src/world/hailstorms.js';
import { tunnelLayout } from '../src/world/tunnels.js';

const STORMY = { season: 'spring', timeOfDay: 'midday', weather: 'cloudy' };
const CALM = { season: 'summer', timeOfDay: 'midday', weather: 'clear' };

function firstCell(seed = 7) {
  const cells = hailLayout(0, 12000, seed);
  assert.ok(cells.length > 0, 'seeded field must grow some cells');
  return cells[0];
}
const atCell = (overrides = {}) => {
  const c = firstCell();
  return { s: c.sMid, seed: 7, ...STORMY, ...overrides };
};

test('hailstorms: suitability follows convection — cloudy shoulder-season afternoons storm, clear days do not', () => {
  assert.equal(hailSuitability(STORMY), 1, 'cloudy spring midday is full storm weather');
  assert.ok(hailSuitability(CALM) < HAIL_MIN_SUITABILITY,
    `clear summer noon grows no cells (${hailSuitability(CALM).toFixed(3)})`);
  assert.ok(hailSuitability({ ...STORMY, timeOfDay: 'midday' })
    > hailSuitability({ ...STORMY, timeOfDay: 'night' }),
    'afternoon heat beats night convection');
  assert.ok(hailSuitability({ ...STORMY, weather: 'clear' }) < hailSuitability(STORMY),
    'a cell needs cloud to fall from');
  assert.ok(hailSuitability({ ...STORMY, season: 'winter' }) < hailSuitability(STORMY),
    'winter trades hail for snow');
  assert.ok(hailSuitability({ ...STORMY, precipitation: 'snow' })
    < hailSuitability(STORMY), 'falling snow buries the cells');
  assert.ok(hailSuitability({ ...STORMY, precipitation: 'rain' }) >= hailSuitability(STORMY),
    'rain comes with the storm that drops the stones');
  const off = hailSuitability({ location: 'offworld', timeOfDay: 'midday', weather: 'cloudy', season: 'spring' });
  assert.ok(off > 0.2 && off < 1, `offworld crystal hail is steady and modest (${off.toFixed(2)})`);
  assert.equal(hailSuitability(null), 0);
  assert.equal(hailSuitability({}), 0);
  assert.equal(hailSuitability({ timeOfDay: 'brunch' }), 0, 'unknown scene, no storm');
});

test('hailstorms: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = hailLayout(0, 8000, 7);
  const b = hailLayout(0, 8000, 7);
  assert.deepEqual(a, b, 'same seed, same cells');
  const other = hailLayout(0, 8000, 8);
  assert.notDeepEqual(a.map((x) => x.s0), other.map((x) => x.s0), 'a new seed re-seeds the storm');

  for (const cell of a) {
    assert.ok(cell.s1 > cell.s0 && cell.lengthM >= 150 && cell.lengthM <= 460, 'cell length is sane');
    assert.ok(cell.s0 >= HAIL_BUCKET_M, 'the opening bucket stays cell-free');
    assert.ok(cell.peak >= 0.4 && cell.peak <= 1.001, 'peak in range');
    assert.ok(cell.stoneMm >= HAIL_STONE_MIN_MM && cell.stoneMm <= HAIL_STONE_MAX_MM,
      'stone size in range');
    assert.ok(cell.side === 1 || cell.side === -1, 'sign verge is seeded');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one cell per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 - a[i - 1].s1 >= 500, 'cells never crowd or overlap');
  }
  // A shifted window returns the same cells (no swimming on rebuild).
  const shifted = hailLayout(137, 8137, 7).filter((x) => x.s0 >= 137);
  for (const cell of shifted) {
    assert.ok(a.some((q) => q.s0 === cell.s0 && q.peak === cell.peak), `${cell.id} present in both windows`);
  }
});

test('hailstorms: no cell ever crosses a tunnel bore', () => {
  const cells = hailLayout(0, 60000, 11);
  const bores = tunnelLayout(0, 60000, 11);
  assert.ok(bores.length > 0, 'the seed has bores to clash with');
  for (const cell of cells) {
    for (const bore of bores) {
      assert.ok(!(bore.s0 < cell.s1 + 15 && bore.s1 > cell.s0 - 15),
        `cell ${cell.id} keeps clear of bore ${bore.id ?? ''}`);
    }
  }
});

test('hailstorms: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(hailLayout(10, 10, 7), []);
  assert.deepEqual(hailLayout(NaN, 100, 7), []);
  assert.deepEqual(hailLayout(0, -50, 7), []);
  assert.equal(hailCellAt(NaN, 7), null);
  const empty = computeHail(null);
  assert.equal(empty.cell, null);
  assert.equal(empty.strength, 0);
  assert.equal(empty.gripCut, 0);
  assert.equal(computeHail({ s: NaN, seed: 7, ...STORMY }).cell, null);
  assert.equal(computeHail({ s: -5, seed: 7, ...STORMY }).cell, null);
  assert.equal(computeHail(atCell({ timeOfDay: undefined })).cell, null);
});

test('hailstorms: the heart of a cell is a storm, its edges thin, and clear air ahead only warns', () => {
  const cell = firstCell();
  const heart = computeHail(atCell({ s: cell.sMid }));
  assert.ok(heart.inside && heart.phase === 'inside', 'mid-cell is inside');
  assert.ok(heart.strength > 0.4, `the heart is properly stormy (${heart.strength.toFixed(2)})`);
  assert.ok(heart.gripCut > 0.08 && heart.gripCut <= HAIL_GRIP_CUT,
    `the stones shed real grip (${heart.gripCut.toFixed(2)})`);
  assert.ok(heart.dragAdd > 0 && heart.dragAdd <= 0.12, 'and scrub a little speed');
  assert.ok(heart.stoneMm >= 3 && heart.stoneMm <= HAIL_STONE_MAX_MM, 'stone size is named');
  assert.ok(heart.recommendedMps >= 8 && heart.recommendedMps <= 15,
    'the pace through the storm is a gentle one');
  assert.ok(heart.exitDistanceM > 50 && heart.exitDistanceM <= cell.lengthM / 2 + 1,
    'the metres of storm still to cross are named');

  const edge = computeHail(atCell({ s: cell.s0 + 3 }));
  assert.ok(edge.inside, 'still inside at the edge lip');
  assert.ok(edge.strength < heart.strength * 0.4, 'the edge is only a drift of stones');
  assert.ok(edge.gripCut < heart.gripCut, 'grip ramps back in with the envelope');

  const before = computeHail(atCell({ s: Math.max(0, cell.s0 - 200) }));
  assert.ok(before.approaching && !before.inside, 'ahead of the cell is an approach');
  assert.ok(before.distanceM > 150 && before.distanceM <= 210, 'distance to the storm is named');
  assert.equal(before.strength, 0, 'clear air outside the cell');
  assert.equal(before.gripCut, 0, 'no stones under the tyres out there');
  assert.ok(before.recommendedMps != null && before.recommendedMps <= heart.recommendedMps + 1,
    'the warning pace matches the cell ahead');

  const calmScene = computeHail(atCell({ ...CALM }));
  assert.equal(calmScene.cell, null, 'a clear summer noon grows no cells at all');
  assert.equal(calmScene.strength, 0);

  const sheltered = computeHail(atCell({ inTunnel: true }));
  assert.equal(sheltered.cell, null, 'a bore shelters the road from the sky');
  assert.equal(sheltered.strength, 0);
});

test('hailstorms: harder cells fall bigger stones and ask for slower paces', () => {
  const cells = hailLayout(0, 30000, 7);
  const thin = cells.reduce((lo, c) => (c.peak < lo.peak ? c : lo), cells[0]);
  const thick = cells.reduce((hi, c) => (c.peak > hi.peak ? c : hi), cells[0]);
  const thinAt = computeHail({ s: thin.sMid, seed: 7, ...STORMY });
  const thickAt = computeHail({ s: thick.sMid, seed: 7, ...STORMY });
  assert.ok(thickAt.strength > thinAt.strength, 'a harder cell storms harder');
  assert.ok(thickAt.stoneMm >= thinAt.stoneMm, 'and drops bigger stones');
  assert.ok(thickAt.recommendedMps <= thinAt.recommendedMps, 'and it asks for a slower pace');
  assert.ok(thickAt.gripCut >= thinAt.gripCut, 'and sheds at least as much grip');

  // A calmer scene thins the same cell: smaller stones, gentler bite.
  const cell = firstCell();
  const full = computeHail(atCell({ s: cell.sMid }));
  const half = computeHail(atCell({
    s: cell.sMid, season: 'summer', timeOfDay: 'sunset', weather: 'cloudy',
  }));
  assert.ok(half.strength < full.strength, 'less convective air thins the same cell');
  assert.ok(half.gripCut < full.gripCut, 'densely, too');
  assert.ok(half.recommendedMps >= full.recommendedMps, 'and asks for a brisker pace');
});

test('hailstorms: assists are asked to ease off only near or in the storm', () => {
  const cell = firstCell();
  const now = computeHail(atCell({ s: cell.s0 - 120 }));
  assert.ok(now.assistActive && now.approaching, '120m out the assists already know');
  const soon = computeHail(atCell({ s: cell.s0 - 380 }));
  assert.ok(!soon.assistActive, '380m out is still the driver’s own pace');
  const inside = computeHail(atCell({ s: cell.sMid }));
  assert.ok(inside.assistActive, 'inside, the pace is the storm’s');
  assert.ok(inside.recommendedMps < 15, 'and it is a real easing-off, not a token');
});

test('hailstorms: recommended pace is monotonic in strength and sane at the extremes', () => {
  assert.ok(hailRecommendedMps(0) > hailRecommendedMps(0.5), 'stronger storm, slower pace');
  assert.ok(hailRecommendedMps(0.5) > hailRecommendedMps(1), 'monotonic across the band');
  assert.equal(hailRecommendedMps(NaN), hailRecommendedMps(0), 'garbage reads as calm');
  const cell = firstCell();
  const readings = [cell.s0 + 2, cell.sMid, cell.s1 - 2]
    .map((s) => computeHail(atCell({ s })));
  for (const r of readings) {
    assert.ok(r.recommendedMps >= 8 && r.recommendedMps <= 15, 'pace stays in a drivable band');
    assert.ok(r.gripCut >= 0 && r.gripCut <= HAIL_GRIP_CUT, 'grip cut stays in its band');
  }
  assert.ok(readings[0].strength < readings[1].strength, 'entry lip thinner than the heart');
  assert.ok(readings[2].strength < readings[1].strength, 'exit lip thinner than the heart');
  assert.ok(HAIL_EDGE_M > 0 && HAIL_APPROACH_M > 300, 'envelope and horizon constants sane');
  assert.equal(hailLabel('hills'), 'HAIL');
  assert.equal(hailLabel('offworld'), 'CRYSTAL HAIL');
});
