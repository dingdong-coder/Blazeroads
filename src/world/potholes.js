// Blazeroads — potholes in the tarmac (PURE: no three.js, no DOM).
//
// A long-undisturbed road was always perfect; now age shows. Seeded
// potholes crater the wheel tracks every hundred metres or so — a
// crack-rimmed dark crater you can see coming, steer around, or hit:
// and hitting one at speed is felt at once (a thud, a jolt, a tug
// toward the hole and a scrub of speed), while rolling through slowly
// is little more than a bump. Still zen rules — no damage, no failing,
// just a road that has been driven on longer than it has been mended.
//
//   potholeLayout(s0, s1, halfWidthAt, seed) →
//     [{ id, s0, s1, sMid, lat, latHalfM, lengthM, depth }]
//     Per 160 m bucket (fork of the drive seed, stable per drive and
//     scene-independent — the same holes in every season), 0–2 craters
//     centred near a wheel track.
//   computePothole({ s, lat, halfWidth, speed, seed, vehicleHalfWidth }) →
//     null off every crater, else { strength, severity, gripCut, dragAdd,
//     side, patch } — strength is the elliptical falloff at the car,
//     severity scales it by depth and impact speed (what the jolt,
//     thud and speed scrub read), side is -1/1 toward the hole.
//   potholeAvoidance({ s, lat, halfWidth, speed, seed, vehicleHalfWidth }) →
//     { laneOffsetM, patch, distanceM } | null — the nearest crater
//     ahead in the car's band and the lane offset that steps clear of
//     it (for the steering assists; null when no clear line exists).
//   createPotholeTracker() → { update(hit, speedMps) → event | null,
//     reset(), hits, lastHit }
//     Fires once per crater as the car enters it (at pace), re-arming
//     when the car leaves the hole, so a hole thuds once — not for
//     every sim step spent inside it.

import { createRNG } from './rng.js';

export const POTHOLE_BUCKET_M = 160;
export const POTHOLE_CHANCE = 0.78;         // per-bucket chance of ≥1 crater
export const POTHOLE_SECOND_CHANCE = 0.35;  // …and of a second one
export const POTHOLE_MAX_PER_BUCKET = 2;
export const POTHOLE_MIN_LEN_M = 1.4;
export const POTHOLE_MAX_LEN_M = 3.4;
export const POTHOLE_GRIP_CUT = 0.14;       // max grip shed at a crater's heart
export const POTHOLE_DRAG = 0.5;            // extra surface drag at full strength
export const POTHOLE_HIT_STRENGTH = 0.25;   // tracker fires at/above this
const HIT_MIN_MPS = 2.5;                    // slower than this is just a bump

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// The (0–2) craters defined by a bucket, or [] when the bucket rolls smooth.
function bucketPotholes(bucket, seed, halfWidthAt) {
  const rng = createRNG(seed).fork(`pothole:${bucket}`);
  if (rng.next() >= POTHOLE_CHANCE) return [];
  const count = rng.next() < POTHOLE_SECOND_CHANCE ? 2 : 1;
  const out = [];
  for (let i = 0; i < count; i++) {
    const lengthM = POTHOLE_MIN_LEN_M + rng.next() * (POTHOLE_MAX_LEN_M - POTHOLE_MIN_LEN_M);
    const sMid = bucket * POTHOLE_BUCKET_M + 12 + rng.next() * (POTHOLE_BUCKET_M - 24);
    let hw;
    try { hw = halfWidthAt(sMid); } catch { return []; }
    if (!Number.isFinite(hw) || hw <= 0.6) return [];
    // Mostly a wheel track (-0.5/0/+0.5 of the half-width), sometimes stray.
    const laneFrac = rng.next() < 0.85
      ? [-0.52, 0, 0.52][Math.floor(rng.next() * 3)]
      : (rng.next() * 2 - 1) * 0.75;
    const lat = clamp(laneFrac * hw, -(hw - 0.55), hw - 0.55);
    out.push({
      id: `pot-${bucket}-${i}`,
      s0: sMid - lengthM / 2,
      s1: sMid + lengthM / 2,
      sMid,
      lat,
      latHalfM: 0.45 + rng.next() * 0.6,          // 0.45..1.05 m across
      lengthM,
      depth: 0.4 + rng.next() * 0.6,              // 0.4..1, how deep it bites
    });
  }
  return out;
}

/**
 * Craters intersecting [s0, s1]. Returns [] for empty/invalid windows
 * or a bad width callback — never throws.
 */
