// tests/windGust.test.js — crosswind gust logic (src/vehicle/windGust.js)
// and its effect through the real tyre physics (dynamics.js surface.crosswind).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWindGust, gustField, GUST_PEAK_WIND_MPS,
  VEHICLE_WIND_SENSITIVITY, CROSSWIND_MAX_ACCEL_MPS2,
} from '../src/vehicle/windGust.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';

// Find a road distance where the field is strongly engaged, for a seed.
function gustyS(seed, sign = 1) {
  for (let s = 0; s < 8000; s += 7) {
    const g = computeWindGust({ s, seed, weather: 'cloudy', season: 'winter', speed: 25 });
    if (g && Math.sign(g.signedStrength) === sign && g.strength > 0.8) return s;
  }
  throw new Error('no strong gust found');
}

const ride = (overrides = {}) => ({
  s: gustyS(7), weather: 'cloudy', season: 'summer', speed: 25, seed: 7, ...overrides,
});

test('windGust: calm stretches and invalid input stay quiet', () => {
  assert.equal(computeWindGust(null), null);
  assert.equal(computeWindGust({}), null);
  assert.equal(computeWindGust(ride({ s: NaN })), null);
  // Somewhere in the first kilometres the field must fall calm.
  let calm = 0;
  for (let s = 0; s < 3000; s += 11) {
    if (computeWindGust(ride({ s })) === null) calm++;
  }
  assert.ok(calm > 20, `expected calm stretches between cells, got ${calm}`);
});

test('windGust: cloudy weather gusts hard, clear days only breathe', () => {
  const s = gustyS(7);
  const cloudy = computeWindGust(ride({ s, weather: 'cloudy', season: 'winter' }));
  const clear = computeWindGust(ride({ s, weather: 'clear', season: 'winter' }));
  assert.ok(cloudy && cloudy.gusting, 'a strong cell under cloud is a gust');
  assert.ok(Math.abs(cloudy.windMps) > 8, 'storm-force sideways wind under cloud');
  assert.ok(Math.abs(cloudy.windMps) <= GUST_PEAK_WIND_MPS * 1.2 + 1e-9);
  assert.ok(clear === null || Math.abs(clear.windMps) < Math.abs(cloudy.windMps) * 0.3,
    'clear weather keeps only a faint breeze');
  assert.ok(Math.abs(cloudy.accelMps2) > 0.2 && Math.abs(cloudy.accelMps2) <= CROSSWIND_MAX_ACCEL_MPS2);
});

test('windGust: both sides blow, the field is seeded and smooth along the road', () => {
  const right = computeWindGust(ride({ s: gustyS(7, 1) }));
  const left = computeWindGust(ride({ s: gustyS(7, -1) }));
  assert.equal(right.side, 1);
  assert.ok(right.windMps > 0 && right.accelMps2 > 0, 'positive wind pushes right');
  assert.equal(left.side, -1);
  assert.ok(left.windMps < 0 && left.accelMps2 < 0, 'negative wind pushes left');

  assert.equal(gustField(39, 42), gustField(39, 42), 'same seed, same field');
  assert.ok(Math.abs(gustField(39, 42) - gustField(39, 43)) > 0.3,
    'a new seed re-phases the weather');
  // No teleporting gusts: neighbouring distances differ only slightly.
  let maxJump = 0;
  for (let s = 0; s < 2000; s += 100) {
    maxJump = Math.max(maxJump, Math.abs(gustField(s + 10, 9) - gustField(s, 9)));
  }
  assert.ok(maxJump < 0.32, `gust field must vary smoothly, saw jump ${maxJump}`);
});

test('windGust: bikes get shoved hardest, coupes least, speed opens the exposure', () => {
  const s = gustyS(7);
  const coupe = computeWindGust(ride({ s, vehicle: 'coupe' }));
  const bike = computeWindGust(ride({ s, vehicle: 'bike' }));
  const coach = computeWindGust(ride({ s, vehicle: 'coach' }));
  assert.ok(Math.abs(bike.accelMps2) > Math.abs(coach.accelMps2));
  assert.ok(Math.abs(coach.accelMps2) > Math.abs(coupe.accelMps2));
  assert.ok(Math.abs(bike.accelMps2) <= CROSSWIND_MAX_ACCEL_MPS2);
  assert.ok(Math.abs(coupe.accelMps2 / bike.accelMps2 -
    VEHICLE_WIND_SENSITIVITY.coupe / VEHICLE_WIND_SENSITIVITY.bike) < 0.02,
    'accel ratio matches the published sensitivities');

  const slow = computeWindGust(ride({ s, speed: 2 }));
  const fast = computeWindGust(ride({ s, speed: 30 }));
  assert.ok(Math.abs(fast.accelMps2) > Math.abs(slow.accelMps2), 'at cruise the wind bites harder');

  const winter = computeWindGust(ride({ s, season: 'winter' }));
  const summer = computeWindGust(ride({ s, season: 'summer' }));
  assert.ok(Math.abs(winter.windMps) > Math.abs(summer.windMps), 'winter blows harder');
  const offworld = computeWindGust(ride({ s, location: 'offworld' }));
  assert.ok(Math.abs(offworld.windMps) > Math.abs(summer.windMps), 'offworld winds are meaner');
});

test('windGust: the force really pushes the car through the tyre model', () => {
  const drive = (crosswind, seconds = 2.5) => {
    const state = createVehicleState({ speed: 25, vehicle: 'coupe' });
    const surface = { grip: 1, drag: 0, slope: 0, offroad: false, vehicle: 'coupe', crosswind };
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps; i++) stepVehicle(state, { throttle: 0.4 }, 1 / 60, surface);
    return state;
  };
  const calm = drive(0);
  const pushedRight = drive(1.1);
  const pushedLeft = drive(-1.1);
  // Heading starts at 0 (forward = -z, right = +x), so lateral drift shows
  // up as x displacement and a crabbing heading — body-frame latSpeed
  // itself settles near zero once the car crabs into the wind.
  assert.ok(Math.abs(calm.x) < 0.05 && Math.abs(calm.heading) < 0.01, 'no wind, no drift');
  assert.ok(pushedRight.x > calm.x + 1.5,
    `rightward gust drifts the car right, saw x=${pushedRight.x}`);
  assert.ok(pushedRight.heading < -0.02, '…by crabbing its nose right (heading decreases)');
  assert.ok(pushedLeft.x < calm.x - 1.5,
    `leftward gust mirrors it, saw x=${pushedLeft.x}`);
  assert.ok(pushedLeft.heading > 0.02, '…and left likewise');
  // The push is a force, not a teleport: forward speed barely changes.
  assert.ok(Math.abs(Math.abs(pushedRight.speed) - Math.abs(calm.speed)) < 2.5);
});
