// Blazeroads — autodrive (PURE, no imports).
// Pure-pursuit steering toward a point ahead in the correct (right-hand)
// lane plus a curvature-based target speed. When the caller passes a
// traffic snapshot (opts.traffic, same plain-data shape drafting.js
// consumes), a same-direction car ahead in our lane also caps the speed:
// autodrive then follows it at a comfortable, speed-dependent gap — easing
// off as we close, matching its speed while tucked in behind it, and
// resuming cruise once the road ahead clears — instead of driving
// straight through it. The caller (main) decides how to use the outputs
// (throttle/brake/steer in manual vs. autodrive modes) and must have
// generated road samples ahead of the car (road.ensureAhead) before calling:
// this function only reads via sampleAt/nearest/widthAt and mutates nothing.
//
// Heading convention (contracts.js): forward = (-sinθ, -cosθ),
// right = (cosθ, -sinθ); steering RIGHT (input +1) DECREASES θ.
// Desired heading toward a target at offset (dx, dz) is θd = atan2(-dx, -dz).

export const AUTODRIVE_DEFAULTS = { cruiseSpeed: 23 };

const TAU = Math.PI * 2;
const LOOK_MIN_DEFAULT = 10;
const LOOK_MAX_DEFAULT = 45;
const LAT_ACCEL_MAX = 2.0; // m/s², comfortable lateral acceleration for curve braking
const CURV_EPSILON = 1e-4;
const MIN_CURVE_SPEED = 7; // m/s floor for the curvature-limited speed
const OFFROAD_SPEED = 14; // m/s cap when well off the road surface
const SCAN_MULTIPLIERS = [0.5, 1.0, 1.6, 2.4]; // × lookahead, for curvature scan
// Traffic following (opts.traffic). Same-direction traffic drives in the
// right lane (traffic.js clamps its lane to min(1.75, halfWidth·0.55)), so
// the pursuit target sits in that same lane — oncoming cars then pass with
// a full lane to spare instead of a bumper's width.
const LANE_NOMINAL_M = 1.75; // right-lane centre offset (matches traffic.js)
const FOLLOW_RANGE_M = 70; // bumper gap (m) beyond which a leader is ignored
const FOLLOW_LATERAL_M = 1.9; // lane overlap (m) that counts as "ahead of us"
const FOLLOW_BASE_GAP_M = 8; // desired bumper gap at a standstill (m)
const FOLLOW_HEADWAY_S = 0.9; // desired gap grows by this many seconds of leader speed
const FOLLOW_GAIN = 0.4; // target-speed change per metre of gap error
const DEFAULT_LENGTH_M = 4.6;
// Overtaking (opts.allowOvertake, full autodrive only). Following a slower
// car forever is no way to drive: when the leader is slower than our
// cruise by a usable margin, the oncoming lane is clear for a generous
// window, nobody else is
// already out there, and the road ahead is straight enough to go faster
// than the leader, autodrive swings into the left lane, passes, and only
// returns once the leader is comfortably behind. Once the car is out
// (committed alongside) the pass is finished regardless of new oncoming
// traffic — swinging back mid-pass would cut across the leader.
const OVERTAKE_TRIGGER_GAP_M = 42; // bumper gap inside which a pass may start
const OVERTAKE_MIN_GAP_M = 4; // never swing out from right on a leader's bumper
const OVERTAKE_CLEAR_BEHIND_M = 14; // leader centre this far behind ⇒ back in
const OVERTAKE_MIN_SPEED_GAIN = 2.5; // cruise must beat the leader by this (m/s)
const OVERTAKE_ONCOMING_AHEAD_M = 240; // oncoming window that must be clear
const OVERTAKE_ONCOMING_BEHIND_M = 25;

