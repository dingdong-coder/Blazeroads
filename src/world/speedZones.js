// Blazeroads — average-speed check zones (PURE: no three.js, no DOM).
//
// Long straights invite holding a fast cruise indefinitely, with nothing
// marking the drive except bends and traffic. Now seeded stretches of
// road are signed average-speed checks: a roadside camera pair (start
// and finish, rendered by speedZoneView.js) times the car over most of
// a kilometre, and the HUD shows the running average while it is over
// the signed limit — lifting off early is rewarded, because the average
// settles, not a momentary peak. Crossing the finish camera reports the
// final average once (`SPEED CHECK CLEAR`, or the over-limit average
// named plainly — zen rules, no fines, no failing). Full Autodrive and
// cruise respect the limit on their own: main.js caps their set speed
// to the zone limit while a check is ahead or under way.
//
//   speedZoneLayout(s0, s1, seed) →
//     [{ id, bucket, s0, s1, sMid, lengthM, limitKmh, limitMps }]
//     One possible zone per 1600 m bucket (fork of the drive seed, so
//     the same zones appear in the picture, the HUD and the assists),
//     never in the first bucket, and spaced so zones never overlap.
//   createSpeedZoneTracker(seed) →
//     { update({ s, speedMps, dt }) → { current, approaching, inside,
//         avgMps, overLimit, event, completed }, reset(seed?) }
//     `event` fires once per completed pass through a zone:
//     { zone, avgMps, limitMps, overLimit, compliant }. Teleports and
//     reversals re-arm instead of firing stale results.

import { createRNG } from './rng.js';

export const SPEED_ZONE_BUCKET_M = 1600;
export const SPEED_ZONE_CHANCE = 0.7;      // per-bucket chance of a check
export const SPEED_ZONE_MIN_LEN_M = 700;
export const SPEED_ZONE_MAX_LEN_M = 1100;
export const SPEED_ZONE_LIMITS_KMH = [50, 60];
export const SPEED_ZONE_APPROACH_M = 420;  // HUD warning horizon
export const SPEED_ZONE_TOLERANCE_MPS = 0.6; // ~2 km/h over before naming it

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

function bucketZone(bucket, seed) {
  if (bucket < 1) return null; // the opening stretch is always check-free
  const rng = createRNG(seed).fork(`speedzone:${bucket}`);
  if (rng.next() >= SPEED_ZONE_CHANCE) return null;
  const lengthM = SPEED_ZONE_MIN_LEN_M
    + rng.next() * (SPEED_ZONE_MAX_LEN_M - SPEED_ZONE_MIN_LEN_M);
  // Offset keeps the zone inside its bucket with ≥200 m clear of both
  // neighbours, so zones in adjacent buckets can never overlap.
  const maxOff = SPEED_ZONE_BUCKET_M - 200 - lengthM;
  const s0 = bucket * SPEED_ZONE_BUCKET_M + 200 + rng.next() * Math.max(0, maxOff);
  const limitKmh = SPEED_ZONE_LIMITS_KMH[Math.floor(rng.next() * SPEED_ZONE_LIMITS_KMH.length)];
  return {
    id: `sz-${bucket}`,
    bucket,
    s0, s1: s0 + lengthM, sMid: s0 + lengthM / 2, lengthM,
    limitKmh, limitMps: limitKmh / 3.6,
  };
}

/**
 * Zones intersecting [s0, s1]. Returns [] for empty/invalid windows and
 * never throws.
 */
export function speedZoneLayout(s0, s1, seed = 0) {
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || s1 <= s0) return [];
  const sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  const first = Math.max(0, Math.floor(s0 / SPEED_ZONE_BUCKET_M));
  const last = Math.floor(s1 / SPEED_ZONE_BUCKET_M);
  const out = [];
  for (let b = first; b <= last; b++) {
    const z = bucketZone(b, sd);
    if (z && z.s1 >= s0 && z.s0 <= s1) out.push(z);
  }
  return out;
}

// The zone holding s, if any (layout window of ±1 m around the car).
export function speedZoneAt(s, seed = 0) {
  if (!Number.isFinite(s)) return null;
  return speedZoneLayout(Math.max(0, s - 1), s + 1, seed)[0] || null;
}

const EMPTY = { current: null, approaching: null, inside: false, avgMps: null, overLimit: false, event: null, completed: 0 };

export function createSpeedZoneTracker(seed = 0) {
  let sd = Number.isFinite(seed) ? seed >>> 0 : 0;
  let lastS = null;
  let insideZone = null;
  let travelledM = 0;
  let elapsedS = 0;
  let completed = 0;

  function clearMeasurement() {
    insideZone = null;
    travelledM = 0;
    elapsedS = 0;
  }

  function snapshot(s, event) {
    const current = speedZoneAt(s, sd);
    let approaching = null;
    if (!current) {
      const ahead = speedZoneLayout(s, s + SPEED_ZONE_APPROACH_M, sd)
        .find((z) => z.s0 > s);
      if (ahead) approaching = { zone: ahead, distanceM: ahead.s0 - s };
    }
    const avgMps = insideZone && elapsedS > 0 ? travelledM / elapsedS : null;
    return {
      current,
      approaching,
      inside: Boolean(insideZone),
      avgMps,
      overLimit: Boolean(
        insideZone && avgMps !== null
        && travelledM >= 80 && elapsedS >= 4
        && avgMps > insideZone.limitMps + SPEED_ZONE_TOLERANCE_MPS),
      event: event || null,
      completed,
    };
  }

  return {
    update(input = {}) {
      if (!input || typeof input !== 'object') return { ...EMPTY, completed };
      const s = finiteOr(input.s, NaN);
      if (!Number.isFinite(s) || s < 0) return { ...EMPTY, completed };
      const dt = clamp(finiteOr(input.dt, 0), 0, 1);

      // Teleport / reset / new drive: a large one-step jump in s (either
      // way) re-arms the measurement instead of firing a stale result.
      if (lastS !== null && Math.abs(s - lastS) > 120) clearMeasurement();

      let event = null;
      const zone = speedZoneAt(s, sd);
      if (zone && !insideZone) {
        // Entering a check (or spawning inside one): start timing here.
        insideZone = zone;
        travelledM = 0;
        elapsedS = 0;
      } else if (insideZone) {
        if (zone && zone.id === insideZone.id) {
          const ds = lastS !== null ? s - lastS : 0;
          if (ds > 0) travelledM += Math.min(ds, 200);
          if (dt > 0) elapsedS += dt;
        } else if (!zone && s >= insideZone.s1) {
          // Finished the stretch: report once, if we actually drove
          // most of it (a spawn-inside cameo is not a pass).
          if (travelledM >= insideZone.lengthM * 0.5 && elapsedS > 0) {
            const avgMps = travelledM / elapsedS;
            const overLimit = avgMps > insideZone.limitMps + SPEED_ZONE_TOLERANCE_MPS;
            event = {
              zone: insideZone, avgMps, limitMps: insideZone.limitMps,
              overLimit, compliant: !overLimit,
            };
            completed += 1;
          }
          clearMeasurement();
        } else {
          // Left backwards, or crossed into a neighbouring zone: re-arm.
          clearMeasurement();
          if (zone) { insideZone = zone; travelledM = 0; elapsedS = 0; }
        }
      }

      lastS = s;
      return snapshot(s, event);
    },
    reset(newSeed) {
      if (Number.isFinite(newSeed)) sd = newSeed >>> 0;
      lastS = null;
      clearMeasurement();
      completed = 0;
    },
    get completed() { return completed; },
  };
}
