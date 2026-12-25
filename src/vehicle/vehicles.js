// Bike + coach models, same interface as car.js createCar().
// Both face -Z (front at negative z), root group takes position + rotation.y.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function std(color, rough = 0.7, metal = 0.1) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
function rbox(w, h, d, r, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
function makeWheel(radius, width) {
  // Spin group (rotation.x) → tyre/hub baked with axis along X.
  const spin = new THREE.Group();
  const tyreGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tyreGeo.rotateZ(Math.PI / 2);
  const tyre = new THREE.Mesh(tyreGeo, std(0x17181a, 0.95, 0));
  tyre.castShadow = true;
  const hubGeo = new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, width + 0.02, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, std(0x9aa0a6, 0.35, 0.8));
  spin.add(tyre, hub);
  return spin;
}
function addHeadlight(group, x, y, z, intensity = 200) {
  const anchor = new THREE.Object3D();
  anchor.position.set(x, y, z);
  group.add(anchor);
  const spot = new THREE.SpotLight(0xffe6bb, 0, 120, 0.42, 0.55, 1.2);
  spot.position.set(0, 0, 0);
  const target = new THREE.Object3D();
  target.position.set(x * 0.6, -0.4, -34);
  group.add(target);
  spot.target = target;
  anchor.add(spot);
  return { anchor, spot };
}
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

