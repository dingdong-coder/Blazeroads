// Blazeroads — wind-blown drifts (PURE: no three.js, no DOM).
//
// Wind does not just push the car sideways (windGust.js): it also piles
// loose material where the road funnels it. Seeded drifts now lie across
// part of the tarmac every few hundred metres in the right scene —
// snow heaped against the lee verge after a fall, autumn leaves banked
// into the wheel tracks, mineral dust offworld — a low soft mound you
// can read ahead, straddle, steer around, or thump through. Inside one
// the wheels sink: grip sheds like gravel, speed scrubs like soft
// ground, and the pile boils up off the tyres (snow spray, dust, leaf
// litter). The HUD names the next drift in your band and the pace to
// aim for while in it; the steering assists step their lane clear of a
// narrow drift and hold that pace, bracing through a wide one. Drifts
// never lie in a tunnel bore, on a bridge deck or through a village:
// those keep their swept surface. Still zen rules — nothing to fail,
// `R` still puts the car back on the road.
//
//   driftSuitability({ season, precipitation, location? }) → 0..1
//     How deep the piles lie today: falling snow and winter ≈ 0.9–1,
//     an autumn leaf-fall 0.85, spring remnants 0.3, rain compacting
//     everything down, a bare summer road ≈ 0.06, offworld dust 0.8.
//   driftKind({ season, precipitation, location? }) →
//     'snow' | 'leaves' | 'dust' — what the piles are made of today.
//   driftLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, depth, heightM,
//        latFrac, latHalfFrac, recommendedMps }]
//     One possible drift per 450 m bucket (fork of the drive seed,
//     stable per drive), never in the opening bucket, rejected whole
//     where it would cross a bore, a deck or a village. `latFrac` is
//     the pile's centre as a fraction of the half-width (-1..1); how
//     deep it actually lies scales with suitability at query time.
//   computeDrift({ s, lat, halfWidth, speed, seed, suitability,
//                  vehicleHalfWidth? }) →
//     null off every drift, else { strength, gripCut, dragAdd, bumpM,
//     recommendedMps, drift } — an ellipse in (s, lat) like black ice,
//     but soft: it drags hard and thumps, it does not just let go.
//   nextDrift({ s, lat?, halfWidth, seed, suitability, horizonM? }) →
//     { drift, distanceM, recommendedMps } | null — nearest drift
//     starting ahead inside the horizon (in the car's band, if given).
//   driftAvoidance({ s, lat, halfWidth, speed, seed, suitability,
//                    vehicleHalfWidth? }) →
//     { laneOffsetM, drift, distanceM } | null — the lane that clears
//     the next narrow drift, or null when it is too wide to step round.

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';

export const DRIFT_BUCKET_M = 450;
export const DRIFT_CHANCE = 0.55;              // per-bucket chance of a drift
export const DRIFT_MIN_LEN_M = 9;
export const DRIFT_MAX_LEN_M = 26;
export const DRIFT_MIN_HEIGHT_M = 0.12;        // a dusting banked by the verge
export const DRIFT_MAX_HEIGHT_M = 0.38;        // a proper ploughed-up ridge
export const DRIFT_GRIP_CUT = 0.36;            // max grip shed at a drift's heart
export const DRIFT_DRAG = 0.42;                // soft piles drag like soft ground
export const DRIFT_HORIZON_M = 260;            // HUD "ahead" warning horizon
export const DRIFT_ASSIST_M = 140;             // assists ease off inside this

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * How deep the piles lie today, 0..1. Snow that is falling (or has
 * just fallen in winter) banks deepest; autumn leaf-fall piles next;
 * rain compacts leaves, slush and dust down; a dry summer road is
 * almost bare; offworld dust drifts on the wind in every season.
 */
