// tests/viewpoints.test.js — scenic viewpoints (src/world/viewpoints.js):
// seeded layout, approach/alongside/pulled-in picture, and the
// stop-to-arrive tracker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  viewpointLayout, viewpointAt, computeViewpoint, createViewpointTracker,
  isPulledIn, viewpointLatBand,
  VIEWPOINT_BUCKET_M, VIEWPOINT_APPROACH_M, VIEWPOINT_STOP_MPS,
  VIEWPOINT_PAD_WIDTH_M,
} from '../src/world/viewpoints.js';

const HW = 3.6;

function firstViewpoint(seed = 7) {
  const vps = viewpointLayout(0, 12000, seed);
  assert.ok(vps.length > 0, 'seeded field must grow some viewpoints');
  return vps[0];
}

test('viewpoints: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = viewpointLayout(0, 9000, 7);
  const b = viewpointLayout(0, 9000, 7);
  assert.deepEqual(a, b, 'same seed, same pull-outs');
  const other = viewpointLayout(0, 9000, 8);
  assert.notDeepEqual(a.map((x) => x.s0), other.map((x) => x.s0), 'a new seed re-seeds the pads');

  for (const vp of a) {
    assert.ok(vp.s1 > vp.s0 && vp.lengthM >= 30 && vp.lengthM <= 56, 'pad length is sane');
    assert.ok(vp.s0 >= VIEWPOINT_BUCKET_M, 'the opening bucket stays plain road');
    assert.ok(vp.side === 1 || vp.side === -1, 'pad side is seeded');
    assert.ok(typeof vp.name === 'string' && vp.name.length > 3, 'every viewpoint is named');
    assert.ok(/Overlook|Lookout|Vista|Viewpoint|Rest Point/.test(vp.name), 'name carries its kind');
    assert.equal(vp.padWidthM, VIEWPOINT_PAD_WIDTH_M);
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one viewpoint per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s0 - a[i - 1].s1 >= 500, 'viewpoints never crowd or overlap');
  }
  // A shifted window returns the same viewpoints (no swimming on rebuild).
  const shifted = viewpointLayout(137, 9137, 7).filter((x) => x.s0 >= 137);
  for (const vp of shifted) {
    assert.ok(a.some((q) => q.s0 === vp.s0 && q.name === vp.name), `${vp.id} present in both windows`);
  }
  // Offworld names lean on the alien palette.
  const alien = viewpointLayout(0, 9000, 7, 'offworld');
  assert.ok(alien.length > 0, 'offworld grows viewpoints too');
  assert.equal(viewpointAt(alien[0].sMid, 7, 'offworld').name, alien[0].name);
});

test('viewpoints: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(viewpointLayout(10, 10, 7), []);
  assert.deepEqual(viewpointLayout(NaN, 100, 7), []);
  assert.deepEqual(viewpointLayout(0, -50, 7), []);
  assert.equal(viewpointAt(NaN, 7), null);
  const empty = computeViewpoint(null);
  assert.equal(empty.viewpoint, null);
  assert.equal(empty.phase, null);
  assert.equal(computeViewpoint({ s: NaN, seed: 7 }).viewpoint, null);
  assert.equal(computeViewpoint({ s: -5, seed: 7 }).viewpoint, null);
  assert.equal(computeViewpoint({}).viewpoint, null);
  assert.equal(isPulledIn(null, 5, HW), false);
  assert.equal(isPulledIn(firstViewpoint(), NaN, HW), false);
  assert.equal(viewpointLatBand(null, HW), null);
});

