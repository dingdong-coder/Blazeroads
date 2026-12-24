// Blazeroads — slow farm vehicles in traffic (PURE: no three.js, no DOM).
//
// Ordinary traffic all cruises at car pace, so the road ahead is always
// either clear or another car's speed. Tractors (boxy haulers with a
// loaded trailer offworld) change that: a couple of same-direction
// agents now putter along at farm pace, and everything behind them —
// the traffic around them and the player — has to follow, draft, or
// overtake. The follow/overtake logic is speed-based, so a tractor
// slots into it unchanged; what is tractor-specific is its pace (well
// below car cruise), its length (the trailer counts), and how it
// reacts to a horn: it cannot speed up like a car, so instead it
// edges toward the verge to give you room (trafficFollow.js).
//
//   TRACTOR_MIN_CRUISE_MPS / TRACTOR_MAX_CRUISE_MPS — 6.5..9.5 m/s
//     (23..34 km/h): slow enough to bunch a queue behind it, fast
//     enough to stay on the road's rhythm.
//   TRACTOR_LENGTH_M — tractor + trailer, 7.4 m (a car is ~4.6 m).
//   isTractorIndex(i) — the traffic roster slots that become tractors.
//   tractorCruiseMps(u) — cruise pace for a unit draw u in [0,1].
//   tractorHornCruiseMps(cruise) — the modest pace-up a honked tractor
//     manages (trafficFollow uses it instead of the car boost).
//   slowVehicleLabel(location) — what the HUD/debug calls it today.

export const TRACTOR_MIN_CRUISE_MPS = 6.5;
export const TRACTOR_MAX_CRUISE_MPS = 9.5;
export const TRACTOR_LENGTH_M = 7.4;
// A honked tractor finds at most this much extra pace, however loud the
// horn: it edges to the verge instead of fleeing (trafficFollow.js).
export const TRACTOR_HORN_ADD_MPS = 1.0;
export const TRACTOR_HORN_MUL = 1.12;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * Roster slots (by traffic agent index) that become tractors: every
 * fifth agent starting at index 1. With the default nine-car roster
 * that is indices 1 and 6 — both same-direction slots in the current
 * layout (every third car is oncoming) — so a drive fields exactly
 * two tractors among its six same-direction vehicles. Callers still
 * guard with their own direction test; this helper only knows slots.
 */
export function isTractorIndex(i) {
  return Number.isInteger(i) && i >= 1 && i % 5 === 1;
}

/** Cruise pace for a tractor from a unit draw u in [0, 1]. */
export function tractorCruiseMps(u) {
  const t = clamp(finiteOr(u, 0.5), 0, 1);
  return TRACTOR_MIN_CRUISE_MPS
    + t * (TRACTOR_MAX_CRUISE_MPS - TRACTOR_MIN_CRUISE_MPS);
}

/**
 * The fastest a honked tractor is willing to go: a gentle lift, never
 * the car's horn boost (cruise × 1.45 + 2). The verge-edge shuffle in
 * trafficFollow.js is the real concession.
 */
export function tractorHornCruiseMps(cruise) {
  const c = Math.max(0, finiteOr(cruise, 0));
  return Math.min(c + TRACTOR_HORN_ADD_MPS, Math.max(c, c * TRACTOR_HORN_MUL));
}

/** What a slow vehicle is called in this biome. */
export function slowVehicleLabel(location) {
  return location === 'offworld' ? 'HAULER' : 'TRACTOR';
}
