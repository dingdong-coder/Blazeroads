// Blazeroads — vehicle dynamics (PURE: no three.js, no DOM).
//
// A single-track (bicycle) model with Pacejka magic-formula tyres,
// combined-slip traction ellipse, longitudinal load transfer, aero drag,
// rolling resistance, and a geared powertrain: engine torque curve →
// gearbox (ratios, auto shift with torque cut) → wheel torque → tyre force.
//
// Conventions (frozen): forward(x,z) = (-sinθ, -cosθ), right(x,z) =
// (cosθ, -sinθ). state.speed = u (forward m/s), state.latSpeed = v
// (rightward m/s), state.yawRate = r (+ = turning right, so θ -= r·dt).
// Lateral tyre force is rightward-positive: Fy = -Pacejka(α) with
// αf = atan((v + a·r)/u) - δ, αr = atan((v - b·r)/u).
//
// References (values, not code): Pacejka, "Tire and Vehicle Dynamics"
// (magic formula, road-tyre coefficients); standard bicycle-model texts
// (Milliken & Milliken) for the equations of motion and load transfer.

export const TOP_SPEED = 52;      // m/s — reference cruise speed (camera/audio scaling)
export const BOOST_SPEED = 68;    // m/s — reference boost speed
export const REVERSE_SPEED = 9;   // m/s
export const WHEELBASE = 2.7;     // m (coupe nominal; per-vehicle specs below are authoritative)

const MAX_DT = 0.05;
const G = 9.81;
const RHO = 1.225;

// Per-vehicle physical specs. gears[] includes final-drive (engine:wheel).
export const VEHICLE_SPECS = {
  coupe: { // ~458-class mid-engine sports car: 1450 kg, 570 hp
    mass: 1450, wheelbase: 2.66, cgToFront: 1.58, cgHeight: 0.47,
    wheelRadius: 0.335, mu: 1.05, dragCdA: 0.72, downforceClA: 0.5, crr: 0.011,
    brakeForce: 17500, brakeBiasF: 0.62, limiter: 99,
    idleRpm: 1000, redline: 9000, shiftUp: 8400, shiftDown: 4500, shiftTime: 0.16,
    gears: [13.5, 9.8, 7.4, 5.7, 4.5, 3.55], reverseRatio: 11.0,
    torqueCurve: [[1000, 320], [2500, 410], [4000, 460], [5500, 510], [6500, 540], [7500, 535], [8500, 500], [9000, 430]],
  },
  bike: { // ~1000cc superbike + rider: 215 kg, ~200 hp
    mass: 215, wheelbase: 1.42, cgToFront: 0.66, cgHeight: 0.58,
    wheelRadius: 0.30, mu: 0.98, dragCdA: 0.45, downforceClA: 0.08, crr: 0.012,
    brakeForce: 5200, brakeBiasF: 0.68, limiter: 99,
    idleRpm: 1400, redline: 14500, shiftUp: 13800, shiftDown: 7000, shiftTime: 0.12,
    gears: [14.0, 10.5, 8.0, 6.2, 5.0, 4.2], reverseRatio: 9.0,
    torqueCurve: [[1500, 55], [4000, 85], [7000, 112], [9500, 124], [11500, 120], [13000, 105], [14200, 80]],
  },
  coach: { // diesel tour coach: 12.8 t, ~1250 Nm, speed-limited
    mass: 12800, wheelbase: 5.9, cgToFront: 3.7, cgHeight: 1.15,
    wheelRadius: 0.48, mu: 0.92, dragCdA: 4.6, downforceClA: 0, crr: 0.008,
    brakeForce: 115000, brakeBiasF: 0.45, limiter: 33,
    idleRpm: 650, redline: 2400, shiftUp: 2200, shiftDown: 1100, shiftTime: 0.35,
    gears: [16.0, 9.5, 6.3, 4.4, 3.2, 2.5], reverseRatio: 13.0,
    torqueCurve: [[600, 900], [1000, 1250], [1400, 1280], [1800, 1150], [2100, 950], [2400, 700]],
  },
};

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function decompose(state) {
  const s = Math.sin(state.heading);
  const c = Math.cos(state.heading);
  state.speed = state.vx * -s + state.vz * -c;
  state.latSpeed = state.vx * c + state.vz * -s;
}
function compose(state) {
  const s = Math.sin(state.heading);
  const c = Math.cos(state.heading);
  state.vx = state.speed * -s + state.latSpeed * c;
  state.vz = state.speed * -c + state.latSpeed * -s;
}