test('viewpoints: approach warns with distance, alongside is on-road, pulled-in is on the pad', () => {
  const vp = firstViewpoint();

  const before = computeViewpoint({ s: Math.max(0, vp.s0 - 200), lat: 0, halfWidthM: HW, seed: 7, speedMps: 20 });
  assert.ok(before.approaching && before.phase === 'approach' && !before.inside, 'ahead of the pad is an approach');
  assert.ok(before.distanceM > 150 && before.distanceM <= 210, 'distance to the pad is named');
  assert.equal(before.viewpoint.id, vp.id);
  assert.equal(before.pulledIn, false);

  const onRoad = computeViewpoint({ s: vp.sMid, lat: 0, halfWidthM: HW, seed: 7, speedMps: 20 });
  assert.ok(onRoad.inside && onRoad.phase === 'alongside', 'mid-pad on the tarmac is alongside');
  assert.equal(onRoad.pulledIn, false, 'the centreline never counts as pulled in');

  const padLat = vp.side * (HW + 2.5);
  const pulled = computeViewpoint({ s: vp.sMid, lat: padLat, halfWidthM: HW, seed: 7, speedMps: 20 });
  assert.ok(pulled.pulledIn && pulled.phase === 'pulled-in', 'out on the gravel is pulled in');

  // The other verge never counts, wherever you stop on it.
  const wrongSide = computeViewpoint({ s: vp.sMid, lat: -padLat, halfWidthM: HW, seed: 7, speedMps: 0 });
  assert.equal(wrongSide.pulledIn, false, 'the far verge is not the viewpoint');

  // Just past the pad (outside the horizon of this one) you are out of it.
  const past = computeViewpoint({ s: vp.s1 + 60, lat: padLat, halfWidthM: HW, seed: 7, speedMps: 20 });
  assert.ok(!past.inside || past.viewpoint.id !== vp.id, 'past the pad you have left it');

  // Stopped is reported honestly at any legal pace.
  const stopped = computeViewpoint({ s: vp.sMid, lat: padLat, halfWidthM: HW, seed: 7, speedMps: 0 });
  assert.ok(stopped.stopped, 'standing still reads stopped');
  const rolling = computeViewpoint({ s: vp.sMid, lat: padLat, halfWidthM: HW, seed: 7, speedMps: VIEWPOINT_STOP_MPS + 3 });
  assert.equal(rolling.stopped, false, 'rolling through does not');
});

test('viewpoints: the pad band hugs the edge line on the seeded side', () => {
  const vp = firstViewpoint();
  const band = viewpointLatBand(vp, HW);
  const lo = Math.min(band.inner, band.outer);
  const hi = Math.max(band.inner, band.outer);
  assert.ok(hi - lo >= VIEWPOINT_PAD_WIDTH_M - 0.01, 'the band is pad-wide');
  assert.ok(Math.abs(hi - lo) >= VIEWPOINT_PAD_WIDTH_M - 0.01
    && Math.min(Math.abs(band.inner), Math.abs(band.outer)) <= HW + 0.01
    && Math.max(Math.abs(band.inner), Math.abs(band.outer)) >= HW + VIEWPOINT_PAD_WIDTH_M - 0.7,
    'the band starts at the edge line and runs outward');
  if (vp.side > 0) assert.ok(band.inner > 0, 'right-side pad lives at positive lat');
  else assert.ok(band.outer < 0, 'left-side pad lives at negative lat');
  assert.ok(isPulledIn(vp, vp.side * (HW + 2), HW), 'mid-pad counts');
  assert.ok(!isPulledIn(vp, 0, HW), 'centreline does not');
  assert.ok(!isPulledIn(vp, -vp.side * (HW + 2), HW), 'wrong verge does not');
  // A wider road moves the band out with the edge line.
  const wide = viewpointLatBand(vp, 5);
  assert.ok(Math.abs(wide.inner) > Math.abs(band.inner) + 1, 'band follows the road width');
});

