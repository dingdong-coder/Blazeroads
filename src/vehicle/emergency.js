// Blazeroads — emergency vehicle approaching from behind (PURE: no three.js, no DOM).
//
// Every other road user travels at or below the driver's pace, or comes
// the other way: the player was always the fastest thing on the road
// with nobody behind them. An emergency vehicle reverses that — one
// ambulance (a rescue unit offworld) circulates behind the player at
// 101–122 km/h with its light bar strobing and its siren wailing,
// catching up over a minute or so of ordinary driving. It wants the
// road the player is occupying, continues at its own pace through
// slower traffic around it, and the only way through is the way real
// drivers make it: pull over toward the verge and let it pass on the
// other lane, then pull back in behind it. While it is close behind
// and the player is still in its path, the HUD names the plea
// (`AMBULANCE BEHIND · PULL OVER · 84m`), the siren swells in the
// audio mix (audio.js), and every assist steers for the verge lane on
// its own and eases its pace while the way is being made. Nothing to
// fail: ignore it and it simply swings out and passes you anyway —
// the collision rules stay the same, and `R` still puts the car back
// on the road.
//
//   EMERGENCY_MIN/MAX_CRUISE_MPS — 28..34 m/s (101..122 km/h).
//   EMERGENCY_LENGTH_M / _WIDTH_M — a tall van, 5.2 m × 1.9 m.
//   emergencyCruiseMps(u) — cruise pace for a unit draw u in [0, 1].
//   emergencyLabel(location) — AMBULANCE in the hills, RESCUE offworld.
//   emergencyLaneTarget({ s, cruiseMps, agents, player? }) →
//     { lane, passing, blocker } — the lane traffic.js steers the unit
//     toward: its home right lane, or the lane away from the nearest
//     slower same-direction vehicle ahead (the player counts when
//     passed in) when that passing lane is clear of oncoming traffic.
//   computeEmergencyEncounter({ s, lat, speedMps, agents }) →
//     { present, phase, relM, distanceM, laneM, urgency, clearSide,
//       yieldNeeded, speedMps } — one instant of the meeting, from the
//     traffic snapshot shape ({ s, lane, dir, speed, kind }). Off every
//     encounter it returns the quiet snapshot (present: false).
//   emergencyAssistCap(encounter, cruiseMps) → the pace every assist
//     holds while the way is being made for the unit behind: untouched
//     unless it is close behind with the player still in its path, then
//     eased toward half pace (never below 7 m/s).
//   emergencyYieldLaneM(halfWidthM) → the verge lane an assist steers
//     for while yielding (road edge, width-clamped).
//   emergencyFlash(t) → { red, blue } strobe levels 0..1 for the light
//     bar traffic.js renders; a function of time only, so the same
//     instant flashes identically every visit.

export const EMERGENCY_MIN_CRUISE_MPS = 28;
export const EMERGENCY_MAX_CRUISE_MPS = 34;
export const EMERGENCY_LENGTH_M = 5.2;
export const EMERGENCY_WIDTH_M = 1.9;
export const EMERGENCY_RIGHT_LANE_M = 1.75;   // home lane (traffic.js convention)
export const EMERGENCY_PASS_LANE_M = -1.75;   // the overtaking lane
export const EMERGENCY_HORIZON_M = 280;       // how far behind it is named/audible
export const EMERGENCY_PASS_WINDOW_M = 130;   // centre gap that starts a pass
export const EMERGENCY_ONCOMING_WINDOW_M = 170; // passing lane must be clear this far ahead
export const EMERGENCY_CLEAR_LATERAL_M = 3.0; // player this far from its lane is out of the way
export const EMERGENCY_YIELD_LATERAL_M = 2.6; // …or this far toward the verge
export const EMERGENCY_YIELD_ASSIST_M = 170;  // assists pull over inside this behind-gap

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Cruise pace for an emergency unit from a unit draw u in [0, 1]. */
export function emergencyCruiseMps(u) {
  const t = clamp(finiteOr(u, 0.5), 0, 1);
  return EMERGENCY_MIN_CRUISE_MPS
    + t * (EMERGENCY_MAX_CRUISE_MPS - EMERGENCY_MIN_CRUISE_MPS);
}

/** What the unit is called in this biome. */
export function emergencyLabel(location) {
  return location === 'offworld' ? 'RESCUE' : 'AMBULANCE';
}

