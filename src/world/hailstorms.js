// Blazeroads — localized hailstorms (PURE: no three.js, no DOM).
//
// Rain used to be one blanket over a whole cloudy scene, falling the
// same on every straight. Now a convective cell parks itself on a
// stretch of road and the driver meets it as weather with edges: a
// HAIL board on the verge, then stones rattling off the bonnet and
// bouncing white off the tarmac, the road suddenly strewn with
// rolling ice that sheds grip like ball bearings, before the cell
// thins at its far edge and the road opens up dry again. Ease off to
// the pace the cell asks for (the HUD names it, the assists hold it),
// and push through — or, on a bike, feel every stone the coupe's roof
// politely hides. Cells never lie inside a tunnel bore, where the sky
// cannot reach the road anyway.
//
//   hailSuitability({ season, timeOfDay, weather, location,
//                     precipitation? }) → 0..1
//     How convective the current scene runs: cloudy spring and autumn
//     afternoons breed hail, a clear summer noon grows none, winter
//     snow buries the cells, offworld crystal hail falls steadily.
//   hailLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, side, peak, stoneMm }]
//     One possible cell per 1800 m bucket (fork of the drive seed, so
//     the same cell sits in the stones, the grip and the HUD), never
//     in the first bucket, spaced so cells never overlap, never in a
//     bore. The layout is scene-independent — suitability decides
//     whether today's air grows the cell.
//   computeHail({ s, seed, season, timeOfDay, weather, location,
//                 precipitation?, inTunnel? }) →
//     { phase: 'approach'|'inside'|null, inside, approaching,
//       distanceM, strength, suitability, gripCut, dragAdd,
//       stoneMm, recommendedMps, assistActive, exitDistanceM }
//     Stateless per-frame query. Inside a cell, `strength` (0..1)
//     ramps smoothly in over the cell's edges so driving into the
//     storm thickens it gradually instead of snapping; `gripCut` and
//     `dragAdd` fold into the dynamics surface while on the stones.
//     Garbage in → quiet out.
//
//   hailLabel(location) → 'HAIL' | 'CRYSTAL HAIL' (offworld)
//   hailRecommendedMps(strength) → pace through a cell of that strength.

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';

export const HAIL_BUCKET_M = 1800;
export const HAIL_CHANCE = 0.55;              // per-bucket chance of a cell
export const HAIL_MIN_LEN_M = 180;
export const HAIL_MAX_LEN_M = 420;
export const HAIL_APPROACH_M = 450;           // HUD warning horizon
export const HAIL_ASSIST_M = 280;             // assists start easing off here
export const HAIL_EDGE_M = 28;                // storm thickens/clears over this
export const HAIL_MIN_SUITABILITY = 0.12;     // below this the scene grows no cells
export const HAIL_GRIP_CUT = 0.3;             // max grip shed at a cell's heart
export const HAIL_DRAG = 0.12;                // stones scrub a little speed
export const HAIL_STONE_MIN_MM = 6;           // pea-sized…
export const HAIL_STONE_MAX_MM = 24;          // …up to walnut-sized, offworld crystal at the top end

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// How readily each hour breeds convective cells (before other scales):
// afternoon heat fuels the tallest clouds, dawn and night the least.
const TIME_CONVECTIVE = { midday: 1, sunset: 0.7, sunrise: 0.45, night: 0.3 };
// A cell needs cloud to fall from; clear air grows none worth naming.
const WEATHER_CONVECTIVE = { cloudy: 1, clear: 0.08 };
// Shoulder seasons thunder; high summer still storms but shorter;
// winter trades hail for snow and the cells stay buried.
const SEASON_CONVECTIVE = { spring: 1, autumn: 0.95, summer: 0.7, winter: 0.18 };

/**
 * How convective the current scene runs, 0..1. A cloudy spring
 * afternoon scores a full 1; a clear day of any season stays under
 * the cell threshold; falling snow buries what little forms. Offworld
 * crystal hail runs at a steady, modest rate under cloud.
 */
export function hailSuitability(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const time = TIME_CONVECTIVE[input.timeOfDay];
  if (time === undefined) return 0; // no scene, no storm
  const weather = WEATHER_CONVECTIVE[input.weather] !== undefined
    ? WEATHER_CONVECTIVE[input.weather] : 0.08;
  if (input.location === 'offworld') {
    if (input.precipitation === 'snow') return 0.1;
    return clamp(0.5 * time * (weather > 0.5 ? 1 : 0.3), 0, 1);
  }
  const season = SEASON_CONVECTIVE[input.season] !== undefined
    ? SEASON_CONVECTIVE[input.season] : 0.5;
  let suit = time * weather * season;
  if (input.precipitation === 'rain') suit *= 1.15;
  else if (input.precipitation === 'snow') suit *= 0.25;
  return clamp(suit, 0, 1);
}

/** Pace to aim for through a cell of the given strength (≈54 → ≈32 km/h). */
export function hailRecommendedMps(strength) {
  const k = clamp(finiteOr(strength, 0), 0, 1);
  return 15 - k * 6.1;
}

