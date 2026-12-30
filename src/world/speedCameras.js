// Blazeroads — speed camera vans (PURE: no three.js, no DOM).
//
// The signed limit on a stretch of road was always advice; now and
// then the advice has witnesses. Seeded camera vans park on a verge
// every couple of kilometres — a plain white van (pale survey shell
// offworld) with a camera pod aimed across the lane, signed by an
// amber CAMERA VAN board on the approach — and watch the stretch
// they sit on. Roll past at or under the van's limit (40, 50 or
// 60 km/h by stretch) and nothing happens but the HUD's quiet
// `CAMERA VAN · AIM 50 km/h` while you are in its sights; roll past
// faster and the pod flashes, a short electronic chirp sounds, and
// the HUD names your pace against the limit (`FLASHED · 62 IN A
// 50 ZONE`) for a few seconds. Still zen rules — no fine, no
// points, nothing to fail, `R` still puts the car back on the road;
// the flash is the whole punishment, and the steering assists hold
// the van's limit on their own inside the assist envelope. Vans
// never sit in a tunnel bore, on a bridge deck, through a village
// or across the rails.
//
//   speedCameraLayout(s0, s1, seed) →
//     [{ id, bucket, sAt, side, limitMps, spin }]
//     One possible van per 1900 m bucket (fork of the drive seed,
//     stable per drive), never in the opening bucket, rejected
//     whole where it would sit in a bore, on a deck, through a
//     village or across the rails. `side` is the verge it parks
//     on (+1 right, -1 left). Scene-independent — enforcement
//     keeps office hours in every weather.
//   computeSpeedCamera({ s, seed }) →
//     null outside every van's sights, else { strength, van,
//     limitMps, recommendedMps, distanceM } — strength falls from
//     1 at the van to 0 at the edge of its window.
//   nextSpeedCamera({ s, seed, horizonM? }) →
//     { van, distanceM, recommendedMps } | null — nearest van
//     ahead inside the horizon (the HUD's warning).
//   speedCameraAssistCap({ s, seed, speed? }) →
//     limited pace | null — the van's limit while in its sights
//     or within SPEED_CAMERA_ASSIST_M ahead of it.
//   createSpeedCameraTracker() → { update(hit, speedMps) →
//     event | null, reset(), flashes, passages, lastFlash }
//     Fires once per van as the car passes through its sights,
//     and only when that pass is over the limit; an under-limit
//     pass is counted quietly in `passages`. Re-arms when the car
//     leaves the van's sights (or the tracker resets, as on a
//     teleport — landing in a van's sights is not being caught).
//   speedCameraLabel(location) → 'CAMERA VAN' | 'SPEED CHECK'
//     (offworld).

import { createRNG } from './rng.js';
import { tunnelLayout } from './tunnels.js';
import { bridgeLayout } from './bridges.js';
import { villageLayout } from './villages.js';
import { crossingLayout } from './railCrossings.js';

export const SPEED_CAMERA_BUCKET_M = 1900;
export const SPEED_CAMERA_CHANCE = 0.55;          // per-bucket chance of a van
export const SPEED_CAMERA_WINDOW_M = 6;           // half-width of a van's sights
export const SPEED_CAMERA_HORIZON_M = 420;        // HUD warning horizon
export const SPEED_CAMERA_ASSIST_M = 220;         // assists ease to the limit here
export const SPEED_CAMERA_FLASH_STRENGTH = 0.5;   // tracker fires at/above this
export const SPEED_CAMERA_TOLERANCE_MPS = 0.5;    // grace over the limit before a flash

const LIMITS_MPS = [11.1, 13.9, 16.7];            // 40 / 50 / 60 km/h stretches

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

function crossesKeptGround(s0, s1, seed) {
  const clash = (list) => list.some((r) => r.s0 !== undefined
    ? (r.s0 < s1 && r.s1 > s0)
    : (r.s >= s0 - 20 && r.s <= s1 + 20));
  return clash(tunnelLayout(s0, s1, seed))
    || clash(bridgeLayout(s0, s1, seed))
    || clash(villageLayout(s0, s1, seed))
    || clash(crossingLayout(s0, s1, seed));
}

function bucketVan(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch runs unwatched
  const rng = createRNG(seed).fork(`speedcamera:${bucket}`);
  if (rng.next() >= SPEED_CAMERA_CHANCE) return null;
  const sAt = bucket * SPEED_CAMERA_BUCKET_M + 300
    + rng.next() * (SPEED_CAMERA_BUCKET_M - 600);
  if (crossesKeptGround(sAt - 25, sAt + 25, seed)) return null;
  return {
    id: `speedcamera-${bucket}`,
    bucket,
    sAt,
    side: rng.next() < 0.5 ? -1 : 1, // verge the van parks on
    limitMps: LIMITS_MPS[Math.floor(rng.next() * LIMITS_MPS.length)],
    spin: rng.next() * Math.PI * 2,  // dressing seed (beacon colour)
  };
}