function agentLane(a) { return finiteOr(a?.lane !== undefined ? a.lane : a?.lat, NaN); }

/**
 * Is the passing lane (sign = the side being passed on) clear of
 * oncoming traffic in front of the unit? An oncoming car already in
 * that lane inside the window — or about to draw abeam from just
 * behind the unit's nose — holds the unit in its home lane behind its
 * blocker instead of letting it swing out into a meeting.
 */
function passingLaneClear(s, passSign, agents) {
  for (const a of agents) {
    if (!a || typeof a !== 'object') continue;
    if (!(finiteOr(a.dir, 1) < 0)) continue; // same-direction traffic is wanted there, not feared
    const lane = agentLane(a);
    if (!Number.isFinite(lane) || Math.sign(lane) !== passSign) continue;
    const rel = finiteOr(a.s, NaN) - s;
    if (!Number.isFinite(rel)) continue;
    if (rel >= -15 && rel <= EMERGENCY_ONCOMING_WINDOW_M) return false;
  }
  return true;
}

/**
 * The lane the unit steers for. With no slower same-direction vehicle
 * ahead inside the pass window it cruises in its home right lane.
 * That vehicle's lane decides the pass: whoever must be passed is
 * left on the far side and the unit takes the opposite lane — unless
 * oncoming traffic is already using it, in which case the unit stays
 * behind its blocker and follows (trafficFollow.js does the easing).
 * `player` (optional { s, lane|lat, speed, length? }) counts as a
 * blocker exactly like a traffic agent, which is how the unit swings
 * out around the driver. Invalid inputs degrade to the home lane.
 */
export function emergencyLaneTarget(input = {}) {
  const home = { lane: EMERGENCY_RIGHT_LANE_M, passing: false, blocker: null };
  if (!input || typeof input !== 'object') return home;
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return home;
  const cruise = Math.max(0, finiteOr(input.cruiseMps, EMERGENCY_MIN_CRUISE_MPS));
  const agents = Array.isArray(input.agents) ? input.agents : [];
  let blocker = null;
  let blockerGap = Infinity;
  const consider = (a) => {
    if (!a || typeof a !== 'object') return;
    if (a.kind === 'emergency') return;
    if (!(finiteOr(a.dir, 1) > 0)) return;
    const as = finiteOr(a.s, NaN);
    if (!Number.isFinite(as)) return;
    const gap = as - s;
    if (gap < -8 || gap > EMERGENCY_PASS_WINDOW_M) return;
    if (Math.max(0, finiteOr(a.speed, 0)) >= cruise) return; // nothing to gain by passing pace
    if (gap < blockerGap) { blockerGap = gap; blocker = a; }
  };
  for (const a of agents) consider(a);
  if (input.player) consider({
    ...input.player,
    lane: agentLane(input.player),
    dir: 1,
    speed: finiteOr(input.player.speedMps ?? input.player.speed, 0),
  });
  if (!blocker) return home;
  const bLane = agentLane(blocker);
  if (!Number.isFinite(bLane)) return home;
  const passLane = bLane >= 0 ? EMERGENCY_PASS_LANE_M : EMERGENCY_RIGHT_LANE_M;
  if (!passingLaneClear(s, Math.sign(passLane), agents)) {
    // Hold behind the blocker — but a blocker already pulled onto the
    // verge (the player yielding, a cyclist) is followed from the home
    // lane, not chased out to the edge behind them.
    const followLane = bLane >= 0 ? Math.min(bLane, EMERGENCY_RIGHT_LANE_M) : bLane;
    return { lane: followLane, passing: false, blocker };
  }
  return { lane: passLane, passing: true, blocker };
}

function quietEncounter() {
  return {
    present: false, phase: 'none', relM: 0, distanceM: null, laneM: null,
    urgency: 0, clearSide: true, yieldNeeded: false, speedMps: 0,
  };
}

/**
 * One instant of the meeting, from the player's road position and the
 * traffic snapshot. `relM` is the unit's centre minus the player's
 * (negative while it is still behind). The phase runs approaching →
 * abeam → ahead as it draws level and pulls clear; past the horizon
 * behind (or well ahead once passed) there is no encounter to name.
 * `clearSide` means the player is out of the unit's path — far enough
 * from its lane, or pulled toward the verge — so no yielding is due.
 */
