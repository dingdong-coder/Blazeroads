// Blazeroads — fireflies & offworld glow motes (PURE: no three.js,
// no DOM).
//
// A summer night used to be the empty verge: stars, road, headlights,
// and nothing down low worth slowing for. Now seeded swarms own whole
// stretches of night road — dozens of fireflies drifting, blinking
// and wandering a few metres off each verge (pale glow motes
// offworld) — so a warm dark drive gains living light beside the
// tarmac instead of only bends lit by the dipped beam. Each swarm
// hangs over a seeded stretch a few hundred metres long; the HUD
// names the next one from 450 m out (`FIREFLIES AHEAD · IN 210m`),
// strength swells over the approach and holds through the stretch,
// and entering it chimes softly once per swarm (`FIREFLIES BESIDE
// THE ROAD · 180m TO CLEAR`). Still zen rules — nothing to fail, no
// pace demanded. Swarms need darkness, warm air and still, dry
// weather: hills summer nights best (spring/autumn part-way, winter
// almost none, midday nothing, rain and snow drawing nothing),
// while offworld motes also drift at dusk. Swarms never hang over a
// tunnel bore, a bridge deck, a village or the rails, where the
// interesting thing is down on the road.
//
//   fireflySuitability({ season, timeOfDay, weather, location,
//                        precipitation? }) → 0..1
//     How readily the current scene lights the verge: clear summer
//     nights score full marks; daytime and falling precipitation
//     draw nothing; offworld motes also glow at dusk.
//   fireflyLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sAt, lengthM, intensity, count, phase,
//        members: [{ dsM, latM, heightM, alongWanderM, lateralWanderM,
//                    wanderPeriodS, blinkPeriodS, phase }] }]
//     One possible swarm per 2000 m bucket (fork of the drive seed,
//     stable per drive), never in the opening bucket, rejected
//     whole where it would hang over kept ground. `s0`–`s1` is the
//     stretch of road the swarm owns; `sAt` its centre. Members are
//     seeded once here so the view never re-rolls them.
//   fireflyStrength(swarm, s, suitability) → 0..1
//     How solidly a swarm glows at road position s: it swells over
//     the approach, holds through the stretch, then settles away.
//   computeFireflies({ s, seed, season, timeOfDay, weather, location,
//                      precipitation?, horizonM? }) →
//     null outside swarm weather or beyond the horizon, else
//     { swarm, fireflies, distanceM, remainingM, inside, ahead,
//       strength, suitability } — the swarm the car is inside, or
//     the nearest one ahead.
//   fireflyPose(swarm, member, timeS) →
//     { s, latM, heightM } — one firefly's deterministic drift.
//   fireflyBlink(member, timeS) → 0..1 — one firefly's flash pulse.
//   createFireflyTracker() → { update(hit) → event | null,
//     passed, lastEvent, reset() }
//     Fires once per swarm as the car enters its stretch; a reset
//     (a teleport landing inside one) holds fire until the car has
//     left that swarm behind.
//   fireflyLabel(location) → 'FIREFLIES' | 'GLOW MOTES' (offworld).

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const FIREFLY_BUCKET_M = 2000;
export const FIREFLY_CHANCE = 0.75;             // per-bucket chance of a swarm
export const FIREFLY_HORIZON_M = 450;           // HUD "ahead" naming horizon
export const FIREFLY_MIN_SUITABILITY = 0.3;     // below this the verge stays dark
export const FIREFLY_APPROACH_M = 350;          // approach swell, metres ahead of s0
export const FIREFLY_EXIT_M = 150;              // settle-away tail past s1
export const FIREFLY_EDGE_M = 45;               // soft edge inside the stretch
export const FIREFLY_MIN_LENGTH_M = 260;
export const FIREFLY_MAX_LENGTH_M = 520;
export const FIREFLY_MIN_COUNT = 36;
export const FIREFLY_MAX_COUNT = 64;

