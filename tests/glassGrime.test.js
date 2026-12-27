// Road grime & the windscreen washer (windscreen.js): spray thrown
// up by the tyres coats the glass with a dried film that airflow
// cannot dry and a plain sweep only smears; holding the washer
// sprays it clear, calls a sweep, and drains a slowly refilling tank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WINDSCREEN,
  windscreenAssistCap,
  createWindscreenTracker,
} from '../src/vehicle/windscreen.js';

const step = (tracker, input, seconds, dt = 1 / 60) => {
  let snap = tracker.state;
  for (let t = 0; t < seconds; t += dt) snap = tracker.update({ dt, ...input });
  return snap;
};

test('rolling through a grime source coats the glass and it stays', () => {
  const tracker = createWindscreenTracker();
  assert.equal(tracker.state.grime, 0);
  const snap = step(tracker, { precipitation: 'none', speedMps: 18, grime: 1 }, 12);
  assert.ok(snap.grime > WINDSCREEN.grimeStrongLevel, `grime ${snap.grime}`);
  assert.equal(snap.grimeLevel, 'strong');
  assert.ok(snap.grimeStrong && snap.grimy);
  assert.equal(snap.coverage, 0, 'grime is not weather coverage');
  // Dry air at pace does not dry dirt off: the film persists.
  const still = step(tracker, { precipitation: 'none', speedMps: 30 }, 10);
  assert.ok(still.grime >= snap.grime * 0.95,
    `airflow leaves dried grime alone (${still.grime} vs ${snap.grime})`);
  assert.equal(still.obscured, still.grime, 'grime is now the covering film');
});

test('a stronger source coats faster than a weak one; parked coats least', () => {
  const strong = step(createWindscreenTracker(),
    { precipitation: 'none', speedMps: 18, grime: 1 }, 6);
  const weak = step(createWindscreenTracker(),
    { precipitation: 'none', speedMps: 18, grime: 0.3 }, 6);
  const parked = step(createWindscreenTracker(),
    { precipitation: 'none', speedMps: 0, grime: 1 }, 6);
  assert.ok(strong.grime > weak.grime, 'source strength scales the build-up');
  assert.ok(parked.grime > 0 && parked.grime < strong.grime,
    'a standstill throws up far less spray than rolling wheels');
  // Garbage sources never throw and never coat.
  const junk = step(createWindscreenTracker(),
    { precipitation: 'none', speedMps: 18, grime: 'mud' }, 2);
  assert.equal(junk.grime, 0);
});

test('holding the washer washes grime and weather off and calls a sweep', () => {
  const tracker = createWindscreenTracker();
  step(tracker, { precipitation: 'none', speedMps: 18, grime: 1 }, 12);
  const dirty = tracker.state.grime;
  assert.ok(dirty > 0.4, 'precondition: properly grimy');
  let snap;
  let sawWiping = false;
  for (let t = 0; t < 3; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, precipitation: 'none', speedMps: 18, washer: true });
    sawWiping ||= snap.wiping;
    assert.equal(snap.washing, true, 'the jets run while held with fluid left');
  }
  assert.ok(sawWiping, 'the washer calls a wiper sweep');
  assert.ok(snap.grime < dirty * 0.25, `washed mostly clear (${snap.grime} vs ${dirty})`);
  assert.ok(snap.washerFluid < 1, 'the tank drains while spraying');
  assert.ok(snap.washerFluid > 0, '…but one wash does not drink the tank dry');
});

test('an emptied tank stops the jets, then slowly refills on its own', () => {
  const tracker = createWindscreenTracker();
  step(tracker, { precipitation: 'none', speedMps: 18, grime: 1 }, 12);
  // Hold the washer far longer than one tank holds.
  const drained = step(tracker,
    { precipitation: 'none', speedMps: 0, washer: true }, 20);
  assert.equal(drained.washing, false, 'no spray comes from an empty tank');
  assert.ok(drained.washerEmpty || drained.washerFluid < 0.02,
    `tank reads empty (${drained.washerFluid})`);
  const grimeAtEmpty = drained.grime;
  // Given time, the tank refills and the washer works again — the
  // pause is minutes at most, never a punishment.
  const refilled = step(tracker,
    { precipitation: 'none', speedMps: 0 }, 60);
  assert.ok(refilled.washerFluid > drained.washerFluid,
    `tank refills (${drained.washerFluid} -> ${refilled.washerFluid})`);
  assert.ok(grimeAtEmpty < 0.2, 'the long hold did wash most of it off first');
  const again = tracker.update({ dt: 1 / 60, precipitation: 'none', speedMps: 0, washer: true });
  assert.equal(again.washing, true, '…and the jets run again once refilled');
});

test('a plain rain sweep smears grime clearer but never washes it off', () => {
  const tracker = createWindscreenTracker();
  step(tracker, { precipitation: 'none', speedMps: 18, grime: 1 }, 15);
  const dirty = tracker.state.grime;
  assert.ok(dirty > 0.5, 'precondition: buried glass');
  // Thirty seconds of rain and automatic wipers, no washer.
  const after = step(tracker, { precipitation: 'rain', speedMps: 0 }, 30);
  assert.ok(after.grime < dirty, 'wet sweeps drag some film off');
  assert.ok(after.grime > WINDSCREEN.grimeMildLevel,
    `…but the film survives the wipers (${after.grime} vs ${dirty})`);
});

test('the bike has no glass to grime, and reset restores a full tank', () => {
  const bike = step(createWindscreenTracker(),
    { precipitation: 'rain', speedMps: 18, grime: 1, washer: true, hasWindscreen: false }, 5);
  assert.equal(bike.grime, 0);
  assert.equal(bike.washing, false, 'no washer jets on a bike');
  const tracker = createWindscreenTracker();
  step(tracker, { precipitation: 'none', speedMps: 18, grime: 1, washer: true }, 4);
  const fresh = tracker.reset();
  assert.equal(fresh.grime, 0);
  assert.equal(fresh.washerFluid, 1);
  assert.equal(fresh.washerEmpty, false);
});

test('windscreenAssistCap: grime eases the pace exactly like buried weather', () => {
  assert.equal(windscreenAssistCap(0, 30, 0), 30);
  assert.equal(windscreenAssistCap(0, 30, WINDSCREEN.grimeStrongLevel), 30,
    'a filmed glass at the strong threshold still asks for nothing');
  const capped = windscreenAssistCap(0, 30, 1);
  assert.ok(Math.abs(capped - 25.5) < 0.01, `fully grimy eases off 15% (${capped})`);
  assert.equal(windscreenAssistCap(0, 30, 1), windscreenAssistCap(1, 30),
    'grime and weather weigh the same on the assist cap');
  assert.equal(windscreenAssistCap(0, 30, NaN), 30, 'garbage grime reads as clear');
});
