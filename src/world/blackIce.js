// Blazeroads — black ice on cold clear mornings (PURE: no three.js, no DOM).
//
// Clear winter used to be the grippiest driving in the game — grip 1.0 on
// a frosty midday — which is backwards: the dangerous ice is the clear-sky
// kind, formed overnight on shaded stretches and gone almost as soon as
// the sun or traffic works it. Now a seeded field of glazed patches lies
// in the wheel tracks on cold clear scenes (winter strongest, shoulder
// seasons at dawn only, never under cloud or falling precipitation —
// that is slush's job): a pale, glassy sheen you can just read ahead,
// and a proper bite of lost grip the moment a tyre is on it, at any
// pace — unlike aquaplaning, ice does not wait for speed. Bridges freeze
// first: exposure (the caller passes the bridge deck's exposure) deepens
// the cut. The HUD names the next patch ahead and calls BLACK ICE while
// you are on it; the steering assists step their lane clear of a narrow
// patch ahead when one can be stepped around, and brace through a wide
// one. Still zen rules — no spinning out, nothing to fail, `R` still
// puts the car back on the road.
//
//   blackIceSuitability({ season, timeOfDay, weather, location,
//                         precipitation }) → 0..1
//     How frosty the scene is: clear winter ≈ 1 (dawn strongest),
//     clear autumn/spring mornings less, cloudy/wet/offworld/summer 0.
//   blackIceLayout(s0, s1, halfWidthAt, seed, suitability) →
//     [{ id, s0, s1, sMid, lat, latHalfM, lengthM, depth }]
//     Per 220 m bucket (fork of the drive seed, stable per drive), at
//     most one wide glazed patch in/near a wheel track; its chance
//     scales with suitability, so a marginal dawn grows a sparse field.
//   computeBlackIce({ s, lat, halfWidth, speed, seed, suitability,
//                     vehicleHalfWidth?, exposure? }) →
//     null off every patch, else { strength, gripCut, dragAdd, depth,
//     patch } — gripCut up to BLACK_ICE_GRIP_CUT even crawling, dragAdd
//     deliberately tiny (ice is slippery, not sticky).
//   nextBlackIce({ s, lat?, halfWidth, seed, suitability, horizonM? }) →
//     { patch, distanceM, depth } | null — nearest patch starting ahead
//     inside the horizon (optionally only patches crossing the car's band).
//   blackIceAvoidance({ s, lat, halfWidth, speed, seed, suitability,
//                       vehicleHalfWidth? }) →
//     { laneOffsetM, patch, distanceM } | null — like potholeAvoidance:
//     the lane that clears the next patch, or null when the glaze is too
//     wide to step around on the road.

import { createRNG } from './rng.js';

export const BLACK_ICE_BUCKET_M = 220;
export const BLACK_ICE_CHANCE = 0.55;        // per-bucket chance at full suitability
export const BLACK_ICE_MIN_LEN_M = 16;
export const BLACK_ICE_MAX_LEN_M = 44;
export const BLACK_ICE_GRIP_CUT = 0.55;      // max grip shed at a patch's heart
export const BLACK_ICE_DRAG = 0.06;          // ice barely drags — it just lets go
export const BLACK_ICE_HORIZON_M = 280;      // HUD "ahead" warning horizon
const EXPOSURE_GAIN = 0.25;                  // bridge decks freeze first (+25% bite)

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

const SEASON_FROST = { winter: 1, autumn: 0.55, spring: 0.42, summer: 0 };
const TIME_FROST = { sunrise: 1, night: 0.9, sunset: 0.85, midday: 0.7 };

/**
 * How frosty the scene is, 0..1. Clear skies radiate heat away overnight
 * and let frost form; cloud (and the precipitation it brings) keeps the
 * road at air temperature instead. Offworld has no frost seasons to
 * read, so its roads stay glazed only in the figurative sense.
 */
export function blackIceSuitability(opts = {}) {
  if (!opts || typeof opts !== 'object') return 0;
  if (opts.weather !== 'clear') return 0;
  if (opts.location === 'offworld') return 0;
  const precip = opts.precipitation;
  if (precip && precip !== 'none') return 0;
  const season = SEASON_FROST[opts.season] ?? 0;
  const time = TIME_FROST[opts.timeOfDay] ?? 0.7;
  return clamp(season * time, 0, 1);
}

