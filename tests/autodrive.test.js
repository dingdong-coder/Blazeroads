// tests/autodrive.test.js — autodrive lane-keeping + traffic following
// (src/vehicle/autodrive.js). Stub road runs due north: sampleAt(s) is at
// (0, -s) heading 0, so lateral offset = x and ahead = larger s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAutodrive } from '../src/vehicle/autodrive.js';

const road = {
  sampleAt: (s) => ({ s, x: 0, z: -s, heading: 0, rightX: 1, rightZ: 0, curv: 0, slope: 0 }),
  widthAt: () => 3.6,
  nearest: (x, z) => ({ s: -z, x: 0, z, heading: 0, lat: x }),
};

// Player at s=100 in the right-hand traffic lane (lat 1.75), doing 20 m/s.
const player = (overrides = {}) => ({
  x: 1.75, z: -100, heading: 0, speed: 20, yawRate: 0, s: 100, ...overrides,
});
const CRUISE = { cruiseSpeed: 23 };
const leader = (overrides = {}) => ({
  s: 130, lane: 1.75, dir: 1, speed: 12, length: 4.6, ...overrides,
});

test('autodrive: aims for the right-hand lane, not the centreline', () => {
  // From the centreline the pursuit target sits 1.75 m to the right, so the
  // car is steered right (+1 = right) toward its own lane.
  const centred = computeAutodrive(player({ x: 0 }), road, CRUISE);
  assert.ok(centred.steer > 0.05, `expected rightward steer from centre, got ${centred.steer}`);

  // Already in the lane: essentially no steering demand on a straight road.
  const inLane = computeAutodrive(player(), road, CRUISE);
  assert.ok(Math.abs(inLane.steer) < 0.05, `expected ~no steer in lane, got ${inLane.steer}`);

  // laneOffset: 0 preserves the old centreline pursuit.
  const centre = computeAutodrive(player(), road, { ...CRUISE, laneOffset: 0 });
  assert.ok(centre.steer < -0.05, `expected leftward steer toward centre, got ${centre.steer}`);
});

test('autodrive: follows a slower same-direction leader at a comfortable gap', () => {
  // Bumper gap = 30 − 4.6 = 25.4 m; desired ≈ 8 + 12·0.9 = 18.8 m, so the
  // follow cap (12 + (25.4−18.8)·0.4 ≈ 14.6 m/s) is below cruise.
  const out = computeAutodrive(player(), road, { ...CRUISE, traffic: [leader()] });
  assert.equal(out.following, true);
  assert.ok(Math.abs(out.followGapM - 25.4) < 0.01, `gap ${out.followGapM}`);
  assert.ok(out.targetSpeed > 13 && out.targetSpeed < 16.5,
    `expected follow-capped speed ≈14.6, got ${out.targetSpeed}`);
  assert.ok(out.targetSpeed < CRUISE.cruiseSpeed, 'slower than cruise');
});

test('autodrive: closing on a leader eases off well below its speed', () => {
  // Bumper gap ≈ 7.4 m at leader speed 12 m/s: follow cap ≈ 7.4 m/s — the
  // car brakes gently toward the desired gap instead of tailgating through.
  const out = computeAutodrive(player(), road, { ...CRUISE, traffic: [leader({ s: 112 })] });
  assert.equal(out.following, true);
  assert.ok(out.targetSpeed < 9, `expected target < 9 m/s, got ${out.targetSpeed}`);
});

test('autodrive: a faster leader ahead does not slow the car below cruise', () => {
  const out = computeAutodrive(player(), road, {
    ...CRUISE, traffic: [leader({ speed: 30 })],
  });
  assert.equal(out.targetSpeed, CRUISE.cruiseSpeed);
  assert.equal(out.following, false);
});

test('autodrive: no following for oncoming, other-lane, behind or distant cars', () => {
  const cases = [
    leader({ dir: -1 }),            // oncoming
    leader({ lane: -1.75 }),        // opposite lane
    leader({ s: 95 }),              // behind us
    leader({ s: 400 }),             // far beyond the follow range
    leader({ s: 104 }),             // already alongside (gap < 0)
  ];
  for (const car of cases) {
    const out = computeAutodrive(player(), road, { ...CRUISE, traffic: [car] });
    assert.equal(out.following, false, JSON.stringify(car));
    assert.equal(out.followGapM, null, JSON.stringify(car));
    assert.equal(out.targetSpeed, CRUISE.cruiseSpeed, JSON.stringify(car));
  }
});

