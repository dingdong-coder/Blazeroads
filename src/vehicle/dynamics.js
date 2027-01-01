// Blazeroads — vehicle dynamics (PURE: no three.js, no DOM).
//
// Per-wheel model: four independently loaded/spinning wheels (two on the
// bike) driven through a common chassis. Each wheel has its vertical load
// (static + longitudinal/lateral transfer + suspension ground input), a
// slip angle (with tyre relaxation lag) and a slip ratio from its own
// angular velocity. Longitudinal and lateral Pacejka forces are combined
// through a friction ellipse per wheel, then summed into body forces and
// yaw moment. Engine/gearbox torque, service brakes (with optional ABS),
// traction control and the handbrake act as torques on each wheel.
//
// Conventions (frozen): forward(x,z) = (-sinθ, -cosθ), right(x,z) =
// (cosθ, -sinθ). state.speed = u (forward m/s), state.latSpeed = v
// (rightward m/s), state.yawRate = r (+ = turning right, so θ -= r·dt).
// Wheel order is FL, FR, RL, RR (bike: front, rear); "left" is -right.
//
// References (values, not code): Pacejka, "Tire and Vehicle Dynamics";
// Milliken & Milliken for load transfer and Ackermann geometry.

export const TOP_SPEED = 52;      // m/s — reference cruise speed (camera/audio scaling)
export const BOOST_SPEED = 68;    // m/s — reference boost speed
export const REVERSE_SPEED = 9;   // m/s
export const WHEELBASE = 2.7;     // m (coupe nominal; per-vehicle specs below are authoritative)

const MAX_DT = 0.05;
const SUBSTEP = 1 / 240; // tyre/wheel stiffness needs ~240 Hz at full rate
const G = 9.81;
const RHO = 1.225;

// Driving tuning (menu-facing). Defaults reproduce the stock feel; the
// settings UI writes these keys and dynamics clamps them defensively.
export const DEFAULT_TUNING = {
  steerSensitivity: 1, steerSpeed: 1, steerRate: 1, steerDeadzone: 0, steerCurve: 1,
  throttleCurve: 1, brakeSensitivity: 1, boostStrength: 1, enginePower: 1,
  gripFront: 1, gripRear: 1, brakeForce: 1, brakeBiasShift: 0, handbrakeStrength: 1,
  dragFactor: 1, downforceFactor: 1, rollResistance: 1, shiftSpeed: 1,
  absEnabled: true, tcEnabled: true,
};
const TUNE_RANGES = {
  steerSensitivity: [0.4, 1.8], steerSpeed: [0.4, 1.6], steerRate: [0.4, 2], steerDeadzone: [0, 0.3],
  steerCurve: [0.5, 2], throttleCurve: [0.5, 2], brakeSensitivity: [0.4, 1.8], boostStrength: [0.4, 1.8],
  enginePower: [0.4, 1.7], gripFront: [0.6, 1.4], gripRear: [0.6, 1.4], brakeForce: [0.4, 1.7],
  brakeBiasShift: [-0.25, 0.25], handbrakeStrength: [0.3, 2.2], dragFactor: [0.4, 1.8],
  downforceFactor: [0, 2], rollResistance: [0, 2.5], shiftSpeed: [0.5, 1.8],
};
function normalizeTuning(t) {
  const out = { ...DEFAULT_TUNING };
  if (t && typeof t === 'object') {
    for (const k of Object.keys(TUNE_RANGES)) {
      const v = Number(t[k]);
      if (Number.isFinite(v)) out[k] = clamp(v, TUNE_RANGES[k][0], TUNE_RANGES[k][1]);
    }
    if (t.absEnabled !== undefined) out.absEnabled = !!t.absEnabled;
    if (t.tcEnabled !== undefined) out.tcEnabled = !!t.tcEnabled;
  }
  return out;
}
function shapedInput(input, tune) {
  let steer = clamp(input?.steer ?? 0, -1, 1);
  const dz = tune.steerDeadzone;
  if (Math.abs(steer) <= dz) steer = 0;
  else steer = Math.sign(steer) * ((Math.abs(steer) - dz) / Math.max(1e-6, 1 - dz));
  steer = Math.sign(steer) * Math.pow(Math.abs(steer), tune.steerCurve) * tune.steerSensitivity;
  return {
    throttle: Math.pow(clamp(input?.throttle ?? 0, 0, 1), tune.throttleCurve),
    brake: clamp((input?.brake ?? 0) * tune.brakeSensitivity, 0, 1),
    steer: clamp(steer, -1, 1),
    boost: !!input?.boost,
    handbrake: !!input?.handbrake,
    // Manual gearbox request (manualGearbox.js), passed through untouched.
    gearMode: input?.gearMode === 'manual' ? 'manual' : 'auto',
    requestedGear: input?.requestedGear,
  };
}

