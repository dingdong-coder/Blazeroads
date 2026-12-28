// Blazeroads — farm-gate mud slicks (PURE: no three.js, no DOM).
//
// Tractors turn out of field gates loaded with wet earth, and where
// they cross, the road wears their mud: brown streaks dragged down
// one lane for tens of metres, deepest where the wheels left the gate
// and feathering out as traffic works it away. Now seeded slicks lie
// across one lane every few hundred metres in the wet seasons —
// brown (pale mineral slurry offworld) — and a tyre on one sheds a
// honest slice of grip and drags, hardest at pace on wet mud, while
// the thrown-up earth coats the windscreen like every other road
// grime until the washer clears it. The HUD names the next slick in
// your band and the pace to aim for while in it; the steering assists
// hold that pace and step their lane clear of a slick that can be
// stepped around. Still zen rules — no spinning out, nothing to fail,
// `R` still puts the car back on the road.
//
//   mudSuitability({ season, weather, location, precipitation }) → 0..1
//     How wet the fields are: spring/autumn wettest, rain churns more
//     mud up, snow locks the gates shut, dry summer only a dusting.
//   mudLayout(s0, s1, halfWidthAt, seed, suitability) →
//     [{ id, s0, s1, sMid, lat, latHalfM, lengthM, depth, side }]
//     Per 360 m bucket (fork of the drive seed, stable per drive), at
//     most one slick dragged down one lane; its chance scales with
//     suitability. Never in a bore, on a deck, through a village or
//     across the rails (rejected whole, like the sheep crossings).
//   computeMud({ s, lat, halfWidth, speed, seed, suitability,
//                vehicleHalfWidth? }) →
//     null off every slick, else { strength, gripCut, dragAdd, depth,
//     recommendedMps, exitDistanceM, patch }.
//   nextMud({ s, lat?, halfWidth, seed, suitability, horizonM? }) →
//     { patch, distanceM, depth, recommendedMps } | null — nearest
//     slick starting ahead inside the horizon (optionally only slicks
//     crossing the car's band).
//   mudAvoidance({ s, lat, halfWidth, speed, seed, suitability,
//                  vehicleHalfWidth? }) →
//     { laneOffsetM, patch, distanceM } | null — the lane that clears
//     the next slick, or null when it sprawls too wide to step around.
//   mudLabel(location) → 'MUD' | 'SLURRY'
//   mudRecommendedMps(depth) → pace through a slick of that depth.

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const MUD_BUCKET_M = 360;
export const MUD_CHANCE = 0.5;               // per-bucket chance at full suitability
export const MUD_MIN_LEN_M = 20;
export const MUD_MAX_LEN_M = 58;
export const MUD_GRIP_CUT = 0.42;            // max grip shed at a slick's heart
export const MUD_DRAG = 0.38;                // wet earth scrubs like soft ground
export const MUD_HORIZON_M = 280;            // HUD "ahead" warning horizon
export const MUD_ASSIST_M = 130;             // assists ease to the pace inside this