/** Wrap an angle to (-π, π]. Non-finite input degrades to 0 (controller safety). */
export function wrapAngle(a) {
  if (!Number.isFinite(a)) return 0;
  let r = a % TAU;
  if (r <= -Math.PI) r += TAU; // -π maps to +π, keeping the interval (-π, π]
  else if (r > Math.PI) r -= TAU;
  return r;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function finiteOr(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

// Signed lateral offset (positive = right of the centreline) of (x, z) from a
// road sample, using the sample's right vector when available.
function lateralOffset(x, z, smp) {
  if (!smp || !Number.isFinite(smp.x) || !Number.isFinite(smp.z)) return 0;
  const dx = x - smp.x;
  const dz = z - smp.z;
  if (Number.isFinite(smp.rightX) && Number.isFinite(smp.rightZ)) {
    return dx * smp.rightX + dz * smp.rightZ;
  }
  if (Number.isFinite(smp.heading)) {
    return dx * Math.cos(smp.heading) - dz * Math.sin(smp.heading);
  }
  return 0;
}

// First generated centreline arclength. After pruneBefore() the early samples
// are dropped, so samples[0].s rises above 0; a stale state.s below it must
// not be trusted. Roads without a samples array are assumed to start at 0
// (contracts: first sample at the origin).
function generatedStart(road) {
  const first = road && Array.isArray(road.samples) ? road.samples[0] : null;
  return first && Number.isFinite(first.s) ? first.s : 0;
}

// Nearest same-direction leader in our lane, as a follow-speed cap.
// Gap is bumper-to-bumper along the road; the desired gap grows with the
// leader's speed (≈0.9 s headway) and the cap blends the leader's speed
// with a proportional gap correction, so closing eases off gently, sitting
// at the desired gap matches the leader exactly, and a leader pulling away
// lets us fall back to cruise. Returns null when no leader is in range —
// oncoming cars, cars behind/alongside, cars in the other lane and
// far-away cars never cap the speed.
function trafficFollow(sCur, lat, playerLength, agents) {
  if (!Array.isArray(agents) || agents.length === 0) return null;
  const pLen = Math.max(1, finiteOr(playerLength, DEFAULT_LENGTH_M));
  let best = null;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a || !Number.isFinite(a.s)) continue;
    const dir = a.dir === undefined ? 1 : a.dir;
    if (!(dir > 0)) continue; // oncoming traffic has no tail to follow
    const aLat = finiteOr(a.lane !== undefined ? a.lane : a.lat, NaN);
    if (!Number.isFinite(aLat) || Math.abs(aLat - lat) > FOLLOW_LATERAL_M) continue;
    const aLen = Math.max(1, finiteOr(a.length, DEFAULT_LENGTH_M));
    const gapM = (a.s - sCur) - (pLen + aLen) / 2;
    if (gapM < 0 || gapM > FOLLOW_RANGE_M) continue; // behind/alongside, or too far to matter
    if (best && gapM >= best.gapM) continue;
    const leaderSpeed = Math.max(0, finiteOr(a.speed, 0));
    const desiredGapM = FOLLOW_BASE_GAP_M + leaderSpeed * FOLLOW_HEADWAY_S;
    const targetSpeed = Math.max(0, leaderSpeed + (gapM - desiredGapM) * FOLLOW_GAIN);
    best = { gapM, leaderSpeed, targetSpeed };
  }
  return best;
}

// Nearest same-direction car in the right lane that could be passed:
// ahead of us, alongside us, or just behind us (the last state is how a
// committed pass knows it is finished). Oncoming and left-lane cars are
// never pass targets here.
function rightLanePassTarget(sCur, playerLength, agents) {
  if (!Array.isArray(agents) || agents.length === 0) return null;
  const pLen = Math.max(1, finiteOr(playerLength, DEFAULT_LENGTH_M));
  let best = null;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a || !Number.isFinite(a.s)) continue;
    const dir = a.dir === undefined ? 1 : a.dir;
    if (!(dir > 0)) continue;
    const aLat = finiteOr(a.lane !== undefined ? a.lane : a.lat, NaN);
    if (!Number.isFinite(aLat) || aLat <= 0.3) continue; // right lane only
    const centreGapM = a.s - sCur;
    if (centreGapM < -30 || centreGapM > 90) continue;
    const aLen = Math.max(1, finiteOr(a.length, DEFAULT_LENGTH_M));
    const gapM = centreGapM - (pLen + aLen) / 2;
    if (best && centreGapM >= best.centreGapM) continue;
    best = {
      agent: a,
      lane: aLat,
      centreGapM,
      gapM,
      leaderSpeed: Math.max(0, finiteOr(a.speed, 0)),
    };
  }
  return best;
}

