// Oncoming-headlight dazzle (dazzle.js): an oncoming car's beam catches
// the driver's eyes hardest lined up with their lane after dark, the
// wash rises fast and then lingers as an afterimage once the car has
// swept past, and clear-midday lamps never register.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAZZLE,
  VEHICLE_DAZZLE_SENSITIVITY,
  computeDazzle,
  dazzleAssistCap,
  createDazzleTracker,
} from '../src/vehicle/dazzle.js';

// One oncoming car 80 m ahead in the opposing lane (lane −1.75, like
// traffic.js), driver in the same-direction lane (lat +1.75) at night.
const night = (over = {}) => ({
  s: 1000, lat: 1.75, glow: 1, agents: [{ s: 1080, lane: -1.75, dir: -1, speed: 22, beam: 1 }],
  ...over,
});

test('a night oncoming car ahead throws real exposure, growing as it closes', () => {
  const far = computeDazzle(night({ agents: [{ s: 1180, lane: -1.75, dir: -1, beam: 0.4 }] }));
  const near = computeDazzle(night());
  assert.ok(near.exposure > 0.5, `close lamps hit hard (${near.exposure})`);
  assert.ok(near.exposure > far.exposure, 'closing in strengthens the beam');
  assert.equal(near.side, -1, 'the lamps sit to the driver\'s left');
  assert.equal(near.nearestM, 80);
});

test('lined up with the oncoming lane dazzles harder than your own lane', () => {
  const ownLane = computeDazzle(night()).exposure; // offset 3.5 m
  const headOn = computeDazzle(night({ lat: -1.75 })).exposure; // offset 0
  const farVerge = computeDazzle(night({ lat: 4.6 })).exposure; // offset 6.35 m
  assert.ok(headOn >= ownLane, 'dead-on lamps dazzle most');
  assert.ok(ownLane > farVerge, '…and the far verge only catches spill');
  assert.ok(farVerge < DAZZLE.mildLevel, 'spill alone stays under the chip threshold');
});

test('midday lamps, same-direction cars and passed cars never dazzle', () => {
  const midday = computeDazzle(night({ glow: 0.12, agents: [{ s: 1080, lane: -1.75, dir: -1, beam: 0.12 }] }));
  assert.ok(midday.exposure < DAZZLE.mildLevel, `daylight fittings (${midday.exposure})`);
  const sameWay = computeDazzle(night({ agents: [{ s: 1080, lane: 1.75, dir: 1, beam: 1 }] }));
  assert.equal(sameWay.exposure, 0, 'a leader\'s beam points away down the road');
  const gone = computeDazzle(night({ agents: [{ s: 900, lane: -1.75, dir: -1, beam: 1 }] }));
  assert.equal(gone.exposure, 0, 'a car long past is out of the mirrors');
  assert.equal(computeDazzle(null).exposure, 0);
  assert.equal(computeDazzle({}).exposure, 0);
  assert.equal(computeDazzle(night({ agents: null })).exposure, 0);
});

test('without a beam snapshot the scene glow decides (trafficLights ranges)', () => {
  const nightHit = computeDazzle(night({ agents: [{ s: 1080, lane: -1.75, dir: -1 }] }));
  const noonHit = computeDazzle(night({ glow: 0.12, agents: [{ s: 1080, lane: -1.75, dir: -1 }] }));
  assert.ok(nightHit.exposure > 0.5, `night beam from glow alone (${nightHit.exposure})`);
  assert.ok(noonHit.exposure < DAZZLE.mildLevel, `noon glow is a faint spill (${noonHit.exposure})`);
});

test('the tracker takes the hit fast, then lingers and clears over seconds', () => {
  const tracker = createDazzleTracker();
  let snap;
  for (let t = 0; t < 0.6; t += 1 / 60) snap = tracker.update({ dt: 1 / 60, ...night() });
  assert.ok(snap.strength > DAZZLE.strongLevel, `half a second in the beam (${snap.strength})`);
  assert.equal(snap.strong, true);
  // The car sweeps past: exposure gone, but the spots stay a moment.
  let atOneSecond;
  for (let t = 0; t < 4; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, s: 1000, lat: 1.75, glow: 1, agents: [] });
    if (Math.abs(t - 1) < 1 / 60) atOneSecond = snap;
  }
  assert.ok(atOneSecond.strength > DAZZLE.mildLevel && atOneSecond.recovering,
    `still clearing a second later (${atOneSecond.strength})`);
  assert.ok(snap.strength < DAZZLE.mildLevel, `cleared within seconds (${snap.strength})`);
  assert.equal(snap.level, 'none');
});

test('open eyes take more: bike stronger than coupe, coach gentler', () => {
  const bike = computeDazzle(night({ vehicle: 'bike' })).exposure;
  const coupe = computeDazzle(night({ vehicle: 'coupe' })).exposure;
  const coach = computeDazzle(night({ vehicle: 'coach' })).exposure;
  assert.ok(bike > coupe && coupe > coach, `${bike} > ${coupe} > ${coach}`);
  assert.equal(bike, 1, 'clamped at a full dazzle');
  assert.ok(coach / coupe < 0.02 + VEHICLE_DAZZLE_SENSITIVITY.coach,
    'the ratio matches the published sensitivities');
});

test('dazzleAssistCap: full pace while faint, eased while seeing spots', () => {
  assert.equal(dazzleAssistCap(0, 30), 30);
  assert.equal(dazzleAssistCap(DAZZLE.mildLevel, 30), 30, 'a brightening asks for nothing');
  const capped = dazzleAssistCap(1, 30);
  assert.ok(Math.abs(capped - 24.6) < 0.01, `full dazzle eases off 18% (${capped})`);
  assert.ok(dazzleAssistCap(0.8, 30) > capped && dazzleAssistCap(0.8, 30) < 30);
  assert.equal(dazzleAssistCap(1, 11), 10, 'the 10 m/s floor holds');
  assert.equal(dazzleAssistCap(1, -5), -5, 'garbage cruise passes through untouched');
});

test('tracker: reset clears the spots and garbage never throws', () => {
  const tracker = createDazzleTracker();
  for (let t = 0; t < 0.6; t += 1 / 60) tracker.update({ dt: 1 / 60, ...night() });
  assert.ok(tracker.state.strength > DAZZLE.mildLevel);
  assert.equal(tracker.reset().strength, 0);
  assert.equal(tracker.state.level, 'none');
  for (const bad of [null, undefined, 42, {}, { dt: 'x' }, { dt: -1 }, { dt: NaN }]) {
    const snap = tracker.update(bad);
    assert.ok(snap.strength >= 0 && snap.strength <= 1, `input ${JSON.stringify(bad)}`);
  }
  // A hitch must not flash the view blind in one clamped step.
  const held = tracker.update({ dt: 30, ...night() });
  assert.ok(held.strength < 0.8, `a 30 s hitch still only takes one clamped step (${held.strength})`);
});
