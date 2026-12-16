// tests/trafficFollow.test.js — traffic-to-traffic car following
// (src/vehicle/trafficFollow.js). Agents are plain data: s along the
// road, dir ±1, speed a magnitude along dir, lane = lateral offset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  stepTrafficAgents, findLeader, desiredGapM, clearRespawnS, TRAFFIC_FOLLOW,
} from '../src/vehicle/trafficFollow.js';

const car = (overrides = {}) => ({
  s: 0, dir: 1, lane: 1.75, speed: 18, cruise: 18, length: 4.6, braking: false, ...overrides,
});
const gapOf = (follower, leader) =>
  (leader.s - follower.s) * follower.dir - (follower.length + leader.length) / 2;
function run(agents, seconds, dt = 1 / 60) {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) stepTrafficAgents(agents, dt);
  return agents;
}

test('traffic follow: a faster car settles behind a slower leader instead of driving through it', () => {
  const leader = car({ s: 80, speed: 12, cruise: 12 });
  const follower = car({ s: 0, speed: 22, cruise: 22 });
  const agents = [follower, leader];
  let minGap = Infinity;
  for (let t = 0; t < 16; t += 1 / 60) {
    stepTrafficAgents(agents, 1 / 60);
    minGap = Math.min(minGap, gapOf(follower, leader));
  }
  assert.ok(minGap >= TRAFFIC_FOLLOW.hardGapM - 1e-9, `cars overlapped, min gap ${minGap}`);
  // Tucked in at a comfortable gap, travelling at the leader's pace.
  const gap = gapOf(follower, leader);
  assert.ok(gap > TRAFFIC_FOLLOW.minGapM, `expected a real gap, got ${gap}`);
  assert.ok(gap < desiredGapM(12) + 6, `gap ${gap} vs desired ${desiredGapM(12)}`);
  assert.ok(Math.abs(follower.speed - 12) < 1.2, `follower speed ${follower.speed}`);
  assert.equal(leader.speed, 12, 'leader keeps its free-road cruise');
});

test('traffic follow: closing speed brakes early and flares the brake flag', () => {
  const leader = car({ s: 60, speed: 10, cruise: 10 });
  const follower = car({ s: 0, speed: 24, cruise: 24 });
  const agents = [follower, leader];
  let sawBraking = false;
  for (let i = 0; i < 240 && gapOf(follower, leader) > 0; i++) {
    stepTrafficAgents(agents, 1 / 60);
    sawBraking = sawBraking || follower.braking;
    if (gapOf(follower, leader) < 25) break;
  }
  assert.ok(sawBraking, 'braking flag never set while closing in');
  assert.ok(follower.speed < 24, `follower never slowed: ${follower.speed}`);
});

test('traffic follow: a follower stops behind a stopped leader without passing through', () => {
  const leader = car({ s: 80, speed: 0, cruise: 0 });
  const follower = car({ s: 0, speed: 20, cruise: 20 });
  const agents = [follower, leader];
  run(agents, 15);
  const gap = gapOf(follower, leader);
  assert.ok(gap >= TRAFFIC_FOLLOW.hardGapM - 1e-9, `overlapped the stopped car, gap ${gap}`);
  assert.ok(gap < TRAFFIC_FOLLOW.minGapM + 3, `stopped follower should creep up close, gap ${gap}`);
  assert.ok(follower.speed < 0.5, `follower still rolling: ${follower.speed}`);
});

test('traffic follow: free road pulls back up to cruise, never beyond', () => {
  const lone = car({ s: 0, speed: 8, cruise: 21 });
  const agents = [lone];
  run(agents, 8);
  assert.ok(lone.speed > 20.5 && lone.speed <= 21, `speed ${lone.speed}`);
  assert.equal(lone.braking, false);
});

test('traffic follow: a slower follower behind a faster leader is unaffected', () => {
  const leader = car({ s: 90, speed: 26, cruise: 26 });
  const follower = car({ s: 0, speed: 17, cruise: 17 });
  const agents = [follower, leader];
  run(agents, 4);
  assert.equal(follower.speed, 17);
  assert.equal(leader.speed, 26);
});

