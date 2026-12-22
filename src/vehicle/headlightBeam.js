// Blazeroads — player headlight beam (PURE: no three.js, no DOM).
//
// The player's car always had a single headlight setting: on at a fixed
// pool of light, off otherwise. After dark a dipped beam carries barely
// a hundred metres, so the road's next bend — exactly what the curve
// advisory warns about — arrives out of the light. This module decides
// the three driver settings and their real-world trade-off:
//
//   'off'     → lamps dark (intensity 0).
//   'dipped'  → the safe default pool: wide and low (the base profile
//               every vehicle model was tuned with).
//   'main'    → roughly twice the intensity and reach on a narrower,
//               flatter cone, so bends, studs and verges read far ahead.
//
// Main beam must not dazzle, so a tracker auto-dips it while an oncoming
// car is close ahead or while following a same-direction leader closely;
// hysteresis (engage nearer than release) stops it flickering at the
// boundary. The vehicle models apply the returned profile scales to
// their own SpotLights (setHeadlights(on, beam)), so a bike, a coach and
// the GLB coupe all gain the same behaviour with their own base values.
//
//   nextBeamMode(mode) → 'off' | 'dipped' | 'main' (the H cycle)
//   beamProfile(mode) → { intensityScale, distanceScale, angleScale, rangeM }
//   createBeamTracker() → { update({ requestedMode, s, lat, agents }),
//                           reset(), autoDipped }
//     agents are the traffic snapshots main already uses (traffic.js
//     getAgents): { s, lane, dir, speed, length }.

export const BEAM_MODES = ['off', 'dipped', 'main'];

// Multipliers on each model's dipped-beam base. `rangeM` is nominal
// reach for HUD/debug naming, not a hard cutoff (SpotLight distance
// fades physically).
const PROFILES = {
  off: { intensityScale: 0, distanceScale: 1, angleScale: 1, rangeM: 0 },
  dipped: { intensityScale: 1, distanceScale: 1, angleScale: 1, rangeM: 120 },
  main: { intensityScale: 2.1, distanceScale: 1.9, angleScale: 0.62, rangeM: 220 },
};

// Auto-dip distances (bumper gaps along the road, m). Engage is nearer
// than release so the beam does not strobe as traffic hovers at range.
export const AUTO_DIP_ONCOMING_ENGAGE_M = 170;
export const AUTO_DIP_ONCOMING_RELEASE_M = 220;
export const AUTO_DIP_FOLLOWING_ENGAGE_M = 45;
export const AUTO_DIP_FOLLOWING_RELEASE_M = 65;
// An oncoming car counts until it has drawn abeam and dropped behind.
export const AUTO_DIP_PASSING_BEHIND_M = 18;
// Following threat: the leader must be in (roughly) the player's lane.
export const AUTO_DIP_LANE_TOLERANCE_M = 3;

function normaliseMode(mode) {
  return BEAM_MODES.includes(mode) ? mode : 'off';
}

/** The next setting in the lamp cycle: off → dipped → main → off. */
export function nextBeamMode(mode) {
  const i = BEAM_MODES.indexOf(normaliseMode(mode));
  return BEAM_MODES[(i + 1) % BEAM_MODES.length];
}

/** Profile scales for a mode (a fresh copy; safe for callers to mutate). */
export function beamProfile(mode) {
  return { ...PROFILES[normaliseMode(mode)] };
}

export function createBeamTracker() {
  let autoDipped = false;

  function reset() {
    autoDipped = false;
  }

  // Nearest threat of each kind under the engage/release limits for the
  // tracker's current state. Returns { reason, distanceM } or null.
  function threat(s, lat, agents, lengths, holding) {
    const oncomingLimit = holding ? AUTO_DIP_ONCOMING_RELEASE_M : AUTO_DIP_ONCOMING_ENGAGE_M;
    const followingLimit = holding ? AUTO_DIP_FOLLOWING_RELEASE_M : AUTO_DIP_FOLLOWING_ENGAGE_M;
    let best = null;
    for (const a of agents || []) {
      if (!a || !Number.isFinite(a.s) || !Number.isFinite(a.dir)) continue;
      const halfLen = ((Number.isFinite(a.length) ? a.length : 4.6) + lengths.playerLength) / 2;
      const gap = a.s - s - halfLen; // bumper gap along the road
      if (a.dir < 0) {
        // Oncoming: ahead of the player, or abeam/behind within the pass margin.
        if (gap <= oncomingLimit && gap >= -AUTO_DIP_PASSING_BEHIND_M) {
          if (!best || gap < best.distanceM) best = { reason: 'oncoming', distanceM: Math.max(0, gap) };
        }
      } else if (a.dir > 0) {
        const lane = Number.isFinite(a.lane) ? a.lane : 0;
        if (gap >= 0 && gap <= followingLimit && Math.abs(lane - lat) <= AUTO_DIP_LANE_TOLERANCE_M) {
          if (!best || gap < best.distanceM) best = { reason: 'following', distanceM: gap };
        }
      }
    }
    return best;
  }

  function update(opts = {}) {
    const requestedMode = normaliseMode(opts?.requestedMode);
    const s = Number.isFinite(opts?.s) ? opts.s : 0;
    const lat = Number.isFinite(opts?.lat) ? opts.lat : 0;
    const playerLength = Number.isFinite(opts?.playerLength) && opts.playerLength > 0
      ? opts.playerLength : 4.6;

    let found = null;
    if (requestedMode === 'main') {
      found = threat(s, lat, opts?.agents, { playerLength }, autoDipped);
      // Hysteresis: while dipped out, only release past the wider limit.
      if (autoDipped && !found) autoDipped = false;
      else if (found) autoDipped = true;
    } else {
      autoDipped = false;
    }

    const mode = requestedMode === 'main' && autoDipped ? 'dipped' : requestedMode;
    return {
      requestedMode,
      mode,
      autoDipped: requestedMode === 'main' && autoDipped,
      reason: mode === 'dipped' && requestedMode === 'main' && found ? found.reason : null,
      threatDistanceM: requestedMode === 'main' && autoDipped && found ? found.distanceM : null,
      ...beamProfile(mode),
    };
  }

  return {
    update,
    reset,
    get autoDipped() { return autoDipped; },
  };
}
