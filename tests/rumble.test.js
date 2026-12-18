// tests/rumble.test.js — shoulder-rumble decision logic
// (src/vehicle/rumble.js): one wheel on the gravel shoulder buzzes,
// clean asphalt and fully-off-road driving stay quiet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeRumble, RUMBLE } from '../src/vehicle/rumble.js';

const HW = 3.5; // normal road half-width
const ride = (overrides = {}) => ({
  lat: 0, halfWidth: HW, speed: 20, vehicleHalfWidth: 0.95, ...overrides,
});

test('rumble: centred and near-edge driving on asphalt stays silent', () => {
  assert.equal(computeRumble(ride()), null, 'dead centre is clean tarmac');
  // Outer tyre (lat + 0.95) still inside the edge line.
  assert.equal(computeRumble(ride({ lat: HW - 1.2 })), null);
  assert.equal(computeRumble(ride({ lat: -(HW - 1.2) })), null, 'either side');
  assert.equal(computeRumble(null), null);
  assert.equal(computeRumble({}), null);
  assert.equal(computeRumble(ride({ lat: NaN })), null);
  assert.equal(computeRumble(ride({ halfWidth: 0 })), null);
});

test('rumble: one wheel over the edge buzzes on either side, naming the side', () => {
  const right = computeRumble(ride({ lat: HW - 0.6 }));
  assert.ok(right, 'right tyres on the shoulder strip');
  assert.equal(right.side, 1);
  assert.ok(right.wheelOffM > 0 && right.wheelOffM < 0.5, 'modest penetration');
  assert.ok(right.strength > 0.3 && right.strength <= 1);
  assert.equal(right.fullyOff, false, 'inner tyres still on asphalt');

  const left = computeRumble(ride({ lat: -(HW - 0.6) }));
  assert.equal(left.side, -1, 'left shoulder reports the left side');
  assert.equal(left.strength, right.strength, 'symmetric');
});

test('rumble: strength builds with speed and depth, and respects the crawl floor', () => {
  const slow = computeRumble(ride({ lat: HW - 0.6, speed: 9 }));
  const fast = computeRumble(ride({ lat: HW - 0.6, speed: 25 }));
  assert.ok(fast.strength > slow.strength, 'faster → harder buzz');
  assert.equal(computeRumble(ride({ lat: HW - 0.6, speed: 4 })), null,
    'crawling onto the shoulder at walking pace stays quiet');
  assert.equal(computeRumble(ride({ lat: HW - 0.6, speed: 0 })), null);

  const justOver = computeRumble(ride({ lat: HW - 0.9 }));
  const wellOver = computeRumble(ride({ lat: HW - 0.4 }));
  assert.ok(wellOver.strength > justOver.strength, 'deeper onto the strip → stronger');
  assert.ok(fast.strength <= 1, 'strength never exceeds 1');
});

test('rumble: fully off the shoulder fades back to ordinary off-road quiet', () => {
  // Centre a whole car-width past the edge: both axles on the gravel.
  assert.equal(computeRumble(ride({ lat: HW + 1.6 })), null,
    'the whole car off-road is off-road driving, not a rumble strip');
  const leaving = computeRumble(ride({ lat: HW + 1.1 }));
  assert.ok(leaving, 'still partly on the strip while leaving it');
  assert.equal(leaving.fullyOff, true, 'inner tyre has crossed the line too');
  assert.ok(leaving.strength < computeRumble(ride({ lat: HW - 0.4 })).strength,
    'the buzz fades as the car leaves the strip');
});

test('rumble: the strip meets wide vehicles before narrow ones, reversing included', () => {
  const at = HW - 0.5; // centre this far from the edge…
  assert.equal(computeRumble(ride({ lat: at, vehicleHalfWidth: 0.35 })), null,
    '…a bike (half-width 0.35 m) is still fully on the asphalt here');
  assert.ok(computeRumble(ride({ lat: at, vehicleHalfWidth: 1.25 })),
    '…while a coach (half-width 1.25 m) is already on the strip');
  assert.ok(computeRumble(ride({ lat: at, speed: -20 })),
    'reversing over the edge rattles just the same');
  assert.ok(RUMBLE.fullSpeedMps > RUMBLE.minSpeedMps && RUMBLE.fullDepthM > 0,
    'constants are sane');
});
