// Windscreen rain & snow (windscreen.js): droplets bead up in rain,
// snow settles slower, automatic wipers sweep the glass clear on a
// schedule that hurries as coverage builds, airflow and tunnels dry
// it, and the bike (no windscreen) never collects anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WINDSCREEN,
  windscreenAssistCap,
  windscreenMode,
  createWindscreenTracker,
} from '../src/vehicle/windscreen.js';

const step = (tracker, input, seconds, dt = 1 / 60) => {
  let snap = tracker.state;
  for (let t = 0; t < seconds; t += dt) snap = tracker.update({ dt, ...input });
  return snap;
};

test('rain beads coverage up within seconds at a standstill', () => {
  const tracker = createWindscreenTracker();
  assert.equal(tracker.state.coverage, 0);
  const snap = step(tracker, { precipitation: 'rain', speedMps: 0 }, 3);
  assert.ok(snap.coverage > WINDSCREEN.mildLevel, `coverage ${snap.coverage}`);
  assert.equal(snap.kind, 'rain');
  assert.ok(['intermittent', 'low', 'high'].includes(snap.mode), `mode ${snap.mode}`);
});

test('wipers sweep on schedule and leave the glass mostly clear', () => {
  const tracker = createWindscreenTracker();
  let sawWiping = false;
  let maxCoverage = 0;
  let snap;
  for (let t = 0; t < 30; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, precipitation: 'rain', speedMps: 0 });
    sawWiping ||= snap.wiping;
    maxCoverage = Math.max(maxCoverage, snap.coverage);
  }
  assert.ok(sawWiping, 'the wipers swept at some point in half a minute of rain');
  assert.ok(maxCoverage > WINDSCREEN.triggerRain,
    `coverage built past the trigger before sweeping (${maxCoverage})`);
  // Right after a sweep the residual is a fraction of what it was.
  // (Peak coverage, not an endpoint: a sweep may land mid-window.)
  const tracker2 = createWindscreenTracker();
  let covered = 0;
  let after = tracker2.state;
  for (let t = 0; t < 6; t += 1 / 60) {
    after = tracker2.update({ dt: 1 / 60, precipitation: 'rain', speedMps: 0 });
    covered = Math.max(covered, after.coverage);
  }
  assert.ok(covered > 0.3, `covered glass before the sweep (${covered})`);
  for (let t = 0; t < 4 && !after.wiping; t += 1 / 60) {
    after = tracker2.update({ dt: 1 / 60, precipitation: 'rain', speedMps: 0 });
    covered = Math.max(covered, after.coverage);
  }
  for (let t = 0; t < 1.5 && after.wiping; t += 1 / 60) {
    after = tracker2.update({ dt: 1 / 60, precipitation: 'rain', speedMps: 0 });
  }
  assert.equal(after.wiping, false, 'the sweep finished and parked');
  assert.ok(after.coverage < covered * 0.6,
    `sweep cleared most of it (${covered} -> ${after.coverage})`);
  assert.equal(after.wiperAngleDeg, WINDSCREEN.parkAngleDeg, 'blade parks low');
});

test('wiper angle travels from park to full sweep and back', () => {
  assert.equal(windscreenMode(0.9, 'rain', false), 'high');
  assert.equal(windscreenMode(0.5, 'rain', false), 'low');
  assert.equal(windscreenMode(0.3, 'rain', false), 'intermittent');
  assert.equal(windscreenMode(0, null, false), 'off');
  const tracker = createWindscreenTracker();
  let peak = WINDSCREEN.parkAngleDeg;
  step(tracker, { precipitation: 'rain', speedMps: 0 }, 6);
  for (let t = 0; t < 3; t += 1 / 60) {
    const snap = tracker.update({ dt: 1 / 60, precipitation: 'rain', speedMps: 0 });
    peak = Math.max(peak, snap.wiperAngleDeg);
    assert.ok(snap.wiperAngleDeg >= WINDSCREEN.parkAngleDeg
      && snap.wiperAngleDeg <= WINDSCREEN.sweepAngleDeg, `angle in range (${snap.wiperAngleDeg})`);
  }
  assert.ok(peak > 40, `blade reached near full sweep (${peak}°)`);
});