// Is the oncoming lane clear for a pass? Any opposite-direction car in
// the left half of the road within the window ahead (or just behind, in
// case it is about to draw abeam) blocks pulling out.
function oncomingLaneClear(sCur, agents) {
  if (!Array.isArray(agents)) return true;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a || !Number.isFinite(a.s)) continue;
    const dir = a.dir === undefined ? 1 : a.dir;
    if (dir > 0) continue;
    const aLat = finiteOr(a.lane !== undefined ? a.lane : a.lat, 0);
    if (aLat >= 0.5) continue; // not in our overtaking lane
    const rel = a.s - sCur;
    if (rel >= -OVERTAKE_ONCOMING_BEHIND_M && rel <= OVERTAKE_ONCOMING_AHEAD_M) return false;
  }
  return true;
}

// Is anyone already using the overtaking lane around the leader (another
// car mid-pass, a platoon that has pulled out)? Swinging out behind or
// beside them just stacks cars in the wrong lane.
function overtakingLaneFree(sCur, target, agents) {
  if (!Array.isArray(agents) || !target) return true;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a || a === target.agent || !Number.isFinite(a.s)) continue;
    const dir = a.dir === undefined ? 1 : a.dir;
    if (!(dir > 0)) continue;
    const aLat = finiteOr(a.lane !== undefined ? a.lane : a.lat, NaN);
    if (!Number.isFinite(aLat) || aLat >= target.lane - 1.5) continue;
    const rel = a.s - sCur;
    if (rel >= -10 && rel <= target.centreGapM + 35) return false;
  }
  return true;
}

/**
 * computeAutodrive(state, road, opts?) → { steer: -1..1, targetSpeed,
 *   following, followSpeed, followGapM, overtaking }
 * state: { x, z, heading, speed, yawRate, s? } (vehicle state; s optional).
 * opts:  { cruiseSpeed?, lookaheadMin?, lookaheadMax?, mode?,
 *          traffic?, playerLength?, laneOffset? } — mode is
 *        accepted and ignored; main decides which outputs to apply.
 *        `following` is true when traffic (opts.traffic) is what caps the
 *        speed; `followSpeed`/`followGapM` describe the leader (null when
 *        none is in range) so adaptive cruise (autospeed) can apply the
 *        same cap without adopting the curvature limits.
 *        `allowOvertake` (full autodrive only) lets a slower right-lane
 *        leader be passed in the left lane when that lane is clear;
 *        `overtaking` reports the pass (including a committed pass
 *        alongside) so callers can show it and suppress the follow chip.
 */