// Per-vehicle physical specs. gears[] includes final-drive (engine:wheel).
// trackF/trackR: wheel tracks (m). springF/springR: corner stiffness (N/m).
export const VEHICLE_SPECS = {
  coupe: { // ~458-class mid-engine sports car: 1450 kg, 570 hp
    mass: 1450, wheelbase: 2.66, cgToFront: 1.58, cgHeight: 0.47,
    trackF: 1.66, trackR: 1.62, wheelInertia: 1.15, springF: 32000, springR: 26000, tyreRelax: 0.28,
    wheelRadius: 0.335, mu: 1.05, dragCdA: 0.72, downforceClA: 0.5, crr: 0.011,
    brakeForce: 17500, brakeBiasF: 0.62, limiter: 99,
    idleRpm: 1000, redline: 9000, shiftUp: 8400, shiftDown: 4500, shiftTime: 0.16,
    gears: [13.5, 9.8, 7.4, 5.7, 4.5, 3.55], reverseRatio: 11.0,
    torqueCurve: [[1000, 320], [2500, 410], [4000, 460], [5500, 510], [6500, 540], [7500, 535], [8500, 500], [9000, 430]],
  },
  bike: { // ~1000cc superbike + rider: 215 kg, ~200 hp
    mass: 215, wheelbase: 1.42, cgToFront: 0.66, cgHeight: 0.58, singleTrack: true,
    trackF: 0, trackR: 0, wheelInertia: 0.45, springF: 18000, springR: 20000, tyreRelax: 0.22,
    wheelRadius: 0.30, mu: 0.98, dragCdA: 0.45, downforceClA: 0.08, crr: 0.012,
    brakeForce: 5200, brakeBiasF: 0.68, limiter: 99,
    idleRpm: 1400, redline: 14500, shiftUp: 13800, shiftDown: 7000, shiftTime: 0.12,
    gears: [14.0, 10.5, 8.0, 6.2, 5.0, 4.2], reverseRatio: 9.0,
    torqueCurve: [[1500, 55], [4000, 85], [7000, 112], [9500, 124], [11500, 120], [13000, 105], [14200, 80]],
  },
  coach: { // diesel tour coach: 12.8 t, ~1250 Nm, speed-limited
    mass: 12800, wheelbase: 5.9, cgToFront: 3.7, cgHeight: 1.15,
    trackF: 2.05, trackR: 1.95, wheelInertia: 9, springF: 140000, springR: 180000, tyreRelax: 0.35,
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

// Wheel layout per spec: a = forward offset from CG, y = rightward offset.
const layoutCache = new WeakMap();
function layoutFor(spec) {
  let lay = layoutCache.get(spec);
  if (lay) return lay;
  const aF = spec.cgToFront, aR = -(spec.wheelbase - spec.cgToFront);
  lay = spec.singleTrack
    ? [{ name: 'F', a: aF, y: 0, front: true }, { name: 'R', a: aR, y: 0, front: false }]
    : [
        { name: 'FL', a: aF, y: -spec.trackF / 2, front: true },
        { name: 'FR', a: aF, y: spec.trackF / 2, front: true },
        { name: 'RL', a: aR, y: -spec.trackR / 2, front: false },
        { name: 'RR', a: aR, y: spec.trackR / 2, front: false },
      ];
  layoutCache.set(spec, lay);
  return lay;
}
export function wheelLayout(vehicleName = 'coupe') {
  const spec = VEHICLE_SPECS[vehicleName] || VEHICLE_SPECS.coupe;
  return layoutFor(spec).map((w) => ({ ...w }));
}

// Ackermann front angles: inner wheel steers more. delta > 0 = right turn,
// so the right wheel (FR) is the inner wheel.
function ackermann(delta, spec) {
  if (spec.singleTrack || !spec.trackF || Math.abs(delta) < 1e-4) return { L: delta, R: delta };
  const L = spec.wheelbase, track = spec.trackF;
  const R = L / Math.tan(Math.abs(delta));
  const inner = Math.atan2(L, Math.max(0.3, R - track / 2));
  const outer = Math.atan2(L, R + track / 2);
  const s = Math.sign(delta);
  return delta > 0 ? { L: s * outer, R: s * inner } : { L: s * inner, R: s * outer };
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

// Pacejka magic formula (lat): force opposing slip α. D = peak (μ·Fz).
export function pacejkaLat(alpha, fz, mu) {
  const B = 6.5, C = 1.28, E = 0.65;
  const D = mu * Math.max(fz, 0);
  const Bs = B * alpha;
  return D * Math.sin(C * Math.atan(Bs - E * (Bs - Math.atan(Bs))));
}
// Pacejka magic formula (long): force along slip ratio κ (wheel faster
// than the road patch ⇒ positive/driving force).
export function pacejkaLong(kappa, fz, mu) {
  const B = 7.0, C = 1.3, E = 0.2;
  const D = mu * Math.max(fz, 0);
  const Bs = B * kappa;
  return D * Math.sin(C * Math.atan(Bs - E * (Bs - Math.atan(Bs))));
}
function pacejkaLongSlope(kappa, fz, mu) { // dFx/dκ, analytic approx (E-term dropped)
  const B = 7.0, C = 1.3;
  const D = mu * Math.max(fz, 0);
  const Bs = B * kappa;
  return (B * C * D) / (1 + Bs * Bs);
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

function makeWheel(desc, omega) {
  return {
    name: desc.name, a: desc.a, y: desc.y, front: desc.front,
    omega, steer: 0, alpha: 0, slipRatio: 0, loadN: 0, compression: 0,
    forceX: 0, forceY: 0, driveTorque: 0, brakeTorque: 0,
  };
}
function ensureWheels(state, spec) {
  const layout = layoutFor(spec);
  const old = Array.isArray(state.wheels) ? state.wheels : [];
  const byName = new Map(old.map((w) => [w.name, w]));
  const omega0 = (state.speed || 0) / spec.wheelRadius;
  state.wheels = layout.map((desc) => {
    const prev = byName.get(desc.name);
    return prev && Number.isFinite(prev.omega) ? prev : makeWheel(desc, omega0);
  });
  // Refresh geometry fields in case the spec changed under this state.
  state.wheels.forEach((w, i) => { w.a = layout[i].a; w.y = layout[i].y; w.front = layout[i].front; });
  return state.wheels;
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
    wheels: null,
    _axFilt: 0, _ayFilt: 0,
  };
  Object.assign(state, overrides);
  if (overrides.vx !== undefined || overrides.vz !== undefined) decompose(state);
  else if (overrides.speed !== undefined || overrides.latSpeed !== undefined) compose(state);
  state.prevSpeed = state.speed;
  if (state.rpm === undefined) state.rpm = 1000;
  if (state.gear === undefined) state.gear = 1;
  if (state.shiftTimer === undefined) state.shiftTimer = 0;
  ensureWheels(state, VEHICLE_SPECS[overrides.vehicle] || VEHICLE_SPECS.coupe);
  return state;
}

export function speedKmh(state) { return state.speed * 3.6; }

function stepOnce(state, input, h, surface, spec, tune) {
  const { throttle, brake, steer: steerIn, boost, handbrake } = input;
  const gripMu = clamp(surface?.grip ?? 1, 0, 1.6);
  const dragSurf = clamp(surface?.drag ?? 0, 0, 1);
  const slope = surface?.slope ?? 0;
  const offroad = !!surface?.offroad;
  const drivetrain = surface?.drivetrain ?? 'awd';
  const wheels = ensureWheels(state, spec);
  const wheelGround = Array.isArray(surface?.wheelGround) ? surface.wheelGround : null;

  const m = spec.mass, L = spec.wheelbase;
  const a = spec.cgToFront, b = L - a;
  const Iz = m * a * b; // radius-of-gyration approx
  const Rw = spec.wheelRadius;
  const muBase = spec.mu * gripMu * (offroad ? 0.85 : 1);
  const u = state.speed, v = state.latSpeed, r = state.yawRate;

  // ---- steering (centre angle δ, + = right; speed-sensitive lock) ----
  const steerMul = surface?.steerMul ?? 1;
  const speedT = Math.pow(clamp(Math.abs(u) / TOP_SPEED, 0, 1), 1 / tune.steerSpeed);
  const maxSteer = (0.52 + (0.11 - 0.52) * speedT) * steerMul;
  let dSteer = (steerIn * maxSteer - state.steer) * (1 - Math.exp(-7 * tune.steerRate * h));
  const steerRateMax = 3.2 * tune.steerRate;
  dSteer = clamp(dSteer, -steerRateMax * h, steerRateMax * h);
  state.steer += dSteer;
  const delta = state.steer;
  const ack = ackermann(delta, spec);

  // ---- gearbox / engine (total contact force demanded, as before) ----
  const wheelRpm = (u / (2 * Math.PI * Rw)) * 60;
  if (state.gear === undefined) state.gear = 1;
  if (state.shiftTimer === undefined) state.shiftTimer = 0;
  if (brake > 0.05 && throttle < 0.05 && u < 0.8 && u > -REVERSE_SPEED) state.gear = -1;
  if (state.gear < 0 && throttle > 0.05) state.gear = 1;
  const ratio = state.gear < 0 ? spec.reverseRatio : spec.gears[state.gear - 1];
  let rpmLocked = Math.abs(wheelRpm) * ratio;
  const upRpm = spec.shiftUp * (boost ? 1.06 : 1);
  if (state.shiftTimer > 0) state.shiftTimer -= h;
  else if (state.gear > 0) {
    // Manual gearbox (manualGearbox.js): the driver-requested gear is
    // held as-is — no automatic up/down shifts based on rpm — except
    // that a downshift request which would buzz the engine past its
    // redline is refused here too, so the gear in hand stays. The
    // tracker already guards the request; this keeps a raw input
    // (tests, other callers) equally safe.
    const manualGear = input.gearMode === 'manual'
      ? Math.max(1, Math.min(spec.gears.length, Math.floor(Number(input.requestedGear)) || state.gear))
      : 0;
    if (manualGear) {
      if (manualGear !== state.gear) {
        const lockedInTarget = Math.abs(wheelRpm) * spec.gears[manualGear - 1];
        if (manualGear < state.gear && lockedInTarget > spec.redline * 0.97) {
          // denied: hold the current gear
        } else {
          state.gear = manualGear;
          state.shiftTimer = spec.shiftTime / tune.shiftSpeed;
        }
      }
    } else if (rpmLocked > upRpm && state.gear < spec.gears.length && throttle > 0.05) {
      state.gear++; state.shiftTimer = spec.shiftTime / tune.shiftSpeed;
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
    if (boost && state.gear > 0) tq *= 1 + 0.12 * tune.boostStrength;
    const engDragTq = drivePedal < 0.05 && !clutchSlip ? 18 + rpm * 0.008 : 0;
    const clutchEng = state.gear > 0 ? clamp(Math.abs(u) / 1.2, 0.15, 1) : 1;
    engineForce = ((tq * drivePedal - engDragTq) * ratioNow * 0.92 * clutchEng) / Rw;
    if (state.gear < 0) engineForce = -engineForce;
    if (state.gear < 0 && u < -REVERSE_SPEED + 0.5) engineForce = Math.max(engineForce, 0);
  } else if (drivePedal < 0.05 && !clutchSlip && state.gear > 0 && Math.abs(u) > 0.2) {
    const engDragTq = 18 + rpm * 0.008;
    engineForce = (-engDragTq * ratioNow * 0.92) / Rw;
  }
  engineForce *= (surface?.engineMul ?? 1) * tune.enginePower;
  if (u > spec.limiter) engineForce = Math.min(engineForce, 0);

  // ---- per-wheel vertical loads ----
  const gradeSin = slope / Math.sqrt(1 + slope * slope);
  const loadCos = 1 / Math.sqrt(1 + slope * slope);
  const aeroDown = 0.5 * RHO * spec.downforceClA * tune.downforceFactor * u * u;
  const staticF = (m * G * b) / L, staticR = (m * G * a) / L;
  const tLong = clamp((m * (state._axFilt || 0) * spec.cgHeight) / L, -0.45 * Math.min(staticF, staticR), 0.45 * Math.min(staticF, staticR));
  const trackAvg = Math.max(0.4, ((spec.trackF || 0) + (spec.trackR || 0)) / 2 || 1.6);
  const rollStiffF = (spec.springF || 30000) * (spec.trackF || 0) ** 2;
  const rollStiffR = (spec.springR || 30000) * (spec.trackR || 0) ** 2;
  const latFrontShare = (rollStiffF + rollStiffR) > 0 ? rollStiffF / (rollStiffF + rollStiffR) : 0.5;
  const tLat = spec.singleTrack ? 0 : (m * (state._ayFilt || 0) * spec.cgHeight) / trackAvg;
  const axleF = (staticF - tLong + aeroDown * 0.42) * loadCos;
  const axleR = (staticR + tLong + aeroDown * 0.58) * loadCos;
  // Lateral transfer moves load to the outside (left when ay > 0 / turning right).
  const latF = tLat * latFrontShare, latR = tLat * (1 - latFrontShare);

  const driveSplitF = spec.singleTrack ? 0 : drivetrain === 'fwd' ? 1 : drivetrain === 'rwd' ? 0 : 0.4;
  const braking = state.gear > 0 ? brake : 0;
  const biasF = clamp(spec.brakeBiasF + tune.brakeBiasShift, 0.15, 0.85);
  const totalBrakeForce = braking * spec.brakeForce * tune.brakeForce;
  const driveTorqueTotal = engineForce * Rw;

  let FxTot = 0, FyTot = 0, yawMoment = 0;
  for (let i = 0; i < wheels.length; i++) {
    const w = wheels[i];
    const isFront = w.front;
    const dh = wheelGround && Number.isFinite(wheelGround[i]) ? wheelGround[i] : 0;
    w.compression = dh;
    let fz;
    if (spec.singleTrack) {
      fz = (isFront ? axleF : axleR) + (isFront ? spec.springF : spec.springR) * dh;
    } else {
      const axle = isFront ? axleF : axleR;
      const lat = isFront ? latF : latR;
      const leftSide = w.y < 0;
      fz = axle / 2 + (leftSide ? lat : -lat) + (isFront ? spec.springF : spec.springR) * dh;
    }
    fz = Math.max(0, fz);
    w.loadN = fz;
    const staticWheel = Math.max(1, (isFront ? staticF : staticR) / (spec.singleTrack ? 1 : 2));
    const muAxle = muBase * (isFront ? tune.gripFront : tune.gripRear);
    const muW = muAxle * (1 - 0.10 * clamp(fz / staticWheel - 1, -0.3, 0.6));

    // Wheel-frame ground velocity and slip states.
    const uw = u - r * w.y;
    const vw = v + r * w.a;
    w.steer = isFront ? (spec.singleTrack ? delta : (w.y < 0 ? ack.L : ack.R)) : 0;
    const ueff = Math.sign(uw || u || 1) * Math.max(Math.abs(uw), 1.2);
    const alphaTarget = Math.atan(vw / ueff) - w.steer;
    const relaxK = 1 - Math.exp(-(Math.abs(uw) / Math.max(0.05, spec.tyreRelax)) * h);
    w.alpha += (alphaTarget - w.alpha) * relaxK;

    const omegaRw = w.omega * Rw;
    const den = Math.max(Math.abs(uw), Math.abs(omegaRw), 0.8);
    const kappa = clamp((omegaRw - uw) / den, -1, 1);
    w.slipRatio = kappa;

    // Tyre forces with combined-slip ellipse.
    let fx = pacejkaLong(kappa, fz, muW);
    let fy = -pacejkaLat(w.alpha, fz, muW);
    if (handbrake && !isFront) fy *= clamp(1 - 0.75 * tune.handbrakeStrength, 0.05, 1);
    const cap = Math.max(muW * fz, 1);
    const util = Math.hypot(fx / cap, fy / cap);
    let ellipseScale = 1;
    if (util > 1) { ellipseScale = 1 / util; fx *= ellipseScale; fy *= ellipseScale; }

    // Drive torque share (open-diff: equal split within the driven axle).
    const axleDrive = isFront ? driveSplitF : 1 - driveSplitF;
    const wheelsOnAxle = spec.singleTrack ? 1 : 2;
    let driveTq = driveTorqueTotal * axleDrive / wheelsOnAxle;
    if (tune.tcEnabled && driveTq > 0 && kappa > 0.22) {
      driveTq *= clamp(1 - (kappa - 0.22) * 3.5, 0.08, 1);
    }
    w.driveTorque = driveTq;

    // Brake torque share, modulated by ABS when the wheel is locking.
    const brakeShare = isFront ? biasF : 1 - biasF;
    let brakeTq = 0;
    if (totalBrakeForce > 0) {
      let bf = totalBrakeForce * brakeShare / wheelsOnAxle;
      if (tune.absEnabled && kappa < -0.18) bf *= clamp(1 - (-kappa - 0.18) * 4, 0.12, 1);
      brakeTq = -Math.sign(w.omega || uw || 1) * bf * Rw;
    }
    if (handbrake && !isFront) {
      brakeTq += -Math.sign(w.omega || uw || 1) * muW * fz * Rw * 1.6 * tune.handbrakeStrength;
    }
    w.brakeTorque = brakeTq;

    // Semi-implicit wheel angular integration (stable vs tyre stiffness):
    // solve ω' = ω + h/I·(T − Fx(ω')·Rw) with Fx linearised about ω.
    const Tin = driveTq + brakeTq;
    const I = spec.wheelInertia;
    if (fz > 1) {
      const slopeK = pacejkaLongSlope(kappa, fz, muW) * ellipseScale;
      const sOmega = slopeK * Rw / den; // dFx/dω
      const denom = 1 + (h * Rw * sOmega) / I;
      let omegaNew = (w.omega + (h / I) * (Tin - fx * Rw + sOmega * Rw * w.omega)) / denom;
      w.omega = clamp(omegaNew, -300, 300);
    } else {
      w.omega = clamp(w.omega + (h / I) * Tin, -300, 300);
    }
    if (handbrake && !isFront) w.omega *= Math.exp(-10 * tune.handbrakeStrength * h);

    w.forceX = fx; w.forceY = fy;
    const cosD = Math.cos(w.steer), sinD = Math.sin(w.steer);
        const fxBody = fx * cosD - fy * sinD;
    const fyBody = fx * sinD + fy * cosD;
    FxTot += fxBody; FyTot += fyBody;
    yawMoment += w.a * fyBody - w.y * fxBody;
  }

  // ---- external forces ----
  // surface.crosswind (m/s² lateral accel, + = toward the car's right —
  // windGust.js) is a real side force: it feeds FyTot so the tyres must
  // scrub slip angle to hold the lane, plus a small yaw from the centre
  // of pressure sitting ahead of the CG.
  const crosswind = clamp(surface?.crosswind ?? 0, -3, 3);
  if (crosswind !== 0) {
    FyTot += m * crosswind;
    yawMoment += m * crosswind * L * 0.05;
  }
  // surface.draft (0..1, slipstream behind traffic — drafting.js) sheds
  // up to 48% of aerodynamic drag; rolling resistance is unaffected.
  const draft = clamp(surface?.draft ?? 0, 0, 1);
  const aeroDrag = -0.5 * RHO * spec.dragCdA * tune.dragFactor * (1 - 0.48 * draft) * u * Math.abs(u);
  const crr = (spec.crr + dragSurf * 0.06 + (offroad ? 0.035 : 0)) * tune.rollResistance;
  const rollRes = -crr * m * G * Math.sign(u) * loadCos;
  const gradeForce = -m * G * gradeSin;
  FxTot += aeroDrag + rollRes + gradeForce;

  const ax = FxTot / m;
  const ay = FyTot / m;
  // Filtered accelerations feed next substep's load transfer (no feedback spikes).
  const filtK = 1 - Math.exp(-10 * h);
  state._axFilt = (state._axFilt || 0) + (ax - (state._axFilt || 0)) * filtK;
  state._ayFilt = (state._ayFilt || 0) + (ay - (state._ayFilt || 0)) * filtK;

  const wBlend = smoothstep(0.6, 2.2, Math.abs(u)); // tyre → kinematic blend at crawl speeds
  const rKin = (u / L) * Math.tan(delta);
  const vDot = wBlend * (ay - u * r) + (1 - wBlend) * (-v * 5);
  const rDot = wBlend * (yawMoment / Iz) + (1 - wBlend) * ((rKin - r) * 10);

  state.speed += (ax + v * r) * h;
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
  ensureWheels(state, spec);
  const tune = normalizeTuning(surface?.tuning);
  const shaped = shapedInput(input, tune);
  const startSpeed = state.speed;
  const startLat = state.latSpeed;
  const n = clamp(Math.ceil(dt / SUBSTEP), 1, 16);
  const h = dt / n;
  for (let i = 0; i < n; i++) stepOnce(state, shaped, h, surface, spec, tune);

  compose(state);
  state.x += state.vx * dt;
  state.z += state.vz * dt;
  const avgOmega = state.wheels.reduce((s, w) => s + w.omega, 0) / Math.max(1, state.wheels.length);
  state.wheelSpin += avgOmega * dt;
  const visK = 1 - Math.exp(-8 * dt);
  state.throttleVis += (shaped.throttle - state.throttleVis) * visK;
  state.brakeVis += (shaped.brake - state.brakeVis) * visK;
  state.accelLong = (state.speed - startSpeed) / dt;
  state.latAccel = (state.latSpeed - startLat) / dt + state.speed * state.yawRate;
  state.prevSpeed = state.speed;
  return state;
}
