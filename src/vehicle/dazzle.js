// Blazeroads — oncoming-headlight dazzle (PURE: no three.js, no DOM).
//
// Traffic has thrown visible beams after dark for a while (trafficLights.js)
// and your own main beam auto-dips for oncoming cars (headlightBeam.js), but
// the driver's eyes never reacted to any of it: an oncoming car at midnight
// swept past with its lamps at full beam and the view stayed exactly as
// readable a second later, when real eyes are still carrying the afterimage.
// Now they do carry it. An oncoming car's beam (its trafficLights beam
// strength, so range and scene darkness come from there) catches the eyes
// hardest when the lamps are lined up with your lane — drift into the
// overtaking lane at night and you meet them dead-on — and the longer the
// beam needs to fade, the more it has been staring into you: the wash rises
// towards the exposure within a blink, then lingers and clears over the
// next few seconds once the car has swept past. A HUD chip names it
// (`DAZZLED · EASE OFF FOR VIEW` at full strength, `DAZZLE LINGERING` while
// it clears), a cool white bloom hangs on the lamps' side of the view, and
// every assist holds a gentler pace while you are seeing spots. Clear
// midday traffic barely registers (its lamps are daylight fittings), a
// same-direction car's beam points away down the road and never dazzles,
// and a tunnel bore is no shelter either — its lamps are the glare there.
// Still zen rules — nothing to fail, just eyes that need a moment back.
//
//   computeDazzle({ s, lat, agents, glow?, vehicle? })
//     → snapshot { exposure, side, nearestM } — exposure 0..1 right now,
//       side −1..1 (negative: the lamps are to the driver's left).
//   createDazzleTracker() → { update(input), reset(), state }
//     update({ dt, s, lat, agents, glow?, vehicle? }) advances the
//     afterimage tally and returns the snapshot main feeds to the HUD,
//     the overlay and the assists: { strength, exposure, level, mild,
//     strong, recovering, side } — strength is the lingering afterimage
//     (what you actually see through), exposure the beam arriving now.
//   dazzleAssistCap(strength, cruiseMps)
//     → the cruise pace an assist holds while dazzled: untouched while
//       the glare is faint, easing off by up to 18% at full dazzle
//       (never below 10 m/s).
//
// Agent snapshots are the ones traffic.js exposes: { s, lane, dir, speed,
// length, beam } in road space; only oncoming (dir < 0) cars ahead count.

import { beamOpacity } from './trafficLights.js';

export const DAZZLE = {
  directLateralM: 2.8, // lamp offset under which the beam lands square in the eyes
  edgeLateralM: 6.0,   // lamp offset beyond which it is only peripheral spill
  behindM: 15,         // how far past abeam a car's lamps still catch the mirror
  mildLevel: 0.18,     // strength from which the HUD names the dazzle
  strongLevel: 0.55,   // strength from which it is a full afterimage wash
  riseRate: 7,         // tracker attack rate (1/s): the eyes take the hit fast
  decayRate: 0.9,      // tracker release rate (1/s): seconds to clear the spots
};

// Open eyes on a bike take the full beam; a coupe's glass and a coach's
// higher, tinted cab soften it a little.
export const VEHICLE_DAZZLE_SENSITIVITY = { bike: 1.2, coupe: 1, coach: 0.85 };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function snapshot(strength, exposure, side, recovering) {
  const s = clamp(finiteOr(strength, 0), 0, 1);
  const level = s >= DAZZLE.strongLevel ? 'strong'
    : s >= DAZZLE.mildLevel ? 'mild' : 'none';
  return {
    strength: s,
    exposure: clamp(finiteOr(exposure, 0), 0, 1),
    level,
    mild: level === 'mild',
    strong: level === 'strong',
    recovering: !!recovering && level !== 'none',
    side: clamp(finiteOr(side, 0), -1, 1),
  };
}