const TIME_LIFT = { sunrise: 0.15, midday: 0, sunset: 0.55, night: 1 };
const TIME_LIFT_OFFWORLD = { sunrise: 0.3, midday: 0.1, sunset: 0.8, night: 1 };
const WEATHER_LIFT = { clear: 1, cloudy: 0.2 };
const WEATHER_LIFT_OFFWORLD = { clear: 1, cloudy: 0.55 };
const SEASON_LIFT = { spring: 0.75, summer: 1, autumn: 0.6, winter: 0.15 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * How readily the current scene lights the verge, 0..1. Darkness,
 * warmth and dry air are the medium: a clear summer night is prime
 * swarm weather, daytime and falling precipitation draw nothing.
 * Garbage in → quiet out (no scene, no swarms).
 */
export function fireflySuitability(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const offworld = input.location === 'offworld';
  const time = (offworld ? TIME_LIFT_OFFWORLD : TIME_LIFT)[input.timeOfDay];
  if (time === undefined) return 0; // no scene, no swarms
  if (input.precipitation === 'rain' || input.precipitation === 'snow') return 0;
  if (offworld) {
    const weather = WEATHER_LIFT_OFFWORLD[input.weather] !== undefined
      ? WEATHER_LIFT_OFFWORLD[input.weather] : 1;
    return clamp(time * weather * 0.95, 0, 1);
  }
  const weather = WEATHER_LIFT[input.weather] !== undefined ? WEATHER_LIFT[input.weather] : 1;
  const season = SEASON_LIFT[input.season] !== undefined ? SEASON_LIFT[input.season] : 0.7;
  return clamp(time * weather * season, 0, 1);
}

/** Display name for the swarm under the current biome. */
export function fireflyLabel(location) {
  return location === 'offworld' ? 'GLOW MOTES' : 'FIREFLIES';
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

function bucketSwarm(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs through a dark verge
  const rng = createRNG(seed).fork(`firefly:${bucket}`);
  if (rng.next() >= FIREFLY_CHANCE) return null;
  const lengthM = FIREFLY_MIN_LENGTH_M
    + rng.next() * (FIREFLY_MAX_LENGTH_M - FIREFLY_MIN_LENGTH_M);
  const s0 = bucket * FIREFLY_BUCKET_M + 250
    + rng.next() * (FIREFLY_BUCKET_M - 500 - lengthM);
  const s1 = s0 + lengthM;
  if (crossesKeptGround(s0, s1, seed)) return null;
  const count = FIREFLY_MIN_COUNT
    + Math.floor(rng.next() * (FIREFLY_MAX_COUNT - FIREFLY_MIN_COUNT + 1));
  const members = [];
  for (let i = 0; i < count; i++) {
    members.push({
      dsM: rng.next() * lengthM,                              // along the stretch
      latM: (rng.next() < 0.5 ? -1 : 1) * (6 + rng.next() * 14), // off a verge
      heightM: 0.4 + rng.next() * 2.0,                        // low over the grass
      alongWanderM: 1.5 + rng.next() * 3.5,
      lateralWanderM: 0.8 + rng.next() * 2.2,
      wanderPeriodS: 7 + rng.next() * 11,
      blinkPeriodS: 2.2 + rng.next() * 3.4,
      phase: rng.next() * Math.PI * 2,
    });
  }
  return {
    id: `fireflies-${bucket}`,
    bucket,
    s0,
    s1,
    sAt: s0 + lengthM / 2,
    lengthM,
    intensity: 0.75 + rng.next() * 0.25,       // how boldly this swarm glows
    count,
    phase: rng.next() * Math.PI * 2,
    members,
  };
}

/**
 * Swarms intersecting [s0, s1]. Returns [] for empty/invalid
 * windows and never throws. The layout is scene-independent (the
 * same swarm in every scene — fireflySuitability decides whether
 * tonight puts one up).
 */
export function fireflyLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / FIREFLY_BUCKET_M));
  const last = Math.floor(s1 / FIREFLY_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const sw = bucketSwarm(b, sd);
    if (sw && sw.s1 >= s0 - 40 && sw.s0 <= s1 + 40) out.push(sw);
  }
  out.sort((a, b) => a.s0 - b.s0);
  return out;
}

/**
 * How solidly a swarm glows at road position s: nothing at the far
 * end of the approach, swelling to full as the stretch nears,
 * holding (with soft edges) through the stretch, then settling
 * away over the tail behind s1. Scaled by the scene's suitability
 * and the swarm's own seeded intensity.
 */
export function fireflyStrength(swarm, s, suitability) {
  if (!swarm || typeof swarm !== 'object') return 0;
  const s0 = finiteOr(swarm.s0, NaN);
  const s1 = finiteOr(swarm.s1, NaN);
  const pos = finiteOr(s, NaN);
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0 || !Number.isFinite(pos)) return 0;
  const peak = clamp(finiteOr(suitability, 0), 0, 1)
    * clamp(finiteOr(swarm.intensity, 1), 0, 1);
  if (peak <= 0) return 0;
  let envelope;
  if (pos < s0) {
    envelope = clamp(1 - (s0 - pos) / FIREFLY_APPROACH_M, 0, 1);
  } else if (pos > s1) {
    envelope = clamp(1 - (pos - s1) / FIREFLY_EXIT_M, 0, 1);
  } else {
    const edge = Math.max(1, Math.min(FIREFLY_EDGE_M, (s1 - s0) / 2));
    envelope = clamp(Math.min((pos - s0) / edge, (s1 - pos) / edge), 0, 1);
  }
  return peak * envelope;
}

/**
 * The swarm the car is inside, or the nearest one ahead inside the
 * horizon, if the current scene is swarm weather. `distanceM`
 * reads metres to the stretch's near edge (0 while inside);
 * `remainingM` reads the metres of swarm still to cross while
 * inside. Null when the verge is dark tonight.
 */