export function computeEmergencyEncounter(input = {}) {
  if (!input || typeof input !== 'object') return quietEncounter();
  const s = finiteOr(input.s, NaN);
  if (!Number.isFinite(s)) return quietEncounter();
  const lat = finiteOr(input.lat, 0);
  const agents = Array.isArray(input.agents) ? input.agents : [];
  let unit = null;
  for (const a of agents) {
    if (!a || typeof a !== 'object' || a.kind !== 'emergency') continue;
    if (!(finiteOr(a.dir, 1) > 0)) continue;
    if (!Number.isFinite(finiteOr(a.s, NaN))) continue;
    unit = a;
    break;
  }
  if (!unit) return quietEncounter();
  const relM = finiteOr(unit.s, s) - s;
  const laneM = finiteOr(agentLane(unit), EMERGENCY_RIGHT_LANE_M);
  // Audible/named while approaching inside the horizon, and kept for a
  // short stretch astern of its pass (relM positive) while it pulls away.
  if (relM < -EMERGENCY_HORIZON_M || relM > 160) return quietEncounter();
  const phase = relM < -6 ? 'approaching' : relM <= 6 ? 'abeam' : 'ahead';
  const separationM = Math.abs(lat - laneM);
  const clearSide = separationM >= EMERGENCY_CLEAR_LATERAL_M || lat >= EMERGENCY_YIELD_LATERAL_M;
  const behindM = Math.max(0, -relM);
  const urgency = phase === 'approaching'
    ? clamp(1.25 - behindM / EMERGENCY_HORIZON_M, 0, 1)
    : phase === 'abeam' ? 1 : clamp(1 - relM / 160, 0, 1);
  return {
    present: true,
    phase,
    relM,
    distanceM: phase === 'approaching' ? behindM : 0,
    laneM,
    urgency: clamp(urgency, 0, 1),
    clearSide,
    yieldNeeded: phase !== 'ahead' && !clearSide,
    speedMps: Math.max(0, finiteOr(unit.speed, 0)),
  };
}

/**
 * The pace every assist holds while the way is being made: untouched
 * while the unit is far astern, already passed, or the player is
 * already clear of its lane; inside EMERGENCY_YIELD_ASSIST_M astern
 * with the player still in its path it eases toward half the held
 * cruise (never below 7 m/s — the verge pull-over, not a stop).
 */
export function emergencyAssistCap(encounter, cruiseMps) {
  const cruise = finiteOr(cruiseMps, NaN);
  if (!Number.isFinite(cruise) || cruise <= 0) return cruiseMps;
  if (!encounter || !encounter.present || encounter.phase !== 'approaching') return cruise;
  if (encounter.clearSide || !encounter.yieldNeeded) return cruise;
  const behindM = Math.abs(finiteOr(encounter.relM, 0));
  if (behindM > EMERGENCY_YIELD_ASSIST_M) return cruise;
  const t = 1 - smoothstep(EMERGENCY_YIELD_ASSIST_M * 0.55, EMERGENCY_YIELD_ASSIST_M, behindM);
  if (t <= 0) return cruise;
  return Math.max(7, cruise * (1 - 0.5 * t));
}

/** The verge lane an assist steers for while yielding to the unit. */
export function emergencyYieldLaneM(halfWidthM) {
  const hw = finiteOr(halfWidthM, NaN);
  if (!Number.isFinite(hw) || hw <= 0) return EMERGENCY_RIGHT_LANE_M + 1.2;
  return Math.max(EMERGENCY_RIGHT_LANE_M, hw * 0.72);
}

/**
 * Light-bar strobe at time t: the red and blue halves alternate in a
 * fast double-flash, never on together. Pure function of time so the
 * rendered bar, and any headless reader, agree on every instant.
 */
export function emergencyFlash(t) {
  const time = Math.max(0, finiteOr(t, 0));
  const beat = (time * 1.4) % 1; // 1.4 Hz alternation
  const redOn = beat < 0.5;
  const phaseBeat = redOn ? beat * 2 : (beat - 0.5) * 2;
  const level = phaseBeat < 0.35 ? 1 : phaseBeat < 0.5 ? 0.35 : 0.12;
  return redOn ? { red: level, blue: 0.08 } : { red: 0.08, blue: level };
}