test('viewpoints: tracker fires once when you pull in and stop, and only then', () => {
  const vp = firstViewpoint();
  const tr = createViewpointTracker(7);
  const padLat = vp.side * (HW + 2.5);

  // Rolling through the pad at speed: no arrival.
  let r = tr.update({ s: vp.sMid, lat: padLat, halfWidthM: HW, speedMps: 15, dt: 0.05 });
  assert.ok(r.pulledIn && !r.event, 'a drive-through is not a visit');

  // Stopping on the tarmac beside it: still no arrival.
  r = tr.update({ s: vp.sMid, lat: 0, halfWidthM: HW, speedMps: 0, dt: 0.05 });
  assert.equal(r.event, null, 'parked on the road does not count');

  // Stopping on the pad: arrival after the dwell, exactly once.
  r = tr.update({ s: vp.sMid, lat: padLat, halfWidthM: HW, speedMps: 0, dt: 0.3 });
  assert.equal(r.event, null, 'just touching down has not arrived yet');
  assert.ok(r.parked && r.dwellS > 0, 'the dwell clock is running');
  r = tr.update({ s: vp.sMid, lat: padLat, halfWidthM: HW, speedMps: 0, dt: 0.6 });
  assert.ok(r.event && r.event.kind === 'arrived', 'sitting still on the pad arrives');
  assert.equal(r.event.viewpoint.id, vp.id);
  assert.equal(tr.visited, 1);
  r = tr.update({ s: vp.sMid, lat: padLat, halfWidthM: HW, speedMps: 0, dt: 0.6 });
  assert.equal(r.event, null, 'arriving twice at the same pad does not re-fire');
  assert.equal(tr.visited, 1);

  // Setting off and coming back to the same pad stays visited.
  tr.update({ s: vp.sMid, lat: 0, halfWidthM: HW, speedMps: 12, dt: 0.05 });
  r = tr.update({ s: vp.sMid, lat: padLat, halfWidthM: HW, speedMps: 0, dt: 1 });
  assert.equal(r.event, null, 'a return stop does not re-fire');
  assert.ok(tr.hasVisited(vp.id));

  // A different viewpoint is a new arrival.
  const later = viewpointLayout(vp.s1 + 1, vp.s1 + VIEWPOINT_BUCKET_M * 4, 7)
    .find((v) => v.id !== vp.id);
  if (later) {
    const lat2 = later.side * (HW + 2.5);
    tr.update({ s: later.sMid, lat: lat2, halfWidthM: HW, speedMps: 0, dt: 0.5 });
    r = tr.update({ s: later.sMid, lat: lat2, halfWidthM: HW, speedMps: 0, dt: 0.5 });
    assert.ok(r.event && r.event.viewpoint.id === later.id, 'the next pad arrives on its own stop');
    assert.equal(tr.visited, 2);
  }
});

test('viewpoints: tracker reports approach, ignores garbage, and teleports re-arm the dwell', () => {
  const vp = firstViewpoint();
  const tr = createViewpointTracker(7);

  const r = tr.update({ s: Math.max(0, vp.s0 - 300), lat: 0, halfWidthM: HW, speedMps: 20, dt: 0.05 });
  assert.ok(r.approaching && r.approaching.viewpoint.id === vp.id, 'approach names the next pad');
  assert.ok(r.approaching.distanceM > 250 && r.approaching.distanceM <= 310);
  assert.equal(r.current, null);

  // Garbage in → quiet out, and the visited tally survives.
  assert.equal(tr.update(null).event, null);
  assert.equal(tr.update({ s: NaN, dt: 1 }).event, null);
  assert.equal(tr.update({ s: -10 }).visited, 0);

  // Parked on a pad, then a teleport-sized jump in s: the dwell clock
  // restarts rather than crediting the jump.
  const padLat = vp.side * (HW + 2.5);
  tr.update({ s: vp.sMid, lat: padLat, halfWidthM: HW, speedMps: 0, dt: 0.05 });
  const jumped = tr.update({ s: vp.sMid + 400, lat: padLat, halfWidthM: HW, speedMps: 0, dt: 0.05 });
  assert.equal(jumped.event, null, 'a teleport never fires an arrival');
  assert.ok(jumped.dwellS <= 0.05, 'the dwell re-armed on the jump');

  // Reset (new drive) forgets visits and re-seeds.
  tr.update({ s: vp.sMid, lat: padLat, halfWidthM: HW, speedMps: 0, dt: 1 });
  assert.equal(tr.visited, 1);
  tr.reset(8);
  assert.equal(tr.visited, 0);
  assert.equal(tr.hasVisited(vp.id), false);
});

test('viewpoints: constants stay sane and horizons are drivable', () => {
  assert.ok(VIEWPOINT_BUCKET_M >= 1500, 'pull-outs arrive every couple of kilometres, not every corner');
  assert.ok(VIEWPOINT_APPROACH_M >= 400 && VIEWPOINT_APPROACH_M < VIEWPOINT_BUCKET_M,
    'the warning horizon fits inside a bucket');
  assert.ok(VIEWPOINT_STOP_MPS > 0 && VIEWPOINT_STOP_MPS < 3, 'stopped means stopped');
});