export function potholeLayout(s0, s1, halfWidthAt, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  if (typeof halfWidthAt !== 'function') return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.floor(s0 / POTHOLE_BUCKET_M);
  const last = Math.floor(s1 / POTHOLE_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    for (const p of bucketPotholes(b, sd, halfWidthAt)) {
      if (p.s1 >= s0 && p.s0 <= s1) out.push(p);
    }
  }
  return out.sort((a, b2) => a.sMid - b2.sMid);
}

/**
 * What the car at (s, lat) is driving through, if anything. The crater
 * is an ellipse in (s, lat) like a puddle, but severity also scales
 * with impact speed: a crater brushed at walking pace barely registers,
 * the same crater at motorway pace kicks the steering and scrubs speed.
 */
export function computePothole(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(lat)) return null;
  const windowHoles = potholeLayout(
    Math.max(0, s - 1), s + 1, () => finiteOr(input.halfWidth, NaN), input.seed);
  if (!windowHoles.length) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  const speedK = 0.3 + 0.7 * smoothstep(HIT_MIN_MPS, 25, speed);
  let best = null;
  for (const p of windowHoles) {
    const ds = (s - p.sMid) / (p.lengthM / 2);
    const dl = Math.max(0, Math.abs(lat - p.lat) - vehHalf) / Math.max(0.1, p.latHalfM);
    const d2 = ds * ds + dl * dl;
    if (d2 >= 1) continue;
    const strength = clamp((1 - d2) * p.depth * 1.5, 0, 1);
    if (strength <= 0.02) continue;
    const severity = clamp(strength * p.depth * speedK, 0, 1);
    const hit = {
      strength,
      severity,
      gripCut: clamp(strength * POTHOLE_GRIP_CUT * p.depth, 0, POTHOLE_GRIP_CUT),
      dragAdd: strength * p.depth * POTHOLE_DRAG,
      // Which way the hole pulls: toward its centre from the car's side.
      side: p.lat >= lat ? 1 : -1,
      depth: p.depth,
      patch: p,
    };
    if (!best || hit.severity > best.severity) best = hit;
  }
  return best;
}

/**
 * The nearest crater ahead whose band overlaps the car's, and the lane
 * offset that clears it — the hole's near edge plus the car's half
 * width and a margin, on whichever side stays on the road and nearer
 * the car's current line. Null when nothing threatens inside the
 * horizon, or when the hole is too wide to step around on the road.
 */
export function potholeAvoidance(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, 0);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(hw) || hw <= 0.6) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0.9), 0, 2);
  const horizon = clamp(16 + speed * 1.5, 24, 85);
  const holes = potholeLayout(s, s + horizon, () => hw, input.seed);
  for (const p of holes) {
    // Does the car's band (plus a small margin) meet the crater's?
    if (Math.abs(lat - p.lat) > p.latHalfM + vehHalf + 0.3) continue;
    const clear = p.latHalfM + vehHalf + 0.45;
    const limit = hw - vehHalf - 0.3;
    if (limit < 0) return null;
    const candidates = [p.lat - clear, p.lat + clear]
      .map((c) => clamp(c, -limit, limit))
      .filter((c) => Math.abs(c - p.lat) >= clear - 1e-9);
    if (!candidates.length) continue; // too wide here — brace, don't swerve
    candidates.sort((a, b2) => Math.abs(a - lat) - Math.abs(b2 - lat));
    return { laneOffsetM: candidates[0], patch: p, distanceM: Math.max(0, p.sMid - s) };
  }
  return null;
}

/**
 * Once-per-crater hit detection. Feed it the computePothole result
 * (or null) and the car's speed each step; it returns an event the
 * first step the car is well inside a crater at pace, and stays quiet
 * until the car has left that crater (or the tracker is reset, as on
 * a teleport — landing in a hole must not count as hitting it).
 */
export function createPotholeTracker() {
  let activeId = null;
  const tracker = {
    hits: 0,
    lastHit: null,
    update(hit, speedMps) {
      if (!hit || !hit.patch) {
        activeId = null;
        return null;
      }
      const id = hit.patch.id;
      if (id === activeId) return null;
      if (hit.strength < POTHOLE_HIT_STRENGTH) return null;
      if (Math.abs(finiteOr(speedMps, 0)) < HIT_MIN_MPS) {
        activeId = id; // crawled in quietly: remember it, no thud
        return null;
      }
      activeId = id;
      const event = {
        kind: 'pothole',
        patch: hit.patch,
        strength: hit.strength,
        severity: hit.severity,
        side: hit.side,
        relSpeedMps: Math.abs(finiteOr(speedMps, 0)),
      };
      tracker.hits += 1;
      tracker.lastHit = event;
      return event;
    },
    reset() {
      activeId = null;
      tracker.lastHit = null;
    },
  };
  return tracker;
}