test('autodrive: picks the nearest relevant leader', () => {
  const out = computeAutodrive(player(), road, {
    ...CRUISE,
    traffic: [leader({ s: 150, speed: 20 }), leader({ s: 120, speed: 10 })],
  });
  assert.equal(out.following, true);
  assert.ok(Math.abs(out.followGapM - 15.4) < 0.01, `nearest gap, got ${out.followGapM}`);
});

test('autodrive overtake: pulls out into the clear left lane to pass a slower leader', () => {
  const out = computeAutodrive(player(), road, { ...CRUISE, traffic: [leader()], allowOvertake: true });
  assert.equal(out.overtaking, true);
  // In the right lane with the pursuit target now on the left, the car is
  // steered left (negative steer) toward the overtaking lane.
  assert.ok(out.steer < -0.05, `expected leftward steer into the pass, got ${out.steer}`);
});

test('autodrive overtake: disabled unless allowOvertake is set (autosteer/autospeed unchanged)', () => {
  const out = computeAutodrive(player(), road, { ...CRUISE, traffic: [leader()] });
  assert.equal(out.overtaking, false);
  assert.equal(out.following, true); // still follows, as before
});

test('autodrive overtake: an oncoming car in the window blocks pulling out', () => {
  const oncoming = { s: 220, lane: -1.75, dir: -1, speed: 20, length: 4.6 };
  const out = computeAutodrive(player(), road, { ...CRUISE, traffic: [leader(), oncoming], allowOvertake: true });
  assert.equal(out.overtaking, false);
  assert.equal(out.following, true); // keeps following instead
});

test('autodrive overtake: a car already using the left lane blocks pulling out', () => {
  const passing = { s: 140, lane: -1.75, dir: 1, speed: 18, length: 4.6 };
  const out = computeAutodrive(player(), road, { ...CRUISE, traffic: [leader(), passing], allowOvertake: true });
  assert.equal(out.overtaking, false);
});

test('autodrive overtake: no pass when cruise barely beats the leader', () => {
  const out = computeAutodrive(player(), road, {
    cruiseSpeed: 13, traffic: [leader()], allowOvertake: true,
  });
  assert.equal(out.overtaking, false);
});

test('autodrive overtake: a sharp bend ahead blocks initiation', () => {
  const bendyRoad = {
    ...road,
    sampleAt: (s) => ({ s, x: 0, z: -s, heading: 0, rightX: 1, rightZ: 0, curv: 0.02, slope: 0 }),
  };
  // vCurve = sqrt(2 / 0.02) = 10 m/s — below the leader's 12, so no pass.
  const out = computeAutodrive(player(), bendyRoad, { ...CRUISE, traffic: [leader()], allowOvertake: true });
  assert.equal(out.overtaking, false);
});

test('autodrive overtake: a committed pass alongside finishes despite new oncoming traffic', () => {
  const oncoming = { s: 220, lane: -1.75, dir: -1, speed: 20, length: 4.6 };
  const out = computeAutodrive(player({ x: -1.75 }), road, {
    ...CRUISE, traffic: [leader({ s: 102 }), oncoming], allowOvertake: true,
  });
  assert.equal(out.overtaking, true);
});

test('autodrive overtake: returns to the right lane once the leader is clear behind', () => {
  const out = computeAutodrive(player({ x: -1.75 }), road, {
    ...CRUISE, traffic: [leader({ s: 82 })], allowOvertake: true,
  });
  assert.equal(out.overtaking, false);
  // Pursuit target is back in the right lane: steer right from the left lane.
  assert.ok(out.steer > 0.05, `expected rightward steer back to lane, got ${out.steer}`);
});

test('autodrive overtake: an explicit laneOffset always wins over passing', () => {
  const out = computeAutodrive(player(), road, {
    ...CRUISE, traffic: [leader()], allowOvertake: true, laneOffset: 0,
  });
  assert.equal(out.overtaking, false);
});

test('autodrive: without traffic data the behaviour is unchanged, fields present', () => {
  const out = computeAutodrive(player(), road, CRUISE);
  assert.equal(out.targetSpeed, CRUISE.cruiseSpeed);
  assert.equal(out.following, false);
  assert.equal(out.followSpeed, null);
  assert.equal(out.followGapM, null);
});

test('autodrive: stopped behind a stopped leader does not pull away through it', () => {
  const out = computeAutodrive(player({ speed: 0 }), road, {
    ...CRUISE, traffic: [leader({ s: 112, speed: 0 })],
  });
  assert.equal(out.following, true);
  assert.ok(out.targetSpeed < 3, `expected near-stop target, got ${out.targetSpeed}`);
});
