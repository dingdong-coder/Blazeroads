// Blazeroads — village speed humps (PURE: no three.js, no DOM).
//
// A village's signed 30 km/h pace is advice; the road itself now asks
// too. Every seeded village (villages.js) carries two painted speed
// humps straddling its zebra crossing — one each way of it, so neither
// direction reaches the pedestrians without first settling down —
// and each hump is a real rise in the road: a striped, raised-cosine
// ridge across the full width that lifts the car as it climbs, going
// light at the crest, and thumps through the bodywork in proportion
// to the pace it is taken at. Ease to the hump's pace (15–20 km/h)
// and it is a gentle nod; sail over at the village limit and it is a
// proper jolt with a scrub of speed. Unlike a pothole there is
// nothing to steer around — the hump spans the road — so it is a pace
// you read ahead and settle into, exactly as the HUD and the assists
// do. Still zen rules: nothing to fail, `R` still puts the car back
// on the road.
//
//   speedHumpLayout(s0, s1, seed) →
//     [{ id, bucket, villageId, s0, s1, sMid, lengthM, heightM,
//        recommendedMps }]
//     Two humps per village, derived from villageLayout so they are
//     stable per drive and scene-independent, never on the zebra
//     itself and never outside the village stretch.
//   computeSpeedHump({ s, lat, halfWidth, speed, seed, vehicle? }) →
//     null off every hump, else { strength, riseM, gripCut, dragAdd,
//     recommendedMps, hump } — strength is the raised-cosine profile
//     at the car (0 at the foot, 1 at the crest), riseM how high the
//     hump lifts this vehicle there (a long coach rides flatter
//     than a bike).
//   nextSpeedHump({ s, seed, horizonM? }) →
//     { hump, distanceM, recommendedMps } | null — nearest hump
//     starting ahead inside the horizon.
//   speedHumpAssistCap({ s, seed, ... }) → recommendedMps | null —
//     the pace every assist holds approaching or on a hump.
//   createSpeedHumpTracker() → { update(hit, speedMps) → event | null,
//     reset(), crossings, lastCrossing }
//     Fires once per hump as the car reaches well up the rise at
//     pace, re-arming when the car leaves that hump, so a hump thuds
//     once — not for every sim step spent climbing it.

import { createRNG } from './rng.js';
import { villageLayout } from './villages.js';

export const SPEED_HUMP_MIN_LEN_M = 3.2;         // along the road
export const SPEED_HUMP_MAX_LEN_M = 4.4;
export const SPEED_HUMP_MIN_HEIGHT_M = 0.06;     // crest above the tarmac
export const SPEED_HUMP_MAX_HEIGHT_M = 0.09;
export const SPEED_HUMP_GRIP_CUT = 0.16;         // max grip shed at the crest
export const SPEED_HUMP_DRAG = 0.2;              // the rise scrubs a little speed
export const SPEED_HUMP_HORIZON_M = 220;         // HUD "ahead" warning horizon
export const SPEED_HUMP_ASSIST_M = 120;          // assists ease off inside this
export const SPEED_HUMP_CROSS_STRENGTH = 0.55;   // tracker fires at/above this
export const SPEED_HUMP_PER_VILLAGE = 2;         // one each way of the zebra
const CROSS_MIN_MPS = 2.0;                       // slower than this just nods over

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// How much of the hump's rise each vehicle actually feels: a bike
// rides the profile faithfully, a coach on a long wheelbase bridges
// it and rises flatter.
const RISE_FACTOR = { bike: 1, coupe: 0.85, coach: 0.55 };

function villageHumps(village, seed) {
  const out = [];
  for (let i = 0; i < SPEED_HUMP_PER_VILLAGE; i++) {
    const rng = createRNG(seed).fork(`speedhump:${village.bucket}:${i}`);
    const dir = i === 0 ? -1 : 1; // approach side first, then past the zebra
    const lengthM = SPEED_HUMP_MIN_LEN_M
      + rng.next() * (SPEED_HUMP_MAX_LEN_M - SPEED_HUMP_MIN_LEN_M);
    const heightM = SPEED_HUMP_MIN_HEIGHT_M
      + rng.next() * (SPEED_HUMP_MAX_HEIGHT_M - SPEED_HUMP_MIN_HEIGHT_M);
    const offsetM = 55 + rng.next() * 30; // clear of the zebra's paint
    const sMid = clamp(village.crossingS + dir * offsetM,
      village.s0 + 24, village.s1 - 24);
    out.push({
      id: `hump-${village.bucket}-${i}`,
      bucket: village.bucket,
      villageId: village.id,
      s0: sMid - lengthM / 2,
      s1: sMid + lengthM / 2,
      sMid, lengthM, heightM,
      // Taller humps ask slower: a gentle ridge at 20, a firm one at 15.
      recommendedMps: clamp(6.0 - (heightM - SPEED_HUMP_MIN_HEIGHT_M) * 22, 4.2, 6),
    });
  }
  return out;
}

