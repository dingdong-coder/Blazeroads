// tests/trafficLights.test.js — traffic beam/lamp glow logic
// (src/vehicle/trafficLights.js): beams that carry far for oncoming
// cars after dark and stay off in clear daylight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  trafficGlow, beamOpacity, lampGlow,
  BEAM_RANGE_ONCOMING_M, BEAM_RANGE_FOLLOWING_M, LAMP_RANGE_ONCOMING_M,
} from '../src/vehicle/trafficLights.js';

test('trafficGlow: full after dark, faint at noon, murk lifts it', () => {
  const night = trafficGlow({ timeOfDay: 'night', weather: 'clear' });
  const sunset = trafficGlow({ timeOfDay: 'sunset', weather: 'clear' });
  const sunrise = trafficGlow({ timeOfDay: 'sunrise', weather: 'clear' });
  const noon = trafficGlow({ timeOfDay: 'midday', weather: 'clear' });
  assert.ok(night >= sunset && sunset > sunrise && sunrise > noon, 'darker scene → stronger lamps');
  assert.equal(night, 1, 'night lamps at full glow');
  assert.ok(noon <= 0.15, 'clear midday lamps barely on');
  assert.ok(trafficGlow({ timeOfDay: 'midday', weather: 'cloudy' }) > noon, 'cloudy murk lifts the glow');
  assert.equal(trafficGlow({ timeOfDay: 'night', weather: 'cloudy' }), 1, 'glow never exceeds 1');
});

test('trafficGlow: unknown scenes fall back sanely and never throw', () => {
  assert.ok(trafficGlow({}) >= 0 && trafficGlow({}) <= 0.15);
  assert.ok(trafficGlow(null) >= 0 && trafficGlow(null) <= 1);
  assert.ok(trafficGlow(undefined) >= 0);
  assert.ok(trafficGlow({ timeOfDay: 'brunch' }) >= 0 && trafficGlow({ timeOfDay: 'brunch' }) <= 1);
});

test('beamOpacity: oncoming beams carry far, following beams are spill only', () => {
  const oncomingFar = beamOpacity({ glow: 1, distanceM: 150, oncoming: true });
  const followingFar = beamOpacity({ glow: 1, distanceM: 150, oncoming: false });
  assert.ok(oncomingFar > 0.3, `oncoming beam still reads at 150 m (got ${oncomingFar})`);
  assert.equal(followingFar, 0, 'same-direction beam has faded out by 150 m');
  const oncomingNear = beamOpacity({ glow: 1, distanceM: 20, oncoming: true });
  const followingNear = beamOpacity({ glow: 1, distanceM: 20, oncoming: false });
  assert.equal(oncomingNear, 1, 'close oncoming beam at full strength');
  assert.ok(followingNear > 0.3 && followingNear < oncomingNear,
    'close following beam is visible spill, dimmer than oncoming');
});

test('beamOpacity: fades monotonically with distance and dies at its range', () => {
  let prev = Infinity;
  for (const d of [0, 40, 80, 120, 160, 200, BEAM_RANGE_ONCOMING_M]) {
    const v = beamOpacity({ glow: 1, distanceM: d, oncoming: true });
    assert.ok(v <= prev, `monotone at ${d} m: ${v} <= ${prev}`);
    assert.ok(v >= 0 && v <= 1);
    prev = v;
  }
  assert.equal(beamOpacity({ glow: 1, distanceM: BEAM_RANGE_ONCOMING_M, oncoming: true }), 0);
  assert.equal(beamOpacity({ glow: 1, distanceM: BEAM_RANGE_FOLLOWING_M, oncoming: false }), 0);
  assert.equal(beamOpacity({ glow: 1, distanceM: 500, oncoming: true }), 0);
});

test('beam/lamp glow scale with the scene glow and handle bad input', () => {
  assert.ok(beamOpacity({ glow: 0.5, distanceM: 10, oncoming: true }) <
    beamOpacity({ glow: 1, distanceM: 10, oncoming: true }), 'dimmer scene, dimmer beam');
  assert.ok(beamOpacity({ glow: 0, distanceM: 10, oncoming: true }) === 0, 'lamps off → no beam');
  assert.ok(beamOpacity({ glow: 0.1, distanceM: 10, oncoming: true }) <= 0.11, 'noon beam essentially off');
  assert.equal(beamOpacity(null), 0);
  assert.equal(beamOpacity({ glow: NaN, distanceM: 10, oncoming: true }), 0);
  assert.equal(beamOpacity({ glow: 1, distanceM: NaN, oncoming: true }), 0);
  assert.equal(beamOpacity({ glow: 5, distanceM: -30, oncoming: true }), 1, 'clamped & sign-agnostic');
  assert.equal(lampGlow(null), 0);
  assert.equal(lampGlow({ glow: 1, distanceM: NaN, oncoming: true }), 0);
});

test('lampGlow: lenses stay readable beyond the beam range', () => {
  const beyondBeam = beamOpacity({ glow: 1, distanceM: BEAM_RANGE_ONCOMING_M + 40, oncoming: true });
  const lamp = lampGlow({ glow: 1, distanceM: BEAM_RANGE_ONCOMING_M + 40, oncoming: true });
  assert.equal(beyondBeam, 0, 'beam cone gone past its range');
  assert.ok(lamp > 0.15, `oncoming lamps still announced at ${BEAM_RANGE_ONCOMING_M + 40} m (got ${lamp})`);
  assert.equal(lampGlow({ glow: 1, distanceM: LAMP_RANGE_ONCOMING_M, oncoming: true }), 0);
  assert.ok(lampGlow({ glow: 1, distanceM: 200, oncoming: false }) <
    lampGlow({ glow: 1, distanceM: 200, oncoming: true }), 'oncoming lamps outlast following lamps');
  assert.equal(lampGlow({ glow: 1, distanceM: 10, oncoming: false }), 1, 'both lamps full strength up close');
  assert.equal(lampGlow({ glow: 1, distanceM: 10, oncoming: true }), 1);
});
