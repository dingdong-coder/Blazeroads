// Blazeroads — standing water on the road: puddles & slush (PURE: no three.js, no DOM).
//
// Rain used to wet the whole road uniformly: spray mist everywhere, grip
// down everywhere, and no patch of water you could actually see, aim for
// or splash through. Now a seeded field of puddle patches sits in the
// wheel tracks — in rain they pool as dark reflective water, in falling
// snow they grow as pale slush — so the wet road has geography: steer
// around a deep patch, or plough through it at speed and feel the car
// aquaplane (grip shed grows with speed) while the spray throws up a
// rooster tail off the tyres.
//
//   puddleKind({ precipitation, season }) → 'water' | 'slush' | null
//   puddleLayout(s0, s1, halfWidthAt, seed, kind) →
//     [{ s0, s1, sMid, lat, latHalfM, lengthM, kind, depth }]
//     Patches are defined per 200 m bucket by a fork of the drive seed
//     (stable per drive, never swimming when the visible window moves),
//     elliptical in the (s, lat) plane, centred near a wheel track.
//   computePuddle({ s, lat, halfWidth, speed, seed, kind }) →
//     null off every patch, else { kind, strength, gripCut, dragAdd,
//     depth, patch } — gripCut/dragAdd already scaled by strength and by
//     how fast the car hits the water; main.js folds them into the
//     dynamics surface while the car is over a patch.

import { createRNG } from './rng.js';

export const PUDDLE_BUCKET_M = 200;
export const PUDDLE_CHANCE = 0.6;        // per-bucket chance of a patch
export const PUDDLE_MIN_LEN_M = 12;
export const PUDDLE_MAX_LEN_M = 30;
export const PUDDLE_GRIP_CUT = 0.45;     // max grip shed in deep water at speed
export const SLUSH_GRIP_CUT = 0.28;      // max grip shed in deep slush
export const PUDDLE_DRAG = 0.35;         // extra surface drag at full strength
export const SLUSH_DRAG = 0.22;
const AQUAPLANE_MIN_MPS = 6;             // water grip loss ramps in with speed…
const AQUAPLANE_FULL_MPS = 24;           // …reaching full bite at motorway pace

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Which patch kind the current scene grows, if any. */
export function puddleKind(opts = {}) {
  if (!opts || typeof opts !== 'object') return null;
  if (opts.precipitation === 'rain') return 'water';
  if (opts.precipitation === 'snow') return 'slush';
  return null;
}

// The (at most one) patch defined by a bucket, or null when the bucket
// rolls dry. `halfWidthAt` only positions the patch near a wheel track.
function bucketPatch(bucket, seed, kind, halfWidthAt) {
  const rng = createRNG(seed).fork(`puddle:${bucket}`);
  if (rng.next() >= PUDDLE_CHANCE) return null;
  const lengthM = PUDDLE_MIN_LEN_M + rng.next() * (PUDDLE_MAX_LEN_M - PUDDLE_MIN_LEN_M);
  const s0 = bucket * PUDDLE_BUCKET_M + rng.next() * (PUDDLE_BUCKET_M - lengthM);
  const depth = 0.45 + rng.next() * 0.55; // 0.45..1, how deep this patch sits
  // Wheel-track lanes: centre or one of the two worn tracks.
  const laneFrac = [-0.5, 0, 0.5][Math.floor(rng.next() * 3)];
  const latHalfFrac = 0.16 + rng.next() * 0.14; // of the half-width
  let hw;
  try { hw = halfWidthAt(s0 + lengthM / 2); } catch { return null; }
  if (!Number.isFinite(hw) || hw <= 0.2) return null;
  const latHalfM = Math.max(0.7, hw * latHalfFrac);
  return {
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2,
    lat: laneFrac * hw, latHalfM, lengthM, kind, depth,
  };
}

/**
 * Patches intersecting [s0, s1]. Returns [] for empty/invalid windows,
 * an unknown kind, or a bad width callback — never throws.
 */
export function puddleLayout(s0, s1, halfWidthAt, seed = 0, kind = null) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  if (typeof halfWidthAt !== 'function') return [];
  if (kind !== 'water' && kind !== 'slush') return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.floor(s0 / PUDDLE_BUCKET_M);
  const last = Math.floor(s1 / PUDDLE_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const p = bucketPatch(b, sd, kind, halfWidthAt);
    if (p && p.s1 >= s0 && p.s0 <= s1) out.push(p);
  }
  return out;
}

/**
 * What the car at (s, lat) is driving through, if anything. The patch
 * is an ellipse in (s, lat); strength falls off smoothly from its
 * centre, and water bites harder the faster you hit it (aquaplaning),
 * while slush drags at any pace.
 */
export function computePuddle(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, NaN);
  if (!Number.isFinite(s) || !Number.isFinite(lat)) return null;
  const kind = input.kind === 'water' || input.kind === 'slush' ? input.kind : null;
  if (!kind) return null;
  // Query a 2 m window around the car (puddleLayout excludes empty windows).
  const windowPatches = puddleLayout(
    Math.max(0, s - 1), s + 1, () => finiteOr(input.halfWidth, NaN), input.seed, kind);
  if (!windowPatches.length) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  let best = null;
  // The car is ~2 m wide: its outer tyres count as "in" a patch even
  // when the centreline misses it (vehicleHalfWidth, default point car).
  const vehHalf = clamp(finiteOr(input.vehicleHalfWidth, 0), 0, 2);
  for (const p of windowPatches) {
    const ds = (s - p.sMid) / (p.lengthM / 2);
    const dl = Math.max(0, Math.abs(lat - p.lat) - vehHalf) / Math.max(0.1, p.latHalfM);
    const d2 = ds * ds + dl * dl;
    if (d2 >= 1) continue;
    const strength = clamp((1 - d2) * p.depth * 1.4, 0, 1);
    if (strength <= 0.02) continue;
    const speedK = kind === 'water'
      ? 0.25 + 0.75 * smoothstep(AQUAPLANE_MIN_MPS, AQUAPLANE_FULL_MPS, speed)
      : 0.6 + 0.4 * smoothstep(2, 14, speed);
    const gripCut = clamp(strength * p.depth * speedK
      * (kind === 'water' ? PUDDLE_GRIP_CUT : SLUSH_GRIP_CUT), 0, 0.6);
    const dragAdd = strength * p.depth
      * (kind === 'water' ? PUDDLE_DRAG : SLUSH_DRAG) * (0.4 + 0.6 * speedK);
    const hit = { kind, strength, gripCut, dragAdd, depth: p.depth, patch: p };
    if (!best || hit.strength > best.strength) best = hit;
  }
  return best;
}
