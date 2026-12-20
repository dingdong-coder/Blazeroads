// Blazeroads — upcoming-bend speed advisory (PURE: no three.js, no DOM).
//
// Autodrive brakes for corners on its own, but a driver in manual (or with
// only cruise holding the speed) gets no warning that the next bend wants
// braking until the wheel is already dragging them wide — at night, in
// murk, or on a fast road that is a genuinely nasty surprise. Now the road
// ahead is scanned at the car's current pace: the tightest bend inside the
// braking horizon yields a recommended cornering speed (from a comfortable
// lateral acceleration, scaled by the grip actually available — a wet or
// snowy road recommends slower — and by the vehicle), and when the car is
// travelling faster than that speed the HUD names the bend, its direction
// and the speed to aim for, escalating from "bend ahead" to "sharp bend"
// once comfortable braking must start now. On a straight, below the
// recommended pace, crawling, or off the road itself, it stays silent.
//
//   computeCurveAdvisory({ s, speedMps, road, grip?, vehicle?, onRoad? }) →
//     null | { side, direction, curv, bendS, distanceM, recommendedMps,
//              overspeedMps, brakingM, horizonM, level }
//     road is a road object (sampleAt(s) → { curv, slope? }) or a bare
//     sampleAt function; side 1 bends right, -1 bends left (contracts:
//     curvature κ > 0 turns right). level is 'advisory' while there is
//     still comfortable braking room and 'brake' once there is not.

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function finiteOr(v, fallback) { return Number.isFinite(v) ? v : fallback; }

export const CURVE_ADVISORY = {
  latAccelMps2: 2.15,      // comfortable lateral acceleration at grip 1
  minSpeedMps: 8,          // below ~29 km/h every bend is comfortably slow
  scanStepM: 10,           // matches the road sample step
  minOverspeedMps: 1.5,    // ignore recommended-speed noise under this
  overspeedRatio: 0.08,    // …and under 8% of the recommended speed
  comfortDecelMps2: 2.2,   // gentle braking assumed for the urgency call
  horizonMinM: 90,
  horizonMaxM: 280,
};

// A tall coach is asked to corner more gently than a coupe; a bike, which
// leans, is trusted a little further.
const VEHICLE_LAT_SCALE = { coupe: 1, bike: 1.1, coach: 0.85 };

export function computeCurveAdvisory(input = {}) {
  if (!input || typeof input !== 'object') return null;
  if (input.onRoad === false) return null; // off-road, the bend is not the problem

  const s = finiteOr(input.s, NaN);
  const speed = Math.abs(finiteOr(input.speedMps, NaN));
  if (!Number.isFinite(s) || !Number.isFinite(speed)) return null;
  if (speed < CURVE_ADVISORY.minSpeedMps) return null;

  const sampleAt = typeof input.road === 'function'
    ? input.road
    : (input.road && typeof input.road.sampleAt === 'function' ? (v) => input.road.sampleAt(v) : null);
  if (!sampleAt) return null;

  const grip = clamp(finiteOr(input.grip, 1), 0.35, 1.4);
  const vehicleScale = VEHICLE_LAT_SCALE[input.vehicle] ?? 1;
  // Lateral grip limits scale the recommendation, but only partly: the
  // advisory stays a comfort target, not the tyre's snapping point.
  const latAccel = CURVE_ADVISORY.latAccelMps2
    * clamp(grip, 0.5, 1.25) * vehicleScale;

  const horizonM = clamp(
    50 + speed * 4.5,
    CURVE_ADVISORY.horizonMinM,
    CURVE_ADVISORY.horizonMaxM,
  );

  // The tightest bend inside the horizon sets the recommended speed.
  let worst = null;
  for (let ahead = 0; ahead <= horizonM; ahead += CURVE_ADVISORY.scanStepM) {
    let smp;
    try { smp = sampleAt(s + ahead); } catch { return null; }
    if (!smp || !Number.isFinite(smp.curv)) continue;
    const k = Math.abs(smp.curv);
    if (k < 1e-5) continue;
    const recommendedMps = Math.sqrt(latAccel / k);
    if (!worst || recommendedMps < worst.recommendedMps) {
      worst = {
        curv: smp.curv,
        bendS: s + ahead,
        distanceM: ahead,
        recommendedMps,
        slope: finiteOr(smp.slope, 0),
      };
    }
  }
  if (!worst) return null;

  const overspeedMps = speed - worst.recommendedMps;
  const needed = Math.max(
    CURVE_ADVISORY.minOverspeedMps,
    CURVE_ADVISORY.overspeedRatio * worst.recommendedMps,
  );
  if (overspeedMps < needed) return null; // at or under the bend's pace: silent

  // Comfortable braking distance to reach the recommended speed. A downhill
  // bend lengthens it (gravity fights the brakes), an uphill one shortens it.
  const decel = clamp(
    CURVE_ADVISORY.comfortDecelMps2 + worst.slope * 9.81,
    0.8,
    4,
  );
  const brakingM = (speed * speed - worst.recommendedMps * worst.recommendedMps) / (2 * decel);
  const level = worst.distanceM <= brakingM * 1.05 ? 'brake' : 'advisory';

  return {
    side: worst.curv > 0 ? 1 : -1,
    direction: worst.curv > 0 ? 'right' : 'left',
    curv: worst.curv,
    bendS: worst.bendS,
    distanceM: worst.distanceM,
    recommendedMps: worst.recommendedMps,
    overspeedMps,
    brakingM,
    horizonM,
    level,
  };
}
