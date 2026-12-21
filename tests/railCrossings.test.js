// tests/railCrossings.test.js — railway level crossings
// (src/world/railCrossings.js): seeded layout, the train timetable
// (warning → barriers down → passing → barriers up), the stop-line
// pace for assists, and the solid lowered barrier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  crossingLayout, crossingAt, computeRailCrossing, trainStateAt,
  resolveCrossingBarrier,
  CROSSING_BUCKET_M, CROSSING_APPROACH_M, CROSSING_WARN_LEAD_S,
  CROSSING_BAND_HALF_M, CROSSING_LOWER_S, CROSSING_TRAIN_VISIBLE_M,
} from '../src/world/railCrossings.js';

function firstCrossing(seed = 7) {
  const cs = crossingLayout(0, 16000, seed);
  assert.ok(cs.length > 0, 'seeded field must grow some crossings');
  return cs[0];
}
const atTrain = (c) => c.phaseS; // drive-clock moment the head is at the road

test('rail crossings: layout is seeded, bucket-stable, spaced and never in the opening stretch', () => {
  const a = crossingLayout(0, 12000, 7);
  const b = crossingLayout(0, 12000, 7);
  assert.deepEqual(a, b, 'same seed, same crossings');
  const other = crossingLayout(0, 12000, 8);
  assert.notDeepEqual(a.map((x) => x.s), other.map((x) => x.s), 'a new seed re-seeds the tracks');

  for (const c of a) {
    assert.ok(c.s >= CROSSING_BUCKET_M, 'the opening bucket stays plain road');
    assert.ok(c.s0 < c.s && c.s < c.s1, 'the band brackets the centreline');
    assert.ok(Math.abs((c.s1 - c.s0) / 2 - CROSSING_BAND_HALF_M) < 1e-9, 'band is the track width');
    assert.ok(c.trackDir === 1 || c.trackDir === -1, 'train direction is seeded');
    assert.ok(c.trainSpeedMps >= 18 && c.trainSpeedMps <= 30, 'freight pace is sane');
    assert.ok(c.trainCars >= 3 && c.trainCars <= 5, 'a short freight, not an endless one');
    assert.ok(c.trainLengthM > 30 && c.trainLengthM < 90, 'train length fits the timetable');
    assert.ok(c.periodS >= 50 && c.periodS <= 95, 'trains come round every minute or so of driving');
    assert.ok(c.phaseS >= 0 && c.phaseS < c.periodS, 'phase sits inside one period');
  }
  const buckets = a.map((x) => x.bucket);
  assert.equal(new Set(buckets).size, buckets.length, 'at most one crossing per bucket');
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i].s - a[i - 1].s >= 1000, 'crossings never crowd each other');
  }
  // A shifted window returns the same crossings (no swimming on rebuild).
  const shifted = crossingLayout(137, 12137, 7).filter((x) => x.s >= 137);
  for (const c of shifted) {
    assert.ok(a.some((q) => q.s === c.s && q.id === c.id), `${c.id} present in both windows`);
  }
  assert.equal(crossingAt(a[0].s, 7).id, a[0].id);
});

test('rail crossings: invalid windows and inputs yield quiet, never throw', () => {
  assert.deepEqual(crossingLayout(10, 10, 7), []);
  assert.deepEqual(crossingLayout(NaN, 100, 7), []);
  assert.deepEqual(crossingLayout(0, -50, 7), []);
  assert.equal(crossingAt(NaN, 7), null);
  const empty = computeRailCrossing(null);
  assert.equal(empty.crossing, null);
  assert.equal(empty.mustWait, false);
  assert.equal(computeRailCrossing({ s: NaN, seed: 7 }).crossing, null);
  assert.equal(computeRailCrossing({ s: -5, seed: 7 }).crossing, null);
  const clear = trainStateAt(null, 10);
  assert.equal(clear.phase, 'clear');
  assert.equal(clear.barrier, 0);
  assert.equal(trainStateAt(firstCrossing(), NaN).phase, 'clear');
  assert.equal(resolveCrossingBarrier(null), null);
  assert.equal(resolveCrossingBarrier({ s: 100, crossing: null, barrier: 1 }), null);
});

