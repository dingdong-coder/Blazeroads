// tests/breakdowns.test.js — broken-down cars on the verge
// (src/world/breakdowns.js): seeded stranded cars, the passing pace,
// the stop-beside-and-help tracker (once per car, right lane only,
// teleports never credited), and kept ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  breakdownLayout, createBreakdownTracker, breakdownLabel,
  breakdownCauseLabel, BREAKDOWN_BUCKET_M, BREAKDOWN_HORIZON_M,
  BREAKDOWN_ASSIST_M, BREAKDOWN_COLOUR_COUNT, BREAKDOWN_DWELL_S,
} from '../src/world/breakdowns.js';
import { tunnelLayout } from '../src/world/tunnels.js';
import { bridgeLayout } from '../src/world/bridges.js';
import { villageLayout } from '../src/world/villages.js';
import { crossingLayout } from '../src/world/railCrossings.js';
import { viewpointLayout } from '../src/world/viewpoints.js';

const PACES = [8.3, 11.1];

function firstCar(seed = 7) {
  const cars = breakdownLayout(0, 20000, seed);
  assert.ok(cars.length > 0, 'seeded field must strand some cars');
  return cars[0];
}
const beside = (overrides = {}) => {
  const c = firstCar();
  return { seed: 7, s: c.sAt, lat: 2, halfWidthM: 3.6, speedMps: 0, dt: 0.3, ...overrides };
};

test('breakdowns: layout is seeded, bucket-stable, right-verge and never in the opening stretch', () => {
  const a = breakdownLayout(0, 30000, 7);
  const b = breakdownLayout(0, 30000, 7);
  assert.deepEqual(a, b, 'same seed, same wrecks');
  const other = breakdownLayout(0, 30000, 8);
  assert.notDeepEqual(a.map((x) => x.sAt), other.map((x) => x.sAt), 'a new seed re-strands the road');

  for (const car of a) {
    assert.ok(car.sAt >= BREAKDOWN_BUCKET_M, 'the opening bucket runs under its own steam');
    assert.equal(car.side, 1, 'always the verge of the lane you drive in');
    assert.ok(PACES.includes(car.recommendedMps), `passing pace ${car.recommendedMps} is a signed 30/40`);
    assert.ok(car.causeIdx >= 0 && car.causeIdx < 4, 'a named cause');
    assert.ok(car.colourIdx >= 0 && car.colourIdx < BREAKDOWN_COLOUR_COUNT, 'a paint from the palette');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one stranded car per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].sAt - a[i - 1].sAt >= 600, 'stranded cars never crowd or double up');
  }
  const shifted = breakdownLayout(137, 30137, 7).filter((x) => x.sAt >= 137);
  for (const car of shifted) {
    assert.ok(a.some((q) => q.sAt === car.sAt && q.recommendedMps === car.recommendedMps), `${car.id} present in both windows`);
  }
});

test('breakdowns: no stranded car ever sits in a bore, on a deck, through a village, across the rails or on a viewpoint pad', () => {
  const cars = breakdownLayout(0, 60000, 11);
  assert.ok(cars.length > 0, 'the seed strands cars');
  const check = (ranges, name) => {
    for (const car of cars) {
      for (const r of ranges) {
        assert.ok(!(r.s0 < car.sAt + 25 && r.s1 > car.sAt - 25),
          `car ${car.id} keeps clear of ${name} ${r.id ?? ''}`);
      }
    }
  };
  check(tunnelLayout(0, 60000, 11), 'bore');
  check(bridgeLayout(0, 60000, 11), 'bridge');
  check(villageLayout(0, 60000, 11), 'village');
  check(viewpointLayout(0, 60000, 11), 'viewpoint pad');
  for (const car of cars) {
    for (const r of crossingLayout(0, 60000, 11)) {
      assert.ok(Math.abs(car.sAt - r.s) >= 25, `car ${car.id} keeps clear of the rails`);
    }
  }
});

test('breakdowns: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(breakdownLayout(10, 10, 7), []);
  assert.deepEqual(breakdownLayout(NaN, 100, 7), []);
  assert.deepEqual(breakdownLayout(0, -50, 7), []);
  const tracker = createBreakdownTracker();
  assert.equal(tracker.update(null).breakdown, null);
  assert.equal(tracker.update({ s: NaN, seed: 7 }).breakdown, null);
  assert.equal(tracker.update({ s: -5, seed: 7 }).breakdown, null);
  assert.equal(tracker.update(undefined, undefined).breakdown, null, 'garbage in, quiet out');
});

test('breakdowns: the tracker eases the assists to the passing pace approaching, then settles to the stop', () => {
  const tracker = createBreakdownTracker();
  const car = firstCar();

  const far = tracker.update({ seed: 7, s: car.sAt - BREAKDOWN_ASSIST_M - 80, lat: 2, halfWidthM: 3.6, speedMps: 15, dt: 0.1 });
  assert.ok(far.breakdown && far.breakdown.id === car.id, 'the stranded car ahead is known');
  assert.equal(far.assistActive, false, 'ownership pace beyond the assist envelope');
  assert.equal(far.recommendedMps, null);

  const near = tracker.update({ seed: 7, s: car.sAt - 60, lat: 2, halfWidthM: 3.6, speedMps: 12, dt: 0.1 });
  assert.equal(near.assistActive, true, 'inside the envelope the assists take over the pace');
  assert.equal(near.recommendedMps, car.recommendedMps, 'the car\'s signed passing pace');
  assert.equal(near.mustWait, true, 'and they settle toward the stop');
  assert.ok(near.stopSpeedMps !== null && near.stopSpeedMps < car.recommendedMps, 'easing down toward the verge');

  const abeam = tracker.update(beside({ speedMps: 0 }));
  assert.equal(abeam.phase, 'beside', 'stopped abeam reads beside');
  assert.ok(Math.abs(abeam.distanceM) < 1e-9, 'distance reads zero abeam');
});

