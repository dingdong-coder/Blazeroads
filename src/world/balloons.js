// Blazeroads — hot-air balloons & offworld sky lanterns (PURE: no
// three.js, no DOM).
//
// Clear mornings used to be the empty sky: sun up, road bare, and
// nothing overhead but cloud. Now seeded balloons own stretches of
// sky in fair weather — a striped envelope with a wicker basket
// drifting a few hundred metres off to one side of the road (pale
// glowing lanterns offworld) — so a long drive gains sightings above
// the horizon worth slowing for, not only bends to get through.
// Each balloon wanders slowly on the wind (lateral sway, a gentle
// bob, a lazy turn), and the one whose ground track crosses your
// stretch of road is named on the HUD from 600 m out, then called
// out as it passes overhead (`BALLOON OVERHEAD`) with a soft chime
// counted once per balloon by the tracker. Still zen rules —
// nothing to fail, no pace demanded, `R` still puts the car back on
// the road; the balloons are company, not obstacles. They fly in
// clear air (calm dawns best, dusk pretty), never in rain or snow,
// and never over a tunnel bore, a bridge deck, a village or the
// rails, where the interesting thing is down on the road.
//
//   balloonSuitability({ season, timeOfDay, weather, location,
//                        precipitation? }) → 0..1
//     How readily the current scene puts balloons up: clear dawns
//     and dusks score full marks, cloud grounds most, rain and snow
//     ground all; nights are empty in the hills but offworld
//     lanterns glow best after dark.
//   balloonLayout(s0, s1, seed) →
//     [{ id, bucket, sAt, baseLatM, heightM, radiusM, palette,
//        lateralWanderM, wanderPeriodS, alongWanderM, alongPeriodS,
//        bobM, bobPeriodS, spinDir, phase }]
//     One possible balloon per 2400 m bucket (fork of the drive
//     seed, stable per drive), never in the opening bucket,
//     rejected whole where it would sit over a bore, a deck, a
//     village or the rails. Scene-independent — suitability
//     decides whether today's sky is flying weather.
//   balloonPosition(balloon, timeS) →
//     { s, lat, heightM, rotation } — where the balloon hangs at
//     timeS: a slow sinusoidal wander in both axes about its
//     seeded ground point, a gentle bob, and a lazy turn.
//   computeBalloon({ s, seed, timeS, season, timeOfDay, weather,
//                    location, precipitation?, horizonM? }) →
//     null outside flying weather or beyond the horizon, else
//     { balloon, position, distanceM, overhead, suitability } —
//     the nearest balloon whose ground track is ahead of (or just
//     abeam) the car.
//   createBalloonTracker() → { update(hit) → event | null,
//     passed, lastEvent, reset() }
//     Fires once per balloon as it passes overhead; a reset (a
//     teleport landing beside one) holds fire until the car has
//     left that balloon's neighbourhood again.
//   balloonLabel(location) → 'HOT-AIR BALLOON' | 'SKY LANTERN'
//     (offworld).

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const BALLOON_BUCKET_M = 2400;
export const BALLOON_CHANCE = 0.7;             // per-bucket chance of a balloon
export const BALLOON_HORIZON_M = 600;          // HUD "ahead" warning horizon
export const BALLOON_OVERHEAD_M = 30;          // abeam window that counts as overhead
export const BALLOON_MIN_SUITABILITY = 0.25;   // below this the sky stays empty
export const BALLOON_PALETTES = 6;             // envelope colourways (see balloonView)

