// Blazeroads — loose gravel stretches (PURE: no three.js, no DOM).
//
// The tarmac used to run unbroken forever: every kilometre the same
// sealed surface, grippy and quiet. Now seeded stretches of the road
// lose their seal altogether — a few hundred metres where the asphalt
// gives out to loose stone across the full width of the road, so the
// drive gains surfaces to read instead of only bends: the car floats
// a little, the steering goes vague, speed scrubs off through rolling
// resistance rather than brakes, and a tan plume of dust boils off the
// tyres. Ease to the pace the stretch allows (the HUD names it while
// you are on the loose), then the tarmac returns as suddenly as it
// left. Gravel never lies under a tunnel bore, on a bridge deck or
// through a village — those places keep their paved surface.
//
//   gravelSuitability({ season, precipitation, location? }) → 0..1
//     How loose the stretches run today: falling snow buries them (0),
//     a winter scene packs them down (0.45), everything else runs at
//     full looseness — rain makes mud of the top dressing, offworld
//     regolith is loose at the best of times.
//   gravelLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, depth, recommendedMps }]
//     One possible stretch per 1800 m bucket (fork of the drive seed,
//     stable per drive), never in the opening bucket, spaced so
//     stretches never overlap, and trimmed where it would cross a
//     tunnel bore, a bridge deck or a village (those keep their seal).
//   computeGravel({ s, seed, suitability }) →
//     { stretch, phase: 'inside'|'approach'|null, inside, approaching,
//       distanceM, exitDistanceM, strength, gripCut, dragAdd, depth,
//       recommendedMps, assistActive, suitability }
//     Stateless per-frame query. Inside a stretch, `strength` ramps
//     smoothly over the first/last metres (the tarmac crumbles away
//     gradually, it does not flip), and gripCut/dragAdd already carry
//     strength and depth: gravel sheds up to ~38% of grip at a deep
//     stretch's heart and drags hard — loose stone slows the car like
//     soft ground does, without the off-road penalty. Garbage in →
//     quiet out (phase null, every number inert).

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';

export const GRAVEL_BUCKET_M = 1800;
export const GRAVEL_CHANCE = 0.7;            // per-bucket chance of a stretch
export const GRAVEL_MIN_LEN_M = 150;
export const GRAVEL_MAX_LEN_M = 320;
export const GRAVEL_APPROACH_M = 350;        // HUD warning horizon
export const GRAVEL_ASSIST_M = 220;          // assists start easing off here
export const GRAVEL_EDGE_M = 18;             // crumble in/out over this
export const GRAVEL_GRIP_CUT = 0.38;         // max grip shed at a deep heart
export const GRAVEL_DRAG = 0.45;             // rolling resistance of loose stone
export const GRAVEL_MIN_SUITABILITY = 0.01;  // below this no stretch runs loose

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * How loose the gravel runs today, 0..1. Falling snow buries the
 * stones entirely; a winter scene (frozen ground, no falling snow)
 * packs the surface down so it only mostly crumbles; spring, summer,
 * autumn, rain-mud and offworld dust all run at full looseness.
 */
export function gravelSuitability(opts = {}) {
  if (!opts || typeof opts !== 'object') return 1;
  if (opts.precipitation === 'snow') return 0;
  if (opts.season === 'winter') return 0.45;
  return 1;
}

export const GRAVEL_MIN_PIECE_M = 80; // shortest trimmed piece worth laying

// The pieces of `stretch` left after cutting away every range whose
// ground keeps its tarmac (tunnel bore, bridge deck, village). A
// piece shorter than GRAVEL_MIN_PIECE_M is not worth the crumble at
// its edges, so it is dropped along with the paved ground.
function pavedPieces(stretch, seed) {
  const ranges = [
    ...tunnelLayout(stretch.s0, stretch.s1, seed),
    ...bridgeLayout(stretch.s0, stretch.s1, seed),
    ...villageLayout(stretch.s0, stretch.s1, seed),
  ]
    .filter((r) => r.s0 < stretch.s1 && r.s1 > stretch.s0)
    .sort((a, b) => a.s0 - b.s0);
  if (!ranges.length) return [stretch];
  const pieces = [];
  let cursor = stretch.s0;
  for (const r of ranges) {
    if (r.s0 > cursor) pieces.push([cursor, Math.min(r.s0, stretch.s1)]);
    cursor = Math.max(cursor, r.s1);
    if (cursor >= stretch.s1) break;
  }
  if (cursor < stretch.s1) pieces.push([cursor, stretch.s1]);
  return pieces
    .filter(([a, b2]) => b2 - a >= GRAVEL_MIN_PIECE_M)
    .map(([a, b2], i, arr) => ({
      ...stretch,
      id: arr.length > 1 ? `${stretch.id}-${i}` : stretch.id,
      s0: a, s1: b2, sMid: (a + b2) / 2, lengthM: b2 - a,
    }));
}