test('breakdowns: stopping beside the car in your own lane helps it exactly once, after the dwell', () => {
  const tracker = createBreakdownTracker();
  const car = firstCar();
  // Roll up and settle: the first stopped step starts the clock.
  let state = tracker.update(beside());
  assert.equal(state.event, null, 'just arrived: not yet helped');
  state = tracker.update(beside());
  assert.equal(state.event, null, 'still dwelling');
  // Enough stopped steps to cover the dwell.
  let event = null;
  for (let i = 0; i < 10 && !event; i++) event = tracker.update(beside()).event;
  assert.ok(event && event.kind === 'helped', 'sitting beside them long enough helps');
  assert.equal(event.breakdown.id, car.id);
  assert.equal(tracker.helpedCount, 1);
  assert.deepEqual(tracker.helpedIds(), [car.id], 'the view can lower this bonnet');

  // Staying stopped does not farm a second helping.
  for (let i = 0; i < 6; i++) {
    assert.equal(tracker.update(beside()).event, null, 'one car, one rescue');
  }
  assert.equal(tracker.helpedCount, 1);
  assert.ok(BREAKDOWN_DWELL_S > 0, 'dwell constant sane');
});

test('breakdowns: rolling past, stopping in the wrong lane, or merely crawling by never helps — and a missed car stays missed', () => {
  const car = firstCar();

  // Drive straight past at a gentle crawl.
  const tracker = createBreakdownTracker();
  for (const off of [60, 30, 5, -20, -60]) {
    const st = tracker.update({ seed: 7, s: car.sAt - off, lat: 2, halfWidthM: 3.6, speedMps: 8, dt: 0.2 });
    assert.equal(st.event, null, 'moving never helps');
  }
  assert.equal(tracker.helpedCount, 0);
  const after = tracker.update({ seed: 7, s: car.sAt + 10, lat: 2, halfWidthM: 3.6, speedMps: 0, dt: 1 });
  assert.ok(!after.breakdown || after.breakdown.id !== car.id, 'a car driven past is missed for good');
  assert.equal(tracker.helpedCount, 0, 'backing back to it does not count either');

  // Stopped, but in the oncoming lane: wrong side of the road.
  const wrongSide = createBreakdownTracker();
  let event = null;
  for (let i = 0; i < 10 && !event; i++) {
    event = wrongSide.update(beside({ lat: -2 })).event;
  }
  assert.equal(event, null, 'the far lane stops for nobody here');
  assert.equal(wrongSide.helpedCount, 0);
});

test('breakdowns: a teleport landing beside a stranded car is not a rescue, and reset re-arms everything', () => {
  const tracker = createBreakdownTracker();
  const car = firstCar();
  // First sighting anywhere near: landing beside them (reset semantics).
  tracker.reset();
  let event = null;
  for (let i = 0; i < 8; i++) event = tracker.update(beside()).event;
  assert.equal(event, null, 'landing on the spot is not arriving at it');
  assert.equal(tracker.helpedCount, 0);

  // Drive off, come back properly, and the stop counts.
  tracker.update(beside({ s: car.sAt - 40, speedMps: 8 }));
  for (let i = 0; i < 10 && !event; i++) event = tracker.update(beside()).event;
  assert.ok(event && event.kind === 'helped', 'an honest arrival helps');

  tracker.reset();
  assert.equal(tracker.helpedCount, 0, 'reset clears the tally');
  assert.deepEqual(tracker.helpedIds(), [], '…and the helped bonnets');
  const fresh = tracker.update({ seed: 7, s: Math.max(0, car.sAt - 300), lat: 2, halfWidthM: 3.6, speedMps: 10, dt: 0.1 });
  assert.ok(fresh.breakdown && fresh.breakdown.id === car.id, 'after reset the car waits again');
});

test('breakdowns: labels and causes read right in both biomes, horizon constant sane', () => {
  assert.ok(BREAKDOWN_HORIZON_M > 300, 'the warning horizon gives room to slow');
  assert.equal(breakdownLabel('hills'), 'BROKEN-DOWN CAR');
  assert.equal(breakdownLabel('offworld'), 'STRANDED HAULER');
  const hillCauses = new Set();
  const offCauses = new Set();
  for (const car of breakdownLayout(0, 60000, 7)) {
    hillCauses.add(breakdownCauseLabel(car, 'hills'));
    offCauses.add(breakdownCauseLabel(car, 'offworld'));
  }
  assert.ok(hillCauses.size >= 3, `the hills strand cars for more than one reason (${[...hillCauses]})`);
  assert.ok(offCauses.size >= 3, 'offworld strandings vary too');
  assert.equal(breakdownCauseLabel(null, 'hills'), 'FLAT TYRE', 'garbage in, first cause out');
  assert.equal(breakdownCauseLabel({ causeIdx: 99 }, 'offworld'), breakdownCauseLabel({ causeIdx: 99 % 4 }, 'offworld'),
    'wild indices wrap, never throw');
});
