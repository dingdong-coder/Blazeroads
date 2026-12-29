// Blazeroads — a horse and rider sharing the road (PURE: no three.js, no DOM).
//
// Cars, tractors, a bus and cyclists all travel at machine or pedalling
// pace, but nothing on the road yet moves at the pace of a living
// animal: one extra same-direction agent (beyond the nine-slot roster,
// like the emergency unit) is now a ridden horse (a tall strider beast
// offworld) walking at 8.6–13.0 km/h in the driving lane itself — not
// out on the verge where the cyclists ride — so a long drive gains the
// slowest, widest-in-spirit leader on the road: one you catch up on
// gently, follow a while (traffic behind it bunches through the usual
// follow logic, at walking pace), and swing genuinely wide to pass,
// because a horse is a ton of animal that sways as it walks.
//
// The interactions are deliberately animal, not mechanical:
//   * Gait (horseGait): a four-beat walk — each leg swings on its own
//     phase offset, the body bobs twice per stride and sways
//     side to side with the legs, and the tail swishes. A startled
//     horse raises its head high and its stride quickens.
//   * Horn: a bicycle cannot hurry (cyclists.js) and a tractor barely
//     can, but a horse startled from behind breaks into a hurried trot
//     for a few seconds — horseHornCruiseMps lifts its pace by up to
//     55%, capped at 5.2 m/s, and it steps toward the verge (the edge
//     hug in trafficFollow.js / traffic.js) — before settling back to
//     the walk. It never bolts, never flees the road.
//   * No slipstream hides behind a horse (drafting.js): horse-sized
//     air is not car-sized air.
//   * Its length (2.7 m) and width (0.75 m) ride in the traffic
//     snapshot, so the solid-traffic collision honours an honest wide
//     pass and only bumps a car that truly clips the animal, and full
//     Autodrive follows and passes it exactly as it does a tractor.
// Still zen rules: nothing to fail, `R` still puts the car back on
// the road, and no horse is ever hit — the collision resolves gently
// long before the boxes truly meet.
//
//   HORSE_MIN_CRUISE_MPS / HORSE_MAX_CRUISE_MPS — 2.4..3.6 m/s
//     (8.6..13.0 km/h): a working walk, below even pedalling pace.
//   HORSE_LENGTH_M / HORSE_WIDTH_M — 2.7 m long, 0.75 m wide
//     (horse plus the rider's legs).
//   HORSE_LANE_M — the driving-lane line it walks (before sway/hug).
//   horseCruiseMps(u) — cruise pace for a unit draw u in [0, 1].
//   horseHornCruiseMps(cruise) — startled trot pace: faster walk,
//     briefly, never a gallop.
//   horseGait({ t, phase, speedMps, startled }) →
//     { stridePhase, bobM, swayRad, headRaise, tailSwish,
//       legs: { frontLeft, frontRight, hindLeft, hindRight } }
//     One instant of the four-beat walk that traffic.js renders;
//     pure, bounded, and a function of time and pace only, so the
//     same horse walks identically every visit. Leg values are swing
//     angles (rad, + forward) for the leg pivots.
//   nearestHorseAhead({ s, agents, horizonM? }) →
//     { distanceM, speedMps } | null — for the HUD chip naming the
//     horse ahead with its pace, so it is read in time to slow down.
//   horseLabel(location) — HORSE & RIDER in the hills, STRIDER offworld.

export const HORSE_MIN_CRUISE_MPS = 2.4;
export const HORSE_MAX_CRUISE_MPS = 3.6;
export const HORSE_LENGTH_M = 2.7;
export const HORSE_WIDTH_M = 0.75;
export const HORSE_LANE_M = 1.55;
export const HORSE_HORIZON_M = 200;       // HUD "ahead" warning horizon
export const HORSE_HORN_MAX_MPS = 5.2;    // fastest a startled trot ever goes
const HORN_BOOST_MUL = 1.55;              // walk pace lifted by a horn…
const SWING_MAX_RAD = 0.42;               // hardest leg swing, full walk
const BOB_MAX_M = 0.035;                  // body bob at the walk
const HEAD_RAISE_MAX = 1;                 // startled head-high, 0..1

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

/**
 * Extra-roster slot: the horse is not one of the nine roster agents
 * (traffic.js pushes it on afterwards, exactly like the emergency
 * unit at index `rosterCount`), so the horse sits one past that:
 * with the default nine-car roster the emergency unit is index 9
 * and the horse is index 10, the last agent. Kept as a predicate so
 * tests and callers can ask uniformly.
 */
export function isHorseIndex(i, rosterCount = 9) {
  const n = Number.isInteger(rosterCount) && rosterCount >= 0 ? rosterCount : 9;
  return Number.isInteger(i) && i === n + 1;
}

/** Cruise pace for the horse from a unit draw u in [0, 1]. */
export function horseCruiseMps(u) {
  const t = clamp(finiteOr(u, 0.5), 0, 1);
  return HORSE_MIN_CRUISE_MPS
    + t * (HORSE_MAX_CRUISE_MPS - HORSE_MIN_CRUISE_MPS);
}

