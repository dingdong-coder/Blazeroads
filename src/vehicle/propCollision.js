// Blazeroads — gentle roadside-prop collision (PURE: no three.js, no DOM).
//
// Traffic cars stopped being ghostly (collision.js), but the scenery
// they drive past was still not: you could cruise straight through a
// tree trunk, a boulder or a house wall while off-road. Now a prop
// the player's box overlaps resolves in world space — the car is eased
// out to just touching the prop and its speed is bled in proportion to
// how hard it ran into it (a dead-centre trunk at speed stops you
// properly; a glancing brush along a boulder just scrubs speed) —
// still zen (no spin-outs, no failing, `R` still resets), but the
// roadside is finally as solid as it looks. main.js turns the reported
// impact into the same dull thud, camera jolt and brief HUD chip the
// traffic bump uses, naming the prop (`TREE · 42 km/h`).
//
// Obstacles are circles in plan view, supplied by props.getObstacles():
//   { x, z, radius, kind: 'tree'|'rock'|'house' }
// Fences are deliberately absent from that snapshot: they run almost
// continuously along both verges, so making them solid would wall the
// player onto the tarmac and kill the off-road freedom the game is
// about. Trees, boulders and houses are sparse enough to dodge.
//
//   player:   { x, z, heading, speed, vx?, vz?, length?, width? }
//     (vx/vz optional; derived from heading×speed when absent)
//   obstacles:[{ x, z, radius, kind? }]
// → null when nothing overlaps, else the deepest contact:
//   { kind, targetX, targetZ, targetSpeedMps, relSpeedMps,
//     penetrationM, strength: 0..1 }

export const PROP_COLLISION = {
  playerWidthM: 1.85,    // default player width when the caller passes none
  playerLengthM: 4.6,    // default player length when the caller passes none
  gapM: 0.06,            // breathing room left between resolved box and prop
  minPenetrationM: 0.02, // shallower contacts are just touching — leave them
  fullImpactMps: 30,     // m/s of closing speed at which an impact is full strength
  // Fraction of the closing-speed component bled off per prop kind: a
  // thin trunk you hit dead-centre stops you, a boulder you glance
  // along mostly scrubs, a house wall is a house wall.
  bleed: { tree: 0.85, rock: 0.7, house: 0.8 },
};

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

export function resolvePropCollision(player, obstacles) {
  if (!player || !Array.isArray(obstacles) || obstacles.length === 0) return null;
  const px = finiteOr(player.x, NaN);
  const pz = finiteOr(player.z, NaN);
  const heading = finiteOr(player.heading, NaN);
  if (!Number.isFinite(px) || !Number.isFinite(pz) || !Number.isFinite(heading)) return null;
  const speed = finiteOr(player.speed, 0);
  const halfLen = Math.max(0.3, finiteOr(player.length, PROP_COLLISION.playerLengthM)) / 2;
  const halfW = Math.max(0.2, finiteOr(player.width, PROP_COLLISION.playerWidthM)) / 2;
  // Heading convention (contracts.js): forward = (-sinθ, -cosθ),
  // right = (cosθ, -sinθ). Local +forward = toward the bonnet.
  const fx = -Math.sin(heading), fz = -Math.cos(heading);
  const rx = Math.cos(heading), rz = -Math.sin(heading);
  // Velocity vector: prefer the caller's; fall back to heading×speed.
  const vx = Number.isFinite(player.vx) ? player.vx : fx * speed;
  const vz = Number.isFinite(player.vz) ? player.vz : fz * speed;
  const velMag = Math.hypot(vx, vz);
  const reach = Math.hypot(halfLen, halfW); // player corner distance

  let best = null;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.z)) continue;
    const radius = Math.max(0.05, finiteOr(o.radius, 0.4));
    const dx = o.x - px;
    const dz = o.z - pz;
    // Cheap reject: prop centre beyond the player's corner reach.
    if (Math.abs(dx) > reach + radius || Math.abs(dz) > reach + radius) continue;
    // Prop centre in player-local (forward, right) coords.
    const lf = dx * fx + dz * fz;
    const lr = dx * rx + dz * rz;
    // Closest point on the player's box to the prop centre.
    const cf = clamp(lf, -halfLen, halfLen);
    const cr = clamp(lr, -halfW, halfW);
    const ex = lf - cf; // centre minus closest point, local axes
    const ey = lr - cr;
    const dist = Math.hypot(ex, ey);
    const effectiveR = radius + PROP_COLLISION.gapM;
    if (dist >= effectiveR) continue; // clear of the box

    // Resolve direction (world, unit): push the player away from the
    // prop until the circle just touches the box.
    let ux, uz, penetration;
    if (dist > 1e-6) {
      // Centre outside the box: away from the closest point on it.
      const inv = 1 / dist;
      const lx = ex * inv, ly = ey * inv; // toward the prop, local axes
      ux = -(lx * fx + ly * rx);
      uz = -(lx * fz + ly * rz);
      penetration = effectiveR - dist;
    } else {
      // Centre inside the box: shove out along the nearest face (the
      // prop is deep inside the footprint; eject the short way).
      const exits = [
        { d: halfLen - lf + effectiveR, a: 1, w: 1 },  // out the front
        { d: lf + halfLen + effectiveR, a: 1, w: -1 }, // out the back
        { d: halfW - lr + effectiveR, a: 0, w: 1 },    // out the right
        { d: lr + halfW + effectiveR, a: 0, w: -1 },   // out the left
      ];
      let m = exits[0];
      for (let k = 1; k < exits.length; k++) if (exits[k].d < m.d) m = exits[k];
      penetration = m.d;
      if (m.a === 1) { ux = -m.w * fx; uz = -m.w * fz; }
      else { ux = -m.w * rx; uz = -m.w * rz; }
    }
    if (penetration <= PROP_COLLISION.minPenetrationM) continue;

    // Closing speed: the velocity component heading into the prop
    // (toward its centre from the closest box point). A glancing
    // brush has little of it and only scrubs a little speed; driving
    // away out of an overlap has none and is just eased out gently.
    const towardX = -ux, towardZ = -uz;
    const closing = Math.max(0, vx * towardX + vz * towardZ);
    const impact = closing > 0 ? closing : velMag * 0.15;
    const kind = typeof o.kind === 'string' ? o.kind : 'prop';
    const bleedK = PROP_COLLISION.bleed[kind] !== undefined ? PROP_COLLISION.bleed[kind] : 0.75;
    const bleed = impact * bleedK;
    const mag = Math.max(0, Math.abs(speed) - bleed);
    const targetSpeed = speed < 0 ? -mag : mag;
    const strength = clamp(0.15 + impact / PROP_COLLISION.fullImpactMps, 0, 1);

    const hit = {
      kind,
      targetX: px + ux * penetration,
      targetZ: pz + uz * penetration,
      targetSpeedMps: targetSpeed,
      relSpeedMps: impact,
      penetrationM: penetration,
      strength,
    };
    if (!best || hit.penetrationM > best.penetrationM) best = hit;
  }
  return best;
}