/**
 * The beam arriving in the driver's eyes right now: the strongest oncoming
 * car ahead, weighted by how squarely its lamps line up with the driver's
 * lane. Daylight lamps (low scene glow ⇒ low beam) and same-direction cars
 * (their beams point away) never dazzle; a car already swept past only
 * counts for a few metres astern. Invalid inputs read as no glare.
 */
export function computeDazzle(input = {}) {
  const none = { exposure: 0, side: 0, nearestM: null };
  if (!input || typeof input !== 'object') return none;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return none;
  const lat = finiteOr(input.lat, 0);
  const agents = Array.isArray(input.agents) ? input.agents : [];
  const glow = finiteOr(input.glow, 1);
  const sensitivity = VEHICLE_DAZZLE_SENSITIVITY[input.vehicle] ?? 1;
  let exposure = 0;
  let side = 0;
  let nearestM = null;
  for (const a of agents) {
    if (!a || typeof a !== 'object' || !(a.dir < 0)) continue;
    const as = finiteOr(a.s, NaN);
    if (!Number.isFinite(as)) continue;
    const rel = as - s; // ahead of the driver while positive
    if (rel < -DAZZLE.behindM) continue;
    const distM = Math.abs(rel);
    const beam = Number.isFinite(a.beam)
      ? clamp(a.beam, 0, 1)
      : beamOpacity({ glow, distanceM: distM, oncoming: true });
    if (beam <= 0) continue;
    const offset = finiteOr(a.lane, 0) - lat;
    const laneK = 1 - smoothstep(DAZZLE.directLateralM, DAZZLE.edgeLateralM, Math.abs(offset));
    if (laneK <= 0) continue;
    const hit = clamp(beam * laneK * sensitivity, 0, 1);
    if (hit > exposure) {
      exposure = hit;
      side = Math.sign(offset);
      nearestM = distM;
    }
  }
  return { exposure, side, nearestM };
}

/**
 * The cruise pace an assist holds through the afterimage: full pace while
 * the glare is only a brightening at the edge of the view, easing off by
 * up to 18% once the driver is seeing spots (never below 10 m/s — the
 * drive stays flowing, not parked).
 */
export function dazzleAssistCap(strength, cruiseMps) {
  const cruise = finiteOr(cruiseMps, NaN);
  if (!Number.isFinite(cruise) || cruise <= 0) return cruiseMps;
  const t = smoothstep(DAZZLE.mildLevel, 1, clamp(finiteOr(strength, 0), 0, 1));
  if (t <= 0) return cruise;
  return Math.max(10, cruise * (1 - 0.18 * t));
}

export function createDazzleTracker() {
  let strength = 0;
  let exposure = 0;
  let side = 0;

  function snap() {
    return snapshot(strength, exposure, side, exposure < 0.05);
  }

  return {
    // Advance the afterimage tally by one step and return the fresh
    // snapshot. The rise follows the arriving beam quickly; once it
    // passes, the strength decays slowly towards whatever is left — the
    // spots linger after the car is gone. `dt` is clamped so a hitch
    // cannot flash the view blind or clear it in one step; invalid
    // inputs never throw and never move the tally.
    update(input = {}) {
      if (!input || typeof input !== 'object') return snap();
      const raw = computeDazzle(input);
      const dt = finiteOr(input.dt, 0);
      exposure = raw.exposure;
      if (raw.exposure > 0) side = raw.side;
      if (dt > 0) {
        const step = Math.min(dt, 0.25);
        const rate = raw.exposure >= strength ? DAZZLE.riseRate : DAZZLE.decayRate;
        const k = 1 - Math.exp(-rate * step);
        strength = clamp(strength + (raw.exposure - strength) * k, 0, 1);
      }
      return snap();
    },
    // Eyes reset: a teleport back onto the road cuts the scene, so the
    // afterimage goes with it. A vehicle swap keeps the same driver —
    // main deliberately does not reset there.
    reset() {
      strength = 0;
      exposure = 0;
      side = 0;
      return snap();
    },
    get state() { return snap(); },
  };
}
