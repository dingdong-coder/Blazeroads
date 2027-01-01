// tests/manualGearbox.test.js — manual gearbox choice
// (src/vehicle/manualGearbox.js) plus its dynamics integration
// (src/vehicle/dynamics.js): the held gear, the over-rev downshift
// guard, assist occlusion, and auto mode left exactly as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampGear, rpmInGear, createManualGearboxTracker, DOWNSHIFT_MAX_RED_FRAC,
} from '../src/vehicle/manualGearbox.js';
import { VEHICLE_SPECS, createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';

const COUPE = VEHICLE_SPECS.coupe;
const CTX = (over = {}) => ({
  currentGear: 3, gearCount: COUPE.gears.length,
  speedMps: 20, gears: COUPE.gears, wheelRadius: COUPE.wheelRadius,
  redline: COUPE.redline, assistActive: false, ...over,
});

test('clampGear keeps gears inside the box and tolerates junk', () => {
  assert.equal(clampGear(3, 6), 3);
  assert.equal(clampGear(0, 6), 1);
  assert.equal(clampGear(-2, 6), 1);
  assert.equal(clampGear(99, 6), 6);
  assert.equal(clampGear(2.9, 6), 2);
  assert.equal(clampGear('junk', 6), 1);
  assert.equal(clampGear(4, undefined), 1);
  assert.equal(clampGear(1, 0), 1);
});

test('rpmInGear matches the locked-rpm arithmetic and tolerates junk', () => {
  const rpm3 = rpmInGear({ speedMps: 20, gear: 3, gears: COUPE.gears, wheelRadius: COUPE.wheelRadius });
  const expected = (20 / (2 * Math.PI * COUPE.wheelRadius)) * 60 * COUPE.gears[2];
  assert.ok(Math.abs(rpm3 - expected) < 1, `rpm in 3rd ${rpm3}`);
  assert.ok(rpmInGear({ speedMps: 20, gear: 1, gears: COUPE.gears, wheelRadius: COUPE.wheelRadius }) > rpm3,
    'first gear spins faster than third at the same speed');
  assert.equal(rpmInGear({ speedMps: 'junk', gear: 3, gears: COUPE.gears, wheelRadius: COUPE.wheelRadius }), 0);
  assert.equal(rpmInGear({ speedMps: 20, gear: 3, gears: null, wheelRadius: COUPE.wheelRadius }), 0);
  assert.equal(rpmInGear(), 0);
});

test('tracker: starts automatic, toggling to manual seeds the gear in hand', () => {
  const t = createManualGearboxTracker();
  assert.equal(t.mode, 'auto');
  assert.equal(t.resolve(CTX()).effectiveMode, 'auto');
  assert.equal(t.toggle(4, 6), 'manual');
  assert.equal(t.requestedGear, 4, 'manual starts from the gear the car is in');
  assert.equal(t.resolve(CTX({ currentGear: 4 })).requestedGear, 4);
  assert.equal(t.toggle(4, 6), 'auto');
  t.reset();
  assert.equal(t.mode, 'auto');
  assert.equal(t.requestedGear, 1);
});

test('tracker: shifts step one gear at a time and stop at the ends of the box', () => {
  const t = createManualGearboxTracker();
  t.setMode('manual', 3, 6);
  assert.deepEqual(t.shift(1, CTX()), { gear: 4, shifted: true, reason: null });
  assert.deepEqual(t.shift(1, CTX()), { gear: 5, shifted: true, reason: null });
  assert.deepEqual(t.shift(1, CTX()), { gear: 6, shifted: true, reason: null });
  assert.deepEqual(t.shift(1, CTX()), { gear: 6, shifted: false, reason: 'top' });
  for (let i = 0; i < 5; i++) t.shift(-1, CTX({ speedMps: 5 }));
  assert.equal(t.requestedGear, 1);
  assert.deepEqual(t.shift(-1, CTX({ speedMps: 5 })), { gear: 1, shifted: false, reason: 'bottom' });
  assert.deepEqual(t.shift(0, CTX()), { gear: 1, shifted: false, reason: null });
});

test('tracker: shifting in auto mode does nothing', () => {
  const t = createManualGearboxTracker();
  assert.deepEqual(t.shift(1, CTX()), { gear: 1, shifted: false, reason: 'auto' });
  assert.deepEqual(t.shift(-1, CTX()), { gear: 1, shifted: false, reason: 'auto' });
});

test('tracker: an over-rev downshift is denied, a sane one is allowed', () => {
  const t = createManualGearboxTracker();
  t.setMode('manual', 3, 6);
  // At 40 m/s third would already be past the share in second:
  // rpm in 2nd ≈ 11,200 > 0.97 × 9000.
  const locked2 = rpmInGear({ speedMps: 40, gear: 2, gears: COUPE.gears, wheelRadius: COUPE.wheelRadius });
  assert.ok(locked2 > COUPE.redline * DOWNSHIFT_MAX_RED_FRAC, `locked 2nd ${locked2}`);
  assert.deepEqual(t.shift(-1, CTX({ currentGear: 3, speedMps: 40 })),
    { gear: 3, shifted: false, reason: 'over-rev' });
  // At 15 m/s second sits comfortably below the line.
  assert.equal(t.shift(-1, CTX({ currentGear: 3, speedMps: 15 })).shifted, true);
  assert.equal(t.requestedGear, 2);
});

test('tracker: resolve occludes manual under an assist without discarding it', () => {
  const t = createManualGearboxTracker();
  t.setMode('manual', 5, 6);
  const assisted = t.resolve(CTX({ currentGear: 5, assistActive: true }));
  assert.equal(assisted.mode, 'manual');
  assert.equal(assisted.effectiveMode, 'auto', 'the assist drives the box');
  assert.equal(assisted.assistOccluded, true);
  assert.equal(assisted.requestedGear, 5, 'the held gear is preserved');
  const back = t.resolve(CTX({ currentGear: 2, assistActive: false }));
  assert.equal(back.effectiveMode, 'manual');
  assert.equal(back.requestedGear, 5, 'manual resumes at the preserved gear');
  assert.equal(back.assistOccluded, false);
});

test('tracker: resolve holds an over-rev downshift request at the gear in hand', () => {
  const t = createManualGearboxTracker();
  t.setMode('manual', 4, 6);
  t.shift(-1, CTX({ currentGear: 4, speedMps: 10 })); // request 3rd, sane at 10 m/s
  assert.equal(t.requestedGear, 3);
  // Road speed has run away to 45 m/s: 3rd there would over-rev.
  const res = t.resolve(CTX({ currentGear: 4, speedMps: 45 }));
  assert.equal(res.deniedDownshift, true);
  assert.equal(res.requestedGear, 4, 'held at the gear in hand, not buzzed');
  assert.equal(t.requestedGear, 3, 'the request itself is not rewritten');
});

test('tracker: junk input never throws and degrades to automatic first gear', () => {
  const t = createManualGearboxTracker();
  assert.equal(t.resolve().effectiveMode, 'auto');
  assert.equal(t.resolve(null).effectiveMode, 'auto');
  t.setMode('brunch', 'junk', 'junk');
  assert.equal(t.mode, 'auto');
  t.setMode('manual', NaN, NaN);
  assert.equal(t.requestedGear, 1);
  assert.doesNotThrow(() => t.shift(1));
  assert.doesNotThrow(() => t.shift('x', null));
});

// ---- dynamics integration --------------------------------------------------

const DT = 1 / 60;
const SURFACE = { grip: 1, drag: 0, slope: 0, offroad: false, drivetrain: 'awd' };
function runFor(state, seconds, input) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) stepVehicle(state, { ...input }, DT, SURFACE);
  return state;
}
function setSpeed(state, speed) {
  state.speed = speed;
  state.vx = 0;
  state.vz = -speed;
  state.latSpeed = 0;
  return state;
}

