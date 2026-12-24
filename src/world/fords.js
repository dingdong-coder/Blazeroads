// Blazeroads — road fords (PURE: no three.js, no DOM).
//
// Bridges carry the road over water; a ford is the older answer — the
// road dips straight through a shallow stream and you drive through
// it. Seeded fords now cross the drive every couple of kilometres: a
// run of open water lying across the full width of the tarmac (and
// spilling to both verges), deepest in a channel off to one side,
// with a gentle sideways current you can feel shoving at the wheels.
// Ease to the pace the water allows, breathe in at the entry splash,
// and wade through: the surface sheds grip and drags hard, the tyres
// throw a rooster tail, and the engine note goes muffled-wet. Fords
// never lie in a tunnel bore, on a bridge deck or through a village:
// those keep their dry road. Still zen rules — no stalling, no
// failing, and `R` still puts the car back on the road.
//
//   fordSuitability({ season, precipitation, location? }) → 0..1
//     How swollen the streams run today: rain tops them up (1),
//     spring snowmelt next (0.85), autumn (0.75), a dry summer trickle
//     (0.55), winter's frozen shallows (0.35), and offworld channels
//     run at a steady 0.8. The value scales depth, current and bite.
//   fordLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, depthM, depth, side,
//        thalwegFrac, recommendedMps }]
//     One possible ford per 2400 m bucket (fork of the drive seed,
//     stable per drive), never in the opening bucket, rejected whole
//     where it would cross a bore, a deck or a village. `side` is the
//     current's push (+1 right, -1 left of the centreline); the
//     deepest water sits at `thalwegFrac` of the half-width.
//   computeFord({ s, lat?, seed, suitability?, halfWidthM? }) →
//     { ford, phase: 'inside'|'approach'|null, inside, approaching,
//       distanceM, exitDistanceM, side, depthM, localDepthM, strength,
//       gripCut, dragAdd, currentMps, currentAccelMps2,
//       recommendedMps, assistActive, suitability }
//     Stateless per-frame query. Inside a ford, `strength` ramps over
//     the first/last metres; gripCut/dragAdd already carry strength,
//     depth and suitability. The current is a real lateral push,
//     ready to fold into the dynamics crosswind channel.

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';

export const FORD_BUCKET_M = 2400;
export const FORD_CHANCE = 0.62;              // per-bucket chance of a ford
export const FORD_MIN_LEN_M = 12;
export const FORD_MAX_LEN_M = 26;
export const FORD_MIN_DEPTH_M = 0.18;         // ankle-deep at the shallow ford
export const FORD_MAX_DEPTH_M = 0.45;         // shin-deep at the deepest channel
export const FORD_APPROACH_M = 300;           // HUD warning horizon
export const FORD_ASSIST_M = 200;             // assists start easing off here
export const FORD_EDGE_M = 4;                 // splash in/out over this
export const FORD_GRIP_CUT = 0.42;            // max grip shed at a ford's heart
export const FORD_DRAG = 0.55;                // water drags like soft ground
export const FORD_CURRENT_ACCEL = 0.9;        // m/s² sideways shove at full flow
export const FORD_MIN_SUITABILITY = 0.01;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * How swollen the streams run today, 0..1. Rain fills them, spring
 * snowmelt feeds them, a dry summer leaves a trickle, winter locks
 * them into shallow ice-edged runnels, and offworld channels flow
 * steadily whatever the "season".
 */
export function fordSuitability(opts = {}) {
  if (!opts || typeof opts !== 'object') return 0.6;
  if (opts.location === 'offworld') return 0.8;
  if (opts.precipitation === 'rain') return 1;
  if (opts.precipitation === 'snow') return 0.5;
  if (opts.season === 'spring') return 0.85;
  if (opts.season === 'autumn') return 0.75;
  if (opts.season === 'winter') return 0.35;
  return 0.55;
}

// True when [s0, s1] crosses ground that keeps its own dry surface:
// a tunnel bore, a bridge deck or a village street.
function crossesDryGround(s0, s1, seed) {
  const ranges = [
    ...tunnelLayout(s0, s1, seed),
    ...bridgeLayout(s0, s1, seed),
    ...villageLayout(s0, s1, seed),
  ];
  return ranges.some((r) => r.s0 < s1 && r.s1 > s0);
}