// Pacejka magic formula (lat): force opposing slip α.
// D = peak (μ·Fz), B stiffness, C shape, E curvature.
export function pacejkaLat(alpha, fz, mu) {
  const B = 6.5, C = 1.28, E = 0.65;
  const D = mu * Math.max(fz, 0);
  const Bs = B * alpha;
  return D * Math.sin(C * Math.atan(Bs - E * (Bs - Math.atan(Bs))));
}

function torqueAt(spec, rpm) {
  const pts = spec.torqueCurve;
  if (rpm <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (rpm <= pts[i][0]) {
      const [r0, t0] = pts[i - 1], [r1, t1] = pts[i];
      return lerp(t0, t1, (rpm - r0) / (r1 - r0));
    }
  }
  return pts[pts.length - 1][1];
}

export function createVehicleState(overrides = {}) {
  const state = {
    x: 0, z: 0, y: 0,
    heading: 0,
    vx: 0, vz: 0,
    speed: 0, latSpeed: 0,
    steer: 0, yawRate: 0,
    wheelSpin: 0,
    throttleVis: 0, brakeVis: 0,
    accelLong: 0, latAccel: 0,
    prevSpeed: 0,
    rpm: 1000, gear: 1, // gear: -1 = reverse, 1..n forward
    shiftTimer: 0,
  };
  Object.assign(state, overrides);
  if (overrides.vx !== undefined || overrides.vz !== undefined) decompose(state);
  else if (overrides.speed !== undefined || overrides.latSpeed !== undefined) compose(state);
  state.prevSpeed = state.speed;
  if (state.rpm === undefined) state.rpm = 1000;
  if (state.gear === undefined) state.gear = 1;
  if (state.shiftTimer === undefined) state.shiftTimer = 0;
  return state;
}

export function speedKmh(state) { return state.speed * 3.6; }

