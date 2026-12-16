// tests/dynamics.test.js — vehicle dynamics contract tests (src/vehicle/dynamics.js)
// Heading convention (contracts.js): forward = (-sinθ, -cosθ), so θ=0 faces -z,
// right = (cosθ, -sinθ), steering RIGHT (+1) DECREASES θ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as dynamics from '../src/vehicle/dynamics.js';

const { createVehicleState, stepVehicle } = dynamics;
// Contract exports TOP_SPEED / BOOST_SPEED / REVERSE_SPEED; fall back only so a
// naming miss shows up as a clear failure in the constants test rather than a
// module-link error that hides every other dynamics result.
const TOP_SPEED = dynamics.TOP_SPEED ?? dynamics.MAX_SPEED ?? 42;
const BOOST_SPEED = dynamics.BOOST_SPEED ?? TOP_SPEED * 1.3;
const REVERSE_SPEED = dynamics.REVERSE_SPEED ?? 9; // magnitude; speed floor is -REVERSE_SPEED

const DT = 1 / 60;
const SURFACE = { grip: 1, drag: 0, slope: 0, offroad: false, drivetrain: 'awd' };

function makeInput(overrides = {}) {
  return { throttle: 0, brake: 0, steer: 0, boost: false, handbrake: false, ...overrides };
}

// Does a fresh state carry an authoritative latSpeed field? If not, lateral
// speed is derived from vx/vz (contract guarantees vx/vz). This keeps the
// slide test meaningful across either internal representation.
const probeState = createVehicleState();
const HAS_LAT_FIELD = typeof probeState.latSpeed === 'number';

function latSpeedOf(state) {
  if (HAS_LAT_FIELD && typeof state.latSpeed === 'number') return state.latSpeed;
  const th = state.heading ?? 0;
  const rightX = Math.cos(th);
  const rightZ = -Math.sin(th);
  return (state.vx ?? 0) * rightX + (state.vz ?? 0) * rightZ;
}

// Set forward speed consistently across speed / vx,vz / latSpeed representations.
function setForwardSpeed(state, speed) {
  state.speed = speed;
  const th = state.heading ?? 0;
  state.vx = -Math.sin(th) * speed;
  state.vz = -Math.cos(th) * speed;
  if ('latSpeed' in state) state.latSpeed = 0;
  return state;
}

function runFor(state, seconds, input, surface = SURFACE) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    stepVehicle(state, { ...input }, DT, surface);
  }
  return state;
}

test('exported speed constants are finite numbers', () => {
  assert.ok(typeof dynamics.TOP_SPEED === 'number' && Number.isFinite(dynamics.TOP_SPEED),
    `TOP_SPEED missing/not finite: ${dynamics.TOP_SPEED}`);
  assert.ok(typeof dynamics.BOOST_SPEED === 'number' && Number.isFinite(dynamics.BOOST_SPEED),
    `BOOST_SPEED missing/not finite: ${dynamics.BOOST_SPEED}`);
  assert.ok(typeof dynamics.REVERSE_SPEED === 'number' && Number.isFinite(dynamics.REVERSE_SPEED),
    `REVERSE_SPEED missing/not finite: ${dynamics.REVERSE_SPEED}`);
  assert.ok(dynamics.BOOST_SPEED >= dynamics.TOP_SPEED, 'BOOST_SPEED should be >= TOP_SPEED');
  // REVERSE_SPEED is a positive magnitude (reverse speed floor = -REVERSE_SPEED).
  assert.ok(dynamics.REVERSE_SPEED > 0,
    `REVERSE_SPEED should be a positive magnitude, got ${dynamics.REVERSE_SPEED}`);
});

test('straight line: full throttle for 3s accelerates forward (-z) with no lateral drift', () => {
  const state = createVehicleState();
  state.heading = 0;
  runFor(state, 3, makeInput({ throttle: 1 }));

  assert.ok(state.speed > 18 && state.speed < 45,
    `expected speed in (18,45) after 3s full throttle, got ${state.speed}`);
  assert.ok(Math.abs(state.x) < 0.5, `expected x≈0 on a straight, got x=${state.x}`);
  assert.ok(state.z < 0, `expected z<0 (heading 0 faces -z), got z=${state.z}`);
  assert.ok(Math.abs(latSpeedOf(state)) < 0.5,
    `expected latSpeed≈0, got ${latSpeedOf(state)}`);
});