export function driftSuitability(opts = {}) {
  if (!opts || typeof opts !== 'object') return 0;
  if (opts.location === 'offworld') return 0.8;
  if (opts.precipitation === 'snow') return 1;
  if (opts.season === 'winter') return opts.precipitation === 'rain' ? 0.35 : 0.9;
  if (opts.season === 'autumn') return opts.precipitation === 'rain' ? 0.5 : 0.85;
  if (opts.season === 'spring') return opts.precipitation === 'rain' ? 0.15 : 0.3;
  return 0.06; // a dry summer road: only the odd dusty corner
}

/** What today's piles are made of: snow, leaves, or mineral dust. */
export function driftKind(opts = {}) {
  if (!opts || typeof opts !== 'object') return 'snow';
  if (opts.location === 'offworld') return 'dust';
  if (opts.precipitation === 'snow') return 'snow';
  if (opts.season === 'autumn') return 'leaves';
  if (opts.season === 'winter' || opts.season === 'spring') return 'snow';
  return 'dust';
}

/** HUD name for a drift of this kind. */
export function driftLabel(kind) {
  if (kind === 'leaves') return 'LEAF DRIFT';
  if (kind === 'dust') return 'DUST DRIFT';
  return 'SNOWDRIFT';
}

// True when [s0, s1] crosses ground that keeps its own swept surface:
// a tunnel bore, a bridge deck or a village street.
function crossesSweptGround(s0, s1, seed) {
  const ranges = [
    ...tunnelLayout(s0, s1, seed),
    ...bridgeLayout(s0, s1, seed),
    ...villageLayout(s0, s1, seed),
  ];
  return ranges.some((r) => r.s0 < s1 && r.s1 > s0);
}

function bucketDrift(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs through no piles
  const rng = createRNG(seed).fork(`drift:${bucket}`);
  if (rng.next() >= DRIFT_CHANCE) return null;
  const lengthM = DRIFT_MIN_LEN_M
    + rng.next() * (DRIFT_MAX_LEN_M - DRIFT_MIN_LEN_M);
  // Offset keeps the drift inside its bucket with ≥120 m clear of both
  // neighbours, so drifts in adjacent buckets never overlap.
  const maxOff = DRIFT_BUCKET_M - 240 - lengthM;
  const s0 = bucket * DRIFT_BUCKET_M + 120 + rng.next() * Math.max(0, maxOff);
  const s1 = s0 + lengthM;
  if (crossesSweptGround(s0, s1, seed)) return null;
  const depth = 0.5 + rng.next() * 0.5; // 0.5..1, how deep-loose this pile sits
  return {
    id: `drift-${bucket}`,
    bucket,
    s0, s1, sMid: s0 + lengthM / 2, lengthM,
    depth,
    heightM: DRIFT_MIN_HEIGHT_M + depth * (DRIFT_MAX_HEIGHT_M - DRIFT_MIN_HEIGHT_M),
    // Piles bank against a verge or fill a wheel track, rarely the
    // exact centreline: -0.85..0.85 of the half-width.
    latFrac: -0.85 + rng.next() * 1.7,
    latHalfFrac: 0.18 + rng.next() * 0.24, // of the half-width
    // A pace the soft pile allows: deeper drift, slower thump-through.
    recommendedMps: clamp(15 - depth * 7, 8, 12),
  };
}

/**
 * Drifts intersecting [w0, w1]. Returns [] for empty/invalid windows
 * and never throws. The layout is scene-independent (the same piles
 * in every scene — driftSuitability decides how deep they lie today).
 */
export function driftLayout(w0, w1, seed = 0) {
  if (!Number.isFinite(w0) || !Number.isFinite(w1) || w1 <= w0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(w0 / DRIFT_BUCKET_M));
  const last = Math.floor(w1 / DRIFT_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const drift = bucketDrift(b, sd);
    if (drift && drift.s1 >= w0 && drift.s0 <= w1) out.push(drift);
  }
  return out;
}

// The drift whose band covers lateral line `lat` at half-width `hw`, if any.
function latBand(drift, hw) {
  return {
    latM: drift.latFrac * hw,
    latHalfM: Math.max(0.7, drift.latHalfFrac * hw),
  };
}

