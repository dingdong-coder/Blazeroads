// Blazeroads — passing-rush detection (PURE: no three.js, no DOM).
//
// Ghosting past a traffic car at speed used to be silent and invisible:
// the player could blast past an oncoming car or squeeze past a slower
// one in a crawl of traffic and get no feedback at all. Now the moment
// the cars draw abeam (centre-to-centre arclength crosses zero) the
// tracker reports a pass event whose strength scales with how close
// the other car was laterally and how fast the gap was closing — main
// turns that into a synthesised whoosh (audio.js) and a brief HUD chip.
//
//   player: { s, lat, speed, length? }
//   agents: [{ s, lane|lat, dir, speed? }]  traffic snapshot
//     (dir > 0 = same direction as the player; lane is the agent's
//      lateral offset right of the centreline, road.lat convention)
// → update returns the strongest pass event this step, or null:
//   { kind: 'overtake'|'oncoming', relSpeedMps, lateralM, strength: 0..1 }
//
// A pass fires exactly once per crossing: the tracker remembers each
// agent's last centre gap and only fires when its sign flips (or it
// lands exactly on zero). Teleports (traffic recycling far ahead after
// falling behind the player) are suppressed by a jump guard — a real
// crossing moves the gap by at most a couple of metres per frame, so
// any huge one-step jump just re-arms the tracker without firing.

export const PASSING = {
  maxLateralM: 5.2,     // widest lateral offset that still counts as a pass
                        // (opposite-lane centres sit 3.5 m apart — a normal
                        // oncoming pass should still land a solid rush)
  fullLateralM: 1.2,    // at/below this the pass is a full-strength rush
  minPlayerSpeed: 5,    // m/s — below this the player is crawling, not passing
  minRelSpeed: 2.5,     // m/s of closing speed for an overtake to register
  minClosing: 9,        // m/s combined closing speed for an oncoming pass
  fullRelSpeed: 30,     // m/s closing speed at which the rush is full strength
  teleportJumpM: 80,    // larger one-step gap jumps are respawns, not passes
};

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

// 0 at/inside fullLateralM, 1 at/beyond maxLateralM (smoothstep).
function lateralFade(latM) {
  const t = clamp((latM - PASSING.fullLateralM) / (PASSING.maxLateralM - PASSING.fullLateralM), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createPassTracker() {
  // Last centre gap (agent.s - player.s) per snapshot index, NaN = unarmed.
  // Traffic snapshots are fixed-length arrays in a stable order owned by
  // traffic.js, so index identity is sound; new/longer arrays just grow it.
  let prevGaps = [];
  let passes = 0;

  function update(player, agents) {
    if (!player || !Array.isArray(agents)) return null;
    const pS = finiteOr(player.s, NaN);
    if (!Number.isFinite(pS)) return null;
    const pLat = finiteOr(player.lat, 0);
    const pSpeed = finiteOr(player.speed, 0);

    if (prevGaps.length < agents.length) prevGaps.length = agents.length;

    let best = null;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a || !Number.isFinite(a.s)) { prevGaps[i] = NaN; continue; }
      const gap = a.s - pS; // centre-to-centre; 0 = abeam
      const prev = prevGaps[i];
      prevGaps[i] = gap;
      if (!Number.isFinite(prev)) continue; // first sighting: arm only
      if (Math.abs(gap - prev) > PASSING.teleportJumpM) continue; // respawn teleport
      // Crossing = gap was ahead (>0) and is now abeam/behind (<=0). The
      // reverse crossing (agent pulling back past the player) never fires.
      const crossed = prev > 0 && gap <= 0;
      if (!crossed || pSpeed < PASSING.minPlayerSpeed) continue;

      const aLat = finiteOr(a.lane !== undefined ? a.lane : a.lat, NaN);
      if (!Number.isFinite(aLat)) continue;
      const latM = Math.abs(aLat - pLat);
      if (latM > PASSING.maxLateralM) continue;

      const dir = a.dir === undefined ? 1 : a.dir;
      const aSpeed = Math.max(0, finiteOr(a.speed, 0));
      const oncoming = !(dir > 0);
      const relSpeed = oncoming ? pSpeed + aSpeed : pSpeed - aSpeed;
      if (relSpeed < (oncoming ? PASSING.minClosing : PASSING.minRelSpeed)) continue;

      const speedK = clamp(relSpeed / PASSING.fullRelSpeed, 0, 1);
      const strength = clamp(speedK * (1 - lateralFade(latM)), 0, 1);
      if (strength <= 0) continue;
      const ev = {
        kind: oncoming ? 'oncoming' : 'overtake',
        relSpeedMps: relSpeed,
        lateralM: latM,
        strength,
      };
      if (!best || ev.strength > best.strength) best = ev;
    }
    if (best) passes += 1;
    return best;
  }

  return {
    update,
    get passes() { return passes; },
    reset() { prevGaps = []; passes = 0; },
  };
}
