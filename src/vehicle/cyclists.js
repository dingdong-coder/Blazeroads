// Blazeroads — cyclists sharing the road (PURE: no three.js, no DOM).
//
// Cars, tractors and the player's coach all travel at motor pace, so
// the slowest thing on the road in every scene was a tractor at
// 34 km/h. Cyclists (hover-skimmer riders offworld) change the bottom
// of the speed ladder: two same-direction roster slots now ride at
// 14–22 km/h along the verge, weaving gently as they pedal and
// leaning into the weave, so a drive gains someone you catch up on
// quietly, follow a moment, and swing wide to pass with room. They
// are the most vulnerable thing on the road, so the interactions are
// deliberately gentle: traffic behind them bunches through the usual
// follow logic (their short length counts), full Autodrive follows
// and passes them exactly as it passes a tractor, a honk does not
// make them flee faster — legs are legs — it startles them into a
// wobblier weave and a shuffle toward the verge (trafficFollow.js),
// their narrow width is honoured by the solid-traffic collision so
// an honest wide pass never clips them, and no slipstream worth the
// name hides behind a bicycle (drafting.js). Still zen rules:
// nothing to fail, `R` still puts the car back on the road.
//
//   CYCLIST_MIN_CRUISE_MPS / CYCLIST_MAX_CRUISE_MPS — 3.8..6.2 m/s
//     (14..22 km/h): below even farm pace, above a crawl.
//   CYCLIST_LENGTH_M / CYCLIST_WIDTH_M — 1.8 m long, 0.6 m wide.
//   CYCLIST_LANE_M — the verge line they ride (before weaving).
//   isCyclistIndex(i) — the traffic roster slots that become cyclists.
//   cyclistCruiseMps(u) — cruise pace for a unit draw u in [0, 1].
//   cyclistHornCruiseMps(cruise) — honked pace: legs give nothing more.
//   cyclistPose({ t, phase, speedMps, startled }) →
//     { weaveM, leanRad, pedalPhase } — the pedalling wobble (and the
//     startled wobble when a horn has just reached them) that
//     traffic.js renders; pure, bounded, and a function of time and
//     pace only, so the same rider wobbles identically every visit.
//   nearestCyclistAhead({ s, agents, horizonM? }) →
//     { distanceM, speedMps } | null — for the HUD chip naming the
//     next rider to give room to.
//   cyclistLabel(location) — CYCLIST in the hills, SKIMMER offworld.

export const CYCLIST_MIN_CRUISE_MPS = 3.8;
export const CYCLIST_MAX_CRUISE_MPS = 6.2;
export const CYCLIST_LENGTH_M = 1.8;
export const CYCLIST_WIDTH_M = 0.6;
export const CYCLIST_LANE_M = 2.45;
export const CYCLIST_HORIZON_M = 180;      // HUD "ahead" warning horizon
const WEAVE_BASE_M = 0.16;                  // calm pedalling wobble amplitude
const WEAVE_STARTLED_M = 0.34;              // after a horn: noticeably wobblier
const LEAN_MAX_RAD = 0.3;                   // hardest lean into the weave

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * Roster slots (by traffic agent index) that become cyclists: 4 and 7
 * in the default nine-car roster. Neither is an oncoming slot (every
 * third car, indices 2/5/8) nor a tractor slot (1/6), so a drive
 * fields two cyclists, two tractors and five cars from the same
 * nine agents traffic.js already recycles. Callers still guard with
 * their own direction test where it matters.
 */
export function isCyclistIndex(i) {
  return Number.isInteger(i) && (i === 4 || i === 7);
}

/** Cruise pace for a cyclist from a unit draw u in [0, 1]. */
export function cyclistCruiseMps(u) {
  const t = clamp(finiteOr(u, 0.5), 0, 1);
  return CYCLIST_MIN_CRUISE_MPS
    + t * (CYCLIST_MAX_CRUISE_MPS - CYCLIST_MIN_CRUISE_MPS);
}

/**
 * The fastest a honked cyclist is willing to go: their cruise, full
 * stop. A car's horn boost (cruise × 1.45 + 2) is legs-and-lungs
 * impossible; the startled weave and verge shuffle in
 * trafficFollow.js are the real reaction.
 */
export function cyclistHornCruiseMps(cruise) {
  return Math.max(0, finiteOr(cruise, 0));
}

/** What a cyclist is called in this biome. */
export function cyclistLabel(location) {
  return location === 'offworld' ? 'SKIMMER' : 'CYCLIST';
}

/**
 * One instant of the riding wobble. The weave is a slow balance sway
 * plus a quicker pedal-frequency component, swelling a little at low
 * pace (a slow rider wobbles more) and roughly doubling, with a
 * quicker sway, when startled by a horn. The lean follows the weave
 * so the rider tips into — never away from — their sway. Invalid
 * inputs degrade to a still, upright rider at a standstill.
 */
export function cyclistPose(input = {}) {
  if (!input || typeof input !== 'object') {
    return { weaveM: 0, leanRad: 0, pedalPhase: 0 };
  }
  const t = Math.max(0, finiteOr(input.t, 0));
  const phase = finiteOr(input.phase, 0);
  const speed = clamp(Math.abs(finiteOr(input.speedMps, 0)), 0, 12);
  const startled = !!input.startled;
  const slowK = 1.5 - 0.6 * clamp(speed / 6, 0, 1); // 1.5 at a crawl → 0.9 at pace
  const amp = (startled ? WEAVE_STARTLED_M : WEAVE_BASE_M) * slowK;
  const swayHz = (startled ? 1.35 : 0.7) + speed * 0.09;
  const sway = t * Math.PI * 2 * swayHz + phase;
  const weaveM = clamp(
    amp * (Math.sin(sway) + 0.35 * Math.sin(sway * 2.3 + 1.7)),
    -WEAVE_STARTLED_M * 1.6, WEAVE_STARTLED_M * 1.6,
  );
  const leanRad = clamp(weaveM * 0.85 + (startled ? 0.1 * Math.sin(sway * 3.1) : 0),
    -LEAN_MAX_RAD, LEAN_MAX_RAD);
  const pedalPhase = phase + t * (2 + speed * 1.5);
  return { weaveM, leanRad, pedalPhase };
}

/**
 * The nearest cyclist ahead of `s` inside the horizon (traffic
 * snapshot shape: { s, dir, kind, speed }) — what the HUD names while
 * approaching. Oncoming agents and other kinds never count.
 */
export function nearestCyclistAhead(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return null;
  const horizon = clamp(finiteOr(input.horizonM, CYCLIST_HORIZON_M), 0, 600);
  const agents = Array.isArray(input.agents) ? input.agents : [];
  let best = null;
  for (const a of agents) {
    if (!a || a.kind !== 'cyclist') continue;
    if (!(finiteOr(a.dir, 1) > 0)) continue;
    const distanceM = finiteOr(a.s, NaN) - s;
    if (!Number.isFinite(distanceM) || distanceM < 0 || distanceM > horizon) continue;
    if (!best || distanceM < best.distanceM) {
      best = { distanceM, speedMps: Math.max(0, finiteOr(a.speed, 0)) };
    }
  }
  return best;
}