/**
 * Vans intersecting [s0, s1]. Returns [] for empty/invalid windows
 * and never throws. The layout is scene-independent (the same van
 * in every scene — enforcement is enforcement).
 */
export function speedCameraLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / SPEED_CAMERA_BUCKET_M));
  const last = Math.floor(s1 / SPEED_CAMERA_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const v = bucketVan(b, sd);
    if (v && v.sAt >= s0 - 30 && v.sAt <= s1 + 30) out.push(v);
  }
  out.sort((a, b) => a.sAt - b.sAt);
  return out;
}

/**
 * The van whose sights the car at `s` is in, if any. The sights are
 * a short window around the van: strength 1 at the van, fading to
 * 0 at the window's edge.
 */
export function computeSpeedCamera(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return null;
  const seed = finiteOr(input.seed, 0) >>> 0;
  const vans = speedCameraLayout(Math.max(0, s - SPEED_CAMERA_WINDOW_M), s + SPEED_CAMERA_WINDOW_M, seed);
  for (const van of vans) {
    const d = Math.abs(s - van.sAt);
    if (d >= SPEED_CAMERA_WINDOW_M) continue;
    return {
      strength: clamp(1 - d / SPEED_CAMERA_WINDOW_M, 0, 1),
      van,
      limitMps: van.limitMps,
      recommendedMps: van.limitMps,
      distanceM: van.sAt - s,
    };
  }
  return null;
}

/** The nearest van ahead of `s` inside the horizon, or null. */
export function nextSpeedCamera(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s) || s < 0) return null;
  const horizon = clamp(finiteOr(input.horizonM, SPEED_CAMERA_HORIZON_M), 0, 1200);
  const seed = finiteOr(input.seed, 0) >>> 0;
  const vans = speedCameraLayout(s, s + horizon, seed);
  for (const van of vans) {
    if (van.sAt < s) continue; // already abeam — the in-sights chip owns this
    return {
      van,
      distanceM: Math.max(0, van.sAt - s),
      recommendedMps: van.limitMps,
    };
  }
  return null;
}

/**
 * The pace every assist holds for a van: its limit while the car is
 * in its sights, or within SPEED_CAMERA_ASSIST_M ahead of it —
 * null when no van is near.
 */
export function speedCameraAssistCap(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const on = computeSpeedCamera(input);
  if (on) return on.limitMps;
  const ahead = nextSpeedCamera(input);
  if (ahead && ahead.distanceM <= SPEED_CAMERA_ASSIST_M) return ahead.recommendedMps;
  return null;
}

/**
 * Once-per-van pass detection. Feed it the computeSpeedCamera
 * result (or null) and the car's speed each step; it returns a
 * flash event the first step the car is well within a van's
 * sights and over its limit (by more than the tolerance), and
 * stays quiet until the car has left those sights (or the tracker
 * resets, as on a teleport — landing in the sights must not count
 * as being caught). A pass at or under the limit flashes nothing
 * but is tallied in `passages`.
 */
export function createSpeedCameraTracker() {
  let activeId = null;
  const tracker = {
    flashes: 0,
    passages: 0,
    lastFlash: null,
    update(hit, speedMps) {
      if (!hit || !hit.van) {
        activeId = null;
        return null;
      }
      const id = hit.van.id;
      if (id === activeId) return null;
      if (hit.strength < SPEED_CAMERA_FLASH_STRENGTH) return null;
      activeId = id;
      const speed = Math.abs(finiteOr(speedMps, 0));
      const limit = finiteOr(hit.limitMps, finiteOr(hit.van.limitMps, 13.9));
      tracker.passages += 1;
      if (speed <= limit + SPEED_CAMERA_TOLERANCE_MPS) return null; // within the law: seen, not flashed
      const overMps = speed - limit;
      const event = {
        kind: 'speed-camera',
        van: hit.van,
        limitMps: limit,
        speedMps: speed,
        overMps,
        severity: clamp(overMps / 8, 0.15, 1),
      };
      tracker.flashes += 1;
      tracker.lastFlash = event;
      return event;
    },
    reset() {
      activeId = null;
      tracker.lastFlash = null;
    },
  };
  return tracker;
}

/** Display name for the van under the current biome. */
export function speedCameraLabel(location) {
  return location === 'offworld' ? 'SPEED CHECK' : 'CAMERA VAN';
}