const SEASON_WET = { spring: 0.85, autumn: 0.8, summer: 0.35, winter: 0.3 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * How churned-up the fields are, 0..1. Wet seasons drag the most mud
 * onto the tarmac; rain freshens every slick; falling snow locks the
 * gates; a dry summer leaves only a dusty smear offworld slurry runs
 * at a steady, modest rate whatever the "season" there.
 */
export function mudSuitability(opts = {}) {
  if (!opts || typeof opts !== 'object') return 0;
  if (opts.location === 'offworld') {
    return opts.precipitation === 'snow' ? 0.15 : 0.45;
  }
  let suit = SEASON_WET[opts.season] ?? 0.5;
  if (opts.weather === 'cloudy') suit *= 1.15;
  if (opts.precipitation === 'rain') suit *= 1.25;
  else if (opts.precipitation === 'snow') suit *= 0.25;
  return clamp(suit, 0, 1);
}

/** Pace to aim for through a slick of the given depth (≈50 → ≈30 km/h). */
export function mudRecommendedMps(depth) {
  const d = clamp(finiteOr(depth, 0.5), 0, 1);
  return 13.9 - d * (13.9 - 8.3);
}

/** Display name for the slick under the current biome. */
export function mudLabel(location) {
  return location === 'offworld' ? 'SLURRY' : 'MUD';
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

// The (at most one) slick defined by a bucket, or null when no tractor
// turns out of its gate here, the scene is too dry, or the ground is kept.
function bucketSlick(bucket, seed, suitability, halfWidthAt) {
  const suit = clamp(finiteOr(suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const rng = createRNG(seed).fork(`mud:${bucket}`);
  if (rng.next() >= MUD_CHANCE * suit) return null;
  const lengthM = MUD_MIN_LEN_M
    + rng.next() * (MUD_MAX_LEN_M - MUD_MIN_LEN_M);
  const s0 = bucket * MUD_BUCKET_M + rng.next() * (MUD_BUCKET_M - lengthM);
  if (crossesKeptGround(s0 - 15, s0 + lengthM + 15, seed)) return null;
  const depth = 0.45 + rng.next() * 0.55; // 0.45..1, how thick the smear sits
  const side = rng.next() < 0.5 ? -1 : 1;
  const laneFrac = 0.38 + rng.next() * 0.22; // dragged down one lane
  const latHalfFrac = 0.32 + rng.next() * 0.2;
  let hw;
  try { hw = halfWidthAt(s0 + lengthM / 2); } catch { return null; }
  if (!Number.isFinite(hw) || hw <= 0.6) return null;
  return {
    id: `mud-${bucket}`,
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2,
    lat: clamp(side * laneFrac * hw, -(hw - 0.55), hw - 0.55),
    latHalfM: Math.max(0.8, hw * latHalfFrac),
    lengthM, depth, side,
  };
}

/**
 * Slicks intersecting [s0, s1]. Returns [] for empty/invalid windows,
 * zero suitability, or a bad width callback — never throws.
 */
export function mudLayout(s0, s1, halfWidthAt, seed = 0, suitability = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  if (typeof halfWidthAt !== 'function') return [];
  if (!(clamp(finiteOr(suitability, 0), 0, 1) > 0)) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.floor(s0 / MUD_BUCKET_M);
  const last = Math.floor(s1 / MUD_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const p = bucketSlick(b, sd, suitability, halfWidthAt);
    if (p && p.s1 >= s0 && p.s0 <= s1) out.push(p);
  }
  return out.sort((a, b2) => a.sMid - b2.sMid);
}

/**
 * What the car at (s, lat) is driving through, if anything. The slick
 * is an ellipse in (s, lat) like a puddle, but wet earth bites harder
 * the faster you hit it and drags like soft ground besides; a drier
 * scene's smear only ever grips at a discount. `exitDistanceM` is the
 * metres of slick still to cross.
 */
export function computeMud(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(lat)) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const windowSlicks = mudLayout(
    Math.max(0, s - 1), s + 1, () => finiteOr(input.halfWidth, NaN), input.seed, suit);
  if (!windowSlicks.length) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  const speedK = 0.75 + 0.25 * smoothstep(0, 20, speed);
  const suitK = 0.35 + 0.65 * suit;
  let best = null;
  for (const p of windowSlicks) {
    const ds = (s - p.sMid) / (p.lengthM / 2);
    const dl = Math.max(0, Math.abs(lat - p.lat) - vehHalf) / Math.max(0.1, p.latHalfM);
    const d2 = ds * ds + dl * dl;
    if (d2 >= 1) continue;
    const strength = clamp((1 - d2) * p.depth * 1.4, 0, 1);
    if (strength <= 0.02) continue;
    const hit = {
      strength,
      gripCut: clamp(strength * p.depth * speedK * suitK * MUD_GRIP_CUT, 0, 0.5),
      dragAdd: strength * p.depth * suitK * MUD_DRAG,
      depth: p.depth,
      recommendedMps: mudRecommendedMps(p.depth),
      exitDistanceM: Math.max(0, p.s1 - s),
      patch: p,
    };
    if (!best || hit.strength > best.strength) best = hit;
  }
  return best;
}

/**
 * The nearest slick starting ahead of `s` inside the horizon — the
 * "MUD AHEAD" warning. When `lat` is given (and `vehicleHalfWidth`
 * with it), only slicks whose band meets the car count.
 */
export function nextMud(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(hw) || hw <= 0.6) return null;
  const suit = clamp(finiteOr(input.suitability, 0), 0, 1);
  if (suit <= 0) return null;
  const horizon = clamp(finiteOr(input.horizonM, MUD_HORIZON_M), 0, 1000);
  const slicks = mudLayout(s, s + horizon, () => hw, input.seed, suit);
  const lat = finiteOr(input.lat, NaN);
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  for (const p of slicks) {
    if (p.s0 < s) continue; // already on it — the in-slick chip owns this
    if (Number.isFinite(lat)
      && Math.abs(lat - p.lat) > p.latHalfM + vehHalf + 0.3) continue;
    return {
      patch: p, distanceM: Math.max(0, p.s0 - s), depth: p.depth,
      recommendedMps: mudRecommendedMps(p.depth),
    };
  }
  return null;
}

/**
 * The nearest slick ahead whose band overlaps the car's, and the lane
 * offset that clears it — mirroring blackIceAvoidance. A slick dragged
 * wide across both lanes cannot be stepped around; then this is null
 * and the assist braces through it at the slick's pace.
 */
export function mudAvoidance(input = {}) {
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
  const slicks = mudLayout(s, s + horizon, () => hw, input.seed, suit);
  for (const p of slicks) {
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
