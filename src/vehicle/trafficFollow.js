// Blazeroads — traffic-to-traffic car following (PURE: no three.js, no DOM).
//
// Traffic cars used to hold a constant speed forever, so a faster car
// would rear-end and drive straight through a slower one ahead of it:
// overlapping ghost cars on the road the player is trying to draft and
// follow. Now each agent watches the nearest vehicle ahead of it in its
// own lane (same direction of travel) and eases toward a
// speed-dependent gap behind it, accelerating back to its cruise speed
// once the road ahead clears — the same follow pattern autodrive uses
// for the player.
//
//   agents: [{ s, dir, lane|lat, speed, cruise?, length?, braking? }]
//     dir > 0 travels toward increasing s, dir < 0 toward decreasing s;
//     lane is the lateral offset (road.lat convention). `speed` is the
//     agent's current speed (always >= 0, a magnitude along its dir);
//     `cruise` is its free-road speed (defaults to the initial speed).
// → stepTrafficAgents mutates each agent's s/speed/braking in place and
//   returns the same array. A hard positional guard after the move
//   guarantees two same-lane agents never visually overlap, even if a
//   leader stops dead or a follower's brakes are (relatively) weak.

export const TRAFFIC_FOLLOW = {
  minGapM: 4,       // bumper gap wanted when stopped behind a leader
  hardGapM: 1.5,    // bumper gap the positional guard never lets through happen below
  headwayS: 0.9,    // extra gap per m/s of own speed (desired-gap shaping)
  accel: 2.2,       // m/s² — gentle pull-away toward cruise
  brake: 6.5,       // m/s² — firm but not emergency braking while closing in
  gain: 0.45,       // target-speed change per metre of gap error
  laneTolM: 1.0,    // agents within this lateral distance share a lane
  rangeM: 120,      // ignore leaders further ahead than this (bumper gap)
};

const DEFAULT_LENGTH = 4.6;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function agentDir(a) { return a && a.dir < 0 ? -1 : 1; }
function agentLane(a) { return finiteOr(a.lane !== undefined ? a.lane : a.lat, 0); }
function agentLen(a) { return Math.max(1, finiteOr(a.length, DEFAULT_LENGTH)); }
function agentCruise(a) {
  const c = finiteOr(a.cruise, finiteOr(a.speed, 0));
  return Math.max(0, c);
}

// Bumper-to-bumper gap from follower to leader along the follower's
// direction of travel (negative when already alongside/past).
function bumperGap(a, b) {
  return (b.s - a.s) * agentDir(a) - (agentLen(a) + agentLen(b)) / 2;
}

function sameLane(a, b) {
  return agentDir(a) === agentDir(b) && Math.abs(agentLane(a) - agentLane(b)) <= TRAFFIC_FOLLOW.laneTolM;
}

// Nearest same-lane leader ahead of `a` (or null). `gap` is its bumper gap.
export function findLeader(a, agents) {
  if (!a || !Number.isFinite(a.s) || !Array.isArray(agents)) return null;
  let best = null;
  let bestGap = Infinity;
  for (let i = 0; i < agents.length; i++) {
    const b = agents[i];
    if (!b || b === a || !Number.isFinite(b.s) || !sameLane(a, b)) continue;
    const gap = bumperGap(a, b);
    if (gap < -agentLen(b) || gap > TRAFFIC_FOLLOW.rangeM) continue;
    if (gap < bestGap) { bestGap = gap; best = b; }
  }
  return best ? { leader: best, gapM: bestGap } : null;
}

export function desiredGapM(speed) {
  return TRAFFIC_FOLLOW.minGapM + TRAFFIC_FOLLOW.headwayS * Math.max(0, finiteOr(speed, 0));
}

// Wanted speed for one agent given its leader (or null for free road).
export function targetSpeedFor(a, leaderInfo) {
  const cruise = agentCruise(a);
  if (!leaderInfo) return cruise;
  const leaderSpeed = Math.max(0, finiteOr(leaderInfo.leader.speed, 0));
  const gapErr = leaderInfo.gapM - desiredGapM(a.speed);
  let target = leaderSpeed + clamp(gapErr * TRAFFIC_FOLLOW.gain, -10, 8);
  // Too close and still faster than the car ahead: brake harder than the
  // proportional term alone would, so a stopped leader is always reached.
  if (leaderInfo.gapM < TRAFFIC_FOLLOW.minGapM + 2 && a.speed > leaderSpeed) {
    target = Math.min(target, leaderSpeed * 0.5);
  }
  return clamp(target, 0, cruise);
}

export function stepTrafficAgents(agents, dt) {
  if (!Array.isArray(agents) || agents.length === 0) return agents;
  const stepDt = clamp(finiteOr(dt, 0), 0, 0.1);

  // Seed missing cruise speeds from the starting speed (constant-speed
  // traffic created before this module existed keeps its old pace).
  for (const a of agents) {
    if (!a || !Number.isFinite(a.s)) continue;
    if (!Number.isFinite(a.cruise)) a.cruise = Math.max(0, finiteOr(a.speed, 0));
    a.speed = clamp(finiteOr(a.speed, a.cruise), 0, Math.max(a.cruise, finiteOr(a.speed, 0)));
    a.braking = false;
  }
  if (stepDt <= 0) return agents;

  // 1) Pick a target speed and rate-limit the difference, per agent,
  //    against the positions at the start of the step.
  const targets = new Array(agents.length);
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a || !Number.isFinite(a.s)) { targets[i] = 0; continue; }
    const info = findLeader(a, agents);
    const target = targetSpeedFor(a, info);
    targets[i] = target;
    const dv = clamp(target - a.speed, -TRAFFIC_FOLLOW.brake * stepDt, TRAFFIC_FOLLOW.accel * stepDt);
    const next = Math.max(0, a.speed + dv);
    a.braking = target < a.speed - 0.4 && info != null;
    a.speed = next;
  }

  // 2) Move everyone along their direction of travel.
  for (const a of agents) {
    if (!a || !Number.isFinite(a.s)) continue;
    a.s += agentDir(a) * a.speed * stepDt;
  }

  // 3) Hard guard: never leave two same-lane agents overlapping. Two
  //    passes settle short platoons (follower pushed behind leader,
  //    then the next car behind that one).
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a || !Number.isFinite(a.s)) continue;
      const info = findLeader(a, agents);
      if (!info) continue;
      if (info.gapM < TRAFFIC_FOLLOW.hardGapM) {
        const leader = info.leader;
        a.s = leader.s - agentDir(a) * (TRAFFIC_FOLLOW.hardGapM + (agentLen(a) + agentLen(leader)) / 2);
        a.speed = Math.min(a.speed, Math.max(0, finiteOr(leader.speed, 0)));
        a.braking = true;
      }
    }
  }
  return agents;
}

// Pick a respawn arclength that does not drop a recycled car on top of
// another agent travelling the same way in the same lane: step the
// candidate onward (in the agent's travel direction) until the road
// there is clear. Always terminates — candidates are bounded.
export function clearRespawnS(candidate, self, agents) {
  let s = finiteOr(candidate, 0);
  if (!self || !Array.isArray(agents)) return s;
  const dir = agentDir(self);
  for (let attempt = 0; attempt < 24; attempt++) {
    let blocked = false;
    for (const b of agents) {
      if (!b || b === self || !Number.isFinite(b.s) || !sameLane(self, b)) continue;
      if (Math.abs(b.s - s) < 55) { blocked = true; break; }
    }
    if (!blocked) return s;
    s += dir * 60;
  }
  return s;
}