test('snow settles slower and smears more than rain', () => {
  const rain = step(createWindscreenTracker(), { precipitation: 'rain', speedMps: 0 }, 2);
  const snow = step(createWindscreenTracker(), { precipitation: 'snow', speedMps: 0 }, 2);
  assert.ok(snow.coverage > 0 && snow.coverage < rain.coverage,
    `snow ${snow.coverage} trails rain ${rain.coverage}`);
  assert.equal(snow.kind, 'snow');
  assert.ok(WINDSCREEN.snowResidual > WINDSCREEN.rainResidual, 'snow leaves the bigger smear');
  assert.ok(WINDSCREEN.snowSweepS > WINDSCREEN.rainSweepS, 'snow sweeps slower');
});

test('airflow at pace and tunnels clear the glass; clear skies dry it', () => {
  // Peak coverage over the window: endpoints depend on sweep phase.
  const peak = (input, seconds) => {
    const tracker = createWindscreenTracker();
    let max = 0;
    for (let t = 0; t < seconds; t += 1 / 60) {
      max = Math.max(max, tracker.update({ dt: 1 / 60, ...input }).coverage);
    }
    return max;
  };
  const fastPeak = peak({ precipitation: 'rain', speedMps: 30 }, 10);
  const stillPeak = peak({ precipitation: 'rain', speedMps: 0 }, 10);
  assert.ok(fastPeak < stillPeak,
    `airflow holds coverage down (${fastPeak} vs ${stillPeak})`);
  assert.ok(fastPeak < WINDSCREEN.strongLevel, `fast glass never buries (${fastPeak})`);
  const drying = createWindscreenTracker();
  step(drying, { precipitation: 'rain', speedMps: 0 }, 5);
  const before = drying.state.coverage;
  const tunnel = step(drying, { precipitation: 'rain', speedMps: 0, inTunnel: true }, 4);
  assert.ok(tunnel.coverage < before, `the bore shelters and dries (${before} -> ${tunnel.coverage})`);
  assert.equal(tunnel.wiping, false, 'no wipers sweeping in the bore');
  const dried = step(drying, { precipitation: 'none', speedMps: 25 }, 8);
  assert.ok(dried.coverage < tunnel.coverage, 'dry air at pace finishes the job');
  assert.ok(dried.coverage < WINDSCREEN.mildLevel, `glass clear again (${dried.coverage})`);
});

test('the bike has no windscreen to cover, and tunnels never gather', () => {
  const bike = step(createWindscreenTracker(),
    { precipitation: 'rain', speedMps: 0, hasWindscreen: false }, 10);
  assert.equal(bike.coverage, 0);
  assert.equal(bike.mode, 'off');
  const bore = step(createWindscreenTracker(),
    { precipitation: 'snow', speedMps: 0, inTunnel: true }, 10);
  assert.equal(bore.coverage, 0, 'a sheltered glass gathers nothing');
});

test('windscreenAssistCap: full pace while clear, eased when buried', () => {
  assert.equal(windscreenAssistCap(0, 30), 30);
  assert.equal(windscreenAssistCap(WINDSCREEN.strongLevel, 30), 30, 'a beaded glass asks for nothing');
  const capped = windscreenAssistCap(1, 30);
  assert.ok(Math.abs(capped - 25.5) < 0.01, `buried glass eases off 15% (${capped})`);
  assert.ok(windscreenAssistCap(0.8, 30) > capped && windscreenAssistCap(0.8, 30) < 30);
  assert.equal(windscreenAssistCap(1, 11), 10, 'the 10 m/s floor holds');
  assert.equal(windscreenAssistCap(1, -5), -5, 'garbage cruise passes through untouched');
});

test('tracker: reset clears the glass and garbage never throws', () => {
  const tracker = createWindscreenTracker();
  let peakCoverage = 0;
  for (let t = 0; t < 6; t += 1 / 60) {
    peakCoverage = Math.max(peakCoverage,
      tracker.update({ dt: 1 / 60, precipitation: 'rain', speedMps: 0 }).coverage);
  }
  assert.ok(peakCoverage > 0.3, `glass covered before reset (${peakCoverage})`);
  assert.equal(tracker.reset().coverage, 0);
  assert.equal(tracker.state.mode, 'off');
  for (const bad of [null, undefined, 42, {}, { dt: 'x' }, { dt: -1 }, { dt: NaN }]) {
    const snap = tracker.update(bad);
    assert.ok(snap.coverage >= 0 && snap.coverage <= 1, `input ${JSON.stringify(bad)}`);
  }
  // A hitch must not dump minutes of weather on the glass at once.
  const held = tracker.update({ dt: 30, precipitation: 'rain', speedMps: 0 });
  assert.ok(held.coverage < 0.1, `a 30 s hitch still only beads one clamped step (${held.coverage})`);
});
