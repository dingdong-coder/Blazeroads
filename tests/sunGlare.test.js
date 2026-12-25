// Low-sun glare (sunGlare.js): driving into a sunrise/sunset washes
// the windscreen out, names it on the HUD and slows the assists;
// turning away, noon, night and tunnels clear it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SUN_GLARE,
  computeSunGlare,
  glareAssistCap,
  createSunGlareTracker,
} from '../src/world/sunGlare.js';

// Heading 0 faces -Z (forward = (-sin0, -cos0) = (0,-1)); a sun dead
// ahead at dawn sits low toward -Z.
const DAWN_AHEAD = { x: 0.15, y: 0.16, z: -0.98 };

test('computeSunGlare: nose into a low bright sun is a strong wash', () => {
  const g = computeSunGlare({ heading: 0, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  assert.ok(g.strength > SUN_GLARE.strongLevel, `strength ${g.strength}`);
  assert.equal(g.level, 'strong');
  assert.ok(g.ahead > 0.95, 'dead ahead reads aligned');
  assert.ok(Math.abs(g.side) < 0.3, 'dead ahead has almost no side');
});

test('computeSunGlare: sun astern or abeam leaves the windscreen clear', () => {
  const astern = computeSunGlare({ heading: Math.PI, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  assert.equal(astern.strength, 0, 'sun behind the car glares at nobody');
  assert.ok(astern.ahead < -0.9);
  const abeam = computeSunGlare({ heading: Math.PI / 2, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  assert.ok(abeam.strength < SUN_GLARE.mildLevel, `abeam ${abeam.strength} stays under the mild band`);
});

test('computeSunGlare: side names which edge of the view the sun sits on', () => {
  // Steering right decreases θ, so heading −0.5 turns the nose right
  // of the sun and the sun reports on the left of the view; heading
  // +0.5 turns left of it and the sun reports on the right.
  const left = computeSunGlare({ heading: -0.5, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  assert.ok(left.side < -0.3, `sun left of view (side ${left.side})`);
  const right = computeSunGlare({ heading: 0.5, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  assert.ok(right.side > 0.3, `sun right of view (side ${right.side})`);
  assert.ok(left.strength > 0 && right.strength > 0, 'off-centre still glares');
});

test('computeSunGlare: midday height and night dimness never glare', () => {
  const noon = computeSunGlare({ heading: 0, sunDir: { x: 0.28, y: 0.82, z: -0.5 }, sunIntensity: 2.8 });
  assert.equal(noon.strength, 0, 'a high sun shines over the windscreen, not into it');
  const night = computeSunGlare({ heading: 0, sunDir: { x: -0.4, y: 0.66, z: -0.6 }, sunIntensity: 0.35 });
  assert.equal(night.strength, 0, 'moonlight at 0.35 intensity washes nothing out');
  const below = computeSunGlare({ heading: 0, sunDir: { x: 0, y: -0.2, z: -0.98 }, sunIntensity: 3 });
  assert.equal(below.strength, 0, 'a sun below the horizon glares at no one');
});

test('computeSunGlare: cloud-dulled sun and tunnels clear the wash', () => {
  const dull = computeSunGlare({ heading: 0, sunDir: DAWN_AHEAD, sunIntensity: 0.5 });
  assert.ok(dull.strength < SUN_GLARE.mildLevel, `dulled sun ${dull.strength} under the mild band`);
  const tunnel = computeSunGlare({ heading: 0, sunDir: DAWN_AHEAD, sunIntensity: 2.2, inTunnel: true });
  assert.equal(tunnel.strength, 0, 'no sky inside a bore, no glare');
  assert.ok(tunnel.ahead > 0.9, '…but the geometry is still reported honestly');
});

test('computeSunGlare: garbage never throws and reads clear', () => {
  for (const bad of [null, undefined, 42, {}, { heading: 0 }, { sunDir: null },
    { heading: 'x', sunDir: DAWN_AHEAD }, { heading: 0, sunDir: { x: NaN, y: 0, z: 0 } },
    { heading: 0, sunDir: { x: 0, y: 0, z: 0 } }]) {
    assert.equal(computeSunGlare(bad).strength, 0, `input ${JSON.stringify(bad)}`);
  }
  // An unnormalised sunDir is normalised, not trusted.
  const big = computeSunGlare({ heading: 0, sunDir: { x: 0, y: 1.6, z: -9.8 }, sunIntensity: 2.2 });
  assert.ok(big.strength > SUN_GLARE.strongLevel, 'scaled sunDir still glares');
  const overhead = computeSunGlare({ heading: 0, sunDir: { x: 0, y: 1, z: 0 }, sunIntensity: 3 });
  assert.equal(overhead.strength, 0, 'sun directly overhead has no heading to face');
});

test('glareAssistCap: full pace in the clear, eased off in the wash', () => {
  assert.equal(glareAssistCap(0, 30), 30);
  assert.equal(glareAssistCap(SUN_GLARE.mildLevel, 30), 30, 'faint glare asks for nothing');
  const capped = glareAssistCap(1, 30);
  assert.ok(capped < 30, 'full wash costs the assist pace');
  assert.ok(Math.abs(capped - 24) < 0.01, `full wash eases off 20% (${capped})`);
  assert.ok(glareAssistCap(0.5, 30) > capped && glareAssistCap(0.5, 30) < 30, 'part wash, part pace');
  assert.equal(glareAssistCap(1, 11), 10, 'the 10 m/s floor holds');
  assert.equal(glareAssistCap(1, -5), -5, 'garbage cruise passes through untouched');
});

test('tracker: blooms smoothly into the sun and fades turning away', () => {
  const tracker = createSunGlareTracker();
  assert.equal(tracker.state.strength, 0);
  let snap;
  // Two seconds driving into the dawn: the wash builds, no strobe.
  for (let t = 0; t < 2; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, heading: 0, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  }
  assert.ok(snap.strength > SUN_GLARE.strongLevel, `bloomed to ${snap.strength}`);
  const afterOneStep = tracker.update({ dt: 1 / 60, heading: 0, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  assert.ok(afterOneStep.strength <= 1, 'strength never overshoots');
  // A bend takes the nose off the sun: within a second the wash is gone.
  for (let t = 0; t < 1; t += 1 / 60) {
    snap = tracker.update({ dt: 1 / 60, heading: Math.PI, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  }
  assert.ok(snap.strength < SUN_GLARE.mildLevel, `faded to ${snap.strength} with the sun astern`);
  // A hitch must not snap the tally.
  const held = tracker.update({ dt: 5, heading: 0, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  assert.ok(held.strength > snap.strength && held.strength < 0.65,
    `a 5 s hitch still only blooms one clamped step (${held.strength})`);
});

test('tracker: reset clears the windscreen and garbage never throws', () => {
  const tracker = createSunGlareTracker();
  for (let t = 0; t < 120; t += 1 / 60) {
    tracker.update({ dt: 1 / 60, heading: 0, sunDir: DAWN_AHEAD, sunIntensity: 2.2 });
  }
  assert.ok(tracker.state.strength > 0.5);
  assert.equal(tracker.reset().strength, 0);
  assert.equal(tracker.state.level, 'none');
  for (const bad of [null, undefined, 42, {}, { dt: 'x' }, { dt: -1 }, { dt: NaN }]) {
    assert.equal(tracker.update(bad).strength, 0, `input ${JSON.stringify(bad)} leaves the tally alone`);
  }
});