export function computeAutodrive(state, road, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const cruiseRaw = o.cruiseSpeed;
  const cruise =
    Number.isFinite(cruiseRaw) && cruiseRaw > 0
      ? cruiseRaw
      : AUTODRIVE_DEFAULTS.cruiseSpeed;

  if (!state || !road || typeof road.sampleAt !== 'function') {
    return { steer: 0, targetSpeed: cruise, following: false, followSpeed: null, followGapM: null, overtaking: false };
  }

  const x = finiteOr(state.x, 0);
  const z = finiteOr(state.z, 0);
  const heading = finiteOr(state.heading, 0);
  // Forward speed: prefer state.speed; fall back to projecting (vx, vz) onto
  // the forward vector; last resort 0.
  let speed = finiteOr(state.speed, NaN);
  if (!Number.isFinite(speed) && Number.isFinite(state.vx) && Number.isFinite(state.vz)) {
    speed = -Math.sin(heading) * state.vx - Math.cos(heading) * state.vz;
  }
  const speedAbs = Math.abs(finiteOr(speed, 0));
  const yawRate = finiteOr(state.yawRate, 0);

  // ---- Current arclength sCur and lateral offset lat -----------------------
  let sCur;
  let lat = 0;
  if (Number.isFinite(state.s) && state.s >= generatedStart(road)) {
    sCur = state.s;
    lat = lateralOffset(x, z, road.sampleAt(sCur));
  } else if (typeof road.nearest === 'function') {
    const n = road.nearest(x, z);
    if (n && Number.isFinite(n.s)) {
      sCur = n.s;
      lat = Number.isFinite(n.lat) ? n.lat : lateralOffset(x, z, n);
    } else {
      sCur = finiteOr(state.s, generatedStart(road));
    }
  } else {
    sCur = finiteOr(state.s, generatedStart(road));
  }

  // ---- Curvature scan (needed early: it also gates overtaking) ----------
  const lookMin0 = Math.max(0, finiteOr(o.lookaheadMin, LOOK_MIN_DEFAULT));
  let lookMax0 = finiteOr(o.lookaheadMax, LOOK_MAX_DEFAULT);
  if (lookMax0 < lookMin0) lookMax0 = lookMin0;
  const lookBase = clamp(9 + speedAbs * 0.55, lookMin0, lookMax0);
  let kappaMax = 0;
  let slopeMax = 0;
  for (let i = 0; i < SCAN_MULTIPLIERS.length; i++) {
    const smp = road.sampleAt(sCur + lookBase * SCAN_MULTIPLIERS[i]);
    if (!smp) continue;
    if (Number.isFinite(smp.curv)) {
      const k = Math.abs(smp.curv);
      if (k > kappaMax) kappaMax = k;
    }
    if (Number.isFinite(smp.slope) && smp.slope > slopeMax) slopeMax = smp.slope;
  }
  // v²·κ = lateral acceleration ≤ LAT_ACCEL_MAX, with a floor so we never
  // crawl (or stall) in a hairpin.
  let vCurve = Math.sqrt(LAT_ACCEL_MAX / Math.max(kappaMax, CURV_EPSILON));
  if (vCurve < MIN_CURVE_SPEED) vCurve = MIN_CURVE_SPEED;

  // Nominal right-lane offset (matches traffic.js), width-clamped.
  let nominalLane = LANE_NOMINAL_M;
  if (typeof road.widthAt === 'function') {
    const hw0 = finiteOr(road.widthAt(sCur), NaN);
    if (Number.isFinite(hw0) && hw0 > 0) nominalLane = Math.min(LANE_NOMINAL_M, hw0 * 0.55);
  }

  // ---- Traffic following + overtaking decision ----------------------------
  const follow = trafficFollow(sCur, lat, o.playerLength, o.traffic);
  const explicitLane = Number.isFinite(finiteOr(o.laneOffset, NaN));
  let overtaking = false;
  if (o.allowOvertake && !explicitLane) {
    const target = rightLanePassTarget(sCur, o.playerLength, o.traffic);
    if (target) {
      // Already swung out beside the leader: finish the pass. Returning
      // is only right once the leader is well behind us — and never just
      // because an oncoming car appeared while we are alongside.
      const committed =
        lat < target.lane - 1.2 && target.centreGapM > -OVERTAKE_CLEAR_BEHIND_M;
      const canInitiate =
        target.gapM >= OVERTAKE_MIN_GAP_M &&
        target.gapM <= OVERTAKE_TRIGGER_GAP_M &&
        cruise > target.leaderSpeed + OVERTAKE_MIN_SPEED_GAIN &&
        vCurve > target.leaderSpeed + 2 &&
        speedAbs >= 4 &&
        oncomingLaneClear(sCur, o.traffic) &&
        overtakingLaneFree(sCur, target, o.traffic);
      overtaking = committed || canInitiate;
    }
  }

  // ---- Pure-pursuit steering ----------------------------------------------
  // Blend a nearer target when well off line so the car bends back onto the
  // road instead of aiming at a distant point. The curvature speed scan above
  // deliberately kept using lookBase, so the braking horizon does not shrink
  // just because the steering target moved closer.
  const lookDist = Math.abs(lat) > 3 ? lookBase * 0.6 : lookBase;

  const target = road.sampleAt(sCur + lookDist);
  // Aim into the right-hand lane (where same-direction traffic drives)
  // rather than straddling the centreline: oncoming cars pass a full lane
  // away, and a leader ahead is properly "in front of us" for following.
  // opts.laneOffset overrides the lane choice (0 = old centreline pursuit).
  let laneOffset = finiteOr(o.laneOffset, NaN);
  if (!Number.isFinite(laneOffset)) {
    // Mid-pass the pursuit target sits in the left (overtaking) lane;
    // otherwise it is the nominal right lane computed above.
    laneOffset = overtaking ? -nominalLane : nominalLane;
  }
  let err = 0;
  if (target && Number.isFinite(target.x) && Number.isFinite(target.z)) {
    let tx = target.x, tz = target.z;
    if (laneOffset !== 0) {
      const rx = Number.isFinite(target.rightX) ? target.rightX
        : Number.isFinite(target.heading) ? Math.cos(target.heading) : 1;
      const rz = Number.isFinite(target.rightZ) ? target.rightZ
        : Number.isFinite(target.heading) ? -Math.sin(target.heading) : 0;
      tx += rx * laneOffset;
      tz += rz * laneOffset;
    }
    const dx = tx - x;
    const dz = tz - z;
    if (dx * dx + dz * dz > 1e-12) {
      const thetaD = Math.atan2(-dx, -dz);
      err = wrapAngle(heading - thetaD);
    }
  }
  // Positive err ⇒ desired heading is clockwise (right) of current heading:
  // e.g. θ=0 (north), target east ⇒ θd=-π/2, err=+π/2. Steering right (+1)
  // decreases θ, i.e. rotates θ toward θd. So steerRaw = clamp(err * gain).
  const steerRaw = clamp(err * 2.2, -1, 1);
  // Damping sign check: dynamics yawRate > 0 means turning RIGHT (≡ -dθ/dt),
  // the same sense as positive err / positive steer. If the car is already
  // yawing right, subtracting yawRate*0.10 reduces the steer demand and damps
  // overshoot past the pursuit heading; the opposite sign would amplify the
  // turn and oscillate. (If dynamics ever flips its yawRate sign, flip this.)
  const steer = clamp(steerRaw - yawRate * 0.1, -1, 1);

  // ---- Target speed (curvature scan already ran above) ------------------
  let targetSpeed = Math.min(cruise, vCurve);

  if (slopeMax > 0.04) targetSpeed *= 0.92; // gentle uphill ease-off

  if (typeof road.widthAt === 'function') {
    const halfWidth = road.widthAt(sCur);
    if (Number.isFinite(halfWidth) && Math.abs(lat) > halfWidth + 4) {
      targetSpeed = Math.min(targetSpeed, OFFROAD_SPEED);
    }
  }

  // Idle/stopped: stay at cruise so the car pulls away from rest instead of
  // deadlocking at a curvature-limited speed (lateral accel ∝ v²κ ≈ 0 here).
  if (speedAbs < 0.5) targetSpeed = cruise;

  // Traffic following caps the speed last (after the idle pull-away), so a
  // stopped car never pulls into a leader it is already tucked behind.
  // trafficFollow only sees leaders in the car's current lane, so once the
  // car has swung out for a pass the cap lifts by itself.
  const following = !!follow && follow.targetSpeed < targetSpeed;
  if (following) targetSpeed = follow.targetSpeed;

  if (!Number.isFinite(targetSpeed) || (targetSpeed <= 0 && !following)) targetSpeed = cruise;

  return {
    steer,
    targetSpeed,
    following,
    followSpeed: follow ? follow.targetSpeed : null,
    followGapM: follow ? follow.gapM : null,
    overtaking,
  };
}
