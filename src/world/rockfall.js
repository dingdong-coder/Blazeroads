// Blazeroads — falling-rock zones (PURE: no three.js, no DOM).
//
// Some stretches of road run at the foot of a steep cutting, and the
// hill is still letting go. Seeded rockfall zones now line one verge
// with a scree slope and a scatter of fallen stones — a few already
// resting on the shoulder, one or two still to come down while you
// approach — under a yellow FALLING ROCKS board, so a long drive gains
// heights to read instead of only bends: ease to the pace the zone
// allows, give the hill side a little room, and listen for the thud of
// a stone giving up ahead of you. Still zen rules — a settled stone is
// a roadside prop like any other boulder, and `R` still puts the car
// back on the road. Zones never lie in a tunnel bore, on a bridge
// deck or through a village: those keep their walls and their quiet.
//
//   rockfallSuitability({ season, precipitation, location? }) → 0..1
//     How actively the hills shed today: freeze–thaw winter mornings
//     run hottest (1), wet spring/autumn ground looses stones too
//     (0.8), a dry summer hillside still drops the odd one (0.5), and
//     offworld scree is restless at the best of times (0.9). The
//     fraction scales how many of a zone's scheduled falls actually
//     run while you pass.
//   rockfallLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, side, severity,
//        recommendedMps, rocks: [{ s, edgeM, radiusM, spin }],
//        falls: [{ id, s, edgeM, radiusM }] }]
//     One possible zone per 2200 m bucket (fork of the drive seed,
//     stable per drive), never in the opening bucket, rejected whole
//     where it would cross a bore, a deck or a village. `side` is the
//     hill: +1 right, -1 left of the centreline. A rock's `edgeM` is
//     its centre's distance in metres from the edge line toward the
//     hill — negative means it has rolled onto the tarmac.
//   computeRockfall({ s, seed, suitability?, halfWidthM? }) →
//     { zone, phase: 'inside'|'approach'|null, inside, approaching,
//       distanceM, exitDistanceM, side, severity, recommendedMps,
//       laneOffsetM, laneActive, assistActive, falls:
//       [{ ...fall, progress, heightM, falling, landed }] }
//     Stateless per-frame query. A scheduled fall's `progress` runs
//     0→1 over the last ROCKFALL_FALL_TRIGGER_M metres of approach
//     (gravity keyed to your closing distance, so the stone lands
//     just ahead of the car whether you crawl or hurry), and
//     `heightM` is its height above the landing spot.
//   createRockfallTracker() → { update(state) → event | null, reset() }
//     Fires once per scheduled fall as it lets go, so the landing
//     thud sounds once — not for every step spent watching it fall.

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';

export const ROCKFALL_BUCKET_M = 2200;
export const ROCKFALL_CHANCE = 0.65;           // per-bucket chance of a zone
export const ROCKFALL_MIN_LEN_M = 130;
export const ROCKFALL_MAX_LEN_M = 280;
export const ROCKFALL_APPROACH_M = 350;        // HUD warning horizon
export const ROCKFALL_ASSIST_M = 250;          // assists start easing off here
export const ROCKFALL_LANE_ACTIVE_M = 150;     // lane steps away from here
export const ROCKFALL_FALL_TRIGGER_M = 115;    // a fall runs over this approach
export const ROCKFALL_DROP_M = 7;              // height a falling rock drops
export const ROCKFALL_LANE_NOMINAL_M = 1.75;   // matches autodrive/traffic lane
export const ROCKFALL_LANE_SHIFT_M = 0.95;     // how far assists step from the hill
export const ROCKFALL_MIN_SUITABILITY = 0.01;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * How actively the hills shed stone today, 0..1. Freeze–thaw does the
 * loosening in winter; rain-wet ground in spring/autumn lets go more
 * readily than a dry summer face; offworld scree never quite settles.
 */
export function rockfallSuitability(opts = {}) {
  if (!opts || typeof opts !== 'object') return 0.5;
  if (opts.location === 'offworld') return 0.9;
  if (opts.season === 'winter') return 1;
  if (opts.precipitation === 'rain') return 0.8;
  if (opts.season === 'spring' || opts.season === 'autumn') return 0.65;
  return 0.5;
}