test('rail crossings: timetable runs warning → barriers down → passing → clear', () => {
  const c = firstCrossing();
  const t0 = atTrain(c);
  const tailClear = c.trainLengthM / c.trainSpeedMps + 0.6;

  // Long before: clear, barriers up, no lights, train not yet visible.
  let st = trainStateAt(c, t0 - (CROSSING_WARN_LEAD_S + 20));
  assert.equal(st.phase, 'clear');
  assert.equal(st.barrier, 0);
  assert.equal(st.lights, false);
  assert.equal(st.trainVisible, false, 'a train a period away is nowhere to be seen');

  // Warning lead: lights on, barriers halfway down mid-lower, bell ringing.
  st = trainStateAt(c, t0 - CROSSING_WARN_LEAD_S + 0.5);
  assert.equal(st.phase, 'warning');
  assert.ok(st.lights && st.bell, 'the warning is lit and rung');
  assert.ok(st.barrier > 0 && st.barrier < 0.4, 'arms are only just falling');
  const midLower = trainStateAt(c, t0 - CROSSING_WARN_LEAD_S + CROSSING_LOWER_S / 2);
  assert.ok(midLower.barrier > 0.35 && midLower.barrier < 0.65, 'arms fall smoothly, not in a snap');

  // Fully down well before the locomotive arrives.
  st = trainStateAt(c, t0 - 2);
  assert.equal(st.barrier, 1, 'road is closed before the train gets there');
  assert.equal(st.phase, 'warning');
  assert.ok(st.trainVisible, 'the train is in sight down the track');
  assert.ok(st.trainHeadOffsetM < 0 && st.trainHeadOffsetM > -CROSSING_TRAIN_VISIBLE_M);
  assert.ok(Math.abs(st.timeToArrivalS - 2) < 1e-9, 'arrival countdown is honest');

  // Passing: head at and past the road while the tail is still coming.
  st = trainStateAt(c, t0 + 0.2);
  assert.equal(st.phase, 'passing');
  assert.equal(st.barrier, 1);
  assert.ok(st.trainHeadOffsetM > 0);
  const midTrain = trainStateAt(c, t0 + tailClear / 2);
  assert.equal(midTrain.phase, 'passing', 'still passing halfway through the consist');

  // Clearing: tail gone, arms rising, then fully clear.
  st = trainStateAt(c, t0 + tailClear + 0.4);
  assert.equal(st.phase, 'clearing');
  assert.ok(st.barrier <= 1 && st.barrier > 0.5, 'arms are on their way up');
  st = trainStateAt(c, t0 + tailClear + 6);
  assert.equal(st.phase, 'clear');
  assert.equal(st.barrier, 0);
  assert.equal(st.lights, false);

  // The horn sounds as it closes in, not once it is upon you.
  assert.ok(trainStateAt(c, t0 - 10).horn, 'horn blows on approach');
  assert.equal(trainStateAt(c, t0 + 1).horn, false, 'horn is done once passing');

  // Flashing lamps alternate with the clock.
  const a1 = trainStateAt(c, t0 - 8).lampA;
  const a2 = trainStateAt(c, t0 - 8 + 0.8).lampA;
  assert.notEqual(a1, a2, 'lamps alternate');

  // The whole cycle repeats exactly one period later.
  const again = trainStateAt(c, t0 + c.periodS + 0.2);
  assert.equal(again.phase, 'passing');
  assert.ok(Math.abs(again.trainHeadOffsetM - trainStateAt(c, t0 + 0.2).trainHeadOffsetM) < 1e-6);
});