/** Display name for the storm under the current biome. */
export function hailLabel(location) {
  return location === 'offworld' ? 'CRYSTAL HAIL' : 'HAIL';
}

function crossesBore(s0, s1, seed) {
  return tunnelLayout(s0, s1, seed).some((r) => r.s0 < s1 && r.s1 > s0);
}

function bucketCell(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch is always cell-free
  const rng = createRNG(seed).fork(`hail:${bucket}`);
  if (rng.next() >= HAIL_CHANCE) return null;
  const lengthM = HAIL_MIN_LEN_M
    + rng.next() * (HAIL_MAX_LEN_M - HAIL_MIN_LEN_M);
  // Offset keeps the cell inside its bucket with ≥300 m clear of both
  // neighbours, so cells in adjacent buckets can never overlap.
  const maxOff = HAIL_BUCKET_M - 600 - lengthM;
  const s0 = bucket * HAIL_BUCKET_M + 300 + rng.next() * Math.max(0, maxOff);
  const s1 = s0 + lengthM;
  if (crossesBore(s0 - 15, s1 + 15, seed)) return null; // sheltered ground stays dry
  const peak = 0.45 + rng.next() * 0.55; // 0.45..1, how hard this cell falls
  return {
    id: `hail-${bucket}`,
    bucket,
    s0, s1, sMid: s0 + lengthM / 2, lengthM,
    side: rng.next() < 0.5 ? -1 : 1, // verge the advance board stands on
    peak,
    stoneMm: Math.round(HAIL_STONE_MIN_MM
      + peak * (HAIL_STONE_MAX_MM - HAIL_STONE_MIN_MM)),
  };
}

/**
 * Cells intersecting [s0, s1]. Returns [] for empty/invalid windows and
 * never throws. The layout is scene-independent (the same cell in
 * every scene — hailSuitability decides whether today's air grows it,
 * exactly like the fog banks).
 */
export function hailLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / HAIL_BUCKET_M));
  const last = Math.floor(s1 / HAIL_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const cell = bucketCell(b, sd);
    if (cell && cell.s1 >= s0 && cell.s0 <= s1) out.push(cell);
  }
  return out;
}

// The cell holding s, if any (layout window of ±1 m around the car).
export function hailCellAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return hailLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

const EMPTY = {
  phase: null, inside: false, approaching: false, distanceM: Infinity,
  cell: null, strength: 0, suitability: 0, gripCut: 0, dragAdd: 0,
  stoneMm: 0, recommendedMps: null, assistActive: false, exitDistanceM: 0,
};

/**
 * The storm picture at road position `s` on this seed in this scene.
 * Pure and stateless: safe to call per sim step, garbage in → quiet
 * out. Stones roll under the tyres only while inside the cell —
 * `gripCut`/`dragAdd` are 0 on the approach, where the board and the
 * HUD warning are the whole story. Pass `inTunnel` when the car is
 * inside a bore: the sky cannot reach it there, cell or no cell.
 */
export function computeHail(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;
  const suitability = hailSuitability(input);
  if (suitability < HAIL_MIN_SUITABILITY || input.inTunnel) {
    return { ...EMPTY, suitability };
  }

  const current = hailCellAt(s, seed);
  let cell = current;
  let distanceM = 0;
  if (!current) {
    const ahead = hailLayout(s, s + HAIL_APPROACH_M, seed)
      .find((c) => c.s0 > s);
    if (!ahead) return { ...EMPTY, suitability };
    cell = ahead;
    distanceM = ahead.s0 - s;
  }
  const inside = Boolean(current);

  // The storm at its hardest under today's suitability: what lies
  // ahead (and what an assist should already be easing toward), even
  // while the car is still in clear air outside the cell.
  const peakStrength = clamp(cell.peak * suitability, 0, 1);
  const recommendedMps = hailRecommendedMps(peakStrength);
  const stoneMm = Math.max(1, Math.round(cell.stoneMm * (0.5 + 0.5 * suitability)));

  // Edge envelope: the stones thicken over HAIL_EDGE_M at both ends so
  // entering/leaving reads as driving into a cell, not flipping a
  // switch — and the grip comes back just as gradually.
  let envelope = 0;
  if (inside) {
    const fromStart = smoothstep(cell.s0, cell.s0 + HAIL_EDGE_M, s);
    const toEnd = smoothstep(cell.s1, cell.s1 - HAIL_EDGE_M, s);
    envelope = Math.min(fromStart, toEnd);
  }
  const strength = clamp(cell.peak * suitability * envelope, 0, 1);

  return {
    phase: inside ? 'inside' : 'approach',
    inside,
    approaching: !inside,
    distanceM,
    cell,
    strength,
    suitability,
    gripCut: clamp(strength * HAIL_GRIP_CUT, 0, HAIL_GRIP_CUT),
    dragAdd: strength * HAIL_DRAG,
    stoneMm,
    recommendedMps,
    assistActive: inside || distanceM <= HAIL_ASSIST_M,
    exitDistanceM: inside ? Math.max(0, cell.s1 - s) : 0,
  };
}
