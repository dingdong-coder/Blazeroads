// Blazeroads — gentle traffic collision (PURE: no three.js, no DOM).
//
// Traffic used to be ghostly: the player could drive straight through a
// car ahead, an oncoming car, or a coach squeezed abeam, and the road
// stopped feeling solid. Now overlapping cars resolve along the smaller
// penetration axis (in road s/lat space): the player is eased out to
// just touching, their speed is capped at the other car's speed for a
// rear-end, knocked down hard for a head-on, or bled off for a side
// scrape — still zen (no spin-outs, no failing, `R` still resets), but
// the road ahead is finally as solid as it looks. main.js turns the
// reported impact into a thud, a camera jolt and a brief HUD chip.
//
//   player: { s, lat, speed, length?, width? }
//   agents: [{ s, lane|lat, dir, speed?, length?, width? }]  traffic snapshot
//     (dir > 0 = same direction as the player; lane is the agent's
//      lateral offset right of the centreline, road.lat convention;
//      speed is a magnitude along the agent's own direction)
// → null when nothing overlaps, else the deepest contact:
//   { kind: 'rearEnd'|'rearShunt'|'headOn'|'side', axis: 'longitudinal'|'lateral',
//     targetS, targetLat, targetSpeedMps, relSpeedMps, lateralM,
//     penetrationM, strength: 0..1 }

export const COLLISION = {
  playerWidthM: 1.85,   // default player width when the caller passes none
  agentWidthM: 1.8,     // traffic car width (traffic.js builds 1.8 m bodies)
  gapM: 0.06,           // breathing room left between resolved boxes
  minPenetrationM: 0.02, // shallower contacts are just touching — leave them
  fullImpactMps: 35,    // m/s of relative speed at which an impact is full strength
};

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

export function resolveTrafficCollision(player, agents) {
  if (!player || !Array.isArray(agents)) return null;
  const pS = finiteOr(player.s, NaN);
  if (!Number.isFinite(pS)) return null;
  const pLat = finiteOr(player.lat, 0);
  const pSpeed = finiteOr(player.speed, 0);
  const pLen = Math.max(0.5, finiteOr(player.length, 4.6));
  const pW = Math.max(0.3, finiteOr(player.width, COLLISION.playerWidthM));

  let best = null;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a || !Number.isFinite(a.s)) continue;
    const aLat = finiteOr(a.lane !== undefined ? a.lane : a.lat, NaN);
    if (!Number.isFinite(aLat)) continue;
    const aLen = Math.max(0.5, finiteOr(a.length, 4.6));
    const aW = Math.max(0.3, finiteOr(a.width, COLLISION.agentWidthM));
    const oncoming = !(a.dir === undefined || a.dir > 0);
    const aSpeed = Math.abs(finiteOr(a.speed, 0));

    const ds = a.s - pS;          // > 0: agent ahead of the player
    const dLat = aLat - pLat;     // > 0: agent to the player's right
    const halfLong = (pLen + aLen) / 2 + COLLISION.gapM;
    const halfLat = (pW + aW) / 2 + COLLISION.gapM;
    const penLong = halfLong - Math.abs(ds);
    const penLat = halfLat - Math.abs(dLat);
    if (penLong <= 0 || penLat <= 0) continue; // boxes clear on some axis
    const penetration = Math.min(penLong, penLat);
    if (penetration <= COLLISION.minPenetrationM) continue; // merely touching
    // Resolve sideways only for a true side scrape (laterally sunk but
    // barely overlapping along the road — cars abeam). A dead-centre
    // meeting has comparable penetrations on both axes; shoving that
    // sideways would read as a teleport dodge, so it resolves along
    // the road instead (rear bumper / head-on).
    const axis = penLat < penLong * 0.5 ? 'lateral' : 'longitudinal';

    // Closing speed along the road: sum for a head-on meeting, the
    // player's excess over the leader for a same-direction contact.
    const relSpeed = oncoming ? Math.max(0, pSpeed) + aSpeed : Math.max(0, pSpeed - aSpeed);
    const impact = axis === 'lateral' ? relSpeed : (oncoming ? relSpeed : Math.abs(pSpeed - aSpeed));
    const strength = clamp(0.15 + impact / COLLISION.fullImpactMps, 0, 1);

    let targetS = pS;
    let targetLat = pLat;
    let targetSpeed = pSpeed;
    let kind;
    if (axis === 'lateral') {
      // Shoved sideways out of the other car (dead-centre overlaps shove
      // toward the nearer verge side the player already leans to).
      const side = dLat > 0 ? -1 : dLat < 0 ? 1 : (pLat >= aLat ? 1 : -1);
      targetLat = aLat + side * halfLat;
      kind = 'side';
      if (pSpeed > 0) {
        targetSpeed = oncoming
          ? Math.max(0, pSpeed * 0.55)
          : Math.min(pSpeed, aSpeed + Math.max(0, pSpeed - aSpeed) * 0.3);
      }
    } else if (oncoming) {
      targetS = a.s + (ds >= 0 ? -halfLong : halfLong);
      kind = 'headOn';
      targetSpeed = pSpeed > 0 ? Math.max(0, pSpeed - impact * 0.75) : pSpeed;
    } else if (ds >= 0) {
      // Player ran into the back of a same-direction car: stop where a
      // bumper should stop, at the leader's pace — no ghosting through.
      targetS = a.s - halfLong;
      kind = 'rearEnd';
      targetSpeed = pSpeed > aSpeed ? aSpeed : pSpeed;
    } else {
      // A faster car behind ran into the player: nudge the player up to
      // the shove instead of letting the boxes interpenetrate.
      targetS = a.s + halfLong;
      kind = 'rearShunt';
      targetSpeed = Math.max(pSpeed, aSpeed);
    }

    const hit = {
      kind, axis, targetS, targetLat, targetSpeedMps: targetSpeed,
      relSpeedMps: relSpeed, lateralM: Math.abs(dLat),
      penetrationM: penetration, strength,
    };
    if (!best || hit.penetrationM > best.penetrationM) best = hit;
  }
  return best;
}