test('brake: from speed 20, braking for 2s drops speed below 6', () => {
  const state = setForwardSpeed(createVehicleState(), 20);
  state.heading = 0;
  runFor(state, 2, makeInput({ brake: 1, throttle: 0 }));

  assert.ok(state.speed < 6, `expected speed<6 after braking, got ${state.speed}`);
});

test('reverse: braking from rest for 2s reverses (speed < -3, >= ~-10)', () => {
  const state = createVehicleState();
  runFor(state, 2, makeInput({ brake: 1, throttle: 0 }));

  assert.ok(state.speed < -3, `expected speed<-3 in reverse, got ${state.speed}`);
  assert.ok(state.speed >= -10.5,
    `expected reverse speed >= -10.5, got ${state.speed} (REVERSE_SPEED=${REVERSE_SPEED})`);
});

test('steer right (+1): heading decreases, car moves east (+x) and keeps going north (-z)', () => {
  const state = setForwardSpeed(createVehicleState(), 15);
  state.heading = 0;
  setForwardSpeed(state, 15);
  runFor(state, 1.5, makeInput({ throttle: 1, steer: 1 }));

  assert.ok(state.heading < -0.2,
    `expected heading<-0.2 after steering right, got ${state.heading}`);
  assert.ok(state.x > 2, `expected x>2 after steering right, got x=${state.x}`);
  // Net displacement is still northward (z<0). Instantaneous vz is not
  // asserted: at the yaw clamp the heading can rotate past 90° within 1.5s,
  // which would make vz positive at the final instant even though the car
  // has travelled predominantly in -z.
  assert.ok(state.z < 0, `expected z still negative-going (net), got z=${state.z}`);
});

test('handbrake slide: lateral speed decays slower with handbrake than without', () => {
  function slideRun(handbrake) {
    const s = createVehicleState();
    s.heading = 0;
    s.speed = 10;
    // Forward 10 m/s + lateral 6 m/s to the right (heading 0: fwd=(0,-1), right=(1,0)).
    if ('latSpeed' in s) s.latSpeed = 6;
    s.vx = 6;
    s.vz = -10;
    runFor(s, 0.8, makeInput({ throttle: 0, brake: 0, steer: 0, handbrake }));
    return latSpeedOf(s);
  }

  const withHandbrake = slideRun(true);
  const withoutHandbrake = slideRun(false);

  assert.ok(
    Math.abs(withHandbrake) > Math.abs(withoutHandbrake),
    `expected |latSpeed| with handbrake (${withHandbrake}) > without (${withoutHandbrake})`,
  );
});

test('slope decel: uphill slope (0.08) slows the car more than flat over 1s coasting', () => {
  const flat = setForwardSpeed(createVehicleState(), 20);
  runFor(flat, 1, makeInput({ throttle: 0 }), { ...SURFACE, slope: 0 });

  const uphill = setForwardSpeed(createVehicleState(), 20);
  uphill.heading = 0;
  setForwardSpeed(uphill, 20);
  runFor(uphill, 1, makeInput({ throttle: 0 }), { ...SURFACE, slope: 0.08 });

  assert.ok(uphill.speed < flat.speed,
    `expected uphill speed (${uphill.speed}) < flat speed (${flat.speed})`);
});

test('top speed: 20s boost approaches the geared/drag-limited top speed (~300 km/h class)', () => {
  const state = createVehicleState();
  runFor(state, 20, makeInput({ throttle: 1, boost: true }));

  assert.ok(state.speed > 72 && state.speed < 95,
    `expected realistic top-speed band 72..95 m/s after 20s, got ${state.speed.toFixed(1)}`);
  assert.equal(state.gear, 6, `expected top gear after full acceleration, got ${state.gear}`);
  assert.ok(state.rpm > 5000 && state.rpm < 9500, `expected plausible top-gear rpm, got ${state.rpm}`);
});