export function computeFireflies(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return null;
  const suitability = fireflySuitability(input);
  if (suitability < FIREFLY_MIN_SUITABILITY) return null;
  const horizon = clamp(finiteOr(input.horizonM, FIREFLY_HORIZON_M), 0, 1200);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const swarms = fireflyLayout(
    Math.max(0, s - FIREFLY_EXIT_M - 60), s + horizon + FIREFLY_MAX_LENGTH_M + 60, seed);
  let best = null;
  for (const swarm of swarms) {
    const inside = s >= swarm.s0 && s <= swarm.s1;
    const ahead = s < swarm.s0;
    const distanceM = ahead ? swarm.s0 - s : 0;
    if (!inside && !ahead) continue; // already past this swarm's tail edge
    if (!inside && distanceM > horizon) continue;
    const strength = fireflyStrength(swarm, s, suitability);
    if (strength <= 0 && !inside) continue;
    const candidate = {
      swarm,
      fireflies: swarm,
      distanceM,
      remainingM: inside ? Math.max(0, swarm.s1 - s) : swarm.lengthM,
      inside,
      ahead,
      strength,
      suitability,
    };
    if (!best
      || (candidate.inside && !best.inside)
      || (candidate.inside === best.inside && candidate.distanceM < best.distanceM)) {
      best = candidate;
    }
  }
  return best;
}

/**
 * One firefly's drift at timeS: a slow sinusoidal wander about its
 * seeded home spot along and across the verge, bobbing a little.
 * Deterministic — the view and any test always agree.
 */
export function fireflyPose(swarm, member, timeS) {
  const fallback = { s: 0, latM: 8, heightM: 1 };
  if (!swarm || typeof swarm !== 'object' || !member || typeof member !== 'object') return fallback;
  const s0 = finiteOr(swarm.s0, NaN);
  if (!Number.isFinite(s0)) return fallback;
  const t = finiteOr(timeS, 0);
  const phase = finiteOr(member.phase, 0);
  const period = Math.max(3, finiteOr(member.wanderPeriodS, 12));
  const w = (2 * Math.PI * t) / period + phase;
  return {
    s: s0 + finiteOr(member.dsM, 0)
      + finiteOr(member.alongWanderM, 2.5) * Math.sin(w),
    latM: finiteOr(member.latM, 8)
      + finiteOr(member.lateralWanderM, 1.5) * Math.sin(w * 1.7 + 1.3),
    heightM: Math.max(0.25, finiteOr(member.heightM, 1)
      + 0.35 * Math.sin(w * 2.3 + phase)),
  };
}

/**
 * One firefly's flash at timeS, 0..1: a smooth pulse that rises,
 * holds briefly and falls dark again, repeating on the member's
 * seeded blink period — the classic firefly grammar. Pure.
 */
export function fireflyBlink(member, timeS) {
  if (!member || typeof member !== 'object') return 0;
  const t = finiteOr(timeS, 0);
  const period = Math.max(0.5, finiteOr(member.blinkPeriodS, 3.5));
  const phase = finiteOr(member.phase, 0);
  const cyc = ((t / period + phase / (2 * Math.PI)) % 1 + 1) % 1; // 0..1 in the blink
  // Pulse centred at 0.3 of the cycle, ~0.22 wide.
  const d = Math.abs(cyc - 0.3) / 0.11;
  if (d >= 1) return 0;
  return clamp(0.5 + 0.5 * Math.cos(d * Math.PI), 0, 1);
}

/**
 * Once-per-swarm entry detection. Feed it the computeFireflies
 * result (or null) each step; it returns an event the first step
 * the car is inside a swarm, and stays quiet for that swarm until
 * the car has left it (a null hit or a different swarm). After a
 * reset — a teleport landing inside a swarm — fire is held until
 * the car has left that swarm behind, so landing in one is not
 * entering one.
 */
export function createFireflyTracker() {
  let countedId = null;
  let heldId = null; // swarm under a post-reset hold-off
  let holdPending = false; // the next entry is a landing
  const tracker = {
    passed: 0,
    lastEvent: null,
    update(hit) {
      if (!hit || !(hit.swarm || hit.fireflies)) {
        countedId = null;
        heldId = null;
        holdPending = false;
        return null;
      }
      const swarm = hit.swarm || hit.fireflies;
      const id = swarm.id;
      if (heldId !== null) {
        if (id !== heldId) heldId = null; // left the held swarm behind
        else if (!hit.inside) heldId = null; // …or it left the stretch behind
        else return null; // still sitting in the landing swarm: no entry
      } else if (holdPending && hit.inside) {
        heldId = id;
        holdPending = false;
        return null;
      }
      if (id === countedId || !hit.inside) return null;
      countedId = id;
      tracker.passed += 1;
      const event = { kind: 'fireflies-entered', swarm, fireflies: swarm };
      tracker.lastEvent = event;
      return event;
    },
    reset() {
      countedId = null;
      heldId = null;
      holdPending = true; // the next entry is a landing, not a sighting
      tracker.lastEvent = null;
    },
  };
  return tracker;
}