function stepOnce(state, input, h, surface, spec) {
  const throttle = clamp(input?.throttle ?? 0, 0, 1);
  const brake = clamp(input?.brake ?? 0, 0, 1);
  const steerIn = clamp(input?.steer ?? 0, -1, 1);
  const boost = !!input?.boost;
  const handbrake = !!input?.handbrake;
  const gripMu = clamp(surface?.grip ?? 1, 0, 1.6);
  const dragSurf = clamp(surface?.drag ?? 0, 0, 1);
  const slope = surface?.slope ?? 0;
  const offroad = !!surface?.offroad;
  const drivetrain = surface?.drivetrain ?? 'awd';

  const m = spec.mass, L = spec.wheelbase;
  const a = spec.cgToFront, b = L - a;
  const Iz = m * a * b; // radius-of-gyration approx
  const Rw = spec.wheelRadius;
  const muBase = spec.mu * gripMu * (offroad ? 0.85 : 1);

  // ---- steering (wheel angle δ, + = right) ----
  const steerMul = surface?.steerMul ?? 1;
  const maxSteer = (0.52 + (0.11 - 0.52) * clamp(Math.abs(state.speed) / TOP_SPEED, 0, 1)) * steerMul;
  const steerTarget = steerIn * maxSteer;
  let dSteer = (steerTarget - state.steer) * (1 - Math.exp(-7 * h));
  dSteer = clamp(dSteer, -3.2 * h, 3.2 * h);
  state.steer += dSteer;
  const delta = state.steer;

  // ---- loads (static + longitudinal transfer from last step + aero) ----
  const u = state.speed, v = state.latSpeed, r = state.yawRate;
  const gradeSin = slope / Math.sqrt(1 + slope * slope);
  const aeroDown = 0.5 * RHO * spec.downforceClA * u * u;
  const transfer = (m * (state.accelLong || 0) * spec.cgHeight) / L;
  let Fzf = (m * G * b) / L - transfer + aeroDown * 0.42;
  let Fzr = (m * G * a) / L + transfer + aeroDown * 0.58;
  const loadCos = 1 / Math.sqrt(1 + slope * slope);
  Fzf *= loadCos; Fzr *= loadCos;
  // Load-sensitive grip: a planted axle gains capacity sub-linearly.
  const muF = muBase * (1 - 0.10 * clamp(Fzf / Math.max(1, (m * G * b) / L) - 1, -0.3, 0.6));
  const muR = muBase * (1 - 0.10 * clamp(Fzr / Math.max(1, (m * G * a) / L) - 1, -0.3, 0.6));

  // ---- gearbox / engine ----
  const wheelRpm = (u / (2 * Math.PI * Rw)) * 60;
  if (state.gear === undefined) state.gear = 1;
  if (state.shiftTimer === undefined) state.shiftTimer = 0;
  // Reverse engagement: brake pedal at a crawl, no throttle.
  if (brake > 0.05 && throttle < 0.05 && u < 0.8 && u > -REVERSE_SPEED) state.gear = -1;
  if (state.gear < 0 && throttle > 0.05) state.gear = 1;
  const ratio = state.gear < 0 ? spec.reverseRatio : spec.gears[state.gear - 1];
  let rpmLocked = Math.abs(wheelRpm) * ratio;
  const upRpm = spec.shiftUp * (boost ? 1.06 : 1);
  if (state.shiftTimer > 0) state.shiftTimer -= h;
  else if (state.gear > 0) {
    if (rpmLocked > upRpm && state.gear < spec.gears.length && throttle > 0.05) {
      state.gear++; state.shiftTimer = spec.shiftTime;
    } else if (rpmLocked < spec.shiftDown && state.gear > 1 && (throttle > 0.05 || u < -1 || Math.abs(u) > 4)) {
      state.gear--;
    }
  }
  const ratioNow = state.gear < 0 ? spec.reverseRatio : spec.gears[state.gear - 1];
  rpmLocked = Math.abs(wheelRpm) * ratioNow;
  const clutchSlip = state.gear > 0 && rpmLocked < spec.idleRpm + 200;
  const drivePedal = state.gear < 0 ? brake : throttle;
  const rpm = clutchSlip
    ? spec.idleRpm + throttle * 1800 * clamp(1 - Math.abs(u) / 4, 0, 1)
    : Math.max(spec.idleRpm, rpmLocked);
  state.rpm = rpm;
  let engineForce = 0;
  if (state.gear !== 0 && state.shiftTimer <= 0 && drivePedal > 0 && rpm < spec.redline + 400) {
    let tq = torqueAt(spec, Math.min(rpm, spec.redline));
    if (boost && state.gear > 0) tq *= 1.12;
    // Engine braking when locked and off-throttle.
    const engDragTq = drivePedal < 0.05 && !clutchSlip ? 18 + rpm * 0.008 : 0;
    const clutchEng = state.gear > 0 ? clamp(Math.abs(u) / 1.2, 0.15, 1) : 1;
    engineForce = ((tq * drivePedal - engDragTq) * ratioNow * 0.92 * clutchEng) / Rw;
    if (state.gear < 0) engineForce = -engineForce;
    if (state.gear < 0 && u < -REVERSE_SPEED + 0.5) engineForce = Math.max(engineForce, 0);
  } else if (drivePedal < 0.05 && !clutchSlip && state.gear > 0 && Math.abs(u) > 0.2) {
    const engDragTq = 18 + rpm * 0.008;
    engineForce = (-engDragTq * ratioNow * 0.92) / Rw;
  }
  engineForce *= surface?.engineMul ?? 1;
  if (u > spec.limiter) engineForce = Math.min(engineForce, 0);

  // ---- desired longitudinal forces per axle ----
  const driveSplitF = drivetrain === 'fwd' ? 1 : drivetrain === 'rwd' ? 0 : 0.4;
  let FxF = engineForce * driveSplitF;
  let FxR = engineForce * (1 - driveSplitF);
  // Service brakes (not the pedal-as-reverse input).
  const braking = state.gear > 0 ? brake : 0;
  if (braking > 0) {
    const bf = -braking * spec.brakeForce;
    FxF += bf * spec.brakeBiasF;
    FxR += bf * (1 - spec.brakeBiasF);
  }
  if (handbrake) { // rear axle locked
    FxR = -Math.sign(u || 1) * muR * Fzr * 0.9;
  }
  if (state.gear < 0) { FxF = 0; } // reverse drives the axle the engine drives; visual only

  // ---- lateral forces (Pacejka) with combined-slip ellipse ----
  const ueff = Math.sign(u || 1) * Math.max(Math.abs(u), 1.2);
  const alphaF = Math.atan((v + a * r) / ueff) - delta;
  const alphaR = Math.atan((v - b * r) / ueff);
  let FyF = -pacejkaLat(alphaF, Fzf, muF);
  let FyR = -pacejkaLat(alphaR, Fzr, muR);
  if (handbrake) FyR *= 0.3;
  // Friction ellipse per axle: scale (Fx, Fy) onto the ellipse if outside.
  function ellipse(Fx, Fy, Fz, mu) {
    const fxMax = Math.max(mu * Fz, 1), fyMax = Math.max(mu * Fz, 1);
    const rho2 = (Fx / fxMax) ** 2 + (Fy / fyMax) ** 2;
    if (rho2 <= 1) return [Fx, Fy];
    const s = 1 / Math.sqrt(rho2);
    return [Fx * s, Fy * s];
  }
  [FxF, FyF] = ellipse(FxF, FyF, Fzf, muF);
  [FxR, FyR] = ellipse(FxR, FyR, Fzr, muR);

  // ---- external forces ----
  const aeroDrag = -0.5 * RHO * spec.dragCdA * u * Math.abs(u);
  const crr = spec.crr + dragSurf * 0.06 + (offroad ? 0.035 : 0);
  const rollRes = -crr * m * G * Math.sign(u) * loadCos;
  const gradeForce = -m * G * gradeSin;

  // Wheel-frame → body-frame (front axle steered by δ).
  const cosD = Math.cos(delta), sinD = Math.sin(delta);
  const FxBodyF = FxF * cosD - FyF * sinD;
  const FyBodyF = FxF * sinD + FyF * cosD;
  const FxTot = FxBodyF + FxR + aeroDrag + rollRes + gradeForce;
  const FyTot = FyBodyF + FyR;

  const ax = FxTot / m;
  const ay = FyTot / m;
  const w = smoothstep(0.6, 2.2, Math.abs(u)); // tyre → kinematic blend at crawl speeds
  const rKin = (u / L) * Math.tan(delta);
  const vDot = w * (ay - u * r) + (1 - w) * (-v * 5);
  const rDot = w * ((a * FyBodyF - b * FyR) / Iz) + (1 - w) * ((rKin - r) * 10);

  state.speed += (ax + v * r) * h;
  // Rolling resistance / engine braking must not creep through zero.
  if (throttle < 0.05 && brake < 0.05 && state.gear > 0 && Math.abs(state.speed) < 0.1 && Math.abs(ax) < 2) {
    state.speed = 0;
  }
  state.latSpeed += vDot * h;
  state.yawRate = clamp(r + rDot * h, -1.8, 1.8);
  state.heading -= state.yawRate * h;
  state.latAccel = ay;
  state.accelLong = ax;
}

export function stepVehicle(state, input, dt, surface) {
  if (!dt || dt <= 0 || !Number.isFinite(dt)) return state;
  if (dt > MAX_DT) dt = MAX_DT;
  const spec = VEHICLE_SPECS[surface?.vehicle] || VEHICLE_SPECS.coupe;
  const startSpeed = state.speed;
  const startLat = state.latSpeed;
  const n = dt > 1 / 90 ? 2 : 1;
  const h = dt / n;
  for (let i = 0; i < n; i++) stepOnce(state, input, h, surface, spec);

  compose(state);
  state.x += state.vx * dt;
  state.z += state.vz * dt;
  state.wheelSpin += (state.speed * dt) / spec.wheelRadius;
  const visK = 1 - Math.exp(-8 * dt);
  state.throttleVis += ((input?.throttle ?? 0) - state.throttleVis) * visK;
  state.brakeVis += ((input?.brake ?? 0) - state.brakeVis) * visK;
  state.accelLong = (state.speed - startSpeed) / dt;
  state.latAccel = (state.latSpeed - startLat) / dt + state.speed * state.yawRate;
  state.prevSpeed = state.speed;
  return state;
}