test('traffic follow: oncoming cars follow their own lane-mates in reverse-s order', () => {
  // Oncoming lane is lat -1.75 and travel is toward decreasing s, so the
  // "leader" is the car with the smaller s.
  const leader = car({ s: 100, dir: -1, lane: -1.75, speed: 14, cruise: 14 });
  const follower = car({ s: 190, dir: -1, lane: -1.75, speed: 23, cruise: 23 });
  const sameDirOtherLane = car({ s: 180, dir: 1, lane: 1.75, speed: 5, cruise: 5 });
  const agents = [follower, leader, sameDirOtherLane];
  let minGap = Infinity;
  for (let i = 0; i < 1080; i++) {
    stepTrafficAgents(agents, 1 / 60);
    minGap = Math.min(minGap, gapOf(follower, leader));
  }
  assert.ok(minGap >= TRAFFIC_FOLLOW.hardGapM - 1e-9, `oncoming overlap, min gap ${minGap}`);
  assert.ok(Math.abs(follower.speed - 14) < 1.2, `oncoming follower speed ${follower.speed}`);
  // The opposite-lane car was never treated as a leader to follow.
  const info = findLeader(follower, agents);
  assert.equal(info.leader, leader);
});

test('traffic follow: platoons do not bunch up — each car keeps its gap', () => {
  const agents = [
    car({ s: 300, speed: 11, cruise: 11 }),
    car({ s: 235, speed: 20, cruise: 20 }),
    car({ s: 140, speed: 24, cruise: 24 }),
  ];
  let minGap = Infinity;
  for (let i = 0; i < 1200; i++) {
    stepTrafficAgents(agents, 1 / 60);
    minGap = Math.min(minGap, gapOf(agents[1], agents[0]), gapOf(agents[2], agents[1]));
  }
  assert.ok(minGap >= TRAFFIC_FOLLOW.minGapM - 0.5, `platoon bunched to ${minGap} m`);
  assert.ok(Math.abs(agents[0].speed - 11) < 0.01);
  assert.ok(Math.abs(agents[1].speed - 11) < 1.5, `middle car speed ${agents[1].speed}`);
  assert.ok(agents[2].speed <= agents[1].speed + 1.5, `rear car speed ${agents[2].speed}`);
});

test('traffic follow: inert inputs stay inert (dt 0, junk agents, missing cruise)', () => {
  const a = car({ s: 50, speed: 15 });
  delete a.cruise; // legacy constant-speed agent
  const agents = [a, null, { s: NaN }];
  stepTrafficAgents(agents, 0);
  assert.equal(a.s, 50);
  assert.equal(a.cruise, 15, 'cruise seeded from the starting speed');
  stepTrafficAgents(agents, 1);
  assert.ok(Number.isFinite(a.s) && Number.isFinite(a.speed));
  stepTrafficAgents(null, 1 / 60); // no throw
  stepTrafficAgents([], 1 / 60);
});

test('traffic follow: respawns land clear of same-lane traffic', () => {
  const self = car({ s: 0 });
  const blocker = car({ s: 700 });
  const agents = [self, blocker];
  const s = clearRespawnS(690, self, agents);
  assert.ok(Math.abs(s - blocker.s) >= 55, `respawn at ${s} on top of blocker at ${blocker.s}`);
  // A clear candidate is returned untouched, and oncoming respawns step
  // in their own travel direction.
  assert.equal(clearRespawnS(900, self, agents), 900);
  const oncomingSelf = car({ s: 0, dir: -1, lane: -1.75 });
  const oncomingBlocker = car({ s: 690, dir: -1, lane: -1.75 });
  const s2 = clearRespawnS(690, oncomingSelf, [oncomingSelf, oncomingBlocker]);
  assert.ok(s2 < 690 && Math.abs(s2 - oncomingBlocker.s) >= 55, `oncoming respawn ${s2}`);
});