const TIME_LIFT = { sunrise: 1, midday: 0.75, sunset: 0.9, night: 0 };
const TIME_LIFT_OFFWORLD = { sunrise: 0.7, midday: 0.45, sunset: 0.85, night: 1 };
const WEATHER_LIFT = { clear: 1, cloudy: 0.25 };
const SEASON_LIFT = { spring: 0.8, summer: 0.9, autumn: 0.85, winter: 0.55 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * How readily the current scene puts balloons up, 0..1. Clear dawns
 * and dusks score full marks; cloud grounds most, rain and snow
 * ground all. Offworld lanterns are a night spectacle first and a
 * day one second. Garbage in → quiet out (no scene, no balloons).
 */
export function balloonSuitability(input = {}) {
  if (!input || typeof input !== 'object') return 0;
  const offworld = input.location === 'offworld';
  const time = (offworld ? TIME_LIFT_OFFWORLD : TIME_LIFT)[input.timeOfDay];
  if (time === undefined) return 0; // no scene, no balloons
  if (input.precipitation === 'rain' || input.precipitation === 'snow') return 0;
  const weather = WEATHER_LIFT[input.weather] !== undefined ? WEATHER_LIFT[input.weather] : 1;
  if (offworld) {
    const cloudy = weather < 1 ? 0.45 : 1;
    return clamp(time * cloudy * 0.95, 0, 1);
  }
  const season = SEASON_LIFT[input.season] !== undefined ? SEASON_LIFT[input.season] : 0.7;
  return clamp(time * weather * season, 0, 1);
}

/** Display name for the balloon under the current biome. */
export function balloonLabel(location) {
  return location === 'offworld' ? 'SKY LANTERN' : 'HOT-AIR BALLOON';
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

function bucketBalloon(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs under empty sky
  const rng = createRNG(seed).fork(`balloon:${bucket}`);
  if (rng.next() >= BALLOON_CHANCE) return null;
  const sAt = bucket * BALLOON_BUCKET_M + 300
    + rng.next() * (BALLOON_BUCKET_M - 600);
  if (crossesKeptGround(sAt - 25, sAt + 25, seed)) return null;
  return {
    id: `balloon-${bucket}`,
    bucket,
    sAt,
    // Ground point off to one side of the road (signed lateral m):
    // close enough to read, far enough to stay scenery.
    baseLatM: (rng.next() < 0.5 ? -1 : 1) * (55 + rng.next() * 185),
    heightM: 55 + rng.next() * 60,            // cruise altitude above the road
    radiusM: 6.5 + rng.next() * 4.5,          // envelope radius
    palette: Math.floor(rng.next() * BALLOON_PALETTES),
    lateralWanderM: 18 + rng.next() * 38,     // slow sway across the sky
    wanderPeriodS: 130 + rng.next() * 190,    // one full sway, seconds
    alongWanderM: 45 + rng.next() * 85,       // drift along the road and back
    alongPeriodS: 240 + rng.next() * 260,
    bobM: 2.5 + rng.next() * 6,               // gentle altitude breathing
    bobPeriodS: 16 + rng.next() * 20,
    spinDir: rng.next() < 0.5 ? -1 : 1,
    phase: rng.next() * Math.PI * 2,
  };
}

/**
 * Balloons intersecting [s0, s1]. Returns [] for empty/invalid
 * windows and never throws. The layout is scene-independent (the
 * same balloon in every scene — balloonSuitability decides
 * whether today's sky is flying weather).
 */
export function balloonLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / BALLOON_BUCKET_M));
  const last = Math.floor(s1 / BALLOON_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const bl = bucketBalloon(b, sd);
    if (bl && bl.sAt >= s0 - 40 && bl.sAt <= s1 + 40) out.push(bl);
  }
  out.sort((a, b) => a.sAt - b.sAt);
  return out;
}

/**
 * Where a balloon hangs at timeS: sinusoidal wander about its
 * seeded ground point in both axes, a gentle bob, and a lazy
 * turn. Deterministic — the view and the HUD always agree, and a
 * balloon never teleports when the window streams.
 */