/**
 * Humps intersecting [w0, w1]. Returns [] for empty/invalid windows
 * and never throws. The layout is scene-independent (the same humps
 * in every season — traffic calming is traffic calming).
 */
export function speedHumpLayout(w0, w1, seed = 0) {
  if (!Number.isFinite(w0) || !Number.isFinite(w1) || w1 <= w0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const out = [];
  for (const village of villageLayout(w0, w1, sd)) {
    for (const hump of villageHumps(village, sd)) {
      if (hump.s1 >= w0 && hump.s0 <= w1) out.push(hump);
    }
  }
  out.sort((a, b) => a.s0 - b.s0);
  return out;
}

/**
 * What the car at (s, lat) is driving over, if anything. The hump
 * spans the full width, so lateral position only matters off the
 * road altogether. `riseM` is the profile height at the car scaled
 * by how faithfully this vehicle rides it.
 */
export function computeSpeedHump(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, 0);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || (Number.isFinite(hw) && hw > 0.6 && Math.abs(lat) > hw + 0.4)) return null;
  const seed = finiteOr(input.seed, 0) >>> 0;
  const humps = speedHumpLayout(Math.max(0, s - 1), s + 1, seed);
  if (!humps.length) return null;
  const riseFactor = RISE_FACTOR[input.vehicle] ?? 0.85;
  for (const h of humps) {
    if (s < h.s0 || s > h.s1) continue;
    const u = (s - h.s0) / h.lengthM;                    // 0..1 up and over
    const strength = Math.sin(Math.PI * clamp(u, 0, 1)) ** 2; // raised cosine
    if (strength <= 0.02) continue;
    return {
      strength,
      riseM: strength * h.heightM * riseFactor,
      gripCut: strength * SPEED_HUMP_GRIP_CUT,
      dragAdd: strength * SPEED_HUMP_DRAG,
      recommendedMps: h.recommendedMps,
      hump: h,
    };
  }
  return null;
}

/**
 * The nearest hump starting ahead of `s` inside the horizon — the
 * "SPEED HUMP AHEAD" warning.
 */
export function nextSpeedHump(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return null;
  const horizon = clamp(finiteOr(input.horizonM, SPEED_HUMP_HORIZON_M), 0, 1200);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const humps = speedHumpLayout(s, s + horizon, seed);
  for (const h of humps) {
    if (h.s0 < s) continue; // already on it — the on-hump chip owns this
    return { hump: h, distanceM: Math.max(0, h.s0 - s), recommendedMps: h.recommendedMps };
  }
  return null;
}

/**
 * The pace every assist holds approaching or on a hump: the hump's
 * own signed pace while on it, or within SPEED_HUMP_ASSIST_M ahead
 * of it — null when no hump is near.
 */
export function speedHumpAssistCap(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const on = computeSpeedHump(input);
  if (on) return on.recommendedMps;
  const ahead = nextSpeedHump(input);
  if (ahead && ahead.distanceM <= SPEED_HUMP_ASSIST_M) return ahead.recommendedMps;
  return null;
}

/**
 * Once-per-hump crossing detection. Feed it the computeSpeedHump
 * result (or null) and the car's speed each step; it returns an
 * event the first step the car is well up the rise at pace, and
 * stays quiet until the car has left that hump (or the tracker is
 * reset, as on a teleport — landing on a crest must not count as
 * vaulting it).
 */
export function createSpeedHumpTracker() {
  let activeId = null;
  const tracker = {
    crossings: 0,
    lastCrossing: null,
    update(hit, speedMps) {
      if (!hit || !hit.hump) {
        activeId = null;
        return null;
      }
      const id = hit.hump.id;
      if (id === activeId) return null;
      if (hit.strength < SPEED_HUMP_CROSS_STRENGTH) return null;
      const speed = Math.abs(finiteOr(speedMps, 0));
      if (speed < CROSS_MIN_MPS) {
        activeId = id; // nodded over quietly: remember it, no thud
        return null;
      }
      activeId = id;
      // Severity grows with pace past the hump's own signed pace: at
      // that pace a gentle lift, at the village limit a proper jolt.
      const rec = finiteOr(hit.recommendedMps, 5);
      const severity = clamp(
        0.2 + 0.8 * smoothstep(rec * 0.8, rec * 3.2, speed), 0, 1);
      const event = {
        kind: 'speed-hump',
        hump: hit.hump,
        strength: hit.strength,
        severity,
        relSpeedMps: speed,
      };
      tracker.crossings += 1;
      tracker.lastCrossing = event;
      return event;
    },
    reset() {
      activeId = null;
      tracker.lastCrossing = null;
    },
  };
  return tracker;
}