/**
 * What the car at (s, lat) is driving through, if anything. The pile
 * is an ellipse in (s, lat): sunk deepest at its heart, easing off
 * toward its feathered ends and its lee edge. Bites harder with pace
 * (a drift at a crawl only rustles) but never fully wakes up stopped.
 * Suitability scales the whole hit: a summer dusting barely registers.
 */
export function computeDrift(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, NaN);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(lat) || !Number.isFinite(hw) || hw <= 0.6) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0.01) return null;
  const seed = finiteOr(input.seed, 0) >>> 0;
  const patches = driftLayout(Math.max(0, s - 1), s + 1, seed);
  if (!patches.length) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  const paceK = 0.55 + 0.45 * smoothstep(3, 18, speed);
  let best = null;
  for (const p of patches) {
    const { latM, latHalfM } = latBand(p, hw);
    const ds = (s - p.sMid) / (p.lengthM / 2);
    const dl = Math.max(0, Math.abs(lat - latM) - vehHalf) / latHalfM;
    const d2 = ds * ds + dl * dl;
    if (d2 >= 1) continue;
    const strength = clamp((1 - d2) * p.depth * 1.5, 0, 1) * suit * paceK;
    if (strength <= 0.02) continue;
    const hit = {
      strength,
      gripCut: clamp(strength * DRIFT_GRIP_CUT, 0, 0.45),
      dragAdd: strength * DRIFT_DRAG,
      // How high the pile lifts the wheels at this instant — the view
      // camera/bump feedback reads it sized by speed in main.
      bumpM: strength * p.heightM,
      recommendedMps: p.recommendedMps,
      depth: p.depth,
      drift: p,
    };
    if (!best || hit.strength > best.strength) best = hit;
  }
  return best;
}

/**
 * The nearest drift starting ahead of `s` inside the horizon — the
 * "SNOWDRIFT AHEAD" warning. When `lat` is given (and `vehicleHalfWidth`
 * with it), only drifts whose band meets the car's count.
 */
export function nextDrift(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(hw) || hw <= 0.6) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0.01) return null;
  const horizon = clamp(finiteOr(input.horizonM, DRIFT_HORIZON_M), 0, 1000);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const patches = driftLayout(s, s + horizon, seed);
  const lat = finiteOr(input.lat, NaN);
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  for (const p of patches) {
    if (p.s0 < s) continue; // already in it — the in-drift chip owns this
    if (Number.isFinite(lat)) {
      const { latM, latHalfM } = latBand(p, hw);
      if (Math.abs(lat - latM) > latHalfM + vehHalf + 0.3) continue;
    }
    return { drift: p, distanceM: Math.max(0, p.s0 - s), recommendedMps: p.recommendedMps };
  }
  return null;
}

/**
 * The nearest drift ahead whose band overlaps the car's, and the lane
 * offset that clears it — mirroring blackIceAvoidance. A pile banked
 * against one verge can always be stepped around; a wide one filling
 * both wheel tracks cannot, and then this is null and the assist
 * simply braces through it on cut grip at the drift pace.
 */
export function driftAvoidance(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, 0);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(hw) || hw <= 0.6) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0.01) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0.9), 0, 2);
  const horizon = clamp(16 + speed * 1.5, 24, 85);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const patches = driftLayout(s, s + horizon, seed);
  for (const p of patches) {
    const { latM, latHalfM } = latBand(p, hw);
    if (Math.abs(lat - latM) > latHalfM + vehHalf + 0.3) continue;
    const clear = latHalfM + vehHalf + 0.45;
    const limit = hw - vehHalf - 0.3;
    if (limit < 0) return null;
    const candidates = [latM - clear, latM + clear]
      .map((c) => clamp(c, -limit, limit))
      .filter((c) => Math.abs(c - latM) >= clear - 1e-9);
    if (!candidates.length) continue; // too wide here — brace, don't swerve
    candidates.sort((a, b2) => Math.abs(a - lat) - Math.abs(b2 - lat));
    return { laneOffsetM: candidates[0], drift: p, distanceM: Math.max(0, p.sMid - s) };
  }
  return null;
}