test('dynamics: a manual gear is held while the automatic box would have shifted', () => {
  const manual = setSpeed(createVehicleState(), 24);
  manual.gear = 2;
  runFor(manual, 2, { throttle: 1, brake: 0, steer: 0, boost: false, handbrake: false, gearMode: 'manual', requestedGear: 2 });
  assert.equal(manual.gear, 2, 'second gear held under power');
  assert.ok(manual.speed > 24, `car still pulls in the held gear (${manual.speed.toFixed(1)} m/s)`);

  const auto = setSpeed(createVehicleState(), 24);
  auto.gear = 2;
  runFor(auto, 2, { throttle: 1, brake: 0, steer: 0, boost: false, handbrake: false });
  assert.ok(auto.gear > 2, `automatic box shifted up on its own (gear ${auto.gear})`);
});

test('dynamics: a manual shift steps the box, and an over-rev downshift is refused', () => {
  const up = setSpeed(createVehicleState(), 20);
  up.gear = 3;
  runFor(up, 0.5, { throttle: 0.4, brake: 0, steer: 0, boost: false, handbrake: false, gearMode: 'manual', requestedGear: 4 });
  assert.equal(up.gear, 4, 'requested fourth engaged');

  const sane = setSpeed(createVehicleState(), 20);
  sane.gear = 4;
  runFor(sane, 0.5, { throttle: 0.4, brake: 0, steer: 0, boost: false, handbrake: false, gearMode: 'manual', requestedGear: 3 });
  assert.equal(sane.gear, 3, 'sane downshift engaged');

  const denied = setSpeed(createVehicleState(), 42);
  denied.gear = 4;
  runFor(denied, 0.5, { throttle: 0.4, brake: 0, steer: 0, boost: false, handbrake: false, gearMode: 'manual', requestedGear: 2 });
  assert.equal(denied.gear, 4, 'downshift into over-rev refused, fourth held');
});

test('dynamics: reverse still works with a manual gear requested', () => {
  const state = setSpeed(createVehicleState(), 0);
  state.gear = 1;
  runFor(state, 1, { throttle: 0, brake: 1, steer: 0, boost: false, handbrake: false, gearMode: 'manual', requestedGear: 1 });
  assert.equal(state.gear, -1, 'brake from rest still selects reverse');
  assert.ok(state.speed < -0.5, `car reverses (${state.speed.toFixed(1)} m/s)`);
});
