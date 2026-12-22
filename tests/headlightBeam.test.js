// tests/headlightBeam.test.js — player headlight beam logic
// (src/vehicle/headlightBeam.js): the off → dipped → main cycle, the
// main-beam profile, and auto-dip for oncoming / closely followed traffic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nextBeamMode, beamProfile, createBeamTracker,
  AUTO_DIP_ONCOMING_ENGAGE_M, AUTO_DIP_ONCOMING_RELEASE_M,
  AUTO_DIP_FOLLOWING_ENGAGE_M, AUTO_DIP_FOLLOWING_RELEASE_M,
} from '../src/vehicle/headlightBeam.js';

const agent = (s, dir, lane = 1.75, length = 4.6) => ({ s, lane, dir, speed: 20, length });

test('nextBeamMode cycles off → dipped → main → off and tolerates junk', () => {
  assert.equal(nextBeamMode('off'), 'dipped');
  assert.equal(nextBeamMode('dipped'), 'main');
  assert.equal(nextBeamMode('main'), 'off');
  assert.equal(nextBeamMode('brunch'), 'dipped'); // unknown counts as off
  assert.equal(nextBeamMode(undefined), 'dipped');
  assert.equal(nextBeamMode(null), 'dipped');
});

test('beamProfile: main is brighter, longer and narrower; off is dark', () => {
  const off = beamProfile('off');
  const dipped = beamProfile('dipped');
  const main = beamProfile('main');
  assert.equal(off.intensityScale, 0);
  assert.equal(dipped.intensityScale, 1);
  assert.equal(dipped.distanceScale, 1);
  assert.equal(dipped.angleScale, 1);
  assert.ok(main.intensityScale > 1.8 && main.intensityScale <= 2.5, `main intensity ×${main.intensityScale}`);
  assert.ok(main.distanceScale > 1.6, `main reach ×${main.distanceScale} (${main.rangeM} m nominal)`);
  assert.ok(main.angleScale < dipped.angleScale, 'main cone is narrower than dipped');
  assert.ok(main.rangeM > dipped.rangeM);
  // Callers get a copy: mutating it must not poison later calls.
  main.intensityScale = 99;
  assert.notEqual(beamProfile('main').intensityScale, 99);
  assert.deepEqual(beamProfile('nope'), beamProfile('off'));
});

test('tracker: requested settings pass through on an empty road', () => {
  const t = createBeamTracker();
  const base = { s: 1000, lat: 1.75, agents: [] };
  assert.equal(t.update({ ...base, requestedMode: 'off' }).mode, 'off');
  assert.equal(t.update({ ...base, requestedMode: 'dipped' }).mode, 'dipped');
  const main = t.update({ ...base, requestedMode: 'main' });
  assert.equal(main.mode, 'main');
  assert.equal(main.autoDipped, false);
  assert.equal(main.reason, null);
  assert.ok(main.intensityScale > 1);
});

test('tracker: main auto-dips for an oncoming car, with hysteresis', () => {
  const t = createBeamTracker();
  const at = (gapAhead) => ({
    requestedMode: 'main', s: 1000, lat: 1.75,
    agents: [agent(1000 + gapAhead + 4.6, -1, -1.75)],
  });
  // Beyond engage range the beam stays main…
  assert.equal(t.update(at(AUTO_DIP_ONCOMING_ENGAGE_M + 40)).mode, 'main');
  // …inside engage range it dips and says why…
  const dipped = t.update(at(120));
  assert.equal(dipped.mode, 'dipped');
  assert.equal(dipped.autoDipped, true);
  assert.equal(dipped.reason, 'oncoming');
  assert.ok(dipped.threatDistanceM < 130);
  assert.equal(dipped.intensityScale, 1, 'dipped out uses the dipped profile');
  // …stays dipped between engage and release (no flicker)…
  assert.equal(t.update(at(AUTO_DIP_ONCOMING_ENGAGE_M + 25)).autoDipped, true);
  // …and only restores past the release range.
  const restored = t.update(at(AUTO_DIP_ONCOMING_RELEASE_M + 10));
  assert.equal(restored.mode, 'main');
  assert.equal(restored.autoDipped, false);
});

test('tracker: an oncoming car abeam still holds the dip until clear behind', () => {
  const t = createBeamTracker();
  const base = { requestedMode: 'main', s: 1000, lat: 1.75 };
  assert.equal(t.update({ ...base, agents: [agent(1080, -1, -1.75)] }).autoDipped, true);
  // Just drawn abeam (agent s a few metres behind the player's nose):
  // still dipped while it is passing.
  assert.equal(t.update({ ...base, agents: [agent(1002, -1, -1.75)] }).autoDipped, true);
  // Well behind now: restore.
  assert.equal(t.update({ ...base, agents: [agent(950, -1, -1.75)] }).mode, 'main');
});

test('tracker: main auto-dips behind a close same-lane leader, not for a far or other-lane one', () => {
  const t = createBeamTracker();
  const base = { requestedMode: 'main', s: 1000, lat: 1.75 };
  const close = t.update({ ...base, agents: [agent(1000 + AUTO_DIP_FOLLOWING_ENGAGE_M - 5 + 4.6, 1, 1.75)] });
  assert.equal(close.autoDipped, true);
  assert.equal(close.reason, 'following');
  t.reset();
  // Same car, but in the other lane: the player's lane is clear.
  assert.equal(t.update({ ...base, agents: [agent(1030, 1, -1.75)] }).mode, 'main');
  // Same lane but beyond the following engage range: no dip.
  assert.equal(t.update({ ...base, agents: [agent(1000 + AUTO_DIP_FOLLOWING_RELEASE_M + 20 + 4.6, 1, 1.75)] }).mode, 'main');
});

test('tracker: dipping out, switching modes and reset all clear the hold', () => {
  const t = createBeamTracker();
  const oncoming = { s: 1100, lat: 1.75, agents: [agent(1150, -1, -1.75)] };
  assert.equal(t.update({ ...oncoming, requestedMode: 'main' }).autoDipped, true);
  // Selecting dipped/off clears the hold immediately.
  assert.equal(t.update({ ...oncoming, requestedMode: 'dipped' }).autoDipped, false);
  assert.equal(t.autoDipped, false);
  t.update({ ...oncoming, requestedMode: 'main' });
  assert.equal(t.autoDipped, true);
  t.reset();
  assert.equal(t.autoDipped, false);
  // A dipped request never reports itself as auto-dipped, however close traffic is.
  const res = t.update({ ...oncoming, requestedMode: 'dipped' });
  assert.equal(res.mode, 'dipped');
  assert.equal(res.reason, null);
});

test('tracker: invalid input never throws and degrades to off', () => {
  const t = createBeamTracker();
  assert.equal(t.update().mode, 'off');
  assert.equal(t.update(null).mode, 'off');
  assert.equal(t.update({ requestedMode: 'main', s: NaN, agents: 'junk' }).mode, 'main');
  assert.equal(t.update({ requestedMode: 'main', s: 0, agents: [null, {}, { s: 'x', dir: -1 }] }).mode, 'main');
  assert.equal(t.update({ requestedMode: 42 }).mode, 'off');
});
