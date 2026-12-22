// tests/reflectors.test.js — road-stud layout + glow logic
// (src/world/reflectors.js): studs on a fixed global grid tracing the
// edge lines, glowing after dark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  reflectorLayout, reflectorGlow,
  REFLECTOR_SPACING_M, CENTRE_STUD_EVERY, EDGE_INSET_FRACTION,
} from '../src/world/reflectors.js';

const HW = 3.5;
const at = (s) => HW;

test('reflectors: studs sit on the global grid along both edges, centre amber sparser', () => {
  const studs = reflectorLayout(5, 130, at);
  assert.ok(studs.length > 0);
  for (const st of studs) {
    assert.equal(st.s % REFLECTOR_SPACING_M, 0, `s=${st.s} on the ${REFLECTOR_SPACING_M} m grid`);
    assert.ok(st.s >= 5 && st.s <= 130);
  }
  const left = studs.filter((s) => s.kind === 'left');
  const right = studs.filter((s) => s.kind === 'right');
  const centre = studs.filter((s) => s.kind === 'centre');
  assert.equal(left.length, right.length);
  assert.ok(Math.abs(left[0].lat + HW * EDGE_INSET_FRACTION) < 1e-9, 'left studs on the left paint line');
  assert.ok(Math.abs(right[0].lat - HW * EDGE_INSET_FRACTION) < 1e-9, 'right studs on the right paint line');
  assert.ok(centre.every((s) => s.lat === 0), 'centre studs on the centreline');
  assert.ok(centre.length < left.length, 'centre studs are sparser than edge studs');
  assert.equal(centre.length * CENTRE_STUD_EVERY >= left.length - CENTRE_STUD_EVERY, true);
});

test('reflectors: rebuilding a shifted window never moves a stud (no swimming)', () => {
  const a = reflectorLayout(0, 400, at);
  const b = reflectorLayout(137, 537, at);
  const key = (list) => new Set(list.map((s) => `${s.s}:${s.kind}`));
  const ka = key(a); const kb = key(b);
  for (const k of kb) {
    if (Number(k.split(':')[0]) < 400) assert.ok(ka.has(k), `${k} present in both windows`);
  }
  // Edge studs from the shifted window land exactly on the first window's.
  const aRight = a.filter((s) => s.kind === 'right').map((s) => s.s);
  const bRight = b.filter((s) => s.kind === 'right' && s.s < 400).map((s) => s.s);
  assert.deepEqual(bRight, aRight.filter((s) => s >= 137));
});

test('reflectors: edge studs follow a varying road width, narrow roads stay sane', () => {
  const studs = reflectorLayout(0, 200, (s) => 3 + Math.sin(s / 50));
  for (const st of studs) {
    if (st.kind === 'centre') continue;
    const hw = 3 + Math.sin(st.s / 50);
    assert.ok(Math.abs(Math.abs(st.lat) - Math.max(0.4, hw * EDGE_INSET_FRACTION)) < 1e-9);
  }
  const narrow = reflectorLayout(0, 24, () => 0.3);
  assert.ok(narrow.every((s) => Math.abs(s.lat) <= 0.4), 'tiny widths clamp to a sane inset');
});

test('reflectors: invalid windows and bad width callbacks yield no studs, never throw', () => {
  assert.deepEqual(reflectorLayout(10, 10, at), []);
  assert.deepEqual(reflectorLayout(20, 10, at), []);
  assert.deepEqual(reflectorLayout(NaN, 100, at), []);
  assert.deepEqual(reflectorLayout(0, 100, null), []);
  assert.deepEqual(reflectorLayout(0, 100, () => { throw new Error('boom'); }), []);
  assert.deepEqual(reflectorLayout(0, 24, () => NaN), []);
  assert.deepEqual(reflectorLayout(0, 24, () => 0), []);
});

test('reflectors: glow peaks after dark, lifts in murk and headlights, stays faint at noon', () => {
  const night = reflectorGlow({ timeOfDay: 'night', weather: 'clear' });
  const sunset = reflectorGlow({ timeOfDay: 'sunset', weather: 'clear' });
  const sunrise = reflectorGlow({ timeOfDay: 'sunrise', weather: 'clear' });
  const noon = reflectorGlow({ timeOfDay: 'midday', weather: 'clear' });
  assert.ok(night >= sunset && sunset > sunrise && sunrise > noon, 'darker scene → brighter studs');
  assert.equal(night, 1, 'night studs at full glow');
  assert.ok(noon <= 0.15, 'clear midday studs are just pale fittings');
  const cloudyNoon = reflectorGlow({ timeOfDay: 'midday', weather: 'cloudy' });
  assert.ok(cloudyNoon > noon, 'cloudy murk lifts the glow');
  const litNoon = reflectorGlow({ timeOfDay: 'midday', weather: 'clear', headlightsOn: true });
  assert.ok(litNoon > noon && litNoon <= 1, 'headlights make studs flare, capped at 1');
  assert.equal(reflectorGlow({ timeOfDay: 'night', weather: 'cloudy', headlightsOn: true }), 1);
  const mainSunrise = reflectorGlow({ timeOfDay: 'sunrise', weather: 'clear', headlightsOn: true, beamMode: 'main' });
  const dippedSunrise = reflectorGlow({ timeOfDay: 'sunrise', weather: 'clear', headlightsOn: true, beamMode: 'dipped' });
  assert.ok(mainSunrise > dippedSunrise, 'an effective main beam flares the studs harder than dipped');
  assert.ok(reflectorGlow({}) >= 0 && reflectorGlow({}) <= 1, 'unknown scene falls back sanely');
  assert.ok(reflectorGlow(null) >= 0 && reflectorGlow(null) <= 1);
});