function bucketStretch(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch is always sealed
  const rng = createRNG(seed).fork(`gravel:${bucket}`);
  if (rng.next() >= GRAVEL_CHANCE) return null;
  const lengthM = GRAVEL_MIN_LEN_M
    + rng.next() * (GRAVEL_MAX_LEN_M - GRAVEL_MIN_LEN_M);
  // Offset keeps the stretch inside its bucket with ≥300 m clear of
  // both neighbours, so stretches in adjacent buckets never overlap.
  const maxOff = GRAVEL_BUCKET_M - 600 - lengthM;
  const s0 = bucket * GRAVEL_BUCKET_M + 300 + rng.next() * Math.max(0, maxOff);
  const depth = 0.5 + rng.next() * 0.5; // 0.5..1, how deep-loose this stretch sits
  return {
    id: `gravel-${bucket}`,
    bucket,
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2, lengthM,
    depth,
    // A pace the loose surface allows: deeper stone, slower driving.
    recommendedMps: clamp(17 - depth * 6, 10, 15),
  };
}

/**
 * Stretches intersecting [w0, w1]. Returns [] for empty/invalid
 * windows and never throws. The layout is scene-independent (the
 * same stretches in every scene — gravelSuitability decides whether
 * today's ground runs them loose).
 */
export function gravelLayout(w0, w1, seed = 0) {
  if (!Number.isFinite(w0) || !Number.isFinite(w1) || w1 <= w0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(w0 / GRAVEL_BUCKET_M));
  const last = Math.floor(w1 / GRAVEL_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const st = bucketStretch(b, sd);
    if (!st || st.s1 < w0 || st.s0 > w1) continue;
    // Bore/deck/village ground keeps its seal: lay only what is left.
    for (const piece of pavedPieces(st, sd)) {
      if (piece.s1 >= w0 && piece.s0 <= w1) out.push(piece);
    }
  }
  return out;
}

// The stretch holding s, if any (layout window of ±1 m around the car).
export function gravelAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return gravelLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

const EMPTY = {
  stretch: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity, exitDistanceM: Infinity, strength: 0,
  gripCut: 0, dragAdd: 0, depth: 0, recommendedMps: null,
  assistActive: false, suitability: 0,
};

/**
 * The gravel picture at road position `s` on this seed. Pure and
 * stateless: safe to call per sim step, garbage in → quiet out.
 * `gripCut`/`dragAdd` are 0 outside a stretch; inside, they already
 * carry the edge envelope, the stretch's depth and today's
 * suitability, ready to fold into the dynamics surface.
 */
export function computeGravel(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;
  const suitability = clamp(
    finiteOr(input.suitability, 1), 0, 1);
  if (suitability <= GRAVEL_MIN_SUITABILITY) return { ...EMPTY, suitability };

  const current = gravelAt(s, seed);
  let stretch = current;
  let distanceM = 0;
  if (!current) {
    const ahead = gravelLayout(s, s + GRAVEL_APPROACH_M, seed)
      .find((st) => st.s0 > s);
    if (!ahead) return { ...EMPTY, suitability };
    stretch = ahead;
    distanceM = ahead.s0 - s;
  }
  const inside = Boolean(current);

  // Edge envelope: the seal crumbles over GRAVEL_EDGE_M at both ends
  // so entering/leaving the loose stone is felt gradually.
  let envelope = 0;
  if (inside) {
    const fromStart = smoothstep(stretch.s0, stretch.s0 + GRAVEL_EDGE_M, s);
    const toEnd = smoothstep(stretch.s1, stretch.s1 - GRAVEL_EDGE_M, s);
    envelope = Math.min(fromStart, toEnd);
  }
  const strength = clamp(envelope * stretch.depth * suitability, 0, 1);

  return {
    stretch,
    phase: inside ? 'inside' : 'approach',
    inside,
    approaching: !inside,
    distanceM,
    exitDistanceM: inside ? Math.max(0, stretch.s1 - s) : Infinity,
    strength,
    gripCut: strength * GRAVEL_GRIP_CUT,
    dragAdd: strength * GRAVEL_DRAG,
    depth: stretch.depth,
    recommendedMps: stretch.recommendedMps,
    assistActive: inside || distanceM <= GRAVEL_ASSIST_M,
    suitability,
  };
}
