// tests/drafting.test.js — slipstream drafting (src/vehicle/drafting.js)
// plus its effect through vehicle dynamics (surface.draft).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeDraft, DRAFT_MAX_DRAG_CUT } from '../src/vehicle/drafting.js';
import { createVehicleState, stepVehicle } from '../src/vehicle/dynamics.js';

const DT = 1 / 60;
const SURFACE = { grip: 1, drag: 0, slope: 0, offroad: false, drivetrain: 'awd' };
const carAhead = (overrides = {}) => ({ s: 110, lane: 1.75, dir: 1, speed: 20, length: 4.6, ...overrides });
// Player centred at s=100 in the traffic lane, doing 25 m/s (≈90 km/h).
const player = (overrides = {}) => ({ s: 100, lat: 1.75, speed: 25, length: 4.6, ...overrides });

test('drafting: close behind, lined up, at speed → strong tow', () => {
  // Bumper gap = 10 − 4.6 = 5.4 m.
  const d = computeDraft(player(), [carAhead()]);
  assert.ok(d.strength > 0.85, `expected strength > 0.85, got ${d.strength}`);
  assert.ok(d.gapM > 4 && d.gapM < 7, `expected bumper gap ≈5.4m, got ${d.gapM}`);
  assert.equal(d.lateralM, 0);
});

test('drafting: fades with distance and lateral offset', () => {
  const far = computeDraft(player(), [carAhead({ s: 140 })]); // ≈35m bumper gap
  const near = computeDraft(player(), [carAhead()]);
  assert.ok(far.strength > 0 && far.strength < near.strength,
    `expected weaker tow far away (${far.strength} < ${near.strength})`);

  const aside = computeDraft(player(), [carAhead({ lane: 3.4 })]); // 1.65m offset
  assert.ok(aside.strength > 0 && aside.strength < near.strength,
    `expected weaker tow when offset (${aside.strength} < ${near.strength})`);

  const tooFar = computeDraft(player(), [carAhead({ s: 160 })]);
  assert.equal(tooFar.strength, 0, 'no tow beyond the wake');
  const wrongLane = computeDraft(player(), [carAhead({ lane: -1.75 })]);
  assert.equal(wrongLane.strength, 0, 'no tow from the opposite lane');
});

test('drafting: no tow from oncoming cars, cars behind, or at town speeds', () => {
  assert.equal(computeDraft(player(), [carAhead({ dir: -1 })]).strength, 0, 'oncoming car');
  assert.equal(computeDraft(player(), [carAhead({ s: 95 })]).strength, 0, 'car behind');
  assert.equal(computeDraft(player({ speed: 4 }), [carAhead()]).strength, 0, 'too slow for drag to matter');
  assert.equal(computeDraft(player({ speed: -5 }), [carAhead()]).strength, 0, 'reversing');
  assert.equal(computeDraft(null, [carAhead()]).strength, 0, 'no player');
  assert.equal(computeDraft(player(), []).strength, 0, 'no traffic');
  assert.equal(computeDraft(player(), [carAhead({ s: NaN })]).strength, 0, 'non-finite agent');
});

test('drafting: picks the best agent and reuses the out object', () => {
  const out = { strength: 9, gapM: 9, lateralM: 9 };
  const d = computeDraft(player(), [carAhead({ s: 150 }), carAhead(), carAhead({ dir: -1, s: 105 })], out);
  assert.equal(d, out, 'out object is reused (no per-step allocation)');
  assert.ok(d.strength > 0.85, `expected best-agent tow, got ${d.strength}`);
  assert.ok(DRAFT_MAX_DRAG_CUT > 0 && DRAFT_MAX_DRAG_CUT <= 0.6, 'drag cut is sane');
});

test('dynamics: drafting sheds aero drag — coasts further and out-accelerates', () => {
  const run = (draft, throttle, seconds = 3) => {
    const s = createVehicleState();
    s.speed = 30;
    s.vx = 0; s.vz = -30; s.heading = 0;
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      stepVehicle(s, { throttle, brake: 0, steer: 0, boost: false, handbrake: false }, DT, { ...SURFACE, draft });
    }
    return s.speed;
  };
  // Coasting at 108 km/h the tow sheds ~half the aero drag (engine
  // braking still dominates, so the gap is modest but unambiguous).
  assert.ok(run(1, 0) > run(0, 0) + 0.1,
    `expected draft coast (${run(1, 0).toFixed(1)}) > no-draft coast (${run(0, 0).toFixed(1)})`);
  // Under power toward the drag-limited top speed the gap is decisive:
  // halving aero drag raises the equilibrium speed by several m/s.
  assert.ok(run(1, 1, 12) > run(0, 1, 12) + 1,
    `expected draft top speed (${run(1, 1, 12).toFixed(1)}) > no-draft (${run(0, 1, 12).toFixed(1)})`);
  // Draft is clamped: absurd values behave like full draft, not magic thrust.
  assert.ok(Math.abs(run(99, 0) - run(1, 0)) < 0.01, 'draft clamps to 1');
});