function bucketFord(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs through no stream
  const rng = createRNG(seed).fork(`ford:${bucket}`);
  if (rng.next() >= FORD_CHANCE) return null;
  const lengthM = FORD_MIN_LEN_M
    + rng.next() * (FORD_MAX_LEN_M - FORD_MIN_LEN_M);
  // Offset keeps the ford inside its bucket with ≥350 m clear of both
  // neighbours, so fords in adjacent buckets never overlap.
  const maxOff = FORD_BUCKET_M - 700 - lengthM;
  const s0 = bucket * FORD_BUCKET_M + 350 + rng.next() * Math.max(0, maxOff);
  const s1 = s0 + lengthM;
  if (crossesDryGround(s0, s1, seed)) return null;
  const depth = 0.5 + rng.next() * 0.5; // 0.5..1, how deep this ford runs
  const depthM = FORD_MIN_DEPTH_M + depth * (FORD_MAX_DEPTH_M - FORD_MIN_DEPTH_M);
  return {
    id: `ford-${bucket}`,
    bucket,
    s0, s1, sMid: s0 + lengthM / 2, lengthM,
    depthM, depth,
    side: rng.next() < 0.5 ? -1 : 1, // the current's push direction
    thalwegFrac: -0.45 + rng.next() * 0.9, // deepest water, of the half-width
    // A pace the water allows: deeper ford, slower wading.
    recommendedMps: clamp(12 - depth * 6, 6, 10),
  };
}

/**
 * Fords intersecting [w0, w1]. Returns [] for empty/invalid windows
 * and never throws. The layout is scene-independent (the same streams
 * in every scene — fordSuitability decides how deep they run today).
 */
export function fordLayout(w0, w1, seed = 0) {
  if (!Number.isFinite(w0) || !Number.isFinite(w1) || w1 <= w0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(w0 / FORD_BUCKET_M));
  const last = Math.floor(w1 / FORD_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const ford = bucketFord(b, sd);
    if (ford && ford.s1 >= w0 && ford.s0 <= w1) out.push(ford);
  }
  return out;
}

// The ford holding s, if any (layout window of ±1 m around the car).
export function fordAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return fordLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

const EMPTY = {
  ford: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity, exitDistanceM: Infinity, side: 0,
  depthM: 0, localDepthM: 0, strength: 0, gripCut: 0, dragAdd: 0,
  currentMps: 0, currentAccelMps2: 0,
  recommendedMps: null, assistActive: false, suitability: 0,
};

/**
 * The ford picture at road position `s` (and lateral `lat`, when
 * given) on this seed. Pure and stateless: safe to call per sim step,
 * garbage in → quiet out. `localDepthM` is the water depth at the
 * car's lateral line — shallower toward the banks, deepest in the
 * channel — scaled by how swollen the stream runs today.
 */
export function computeFord(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;
  const suitability = clamp(finiteOr(input.suitability, 0.6), 0, 1);
  if (suitability <= FORD_MIN_SUITABILITY) return { ...EMPTY, suitability };

  const current = fordAt(s, seed);
  let ford = current;
  let distanceM = 0;
  if (!current) {
    const ahead = fordLayout(s, s + FORD_APPROACH_M, seed)
      .find((f) => f.s0 > s);
    if (!ahead) return { ...EMPTY, suitability };
    ford = ahead;
    distanceM = ahead.s0 - s;
  }
  const inside = Boolean(current);

  // Edge envelope: the wheels splash in over the first metres and
  // climb out over the last, so the bite never flips on/off.
  let envelope = 0;
  if (inside) {
    const fromStart = smoothstep(ford.s0, ford.s0 + FORD_EDGE_M, s);
    const toEnd = smoothstep(ford.s1, ford.s1 - FORD_EDGE_M, s);
    envelope = Math.min(fromStart, toEnd);
  }
  const strength = clamp(envelope * ford.depth * suitability, 0, 1);

  // Depth at the car's line: full in the channel, easing off toward
  // the banks where the water shallows (and where a careful driver
  // aims). No lateral given → the channel's own depth.
  const hw = finiteOr(input.halfWidthM, NaN);
  const lat = finiteOr(input.lat, NaN);
  let localDepthM = ford.depthM * suitability;
  if (Number.isFinite(lat) && Number.isFinite(hw) && hw > 0.5) {
    const thalweg = ford.thalwegFrac * hw;
    const away = clamp(Math.abs(lat - thalweg) / hw, 0, 1);
    localDepthM = ford.depthM * suitability * envelope * (1 - 0.55 * away);
  } else if (inside) {
    localDepthM *= envelope;
  }

  return {
    ford,
    phase: inside ? 'inside' : 'approach',
    inside,
    approaching: !inside,
    distanceM,
    exitDistanceM: inside ? Math.max(0, ford.s1 - s) : Infinity,
    side: ford.side,
    depthM: ford.depthM * suitability,
    localDepthM,
    strength,
    gripCut: strength * FORD_GRIP_CUT,
    dragAdd: strength * FORD_DRAG,
    currentMps: ford.side * strength * (0.6 + 1.4 * ford.depth) * suitability,
    currentAccelMps2: ford.side * strength * FORD_CURRENT_ACCEL,
    recommendedMps: ford.recommendedMps,
    assistActive: inside || distanceM <= FORD_ASSIST_M,
    suitability,
  };
}
