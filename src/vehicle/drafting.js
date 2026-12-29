// Blazeroads — slipstream drafting (PURE: no three.js, no DOM).
//
// Tucking in behind a same-direction traffic car punches a hole in the
// air: aerodynamic drag falls (handled in dynamics via surface.draft)
// and the wind noise drops with it. The effect needs three things at
// once — be close behind, be lined up with the car ahead, and be going
// fast enough for drag to matter — and it fades smoothly with distance
// and lateral offset so easing out to overtake feels like breaking the
// tow, not hitting a switch.
//
//   player: { s, lat, speed, length? }   road arclength / lateral offset
//   agents: [{ s, lane|lat, dir, speed?, length? }]  traffic snapshot
//     (dir > 0 = same direction as the player; lane is the agent's
//      lateral offset right of the centreline, road.lat convention)
// → out:    { strength: 0..1, gapM, lateralM }  (best agent; out reused
//     when supplied so the sim loop allocates nothing)

export const DRAFT_MAX_DRAG_CUT = 0.48; // fraction of aero drag shed at strength 1

const FULL_GAP_M = 8;    // bumper gap at/below which the tow is full strength
const ZERO_GAP_M = 42;   // bumper gap at which it vanishes
const FULL_LAT_M = 0.9;  // lateral offset (m) still fully lined up
const ZERO_LAT_M = 2.4;  // lateral offset at which the wake is missed
const MIN_SPEED = 6;     // m/s — below this drag is irrelevant anyway
const FULL_SPEED = 18;   // m/s (≈65 km/h) — full speed factor above this
const DEFAULT_LENGTH = 4.6;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

export function computeDraft(player, agents, out) {
  const o = out && typeof out === 'object' ? out : { strength: 0, gapM: Infinity, lateralM: Infinity };
  o.strength = 0;
  o.gapM = Infinity;
  o.lateralM = Infinity;
  if (!player || !Array.isArray(agents) || agents.length === 0) return o;

  const pS = finiteOr(player.s, NaN);
  const pLat = finiteOr(player.lat, 0);
  const pSpeed = finiteOr(player.speed, 0);
  if (!Number.isFinite(pS) || pSpeed <= 0) return o;
  const speedK = smoothstep(MIN_SPEED, FULL_SPEED, pSpeed);
  if (speedK <= 0) return o;
  const pLen = Math.max(1, finiteOr(player.length, DEFAULT_LENGTH));

  let best = 0;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a || !Number.isFinite(a.s)) continue;
    // Same-direction cars only: an oncoming car has no wake to ride.
    // A cyclist (cyclists.js) is tucked behind nobody's tow either —
    // a bicycle punches no car-sized hole in the air. A horse
    // (horses.js) is the same: animal-shaped air is not car air.
    const dir = a.dir === undefined ? 1 : a.dir;
    if (!(dir > 0)) continue;
    if (a.kind === 'cyclist' || a.kind === 'horse') continue;
    const aLen = Math.max(1, finiteOr(a.length, DEFAULT_LENGTH));
    const gapM = (a.s - pS) - (pLen + aLen) / 2; // bumper-to-bumper
    if (gapM < 0 || gapM > ZERO_GAP_M) continue;
    const aLat = finiteOr(a.lane !== undefined ? a.lane : a.lat, NaN);
    if (!Number.isFinite(aLat)) continue;
    const latM = Math.abs(aLat - pLat);
    if (latM > ZERO_LAT_M) continue;
    const longK = 1 - smoothstep(FULL_GAP_M, ZERO_GAP_M, gapM);
    const latK = 1 - smoothstep(FULL_LAT_M, ZERO_LAT_M, latM);
    const strength = longK * latK * speedK;
    if (strength > best) {
      best = strength;
      o.gapM = gapM;
      o.lateralM = latM;
    }
  }
  o.strength = clamp(best, 0, 1);
  if (o.strength <= 0) { o.gapM = Infinity; o.lateralM = Infinity; }
  return o;
}
