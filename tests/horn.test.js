// tests/horn.test.js — horn reactions (src/vehicle/trafficFollow.js).
// A held horn startles the nearest same-direction car ahead in your lane
// (it pulls away above its cruise for a few seconds) and the nearest
// oncoming car ahead (it hugs the edge). Pure plain-data agents.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  stepTrafficAgents, applyHornReaction, effectiveCruiseMps, hornEdgeOffsetM,
  TRAFFIC_FOLLOW,
} from '../src/vehicle/trafficFollow.js';

const car = (overrides = {}) => ({
  s: 0, dir: 1, lane: 1.75, speed: 18, cruise: 18, length: 4.6, braking: false, ...overrides,
});
const honkAt = (s, lat = 1.75) => ({ s, lat, length: 4.6 });
function run(agents, seconds, dt = 1 / 60, honk = null) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    if (honk) applyHornReaction(agents, honk);
    stepTrafficAgents(agents, dt);
  }
  return agents;
}

test('horn: a same-direction car ahead pulls away above its cruise while honked at', () => {
  const leader = car({ s: 30, speed: 14, cruise: 14 });
  const agents = [leader];
  // Held horn from 25 m behind, freshly applied each frame.
  run(agents, 3.5, 1 / 60, honkAt(leader.s - 25));
  assert.ok(leader.speed > 14, `leader never pulled away: ${leader.speed}`);
  assert.ok(leader.speed <= effectiveCruiseMps(leader) + 1e-9, 'speed beyond boosted cruise');
  assert.ok(leader.hornT > 0, 'reaction timer should still be running under a held horn');
});

test('horn: the pull-away is temporary — cruise resumes once the honking stops', () => {
  const leader = car({ s: 30, speed: 14, cruise: 14 });
  const agents = [leader];
  run(agents, 1.5, 1 / 60, honkAt(leader.s - 25)); // honk for 1.5 s
  const boosted = leader.speed;
  run(agents, TRAFFIC_FOLLOW.hornDurationS + 2);
  assert.ok(boosted > 14.5, `expected a real boost, got ${boosted}`);
  assert.ok(Math.abs(leader.speed - 14) < 0.6, `did not settle back to cruise: ${leader.speed}`);
  assert.equal(leader.hornT, 0);
});

test('horn: only the nearest car in your lane reacts; far/behind/other-lane cars do not', () => {
  const near = car({ s: 30, speed: 14, cruise: 14 });
  const far = car({ s: 60, speed: 14, cruise: 14 });
  const behind = car({ s: -20, speed: 14, cruise: 14 });
  const otherLane = car({ s: 28, lane: -1.75, speed: 14, cruise: 14 });
  const agents = [near, far, behind, otherLane];
  const reacted = applyHornReaction(agents, honkAt(0));
  assert.equal(reacted, 1);
  assert.ok(near.hornT > 0);
  assert.equal(far.hornT || 0, 0, 'second car ahead must not react');
  assert.equal(behind.hornT || 0, 0, 'car behind the player must not react');
  assert.equal(otherLane.hornT || 0, 0, 'car in the other lane must not pull away');
});

test('horn: a honked-at follower still cannot drive through the car ahead of it', () => {
  // Platoon: slow leader, honked-at follower behind it. The follower's
  // boosted cruise must not override the follow gap / hard guard.
  const leader = car({ s: 85, speed: 11, cruise: 11 });
  const follower = car({ s: 30, speed: 20, cruise: 20 });
  const agents = [follower, leader];
  let minGap = Infinity;
  for (let t = 0; t < 8; t += 1 / 60) {
    applyHornReaction(agents, honkAt(follower.s - 18));
    stepTrafficAgents(agents, 1 / 60);
    const gap = (leader.s - follower.s) - (follower.length + leader.length) / 2;
    minGap = Math.min(minGap, gap);
  }
  assert.ok(minGap >= TRAFFIC_FOLLOW.hardGapM - 1e-9, `honked follower overlapped leader, gap ${minGap}`);
  assert.ok(Math.abs(follower.speed - 11) < 1.5, `follower not tucked behind leader: ${follower.speed}`);
});

test('horn: an oncoming car ahead hugs the edge, ramped in and out', () => {
  const oncoming = car({ s: 45, dir: -1, lane: -1.75, speed: 20, cruise: 20 });
  const agents = [oncoming];
  assert.equal(applyHornReaction(agents, honkAt(0)), 1);
  assert.ok(oncoming.edgeT > 0);
  assert.equal(oncoming.hornT || 0, 0, 'oncoming cars hug, they do not pull away');
  // Ramp-in: right after the honk the offset is still small…
  const fresh = hornEdgeOffsetM(oncoming);
  // …half a second in it is fully out at the configured offset…
  run(agents, 0.5);
  assert.ok(Math.abs(hornEdgeOffsetM(oncoming) - TRAFFIC_FOLLOW.hornEdgeOffsetM) < 0.05,
    `expected full edge offset, got ${hornEdgeOffsetM(oncoming)}`);
  assert.ok(fresh < TRAFFIC_FOLLOW.hornEdgeOffsetM, 'edge shift must ramp in, not snap');
  // …and it eases back to zero once the reaction expires.
  run(agents, TRAFFIC_FOLLOW.hornDurationS + 1);
  assert.equal(hornEdgeOffsetM(oncoming), 0);
});

test('horn: oncoming range is wider, and a second honk refreshes the reaction', () => {
  const oncoming = car({ s: 70, dir: -1, lane: -1.75, speed: 20, cruise: 20 });
  const agents = [oncoming];
  assert.equal(applyHornReaction(agents, honkAt(0)), 1, '70 m out is within oncoming horn range');
  run(agents, 2);
  const remaining = oncoming.edgeT;
  assert.ok(remaining > 0 && remaining < TRAFFIC_FOLLOW.hornDurationS);
  applyHornReaction(agents, honkAt(oncoming.s - 70));
  assert.equal(oncoming.edgeT, TRAFFIC_FOLLOW.hornDurationS, 're-honk refreshes to full duration');
});

test('horn: inert inputs stay inert (no honk, junk agents, missing fields)', () => {
  const a = car({ s: 20, speed: 15, cruise: 15 });
  const agents = [a, null, { s: NaN }];
  assert.equal(applyHornReaction(agents, null), 0);
  assert.equal(applyHornReaction(null, honkAt(0)), 0);
  assert.equal(applyHornReaction(agents, {}), 0);
  assert.equal(applyHornReaction(agents, { s: NaN }), 0);
  assert.equal(a.hornT || 0, 0);
  assert.equal(effectiveCruiseMps(a), 15, 'unhonked cruise is unchanged');
  assert.equal(effectiveCruiseMps({ cruise: 40, hornT: 1 }), 40, 'boost never slows a fast car');
  assert.equal(hornEdgeOffsetM(null), 0);
  assert.equal(hornEdgeOffsetM({}), 0);
});