// ---------------------------------------------------------------- motorbike
export function createBike(paintHex = 0x0f766e) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const lean = new THREE.Group(); // roll into corners + pitch
  group.add(lean);
  const paint = new THREE.MeshPhysicalMaterial({
    color: paintHex, metalness: 0.4, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.3,
  });
  const black = std(0x1b1d20, 0.85, 0.05);
  const chrome = std(0xb8bec6, 0.25, 0.9);
  const tyreBlack = std(0x131415, 0.95, 0);

  // Wheels: front in steer group with fork + bars.
  const frontSteer = new THREE.Group();
  frontSteer.position.set(0, 0.3, -0.85);
  const frontWheel = makeWheel(0.3, 0.1);
  frontSteer.add(frontWheel);
  const forkGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.85, 8);
  for (const sx of [-0.09, 0.09]) {
    const fork = new THREE.Mesh(forkGeo, chrome);
    fork.position.set(sx, 0.32, 0.06);
    fork.rotation.x = 0.42;
    fork.castShadow = true;
    frontSteer.add(fork);
  }
  const barGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8);
  barGeo.rotateZ(Math.PI / 2);
  const bars = new THREE.Mesh(barGeo, black);
  bars.position.set(0, 0.68, 0.24);
  bars.castShadow = true;
  frontSteer.add(bars);
  lean.add(frontSteer);

  const rearWheel = makeWheel(0.3, 0.12);
  rearWheel.position.set(0, 0.3, 0.82);
  lean.add(rearWheel);

  // Bodywork.
  const tank = rbox(0.34, 0.3, 0.72, 0.1, paint, 0, 0.66, -0.12);
  tank.rotation.x = 0.12;
  const seat = rbox(0.3, 0.12, 0.62, 0.05, black, 0, 0.68, 0.42);
  const engine = rbox(0.36, 0.34, 0.55, 0.06, std(0x4a4f55, 0.5, 0.7), 0, 0.36, 0.05);
  const exhaustGeo = new THREE.CylinderGeometry(0.045, 0.055, 0.85, 10);
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaust = new THREE.Mesh(exhaustGeo, chrome);
  exhaust.position.set(0.2, 0.3, 0.45);
  exhaust.castShadow = true;
  const tail = rbox(0.26, 0.1, 0.4, 0.04, paint, 0, 0.74, 0.78);
  tail.rotation.x = -0.18;
  const frontFender = box(0.16, 0.05, 0.5, paint, 0, 0.62, -0.85);
  lean.add(tank, seat, engine, exhaust, tail, frontFender);

  // Headlight bucket + tail light.
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cf, emissive: 0xffdf9e, emissiveIntensity: 0.3, roughness: 0.3,
  });
  const bucketGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.14, 14);
  bucketGeo.rotateX(Math.PI / 2);
  const bucket = new THREE.Mesh(bucketGeo, lensMat);
  bucket.position.set(0, 0.82, -0.98);
  bucket.castShadow = true;
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x550000, emissive: 0xff2211, emissiveIntensity: 0.7, roughness: 0.4,
  });
  const tailLight = box(0.16, 0.07, 0.04, tailMat, 0, 0.72, 0.99);
  lean.add(bucket, tailLight);
  const { anchor, spot } = addHeadlight(group, 0, 0.82, -1.0, 160);

  // Rider.
  const rider = new THREE.Group();
  const jacket = std(0xd95f26, 0.8, 0);
  const trousers = std(0x23262b, 0.9, 0);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.42, 4, 10), jacket);
  torso.position.set(0, 1.06, 0.18);
  torso.rotation.x = -0.72;
  torso.castShadow = true;
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.175, 18, 14),
    new THREE.MeshPhysicalMaterial({ color: 0xf2f2f0, roughness: 0.25, clearcoat: 1 }),
  );
  helmet.position.set(0, 1.34, -0.1);
  helmet.castShadow = true;
  const visor = box(0.24, 0.09, 0.06, std(0x10151c, 0.2, 0.4), 0, 1.36, -0.25);
  rider.add(torso, helmet, visor);
  for (const sx of [-1, 1]) {
    const armGeo = new THREE.CylinderGeometry(0.05, 0.045, 0.55, 8);
    const arm = new THREE.Mesh(armGeo, jacket);
    arm.position.set(sx * 0.22, 1.02, -0.28);
    arm.rotation.x = 1.15;
    arm.castShadow = true;
    const thigh = box(0.13, 0.13, 0.45, trousers, sx * 0.2, 0.62, 0.28);
    thigh.rotation.x = 0.5;
    const shin = box(0.11, 0.42, 0.11, trousers, sx * 0.21, 0.36, 0.08);
    shin.rotation.x = -0.25;
    rider.add(arm, thigh, shin);
  }
  lean.add(rider);
  group.traverse((o) => { if (o.isMesh) o.castShadow = o.castShadow ?? true; });

  let leanCur = 0, pitchCur = 0, clock = 0;
  return {
    group,
    headlightAnchors: [anchor],
    setPaint(hex) { paint.color.set(hex); },
    setBrake(on) { tailMat.emissiveIntensity = on ? 3.2 : 0.7; },
    setHeadlights(on, beam) {
      const intensityScale = beam && Number.isFinite(beam.intensityScale) ? beam.intensityScale : 1;
      const distanceScale = beam && Number.isFinite(beam.distanceScale) ? beam.distanceScale : 1;
      const angleScale = beam && Number.isFinite(beam.angleScale) ? beam.angleScale : 1;
      spot.intensity = on ? 160 * intensityScale : 0;
      spot.distance = 120 * distanceScale;
      spot.angle = 0.42 * angleScale;
      lensMat.emissiveIntensity = on ? (intensityScale >= 2 ? 6 : 4) : 0.3;
    },
    update(state, dt, surface) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      clock += dt;
      group.position.set(state.x, state.y || 0, state.z);
      group.rotation.y = state.heading;
      const spd = state.speed || 0;
      // Per-wheel spin/steer/ground height (bike wheels: front=0, rear=1).
      const pw = Array.isArray(state.wheels) ? state.wheels : null;
      const wg = Array.isArray(surface?.wheelGround) ? surface.wheelGround : null;
      frontSteer.rotation.y = -((pw && pw[0] && pw[0].steer) ?? state.steer ?? 0);
      frontWheel.rotation.x -= ((pw && pw[0] ? pw[0].omega : spd / 0.3)) * dt;
      rearWheel.rotation.x -= ((pw && pw[1] ? pw[1].omega : spd / 0.3)) * dt;
      if (wg) {
        if (Number.isFinite(wg[0])) frontSteer.position.y = 0.3 + clamp(wg[0], -0.15, 0.15);
        if (Number.isFinite(wg[1])) rearWheel.position.y = 0.3 + clamp(wg[1], -0.15, 0.15);
      }
      // Lean INTO the turn (opposite sign to a car's body roll).
      const leanTarget = clamp(-(state.yawRate || 0) * spd * 0.02, -0.55, 0.55);
      leanCur = damp(leanCur, leanTarget, 5, dt);
      lean.rotation.z = leanCur;
      const pitchTarget = Math.atan(surface?.slope || 0) * 0.9 + clamp(-(state.accelLong || 0) * 0.004, -0.05, 0.06);
      pitchCur = damp(pitchCur, pitchTarget, 7, dt);
      lean.rotation.x = pitchCur;
      lean.position.y = surface?.offroad && Math.abs(spd) > 4 ? Math.sin(clock * 19) * 0.015 : 0;
    },
  };
}