test('traction: AWD launches harder than FWD off the line', () => {
  const run = (drivetrain) => {
    const s = createVehicleState();
    runFor(s, 2, makeInput({ throttle: 1 }), { grip: 1, drag: 0, slope: 0, offroad: false, drivetrain });
    return s.speed;
  };
  assert.ok(run('awd') > run('fwd') + 0.5,
    `expected AWD (${run('awd').toFixed(1)}) to out-launch FWD (${run('fwd').toFixed(1)})`);
});

// ---- per-wheel model (1.0.1) -------------------------------------------------
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const VEHICLE_SPECS_W = 1450 * 9.81; // coupe weight (N)

test('per-wheel loads: accelerating shifts load to the rear wheels, total ≈ weight', () => {
  const s = createVehicleState();
  runFor(s, 1.2, makeInput({ throttle: 1 }));
  assert.equal(s.wheels.length, 4);
  const front = avg([s.wheels[0].loadN, s.wheels[1].loadN]);
  const rear = avg([s.wheels[2].loadN, s.wheels[3].loadN]);
  assert.ok(rear > front + 150, `expected rear load (${rear.toFixed(0)}) > front (${front.toFixed(0)}) under acceleration`);
  const total = s.wheels.reduce((sum, w) => sum + w.loadN, 0);
  assert.ok(Math.abs(total - VEHICLE_SPECS_W) / VEHICLE_SPECS_W < 0.12, `total load ${total.toFixed(0)} should be ≈ weight`);
  for (const w of s.wheels) assert.ok(Number.isFinite(w.omega) && Number.isFinite(w.slipRatio), `wheel ${w.name} finite`);
});

test('per-wheel loads: cornering right shifts load to the left (outside) wheels', () => {
  const s = createVehicleState();
  setForwardSpeed(s, 15);
  runFor(s, 1.0, makeInput({ throttle: 0.6, steer: 1 }));
  const left = avg([s.wheels[0].loadN, s.wheels[2].loadN]);
  const right = avg([s.wheels[1].loadN, s.wheels[3].loadN]);
  assert.ok(left > right + 100, `expected left load (${left.toFixed(0)}) > right (${right.toFixed(0)}) in a right turn`);
});

test('Ackermann: inner front wheel steers more than the outer', () => {
  const s = createVehicleState();
  setForwardSpeed(s, 12);
  runFor(s, 0.6, makeInput({ throttle: 0.4, steer: 1 }));
  const fl = s.wheels[0].steer, fr = s.wheels[1].steer;
  assert.ok(fr > fl && fl > 0, `expected FR steer (${fr.toFixed(3)}) > FL (${fl.toFixed(3)}) > 0 turning right`);
});

test('ABS: wheels keep rolling while braking (no sustained lock), car still stops', () => {
  const s = createVehicleState();
  setForwardSpeed(s, 20);
  runFor(s, 0.8, makeInput({ brake: 1 }));
  assert.ok(s.speed > 4, `still moving mid-brake test, got ${s.speed.toFixed(1)}`);
  assert.ok(Math.abs(s.wheels[0].omega) > 2, `front wheel should keep rolling with ABS, omega=${s.wheels[0].omega.toFixed(2)}`);
  runFor(s, 1.6, makeInput({ brake: 1 }));
  assert.ok(s.speed < 4, `ABS braking should still stop the car, got ${s.speed.toFixed(1)}`);
});

test('suspension input: higher front ground raises front wheel loads', () => {
  const s = createVehicleState();
  setForwardSpeed(s, 15);
  runFor(s, 0.4, makeInput({ throttle: 0 }), { ...SURFACE, wheelGround: [0.05, 0.05, -0.05, -0.05] });
  const front = avg([s.wheels[0].loadN, s.wheels[1].loadN]);
  const rear = avg([s.wheels[2].loadN, s.wheels[3].loadN]);
  assert.ok(front > rear, `expected front load (${front.toFixed(0)}) > rear (${rear.toFixed(0)}) with front ground raised 10cm`);
});

test('tuning: enginePower factor scales acceleration', () => {
  const run = (enginePower) => {
    const s = createVehicleState();
    runFor(s, 2, makeInput({ throttle: 1 }), { ...SURFACE, tuning: { enginePower } });
    return s.speed;
  };
  assert.ok(run(1.4) > run(0.6) + 3, `expected high power (${run(1.4).toFixed(1)}) to out-accelerate low (${run(0.6).toFixed(1)})`);
});