test('rail crossings: compute names the crossing ahead, inside and clear', () => {
  const c = firstCrossing();
  const t0 = atTrain(c);

  // Approaching in clear air: named with its distance, no need to wait.
  let pic = computeRailCrossing({ s: c.s - 300, seed: 7, timeS: t0 - 40 });
  assert.ok(pic.approaching && !pic.inside, 'ahead of the tracks is an approach');
  assert.ok(pic.distanceM > 250 && pic.distanceM <= 310);
  assert.equal(pic.mustWait, false, 'clear air means an open road');
  assert.equal(pic.stopSpeedMps, null);

  // Approaching with the train due: closed, must wait, easing pace.
  pic = computeRailCrossing({ s: c.s - 200, seed: 7, timeS: t0 - 2 });
  assert.equal(pic.closed, true);
  assert.equal(pic.mustWait, true, 'barriers down ahead means wait');
  assert.ok(pic.stopSpeedMps > 10, 'still rolling at 200 m out');
  const nearer = computeRailCrossing({ s: c.s - 40, seed: 7, timeS: t0 - 2 });
  assert.ok(nearer.stopSpeedMps < pic.stopSpeedMps, 'pace eases as the stop line nears');
  assert.ok(nearer.stopSpeedMps >= 0);
  const atLine = computeRailCrossing({ s: c.s - 9, seed: 7, timeS: t0 - 2 });
  assert.equal(atLine.stopSpeedMps, 0, 'settles to a standstill at the line');

  // On the tracks themselves: inside, and waved through to clear them.
  pic = computeRailCrossing({ s: c.s, seed: 7, timeS: t0 + 0.2 });
  assert.ok(pic.inside, 'on the rails is inside');
  assert.equal(pic.mustWait, false, 'never told to stop on the tracks');
  assert.ok(pic.trainLevel > 0.5, 'a passing train is loud up close');

  // Just past the crossing with the barriers still down behind: no wait.
  pic = computeRailCrossing({ s: c.s + 30, seed: 7, timeS: t0 + 0.5 });
  assert.ok(pic.crossing === null || pic.crossing.id !== c.id || !pic.mustWait,
    'behind you is behind you');
  assert.equal(pic.mustWait, false);

  // Beyond the warning horizon in clear air: nothing to report.
  const far = computeRailCrossing({ s: Math.max(0, c.s - CROSSING_APPROACH_M - 400), seed: 7, timeS: t0 - 40 });
  assert.ok(far.crossing === null || far.crossing.id !== c.id, 'the horizon does not stretch forever');

  // The train only sounds present while it is actually passing by.
  const distant = computeRailCrossing({ s: c.s - 100, seed: 7, timeS: t0 - c.periodS / 2 });
  assert.equal(distant.trainLevel, 0, 'no train, no train noise');
});

test('rail crossings: a lowered arm is solid, but a car on the tracks clears', () => {
  const c = firstCrossing();
  const base = { crossing: c, barrier: 1, vehicleLengthM: 4.6 };

  // Driving into the closed band from behind: eased back out, stopped.
  let hit = resolveCrossingBarrier({ ...base, prevS: c.s - 20, s: c.s - 1, speedMps: 18 });
  assert.ok(hit, 'entering closed tracks resolves');
  assert.ok(hit.targetS < c.s - CROSSING_BAND_HALF_M, 'held clear of the rails');
  assert.equal(hit.targetSpeedMps, 0);
  assert.ok(hit.strength > 0.3 && hit.strength <= 1, 'a fast arrival thumps harder');

  // Coming the other way (reversing back over the crossing): held on that side.
  hit = resolveCrossingBarrier({ ...base, prevS: c.s + 20, s: c.s + 1, speedMps: 6 });
  assert.ok(hit && hit.targetS > c.s + CROSSING_BAND_HALF_M, 'the far arm holds too');

  // Already on the tracks when the barriers fell: let through to clear.
  assert.equal(resolveCrossingBarrier({ ...base, prevS: c.s - 1, s: c.s + 1, speedMps: 10 }), null,
    'on the tracks means keep clearing them');

  // Barriers rising / open road: nothing resolves.
  assert.equal(resolveCrossingBarrier({ ...base, barrier: 0.3, prevS: c.s - 20, s: c.s, speedMps: 10 }), null);
  assert.equal(resolveCrossingBarrier({ ...base, barrier: 0, prevS: c.s - 20, s: c.s, speedMps: 10 }), null);

  // Clear of the band on either side: nothing resolves.
  assert.equal(resolveCrossingBarrier({ ...base, prevS: c.s - 30, s: c.s - 15, speedMps: 10 }), null);
  assert.equal(resolveCrossingBarrier({ ...base, prevS: c.s + 15, s: c.s + 30, speedMps: 10 }), null);

  // A teleport onto closed tracks is put out at the nearer edge.
  hit = resolveCrossingBarrier({ ...base, prevS: NaN, s: c.s + 0.5, speedMps: 0 });
  assert.ok(hit && hit.targetS >= c.s + CROSSING_BAND_HALF_M, 'teleports do not land on the rails');
});

test('rail crossings: constants stay sane and horizons are drivable', () => {
  assert.ok(CROSSING_BUCKET_M >= 1800, 'crossings punctuate the drive, they do not pepper it');
  assert.ok(CROSSING_APPROACH_M >= 350 && CROSSING_APPROACH_M < CROSSING_BUCKET_M,
    'the warning horizon fits inside a bucket');
  assert.ok(CROSSING_WARN_LEAD_S > CROSSING_LOWER_S + 3,
    'barriers are fully down well before the train arrives');
  assert.ok(CROSSING_TRAIN_VISIBLE_M > 120, 'the train is seen well before it reaches the road');
});
