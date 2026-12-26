// Blazeroads — cattle grids (PURE: no three.js, no DOM).
//
// Farm country has a rhythm only the wheels know: every couple of
// kilometres the tarmac is interrupted by a cattle grid — a steel
// pit of parallel bars set flush across the full road width between
// gates and fences, signed on the approach verge. Roll over one at
// pace and the whole car rattles bar by bar: a clattering buzz
// through the bodywork, a scrub of speed and a whiff of lost grip,
// while easing to the signed pace turns it into a civilised rumble.
// Unlike a pothole there is nothing to steer around — the grid spans
// the road — so it is a pace you read ahead and settle into, exactly
// as the HUD and the assists do. Still zen rules: nothing to fail,
// `R` still puts the car back on the road.
//
//   cattleGridLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, barCount, barSpacingM,
//        recommendedMps }]
//     One possible grid per 1700 m bucket (fork of the drive seed,
//     stable per drive), never in the opening bucket, rejected whole
//     where it would cross a bore, a deck, a village or a rail
//     crossing. The bars run across the road; `barSpacingM` is their
//     pitch along it.
//   computeCattleGrid({ s, lat, halfWidth, speed, seed }) →
//     null off every grid, else { strength, rattle, barIndex, gripCut,
//     dragAdd, bumpM, recommendedMps, grid } — strength is the
//     envelope over the grid's run, rattle the bar-by-bar buzz at
//     this instant (peaking as a wheel meets each bar), bumpM how
//     high the bars lift the wheels.
//   nextCattleGrid({ s, seed, horizonM? }) →
//     { grid, distanceM, recommendedMps } | null — nearest grid
//     starting ahead inside the horizon.
//   cattleGridAssistCap({ s, seed, ... }) → recommendedMps | null —
//     the pace every assist holds approaching or on a grid.
//   createCattleGridTracker() → { update(hit, speedMps) → event | null,
//     reset(), crossings, lastCrossing }
//     Fires once per grid as the car enters it at pace, re-arming
//     when the car leaves the grid, so a grid thuds once — not for
//     every sim step spent rattling over it.

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const CATTLE_GRID_BUCKET_M = 1700;
export const CATTLE_GRID_CHANCE = 0.72;         // per-bucket chance of a grid
export const CATTLE_GRID_MIN_LEN_M = 3.0;       // along the road
export const CATTLE_GRID_MAX_LEN_M = 4.4;
export const CATTLE_GRID_BAR_SPACING_M = 0.42;  // pitch of the steel bars
export const CATTLE_GRID_GRIP_CUT = 0.1;        // max grip shed on the bars
export const CATTLE_GRID_DRAG = 0.16;           // bars scrub a little speed
export const CATTLE_GRID_HORIZON_M = 280;       // HUD "ahead" warning horizon
export const CATTLE_GRID_ASSIST_M = 170;        // assists ease off inside this
export const CATTLE_GRID_CROSS_STRENGTH = 0.3;  // tracker fires at/above this
const CROSS_MIN_MPS = 2.5;                      // slower than this just ticks over

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// True when [s0, s1] crosses ground that keeps its own surface: a
// tunnel bore, a bridge deck, a village street or rail tracks.
function crossesKeptGround(s0, s1, seed) {
  const ranges = [
    ...tunnelLayout(s0, s1, seed),
    ...bridgeLayout(s0, s1, seed),
    ...villageLayout(s0, s1, seed),
    ...crossingLayout(s0, s1, seed),
  ];
  return ranges.some((r) => r.s0 < s1 && r.s1 > s0);
}

function bucketGrid(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs through no gates
  const rng = createRNG(seed).fork(`cattlegrid:${bucket}`);
  if (rng.next() >= CATTLE_GRID_CHANCE) return null;
  const lengthM = CATTLE_GRID_MIN_LEN_M
    + rng.next() * (CATTLE_GRID_MAX_LEN_M - CATTLE_GRID_MIN_LEN_M);
  // Offset keeps the grid inside its bucket with ≥160 m clear of both
  // neighbours, so grids in adjacent buckets never overlap.
  const maxOff = CATTLE_GRID_BUCKET_M - 320 - lengthM;
  const s0 = bucket * CATTLE_GRID_BUCKET_M + 160 + rng.next() * Math.max(0, maxOff);
  const s1 = s0 + lengthM;
  if (crossesKeptGround(s0, s1, seed)) return null;
  const barCount = Math.max(4, Math.round(lengthM / CATTLE_GRID_BAR_SPACING_M));
  return {
    id: `grid-${bucket}`,
    bucket,
    s0, s1, sMid: s0 + lengthM / 2, lengthM,
    barCount,
    barSpacingM: lengthM / barCount,
    // A pace the bars allow: longer (deeper-pitched) grids ask slower.
    recommendedMps: clamp(9.5 - (lengthM - CATTLE_GRID_MIN_LEN_M) * 1.4, 7, 9.5),
  };
}

/**
 * Grids intersecting [w0, w1]. Returns [] for empty/invalid windows
 * and never throws. The layout is scene-independent (the same grids
 * in every season — farm country is farm country).
 */