export function balloonPosition(balloon, timeS) {
  const fallback = { s: 0, lat: 0, heightM: 80, rotation: 0 };
  if (!balloon || typeof balloon !== 'object') return fallback;
  const t = finiteOr(timeS, 0);
  const sAt = finiteOr(balloon.sAt, NaN);
  if (!Number.isFinite(sAt)) return fallback;
  const phase = finiteOr(balloon.phase, 0);
  const wanderPeriod = Math.max(20, finiteOr(balloon.wanderPeriodS, 220));
  const alongPeriod = Math.max(40, finiteOr(balloon.alongPeriodS, 360));
  const bobPeriod = Math.max(6, finiteOr(balloon.bobPeriodS, 24));
  const spinDir = balloon.spinDir === -1 ? -1 : 1;
  return {
    s: sAt + finiteOr(balloon.alongWanderM, 60)
      * Math.sin((2 * Math.PI * t) / alongPeriod + phase),
    lat: finiteOr(balloon.baseLatM, 120)
      + finiteOr(balloon.lateralWanderM, 28)
        * Math.sin((2 * Math.PI * t) / wanderPeriod + phase * 1.7),
    heightM: Math.max(20, finiteOr(balloon.heightM, 80)
      + finiteOr(balloon.bobM, 4) * Math.sin((2 * Math.PI * t) / bobPeriod + phase * 2.3)),
    rotation: phase + spinDir * t * 0.018,
  };
}

/**
 * The nearest balloon ahead of (or just abeam) the car inside the
 * horizon, if the current scene is flying weather. `distanceM`
 * reads ahead metres on the ground track; `overhead` is true
 * while the balloon's ground point is within BALLOON_OVERHEAD_M
 * along the road. Null when the sky is empty or quiet.
 */
export function computeBalloon(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return null;
  const suitability = balloonSuitability(input);
  if (suitability < BALLOON_MIN_SUITABILITY) return null;
  const horizon = clamp(finiteOr(input.horizonM, BALLOON_HORIZON_M), 0, 1500);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const timeS = finiteOr(input.timeS, 0);
  // Search a little past both ends: a balloon's along-road wander
  // can carry its ground point across the horizon line.
  const balloons = balloonLayout(Math.max(0, s - 260), s + horizon + 260, seed);
  let best = null;
  for (const balloon of balloons) {
    const position = balloonPosition(balloon, timeS);
    const ds = position.s - s;
    if (ds < -BALLOON_OVERHEAD_M || ds > horizon) continue;
    const candidate = {
      balloon,
      position,
      distanceM: Math.max(0, ds),
      overhead: Math.abs(ds) <= BALLOON_OVERHEAD_M,
      suitability,
    };
    if (!best || candidate.distanceM < best.distanceM) best = candidate;
  }
  return best;
}

/**
 * Once-per-balloon overhead detection. Feed it the
 * computeBalloon result (or null) each step; it returns an event
 * the first step a balloon is overhead, and stays quiet for that
 * balloon until the car has left its neighbourhood (a null hit or
 * a different balloon). After a reset — a teleport landing beside
 * a balloon — fire is held until the car has left that balloon
 * behind, so landing underneath one is not a sighting.
 */
export function createBalloonTracker() {
  let countedId = null;
  let heldId = null; // balloon under a post-reset hold-off
  let holdPending = false; // the next overhead balloon is a landing
  const tracker = {
    passed: 0,
    lastEvent: null,
    update(hit) {
      if (!hit || !hit.balloon) {
        countedId = null;
        heldId = null;
        holdPending = false;
        return null;
      }
      const id = hit.balloon.id;
      if (heldId !== null) {
        if (id !== heldId) heldId = null; // left the held balloon behind
        else if (!hit.overhead) heldId = null; // …or it drifted off overhead
        else return null; // still sitting under the landing balloon: no sighting
      } else if (holdPending && hit.overhead) {
        heldId = id;
        holdPending = false;
        return null;
      }
      if (id === countedId || !hit.overhead) return null;
      countedId = id;
      tracker.passed += 1;
      const event = { kind: 'balloon-overhead', balloon: hit.balloon, position: hit.position };
      tracker.lastEvent = event;
      return event;
    },
    reset() {
      countedId = null;
      heldId = null;
      holdPending = true; // next overhead balloon is a landing, not a sighting
      tracker.lastEvent = null;
    },
  };
  return tracker;
}