// True when [s0, s1] crosses ground that keeps its own surface/walls:
// a tunnel bore, a bridge deck or a village street.
function crossesPavedGround(s0, s1, seed) {
  const ranges = [
    ...tunnelLayout(s0, s1, seed),
    ...bridgeLayout(s0, s1, seed),
    ...villageLayout(s0, s1, seed),
  ];
  return ranges.some((r) => r.s0 < s1 && r.s1 > s0);
}

function bucketZone(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs below no hill
  const rng = createRNG(seed).fork(`rockfall:${bucket}`);
  if (rng.next() >= ROCKFALL_CHANCE) return null;
  const lengthM = ROCKFALL_MIN_LEN_M
    + rng.next() * (ROCKFALL_MAX_LEN_M - ROCKFALL_MIN_LEN_M);
  // Offset keeps the zone inside its bucket with ≥350 m clear of both
  // neighbours, so zones in adjacent buckets never overlap.
  const maxOff = ROCKFALL_BUCKET_M - 700 - lengthM;
  const s0 = bucket * ROCKFALL_BUCKET_M + 350 + rng.next() * Math.max(0, maxOff);
  const s1 = s0 + lengthM;
  if (crossesPavedGround(s0, s1, seed)) return null;
  const side = rng.next() < 0.5 ? -1 : 1;
  const severity = 0.5 + rng.next() * 0.5; // 0.5..1, how busy the face is
  // Fallen stones along the foot of the slope: most rest on the
  // shoulder/verge, the boldest have rolled a little onto the tarmac.
  const rockCount = Math.round(5 + severity * 5);
  const rocks = [];
  for (let i = 0; i < rockCount; i++) {
    rocks.push({
      s: s0 + 8 + rng.next() * (lengthM - 16),
      edgeM: -0.7 + rng.next() * 3.4,          // -0.7 (on the road) .. 2.7 (up the verge)
      radiusM: 0.35 + rng.next() * 0.75,       // 0.35..1.1 m
      spin: rng.next() * Math.PI * 2,
    });
  }
  rocks.sort((a, b) => a.s - b.s);
  // Scheduled falls: one or two stones still on the face, keyed to
  // spots a driver can see the hill from the road.
  const fallCount = severity > 0.75 ? 2 : 1;
  const falls = [];
  for (let i = 0; i < fallCount; i++) {
    falls.push({
      id: `rf-${bucket}-fall-${i}`,
      s: s0 + lengthM * (0.3 + 0.4 * i) + rng.next() * 30,
      edgeM: -0.4 + rng.next() * 1.2,          // lands on the shoulder edge
      radiusM: 0.45 + rng.next() * 0.5,
      spin: rng.next() * Math.PI * 2,
    });
  }
  return {
    id: `rockfall-${bucket}`,
    bucket,
    s0, s1, sMid: s0 + lengthM / 2, lengthM,
    side, severity,
    // A pace the loose face allows: busier stone, slower driving.
    recommendedMps: clamp(16 - severity * 5, 11, 14),
    rocks, falls,
  };
}

/**
 * Zones intersecting [w0, w1]. Returns [] for empty/invalid windows
 * and never throws. The layout is scene-independent (the same hills
 * in every scene — rockfallSuitability decides how busy they run).
 */
export function rockfallLayout(w0, w1, seed = 0) {
  if (!Number.isFinite(w0) || !Number.isFinite(w1) || w1 <= w0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(w0 / ROCKFALL_BUCKET_M));
  const last = Math.floor(w1 / ROCKFALL_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const zone = bucketZone(b, sd);
    if (zone && zone.s1 >= w0 && zone.s0 <= w1) out.push(zone);
  }
  return out;
}

// The zone holding s, if any (layout window of ±1 m around the car).
export function rockfallAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return rockfallLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

// A scheduled fall's progress at car position `s`: 0 until the car
// is within the trigger stretch of the spot, then 0→1 as it closes,
// and landed (1) once past. Exported so the view drops the stone in
// exactly the place the physics picture says it is.
export function rockFallProgress(fall, s) {
  if (!fall || !Number.isFinite(s)) return 0;
  const dist = fall.s - s;
  if (dist <= 0) return 1;
  if (dist < ROCKFALL_FALL_TRIGGER_M) return 1 - dist / ROCKFALL_FALL_TRIGGER_M;
  return 0;
}