// The (at most one) patch defined by a bucket, or null when it rolls dry
// or the scene is too mild for frost.
function bucketPatch(bucket, seed, suitability, halfWidthAt) {
  const suit = clamp(finiteOr(suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const rng = createRNG(seed).fork(`blackice:${bucket}`);
  if (rng.next() >= BLACK_ICE_CHANCE * suit) return null;
  const lengthM = BLACK_ICE_MIN_LEN_M
    + rng.next() * (BLACK_ICE_MAX_LEN_M - BLACK_ICE_MIN_LEN_M);
  const s0 = bucket * BLACK_ICE_BUCKET_M + rng.next() * (BLACK_ICE_BUCKET_M - lengthM);
  const depth = 0.5 + rng.next() * 0.5; // 0.5..1, how glazed this patch sits
  const laneFrac = [-0.55, -0.25, 0, 0.25, 0.55][Math.floor(rng.next() * 5)];
  const latHalfFrac = 0.24 + rng.next() * 0.2; // of the half-width — wider than a puddle
  let hw;
  try { hw = halfWidthAt(s0 + lengthM / 2); } catch { return null; }
  if (!Number.isFinite(hw) || hw <= 0.6) return null;
  return {
    id: `ice-${bucket}`,
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2,
    lat: clamp(laneFrac * hw, -(hw - 0.55), hw - 0.55),
    latHalfM: Math.max(0.8, hw * latHalfFrac),
    lengthM, depth,
  };
}

/**
 * Patches intersecting [s0, s1]. Returns [] for empty/invalid windows,
 * zero suitability, or a bad width callback — never throws.
 */
export function blackIceLayout(s0, s1, halfWidthAt, seed = 0, suitability = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  if (typeof halfWidthAt !== 'function') return [];
  if (!(clamp(finiteOr(suitability, 0), 0, 1) > 0)) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.floor(s0 / BLACK_ICE_BUCKET_M);
  const last = Math.floor(s1 / BLACK_ICE_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const p = bucketPatch(b, sd, suitability, halfWidthAt);
    if (p && p.s1 >= s0 && p.s0 <= s1) out.push(p);
  }
  return out.sort((a, b2) => a.sMid - b2.sMid);
}

/**
 * What the car at (s, lat) is driving through, if anything. The patch
 * is an ellipse in (s, lat) like a puddle, but ice bites at walking
 * pace too: the speed factor only deepens the cut by a quarter from a
 * crawl to motorway pace. `exposure` (0..1, e.g. bridge midspan, where
 * decks freeze first) deepens the cut by up to EXPOSURE_GAIN.
 */
export function computeBlackIce(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(lat)) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const windowPatches = blackIceLayout(
    Math.max(0, s - 1), s + 1, () => finiteOr(input.halfWidth, NaN), input.seed, suit);
  if (!windowPatches.length) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  const exposureK = 1 + EXPOSURE_GAIN * clamp(finiteOr(input.exposure, 0), 0, 1);
  const speedK = 0.8 + 0.2 * smoothstep(0, 20, speed);
  let best = null;
  for (const p of windowPatches) {
    const ds = (s - p.sMid) / (p.lengthM / 2);
    const dl = Math.max(0, Math.abs(lat - p.lat) - vehHalf) / Math.max(0.1, p.latHalfM);
    const d2 = ds * ds + dl * dl;
    if (d2 >= 1) continue;
    const strength = clamp((1 - d2) * p.depth * 1.4, 0, 1);
    if (strength <= 0.02) continue;
    const hit = {
      strength,
      gripCut: clamp(strength * p.depth * speedK * exposureK * BLACK_ICE_GRIP_CUT, 0, 0.65),
      dragAdd: strength * p.depth * BLACK_ICE_DRAG,
      depth: p.depth,
      patch: p,
    };
    if (!best || hit.strength > best.strength) best = hit;
  }
  return best;
}

/**
 * The nearest patch starting ahead of `s` inside the horizon — the
 * "BLACK ICE AHEAD" warning. When `lat` is given (and `vehicleHalfWidth`
 * with it), only patches whose band meets the car's count: glaze on the
 * far verge is the other lane's problem.
 */
export function nextBlackIce(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(hw) || hw <= 0.6) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const horizon = clamp(finiteOr(input.horizonM, BLACK_ICE_HORIZON_M), 0, 1000);
  const patches = blackIceLayout(s, s + horizon, () => hw, input.seed, suit);
  const lat = finiteOr(input.lat, NaN);
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  for (const p of patches) {
    if (p.s0 < s) continue; // already on it — the BLACK ICE chip owns this
    if (Number.isFinite(lat)
      && Math.abs(lat - p.lat) > p.latHalfM + vehHalf + 0.3) continue;
    return { patch: p, distanceM: Math.max(0, p.s0 - s), depth: p.depth };
  }
  return null;
}

/**
 * The nearest patch ahead whose band overlaps the car's, and the lane
 * offset that clears it — mirroring potholeAvoidance. Wide glaze often
 * cannot be stepped around on a two-lane road; then this is null and
 * the assist simply braces through it on cut grip.
 */
export function blackIceAvoidance(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, 0);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(hw) || hw <= 0.6) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0.9), 0, 2);
  const horizon = clamp(16 + speed * 1.5, 24, 85);
  const patches = blackIceLayout(s, s + horizon, () => hw, input.seed, suit);
  for (const p of patches) {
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