/**
 * The fastest a honked-at horse is willing to go: a hurried trot.
 * Unlike a cyclist (no gain at all) a horse has a faster gait to
 * offer, so the pace lifts by up to 55% — but it is still a trot,
 * never a gallop, and never more than HORSE_HORN_MAX_MPS. The
 * sideways concession (steps toward the verge, head up, stride
 * quickening) is in trafficFollow.js / traffic.js.
 */
export function horseHornCruiseMps(cruise) {
  const c = Math.max(0, finiteOr(cruise, 0));
  return clamp(c * HORN_BOOST_MUL, c, Math.max(c, HORSE_HORN_MAX_MPS));
}

/** What the horse and rider are called in this biome. */
export function horseLabel(location) {
  return location === 'offworld' ? 'STRIDER' : 'HORSE & RIDER';
}

// Four-beat walk phase offsets (fraction of a stride): left hind,
// left fore, right hind, right fore — the classic lateral-sequence
// walk, each footfall a quarter-stride after the last.
const LEG_OFFSET = {
  hindLeft: 0,
  frontLeft: 0.25,
  hindRight: 0.5,
  frontRight: 0.75,
};

/**
 * One instant of the walk. Stride frequency follows pace (a faster
 * walk strides quicker, and a startled trot quicker still), the swing
 * amplitude grows with pace up to the full walk swing, the body bobs
 * twice per stride, sways with the diagonal leg pairs, and the tail
 * swishes constantly (faster when startled, like a fly-tormented
 * animal that has just heard a horn). `headRaise` is 0..1: calm the
 * head carries low and relaxed; startled it comes up to full height
 * — the picture traffic.js uses to raise the neck. Invalid inputs
 * degrade to a standing horse (zero swing) at phase 0.
 */
export function horseGait(input = {}) {
  if (!input || typeof input !== 'object') {
    return {
      stridePhase: 0, bobM: 0, swayRad: 0, headRaise: 0, tailSwish: 0,
      legs: { frontLeft: 0, frontRight: 0, hindLeft: 0, hindRight: 0 },
    };
  }
  const t = Math.max(0, finiteOr(input.t, 0));
  const phase = finiteOr(input.phase, 0);
  const speed = clamp(Math.abs(finiteOr(input.speedMps, 0)), 0, 8);
  const startled = !!input.startled;
  // Strides per second: a slow, deliberate walk at a crawl swelling
  // to a brisk walk at full pace; a startled trot crowds in ~40% more.
  const strideHz = (0.55 + speed * 0.16) * (startled ? 1.4 : 1);
  const stridePhase = phase + t * strideHz;
  // Swing grows with pace (a standing horse swings nothing), a
  // startled horse swings wider as it hurries to the verge.
  const paceK = clamp(speed / HORSE_MAX_CRUISE_MPS, 0, 1);
  const amp = SWING_MAX_RAD * (0.25 + 0.75 * paceK) * (startled ? 1.15 : 1);
  const swing = (offset) => amp * Math.sin(2 * Math.PI * (stridePhase + offset));
  const legs = {
    frontLeft: swing(LEG_OFFSET.frontLeft),
    frontRight: swing(LEG_OFFSET.frontRight),
    hindLeft: swing(LEG_OFFSET.hindLeft),
    hindRight: swing(LEG_OFFSET.hindRight),
  };
  const bobM = BOB_MAX_M * paceK * (0.5 - 0.5 * Math.cos(4 * Math.PI * stridePhase));
  const swayRad = clamp(0.035 * paceK * Math.sin(2 * Math.PI * stridePhase), -0.05, 0.05);
  const tailSwish = Math.sin(t * (startled ? 9 : 3.2) * Math.PI + phase * 3.1);
  return {
    stridePhase,
    bobM,
    swayRad,
    headRaise: startled ? HEAD_RAISE_MAX : 0,
    tailSwish,
    legs,
  };
}

/**
 * The nearest horse ahead of `s` inside the horizon (traffic
 * snapshot shape: { s, dir, kind, speed }) — what the HUD names
 * while approaching. Oncoming agents and other kinds never count.
 */
export function nearestHorseAhead(input = {}) {
  if (!input || typeof input !== 'object') return null;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return null;
  const horizon = clamp(finiteOr(input.horizonM, HORSE_HORIZON_M), 0, 600);
  const agents = Array.isArray(input.agents) ? input.agents : [];
  let best = null;
  for (const a of agents) {
    if (!a || a.kind !== 'horse') continue;
    if (!(finiteOr(a.dir, 1) > 0)) continue;
    const distanceM = finiteOr(a.s, NaN) - s;
    if (!Number.isFinite(distanceM) || distanceM < 0 || distanceM > horizon) continue;
    if (!best || distanceM < best.distanceM) {
      best = { distanceM, speedMps: Math.max(0, finiteOr(a.speed, 0)) };
    }
  }
  return best;
}
