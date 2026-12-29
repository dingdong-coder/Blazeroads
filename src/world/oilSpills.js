// Blazeroads — diesel and oil spills (PURE: no three.js, no DOM).
//
// A lorry dribbles diesel from a loose filler cap after every fuel
// stop, and for a few hundred metres of road the tarmac wears a thin
// rainbow sheen no eye can miss in daylight: dark oil throwing back
// violet, teal and amber at the edges. Now seeded spills lie across
// one wheel track every few hundred metres — worst where the road is
// wet, because rain floats the film up and spreads it — and a tyre on
// one sheds a heavy slice of grip at any pace while barely dragging
// at all: oil is slippery, not sticky, the opposite of farm mud.
// The HUD names the next spill in the car's band and the pace to aim
// for while on it; the steering assists hold that pace and step
// their lane clear of a spill that can be stepped around. Still zen
// rules — no spinning out, nothing to fail, `R` still puts the car
// back on the road.
//
//   oilSuitability({ season, weather, location, precipitation }) → 0..1
//     How present the rainbow is: wet seasons and rain float the most
//     film up, falling snow buries it, dry summer only a faint sheen,
//     offworld coolant steady at a modest rate.
//   oilLayout(s0, s1, halfWidthAt, seed, suitability) →
//     [{ id, s0, s1, sMid, lat, latHalfM, lengthM, depth, side }]
//     Per 480 m bucket (fork of the drive seed, stable per drive), at
//     most one short spill down one wheel track; its chance scales
//     with suitability. Never in a bore, on a deck, through a village
//     or across the rails (rejected whole, like the mud slicks).
//   computeOilSpill({ s, lat, halfWidth, speed, seed, suitability,
//                     vehicleHalfWidth? }) →
//     null off every spill, else { strength, gripCut, dragAdd, depth,
//     recommendedMps, exitDistanceM, patch }.
//   nextOilSpill({ s, lat?, halfWidth, seed, suitability, horizonM? }) →
//     { patch, distanceM, depth, recommendedMps } | null — nearest
//     spill starting ahead inside the horizon (optionally only spills
//     crossing the car's band).
//   oilAvoidance({ s, lat, halfWidth, speed, seed, suitability,
//                  vehicleHalfWidth? }) →
//     { laneOffsetM, patch, distanceM } | null — the lane that clears
//     the next spill, or null when it sprawls too wide to step around.
//   oilLabel(location) → 'DIESEL' | 'COOLANT'
//   oilRecommendedMps(depth) → pace through a spill of that depth.

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const OIL_BUCKET_M = 480;
export const OIL_CHANCE = 0.42;                // per-bucket chance at full suitability
export const OIL_MIN_LEN_M = 9;
export const OIL_MAX_LEN_M = 26;
export const OIL_GRIP_CUT = 0.48;              // max grip shed at a spill's heart
export const OIL_GRIP_CUT_MAX = 0.55;          // …with the at-pace deepening
export const OIL_DRAG = 0.04;                  // oil is slippery, not sticky
export const OIL_HORIZON_M = 280;              // HUD "ahead" warning horizon
export const OIL_ASSIST_M = 120;               // assists ease to the pace inside this

