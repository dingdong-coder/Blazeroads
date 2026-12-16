// Blazeroads — autodrive (PURE, no imports).
// Pure-pursuit steering toward a point ahead on the road centreline plus a
// curvature-based target speed. The caller (main) decides how to use the
// outputs (throttle/brake/steer in manual vs. autodrive modes) and must have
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

/**
 * computeAutodrive(state, road, opts?) → { steer: -1..1, targetSpeed }
 * state: { x, z, heading, speed, yawRate, s? } (vehicle state; s optional).
 * opts:  { cruiseSpeed?, lookaheadMin?, lookaheadMax?, mode? } — mode is
 *        accepted and ignored; main decides which outputs to apply.
 */
export function computeAutodrive(state, road, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const cruiseRaw = o.cruiseSpeed;
  const cruise =
    Number.isFinite(cruiseRaw) && cruiseRaw > 0
      ? cruiseRaw
      : AUTODRIVE_DEFAULTS.cruiseSpeed;

  if (!state || !road || typeof road.sampleAt !== 'function') {
    return { steer: 0, targetSpeed: cruise };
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

  // ---- Pure-pursuit steering ----------------------------------------------
  let lookMin = Math.max(0, finiteOr(o.lookaheadMin, LOOK_MIN_DEFAULT));
  let lookMax = finiteOr(o.lookaheadMax, LOOK_MAX_DEFAULT);
  if (lookMax < lookMin) lookMax = lookMin;
  const lookBase = clamp(9 + speedAbs * 0.55, lookMin, lookMax);
  // Blend a nearer target when well off line so the car bends back onto the
  // road instead of aiming at a distant point. The curvature speed scan below
  // deliberately keeps using lookBase, so the braking horizon does not shrink
  // just because the steering target moved closer.
  const lookDist = Math.abs(lat) > 3 ? lookBase * 0.6 : lookBase;

  const target = road.sampleAt(sCur + lookDist);
  let err = 0;
  if (target && Number.isFinite(target.x) && Number.isFinite(target.z)) {
    const dx = target.x - x;
    const dz = target.z - z;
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

  // ---- Target speed ---------------------------------------------------------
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
  if (!Number.isFinite(targetSpeed) || targetSpeed <= 0) targetSpeed = cruise;

  return { steer, targetSpeed };
}