// ------------------------------------------------------------------- coach
export function createCoach(paintHex = 0x2b6cb0) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const body = new THREE.Group();
  group.add(body);
  const paint = new THREE.MeshPhysicalMaterial({
    color: paintHex, metalness: 0.25, roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.4,
  });
  const cream = std(0xe9e3d3, 0.55, 0.05);
  const glass = std(0x141c26, 0.18, 0.4);
  const dark = std(0x22252a, 0.85, 0.05);

  const shell = rbox(2.5, 2.3, 9, 0.18, cream, 0, 1.78, 0);
  const skirt = rbox(2.54, 0.85, 9.02, 0.14, paint, 0, 1.02, 0);
  const windows = box(2.54, 0.8, 7.4, glass, 0, 2.18, 0.35);
  const windshield = box(2.28, 1.0, 0.12, glass, 0, 2.05, -4.48);
  windshield.rotation.x = -0.1;
  const bumperF = box(2.5, 0.35, 0.25, dark, 0, 0.55, -4.55);
  const bumperR = box(2.5, 0.35, 0.25, dark, 0, 0.55, 4.55);
  const roofPod = rbox(1.5, 0.22, 3.2, 0.08, std(0xd8d8d8, 0.6, 0.1), 0, 3.02, 0.4);
  const destMat = new THREE.MeshStandardMaterial({
    color: 0x331a00, emissive: 0xff9a1f, emissiveIntensity: 1.6, roughness: 0.5,
  });
  const dest = box(1.3, 0.32, 0.06, destMat, 0, 2.72, -4.52);
  const door = box(0.05, 1.9, 1.05, glass, 1.26, 1.55, -3.4);
  body.add(shell, skirt, windows, windshield, bumperF, bumperR, roofPod, dest, door);
  // Windscreen wipers at the base of the tall front glass, tilted
  // with it; setWipers (windscreen.js) swings them.
  const wiperSwings = [];
  const wiperTilts = [];
  for (const sx of [-0.55, 0.55]) {
    const tilt = new THREE.Group();
    tilt.position.set(sx, 1.62, -4.57);
    tilt.rotation.x = -0.1;
    const swing = new THREE.Group();
    const arm = box(0.035, 0.5, 0.025, dark, 0, 0.25, 0);
    const blade = box(0.44, 0.04, 0.025, dark, 0, 0.5, 0);
    swing.add(arm, blade);
    tilt.add(swing);
    body.add(tilt);
    wiperSwings.push(swing);
    wiperTilts.push(tilt);
  }
  // `show` mirrors car.js: through-glass cameras use the screen blade.
  function setWipers(angleDeg, show = true) {
    const deg = Number.isFinite(angleDeg) ? angleDeg : -55;
    for (const s of wiperSwings) s.rotation.z = -deg * Math.PI / 180;
    for (const t of wiperTilts) t.visible = show !== false;
  }
  setWipers(-55);
  for (const sx of [-1, 1]) {
    const mirrorArm = box(0.06, 0.06, 0.5, dark, sx * 1.38, 2.55, -4.35);
    const mirror = box(0.08, 0.42, 0.24, dark, sx * 1.4, 2.35, -4.45);
    body.add(mirrorArm, mirror);
  }

  // Lamps.
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cf, emissive: 0xffdf9e, emissiveIntensity: 0.25, roughness: 0.3,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x550000, emissive: 0xff2211, emissiveIntensity: 0.7, roughness: 0.4,
  });
  const anchors = [];
  for (const sx of [-0.88, 0.88]) {
    const lens = box(0.42, 0.24, 0.08, lensMat, sx, 1.05, -4.56);
    body.add(lens);
    anchors.push(addHeadlight(group, sx, 1.05, -4.58, 220).anchor);
    body.add(box(0.22, 0.7, 0.08, tailMat, sx, 1.35, 4.56));
  }
  const spots = [];
  group.traverse((o) => { if (o.isSpotLight) spots.push(o); });

  // Wheels (front steer).
  const wheels = [];
  const frontSteers = [];
  function wheel(x, z, steered) {
    const holder = new THREE.Group();
    holder.position.set(x, 0.48, z);
    const spin = makeWheel(0.48, 0.32);
    holder.add(spin);
    group.add(holder);
    wheels.push(spin);
    if (steered) frontSteers.push({ holder, idx: wheels.length - 1 });
    return holder;
  }
  wheel(-1.08, -2.95, true); wheel(1.08, -2.95, true);
  wheel(-1.08, 2.95, false); wheel(1.08, 2.95, false);

  let rollCur = 0, pitchCur = 0;
  return {
    group,
    headlightAnchors: anchors,
    setPaint(hex) { paint.color.set(hex); },
    setBrake(on) { tailMat.emissiveIntensity = on ? 3.2 : 0.7; },
    setWipers,
    setHeadlights(on, beam) {
      const intensityScale = beam && Number.isFinite(beam.intensityScale) ? beam.intensityScale : 1;
      const distanceScale = beam && Number.isFinite(beam.distanceScale) ? beam.distanceScale : 1;
      const angleScale = beam && Number.isFinite(beam.angleScale) ? beam.angleScale : 1;
      for (const s of spots) {
        s.intensity = on ? 220 * intensityScale : 0;
        s.distance = 120 * distanceScale;
        s.angle = 0.42 * angleScale;
      }
      lensMat.emissiveIntensity = on ? (intensityScale >= 2 ? 6 : 4) : 0.25;
    },
    update(state, dt, surface) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      group.position.set(state.x, state.y || 0, state.z);
      group.rotation.y = state.heading;
      const spd = state.speed || 0;
      // Per-wheel spin/steer/ground height; wheels[] order is FL FR RL RR.
      const pw = Array.isArray(state.wheels) ? state.wheels : null;
      const wg = Array.isArray(surface?.wheelGround) ? surface.wheelGround : null;
      wheels.forEach((w, i) => {
        w.rotation.x -= ((pw && pw[i] ? pw[i].omega : spd / 0.48)) * dt;
        if (wg && Number.isFinite(wg[i]) && w.parent) w.parent.position.y = 0.48 + clamp(wg[i], -0.15, 0.15);
      });
      for (const s of frontSteers) {
        const wheel = pw && pw[s.idx];
        s.holder.rotation.y = -(wheel ? wheel.steer : state.steer || 0);
      }
      const rollTarget = clamp((state.yawRate || 0) * spd * 0.008, -0.06, 0.06);
      rollCur = damp(rollCur, rollTarget, 5, dt);
      body.rotation.z = rollCur;
      const pitchTarget = Math.atan(surface?.slope || 0) * 0.9 + clamp(-(state.accelLong || 0) * 0.003, -0.04, 0.05);
      pitchCur = damp(pitchCur, pitchTarget, 6, dt);
      body.rotation.x = pitchCur;
    },
  };
}