const SEASON_WET = { spring: 0.85, autumn: 0.8, summer: 0.55, winter: 0.35 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * How present the rainbow film is, 0..1. Wet seasons float the most
 * oil up and rain spreads it thinner and wider; falling snow buries
 * the sheen (slush owns the road then); a dry summer leaves only a
 * faint trace. Offworld coolant leaks at a steady, modest rate
 * whatever the season, less under falling snow.
 */
export function oilSuitability(opts = {}) {
  if (!opts || typeof opts !== 'object') return 0;
  if (opts.location === 'offworld') {
    return opts.precipitation === 'snow' ? 0.15 : 0.45;
  }
  let suit = SEASON_WET[opts.season] ?? 0.5;
  if (opts.weather === 'cloudy') suit *= 1.15;
  if (opts.precipitation === 'rain') suit *= 1.3;
  else if (opts.precipitation === 'snow') suit *= 0.2;
  return clamp(suit, 0, 1);
}

/** Pace to aim for through a spill of the given depth (≈40 → ≈25 km/h). */
export function oilRecommendedMps(depth) {
  const d = clamp(finiteOr(depth, 0.5), 0, 1);
  return 11.1 - d * (11.1 - 6.9);
}

/** Display name for the spill under the current biome. */
export function oilLabel(location) {
  return location === 'offworld' ? 'COOLANT' : 'DIESEL';
}

function crossesKeptGround(s0, s1, seed) {
  const clash = (list) => list.some((r) => r.s0 !== undefined
    ? (r.s0 < s1 && r.s1 > s0)
    : (r.s >= s0 - 20 && r.s <= s1 + 20));
  return clash(tunnelLayout(s0, s1, seed))
    || clash(bridgeLayout(s0, s1, seed))
    || clash(villageLayout(s0, s1, seed))
    || clash(crossingLayout(s0, s1, seed));
}

// The (at most one) spill defined by a bucket, or null when the dribble
// misses here, the scene is too dry, or the ground is kept.
function bucketSpill(bucket, seed, suitability, halfWidthAt) {
  const suit = clamp(finiteOr(suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const rng = createRNG(seed).fork(`oil:${bucket}`);
  if (rng.next() >= OIL_CHANCE * suit) return null;
  const lengthM = OIL_MIN_LEN_M
    + rng.next() * (OIL_MAX_LEN_M - OIL_MIN_LEN_M);
  const s0 = bucket * OIL_BUCKET_M + rng.next() * (OIL_BUCKET_M - lengthM);
  if (crossesKeptGround(s0 - 15, s0 + lengthM + 15, seed)) return null;
  const depth = 0.4 + rng.next() * 0.6; // 0.4..1, how thick the film sits
  const side = rng.next() < 0.5 ? -1 : 1;
  const laneFrac = 0.18 + rng.next() * 0.37; // down one wheel track
  const latHalfFrac = 0.16 + rng.next() * 0.14;
  let hw;
  try { hw = halfWidthAt(s0 + lengthM / 2); } catch { return null; }
  if (!Number.isFinite(hw) || hw <= 0.6) return null;
  return {
    id: `oil-${bucket}`,
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2,
    lat: clamp(side * laneFrac * hw, -(hw - 0.55), hw - 0.55),
    latHalfM: Math.max(0.55, hw * latHalfFrac),
    lengthM, depth, side,
  };
}

/**
 * Spills intersecting [s0, s1]. Returns [] for empty/invalid windows,
 * zero suitability, or a bad width callback — never throws.
 */
export function oilLayout(s0, s1, halfWidthAt, seed = 0, suitability = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  if (typeof halfWidthAt !== 'function') return [];
  if (!(clamp(finiteOr(suitability, 0), 0, 1) > 0)) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.floor(s0 / OIL_BUCKET_M);
  const last = Math.floor(s1 / OIL_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const p = bucketSpill(b, sd, suitability, halfWidthAt);
    if (p && p.s1 >= s0 && p.s0 <= s1) out.push(p);
  }
  return out.sort((a, b2) => a.sMid - b2.sMid);
}

/**
 * What the car at (s, lat) is driving through, if anything. The spill
 * is an ellipse in (s, lat) like a mud slick, but oil bites at walking
 * pace too and deepens by a third at motorway pace, while dragging
 * almost not at all. `exitDistanceM` is the metres of film still to
 * cross.
 */
export function computeOilSpill(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(lat)) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const windowSpills = oilLayout(
    Math.max(0, s - 1), s + 1, () => finiteOr(input.halfWidth, NaN), input.seed, suit);
  if (!windowSpills.length) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  const speedK = 0.8 + 0.35 * smoothstep(0, 20, speed);
  const suitK = 0.35 + 0.65 * suit;
  let best = null;
  for (const p of windowSpills) {
    const ds = (s - p.sMid) / (p.lengthM / 2);
    const dl = Math.max(0, Math.abs(lat - p.lat) - vehHalf) / Math.max(0.1, p.latHalfM);
    const d2 = ds * ds + dl * dl;
    if (d2 >= 1) continue;
    const strength = clamp((1 - d2) * p.depth * 1.4, 0, 1);
    if (strength <= 0.02) continue;
    const hit = {
      strength,
      gripCut: clamp(strength * p.depth * speedK * suitK * OIL_GRIP_CUT, 0, OIL_GRIP_CUT_MAX),
      dragAdd: strength * p.depth * suitK * OIL_DRAG,
      depth: p.depth,
      recommendedMps: oilRecommendedMps(p.depth),
      exitDistanceM: Math.max(0, p.s1 - s),
      patch: p,
    };
    if (!best || hit.strength > best.strength) best = hit;
  }
  return best;
}

/**
 * The nearest spill starting ahead of `s` inside the horizon — the
 * "DIESEL AHEAD" warning. When `lat` is given (and `vehicleHalfWidth`
 * with it), only spills whose band meets the car count.
 */
export function nextOilSpill(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(hw) || hw <= 0.6) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const horizon = clamp(finiteOr(input.horizonM, OIL_HORIZON_M), 0, 1000);
  const spills = oilLayout(s, s + horizon, () => hw, input.seed, suit);
  const lat = finiteOr(input.lat, NaN);
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  for (const p of spills) {
    if (p.s0 < s) continue; // already on it — the in-spill chip owns this
    if (Number.isFinite(lat)
      && Math.abs(lat - p.lat) > p.latHalfM + vehHalf + 0.3) continue;
    return {
      patch: p, distanceM: Math.max(0, p.s0 - s), depth: p.depth,
      recommendedMps: oilRecommendedMps(p.depth),
    };
  }
  return null;
}

/**
 * The nearest spill ahead whose band overlaps the car's, and the lane
 * offset that clears it — mirroring mudAvoidance. A spill smeared
 * wide across both wheel tracks cannot be stepped around; then this
 * is null and the assist braces through it at the spill's pace.
 */
export function oilAvoidance(input = {}) {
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
  const spills = oilLayout(s, s + horizon, () => hw, input.seed, suit);
  for (const p of spills) {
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