export function cattleGridLayout(w0, w1, seed = 0) {
  if (!Number.isFinite(w0) || !Number.isFinite(w1) || w1 <= w0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(w0 / CATTLE_GRID_BUCKET_M));
  const last = Math.floor(w1 / CATTLE_GRID_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const grid = bucketGrid(b, sd);
    if (grid && grid.s1 >= w0 && grid.s0 <= w1) out.push(grid);
  }
  return out;
}

/**
 * What the car at (s, lat) is driving over, if anything. The grid
 * spans the full width, so lateral position only matters off the
 * road altogether. The rattle peaks each time the wheels meet a
 * bar: barIndex is the bar under the car and `rattle` pulses with
 * the fractional pitch (plus a floor while inside the run, strongest
 * at pace — a grid at a crawl only ticks).
 */
export function computeCattleGrid(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  const lat = finiteOr(input.lat, 0);
  const hw = finiteOr(input.halfWidth, NaN);
  if (!Number.isFinite(s) || (Number.isFinite(hw) && hw > 0.6 && Math.abs(lat) > hw + 0.4)) return null;
  const seed = finiteOr(input.seed, 0) >>> 0;
  const grids = cattleGridLayout(Math.max(0, s - 1), s + 1, seed);
  if (!grids.length) return null;
  const speed = Math.abs(finiteOr(input.speed, 0));
  const paceK = 0.35 + 0.65 * smoothstep(2, 16, speed);
  for (const g of grids) {
    if (s < g.s0 || s > g.s1) continue;
    const u = (s - g.s0) / g.lengthM;                    // 0..1 across the run
    const envelope = smoothstep(0, 0.18, u) * (1 - smoothstep(0.82, 1, u));
    const strength = clamp(envelope * 1.4, 0, 1);
    if (strength <= 0.02) continue;
    const pitchPos = (s - g.s0) / g.barSpacingM;
    const barIndex = clamp(Math.floor(pitchPos), 0, g.barCount - 1);
    // Peak as the wheel crosses each bar's centre, dip in the gaps.
    const frac = pitchPos - Math.floor(pitchPos);
    const barPulse = 0.72 + 0.28 * Math.cos((frac - 0.5) * Math.PI * 2);
    const rattle = clamp(strength * barPulse * paceK, 0, 1);
    return {
      strength,
      rattle,
      barIndex,
      gripCut: strength * CATTLE_GRID_GRIP_CUT,
      dragAdd: strength * CATTLE_GRID_DRAG,
      bumpM: rattle * 0.035,
      recommendedMps: g.recommendedMps,
      grid: g,
    };
  }
  return null;
}

/**
 * The nearest grid starting ahead of `s` inside the horizon — the
 * "CATTLE GRID AHEAD" warning.
 */
export function nextCattleGrid(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return null;
  const horizon = clamp(finiteOr(input.horizonM, CATTLE_GRID_HORIZON_M), 0, 1200);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const grids = cattleGridLayout(s, s + horizon, seed);
  for (const g of grids) {
    if (g.s0 < s) continue; // already on it — the in-grid chip owns this
    return { grid: g, distanceM: Math.max(0, g.s0 - s), recommendedMps: g.recommendedMps };
  }
  return null;
}

/**
 * The pace every assist holds approaching or on a grid: the grid's
 * own signed pace while inside it, or within CATTLE_GRID_ASSIST_M
 * ahead of it — null when no grid is near.
 */
export function cattleGridAssistCap(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const on = computeCattleGrid(input);
  if (on) return on.recommendedMps;
  const ahead = nextCattleGrid(input);
  if (ahead && ahead.distanceM <= CATTLE_GRID_ASSIST_M) return ahead.recommendedMps;
  return null;
}

/**
 * Once-per-grid crossing detection. Feed it the computeCattleGrid
 * result (or null) and the car's speed each step; it returns an
 * event the first step the car is well onto a grid at pace, and
 * stays quiet until the car has left that grid (or the tracker is
 * reset, as on a teleport — landing on bars must not count as
 * crossing them).
 */
export function createCattleGridTracker() {
  let activeId = null;
  const tracker = {
    crossings: 0,
    lastCrossing: null,
    update(hit, speedMps) {
      if (!hit || !hit.grid) {
        activeId = null;
        return null;
      }
      const id = hit.grid.id;
      if (id === activeId) return null;
      if (hit.strength < CATTLE_GRID_CROSS_STRENGTH) return null;
      if (Math.abs(finiteOr(speedMps, 0)) < CROSS_MIN_MPS) {
        activeId = id; // ticked over quietly: remember it, no thud
        return null;
      }
      activeId = id;
      const event = {
        kind: 'cattle-grid',
        grid: hit.grid,
        strength: hit.strength,
        // Severity grows with pace: at the signed pace a gentle
        // rattle, at motorway pace a proper clatter through the car.
        severity: clamp(0.25 + 0.75 * smoothstep(3, 22, Math.abs(finiteOr(speedMps, 0))), 0, 1),
        relSpeedMps: Math.abs(finiteOr(speedMps, 0)),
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