// A scheduled fall's state at car position `s`.
function fallState(fall, s, suitability) {
  const progress = rockFallProgress(fall, s);
  // Gravity: the stone barely moves at first, then drops fast.
  const dropped = progress * progress;
  return {
    ...fall,
    progress,
    heightM: (1 - dropped) * ROCKFALL_DROP_M,
    falling: progress > 0 && progress < 1,
    landed: progress >= 1,
    // A quiet hillside today keeps its scheduled stones on the face.
    runs: suitability >= 0.99 || (fall.id.charCodeAt(fall.id.length - 1) % 10) / 10 < suitability,
  };
}

const EMPTY = {
  zone: null, phase: null, inside: false, approaching: false,
  distanceM: Infinity, exitDistanceM: Infinity, side: 0, severity: 0,
  recommendedMps: null, laneOffsetM: null, laneActive: false,
  assistActive: false, falls: [], suitability: 0,
};

/**
 * The rockfall picture at road position `s` on this seed. Pure and
 * stateless: safe to call per sim step, garbage in → quiet out.
 * `laneOffsetM` is the lane centre (road-space lat) that keeps clear
 * of the hill side, ready for the steering assists.
 */
export function computeRockfall(input = {}) {
  if (!input || typeof input !== 'object') return { ...EMPTY };
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return { ...EMPTY };
  const seed = finiteOr(input.seed, 0) >>> 0;
  const suitability = clamp(finiteOr(input.suitability, 0.5), 0, 1);
  if (suitability <= ROCKFALL_MIN_SUITABILITY) return { ...EMPTY, suitability };

  const current = rockfallAt(s, seed);
  let zone = current;
  let distanceM = 0;
  if (!current) {
    const ahead = rockfallLayout(s, s + ROCKFALL_APPROACH_M, seed)
      .find((z) => z.s0 > s);
    if (!ahead) return { ...EMPTY, suitability };
    zone = ahead;
    distanceM = ahead.s0 - s;
  }
  const inside = Boolean(current);

  const hw = finiteOr(input.halfWidthM, NaN);
  let laneOffsetM = ROCKFALL_LANE_NOMINAL_M - zone.side * ROCKFALL_LANE_SHIFT_M;
  if (Number.isFinite(hw) && hw > 0) {
    const cap = Math.max(0.4, hw - 1.6);
    laneOffsetM = clamp(laneOffsetM, -cap, cap);
  }

  return {
    zone,
    phase: inside ? 'inside' : 'approach',
    inside,
    approaching: !inside,
    distanceM,
    exitDistanceM: inside ? Math.max(0, zone.s1 - s) : Infinity,
    side: zone.side,
    severity: zone.severity,
    recommendedMps: zone.recommendedMps,
    laneOffsetM,
    laneActive: inside || distanceM <= ROCKFALL_LANE_ACTIVE_M,
    assistActive: inside || distanceM <= ROCKFALL_ASSIST_M,
    falls: zone.falls.map((f) => fallState(f, s, suitability)),
    suitability,
  };
}

/**
 * Once-per-fall letting-go detection. Feed it the computeRockfall
 * result (or null) each step; it returns an event the first step a
 * scheduled stone actually starts to fall, and stays quiet for that
 * stone until the tracker is reset (as on a teleport — landing past
 * a fall must not count as watching it come down).
 */
export function createRockfallTracker() {
  const fired = new Set();
  const tracker = {
    falls: 0,
    lastFall: null,
    update(state) {
      if (!state || !Array.isArray(state.falls)) return null;
      let event = null;
      for (const f of state.falls) {
        if (!f || f.runs === false || fired.has(f.id)) continue;
        if (f.falling || f.landed) {
          // Only a fall seen on its way down counts; teleporting past
          // the spot finds it already landed and missed.
          if (!f.falling) { fired.add(f.id); continue; }
          fired.add(f.id);
          tracker.falls += 1;
          event = { kind: 'fall', fall: f, zone: state.zone, severity: state.severity };
          tracker.lastFall = event;
        }
      }
      return event;
    },
    reset() {
      fired.clear();
      tracker.lastFall = null;
    },
  };
  return tracker;
}
