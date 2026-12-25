// Blazeroads — stylised car model (three.js).
//
// Modelled facing -Z (front at negative z, rear at +z); the root group gets
// rotation.y = state.heading, per the frozen convention.
//
// Hierarchy:
//   group (root: position + heading yaw only)
//   ├─ bodyGroup (pivot at y=0.34, roll centre height)
//   │   └─ bodyOffset (y=-0.34) → all bodywork at designed heights
//   │       (roll about z, pitch about x, suspension bob on y)
//   ├─ 4 × wheel assemblies (NOT in bodyGroup: wheels stay planted while
//   │   the body rolls/bobs on its suspension)
//   │   steerGroup (rotation.y, front pair only) → spinGroup (rotation.x)
//   │   → tyre + hub meshes
//   └─ headlightAnchors → SpotLight + target (targets are children of root)
//
// Roll/pitch live on the inner bodyGroup so heading yaw (root) stays clean:
// a single Euler XYZ on the root would apply pitch in world axes.
//
// Steering sign: state.steer > 0 means wheels turned RIGHT. For a group
// whose forward is -Z, rotation.y > 0 swings the wheel's forward vector
// toward -X (the car's left), so front steer groups use rotation.y =
// -state.steer to match the dynamics convention.
//
// Wheel spin sign: positive rotation.x moves the top of the wheel toward
// +Z (rearward) — that is rolling BACKWARDS for a -Z-facing car. Forward
// motion (speed > 0) therefore needs rotation.x -= speed·dt/r.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const WHEEL_R = 0.34;
const HEADLIGHT_INTENSITY = 200; // candela (physical lights in r187)
const HEADLIGHT_ANGLE = 0.42;
const HEADLIGHT_PENUMBRA = 0.55;
const HEADLIGHT_DISTANCE = 110;
const HEADLIGHT_DECAY = 1.2;

// Roll-centre pivot height for the body group.
const BODY_PIVOT_Y = 0.34;

function shadowed(mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return mesh;
}

export function createCar(paintHex = 0xb3392e) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ'; // only y is set on root, but be explicit

  // ----- Materials (shared across the whole car) ---------------------------
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.55,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x10151c,
    roughness: 0.15,
    metalness: 0.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d20,
    roughness: 0.85,
    metalness: 0.1,
  });
  const tyreMat = new THREE.MeshStandardMaterial({
    color: 0x141518,
    roughness: 0.95,
    metalness: 0,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0xb8bcc2,
    roughness: 0.35,
    metalness: 0.85,
  });
  const headLampMat = new THREE.MeshStandardMaterial({
    color: 0xd8d4c4,
    emissive: 0xffeec4,
    emissiveIntensity: 0.25,
    roughness: 0.3,
    metalness: 0.2,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x3a0a08,
    emissive: 0xff2211,
    emissiveIntensity: 0.7,
    roughness: 0.4,
    metalness: 0.1,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xe8e8e4,
    roughness: 0.5,
    metalness: 0,
  });

  // ----- Bodywork (inside bodyGroup, offset so pivot sits at roll centre) --
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = BODY_PIVOT_Y;
  group.add(bodyGroup);
  const bodyOffset = new THREE.Group();
  bodyOffset.position.y = -BODY_PIVOT_Y;
  bodyGroup.add(bodyOffset);

  function addBody(geo, mat, x, y, z, rotX = 0) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rotX) mesh.rotation.x = rotX;
    shadowed(mesh);
    bodyOffset.add(mesh);
    return mesh;
  }

  // Main body: length 4.4 (z), width 1.82 (x), height 0.62 at y≈0.62.
  addBody(new RoundedBoxGeometry(1.82, 0.62, 4.4, 4, 0.09), paintMat, 0, 0.62, 0);
  // Dark lower valance / skirt under the main body.
  addBody(new RoundedBoxGeometry(1.78, 0.3, 4.32, 3, 0.08), trimMat, 0, 0.32, 0);
  // Slightly sloped hood panel over the nose (stylised wedge cue).
  addBody(new RoundedBoxGeometry(1.66, 0.09, 1.45, 3, 0.04), paintMat, 0, 0.94, -1.45, -0.05);

  // Cabin: glasshouse with a painted roof panel on top.
  addBody(new RoundedBoxGeometry(1.6, 0.5, 1.9, 4, 0.12), glassMat, 0, 1.12, 0.25);
  addBody(new RoundedBoxGeometry(1.46, 0.07, 1.05, 3, 0.03), paintMat, 0, 1.39, 0.28);

  // Front grille + lower intake.
  addBody(new THREE.BoxGeometry(1.2, 0.18, 0.06), trimMat, 0, 0.64, -2.21);
  addBody(new THREE.BoxGeometry(1.3, 0.12, 0.05), trimMat, 0, 0.4, -2.18);

  // Headlight lenses (front corners).
  addBody(new RoundedBoxGeometry(0.34, 0.14, 0.06, 2, 0.03), headLampMat, -0.62, 0.72, -2.2);
  addBody(new RoundedBoxGeometry(0.34, 0.14, 0.06, 2, 0.03), headLampMat, 0.62, 0.72, -2.2);

  // Tail lights, licence plate, rear diffuser + exhaust tip.
  addBody(new RoundedBoxGeometry(0.42, 0.12, 0.06, 2, 0.03), tailMat, -0.58, 0.74, 2.21);
  addBody(new RoundedBoxGeometry(0.42, 0.12, 0.06, 2, 0.03), tailMat, 0.58, 0.74, 2.21);
  addBody(new THREE.BoxGeometry(0.52, 0.16, 0.03), plateMat, 0, 0.55, 2.22);
  addBody(new THREE.BoxGeometry(1.4, 0.14, 0.08), trimMat, 0, 0.34, 2.19);
  const exhaustGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.12, 12);
  exhaustGeo.rotateX(Math.PI / 2);
  addBody(exhaustGeo, hubMat, 0.55, 0.3, 2.24);

  // Side mirrors on short stalks (cabin front corners).
  for (const side of [-1, 1]) {
    addBody(new THREE.BoxGeometry(0.16, 0.04, 0.04), trimMat, side * 0.92, 1.08, -0.62);
    addBody(new RoundedBoxGeometry(0.07, 0.12, 0.16, 2, 0.02), paintMat, side * 1.0, 1.1, -0.62);
  }

  // Rear spoiler: thin wing on two posts.
  addBody(new THREE.BoxGeometry(0.06, 0.2, 0.1), trimMat, -0.55, 0.98, 2.08);
  addBody(new THREE.BoxGeometry(0.06, 0.2, 0.1), trimMat, 0.55, 0.98, 2.08);
  addBody(new RoundedBoxGeometry(1.5, 0.05, 0.32, 2, 0.02), paintMat, 0, 1.09, 2.06, 0.08);

  // ----- Windscreen wipers ----------------------------------------------------
  // Two arms pivoted at the base of the glasshouse front face, tilted
  // back with the glass; setWipers (windscreen.js) swings them.
  const wiperSwings = [];
  const wiperTilts = [];
  for (const sx of [-0.42, 0.42]) {
    const tilt = new THREE.Group();
    tilt.position.set(sx, 0.9, -0.76);
    tilt.rotation.x = 0.22;
    const swing = new THREE.Group();
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.42, 0.015), trimMat);
    arm.position.y = 0.21;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.02), trimMat);
    blade.position.y = 0.42;
    swing.add(arm, blade);
    tilt.add(swing);
    bodyOffset.add(tilt);
    wiperSwings.push(swing);
    wiperTilts.push(tilt);
  }
  // `show` is false in hood/cockpit views: the cockpit camera sits a
  // hand's breadth behind this glass, where a real-scale blade would
  // fill the lens — the screen-space blade in ui.js stands in there.
  function setWipers(angleDeg, show = true) {
    const deg = Number.isFinite(angleDeg) ? angleDeg : -55;
    // Positive rotation.z tips the arm's +y toward the car's left, so
    // the windscreen.js park angle (−55°) lands the blades low-left.
    for (const s of wiperSwings) s.rotation.z = -deg * Math.PI / 180;
    for (const t of wiperTilts) t.visible = show !== false;
  }
  setWipers(-55);

  // ----- Wheels -------------------------------------------------------------
  // Cylinder axis is Y; rotateZ(π/2) puts the axle along X so the spin
  // group can rotate about X.
  const tyreGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.26, 20);
  tyreGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.27, 16);
  hubGeo.rotateZ(Math.PI / 2);
  // Simple 5-spoke suggestion: a slightly inset dark disc + hub cap.
  const spokeGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.28, 5);
  spokeGeo.rotateZ(Math.PI / 2);

  // Wheel order FL, FR, RL, RR — matches dynamics.js state.wheels order.
  const spinGroups = [];   // all four wheels (rotation.x)
  const wheelHolders = []; // {group, idx, baseY} every wheel assembly
  const steerGroups = [];  // front-pair subset of wheelHolders (Ackermann)

  function makeWheel(x, z, steered) {
    const steerGroup = new THREE.Group();
    steerGroup.position.set(x, WHEEL_R, z);
    const spinGroup = new THREE.Group();
    steerGroup.add(spinGroup);
    const tyre = shadowed(new THREE.Mesh(tyreGeo, tyreMat));
    const hub = shadowed(new THREE.Mesh(hubGeo, hubMat));
    const spokes = new THREE.Mesh(spokeGeo, trimMat);
    spinGroup.add(tyre, hub, spokes);
    group.add(steerGroup);
    const idx = spinGroups.length;
    spinGroups.push(spinGroup);
    const holder = { group: steerGroup, idx, baseY: WHEEL_R };
    wheelHolders.push(holder);
    if (steered) steerGroups.push(holder);
    return steerGroup;
  }

  makeWheel(-0.83, -1.38, true);
  makeWheel(0.83, -1.38, true);
  makeWheel(-0.83, 1.38, false);
  makeWheel(0.83, 1.38, false);

  // ----- Headlights: anchors + real SpotLights ------------------------------
  const headlightAnchors = [];
  for (const side of [-1, 1]) {
    const anchor = new THREE.Object3D();
    anchor.position.set(side * 0.62, 0.72, -2.2);
    group.add(anchor);

    const spot = new THREE.SpotLight(
      0xffe6b8,
      0, // intensity 0 until setHeadlights(true)
      HEADLIGHT_DISTANCE,
      HEADLIGHT_ANGLE,
      HEADLIGHT_PENUMBRA,
      HEADLIGHT_DECAY,
    );
    spot.castShadow = false;
    anchor.add(spot);

    const target = new THREE.Object3D();
    target.position.set(side * 0.62, 0.2, -30);
    group.add(target);
    spot.target = target;

    headlightAnchors.push(anchor);
  }
  const spotLights = headlightAnchors.map((a) => a.children[0]);

  // ----- Public API ---------------------------------------------------------
  function setPaint(hex) {
    paintMat.color.setHex(hex);
  }

  function setBrake(on) {
    tailMat.emissiveIntensity = on ? 3.2 : 0.7;
  }

  // `beam` (headlightBeam.js) optionally scales the dipped base profile:
  // main beam is brighter, longer-reaching and narrower.
  function setHeadlights(on, beam) {
    const intensityScale = beam && Number.isFinite(beam.intensityScale) ? beam.intensityScale : 1;
    const distanceScale = beam && Number.isFinite(beam.distanceScale) ? beam.distanceScale : 1;
    const angleScale = beam && Number.isFinite(beam.angleScale) ? beam.angleScale : 1;
    for (const s of spotLights) {
      s.intensity = on ? HEADLIGHT_INTENSITY * intensityScale : 0;
      s.distance = HEADLIGHT_DISTANCE * distanceScale;
      s.angle = HEADLIGHT_ANGLE * angleScale;
    }
    headLampMat.emissiveIntensity = on ? (intensityScale >= 2 ? 6 : 4) : 0.25;
  }

  let clock = 0;
  let rollCur = 0;
  let pitchCur = 0;

  function update(state, dt, surface) {
    const step = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.05) : 0;
    clock += step;

    // Root: world placement + heading yaw only (pitch/roll on bodyGroup).
    group.position.set(state.x, state.y, state.z);
    group.rotation.y = state.heading;

    // Body roll: leans OUTWARD in a turn. Turning right (yawRate > 0,
    // speed > 0) the body top should tip toward the car's left (-x local);
    // rotation.z > 0 tips +y toward -x, hence the positive sign here.
    // In a left turn / reverse this flips naturally via speed·yawRate.
    const rollTarget = THREE.MathUtils.clamp(state.yawRate * state.speed * 0.011, -0.09, 0.09);
    // Body pitch: nose-up under acceleration (accelLong > 0), nose-dive
    // under braking; rotation.x > 0 raises the -Z nose. Slope pitch from
    // the road gradient is added here (main should NOT also pitch the
    // group, or slopes double up).
    const slopePitch = Math.atan(surface?.slope ?? 0);
    const pitchTarget =
      THREE.MathUtils.clamp(state.accelLong * 0.006, -0.05, 0.07) + slopePitch;

    const smooth = 1 - Math.exp(-6 * step);
    rollCur += (rollTarget - rollCur) * smooth;
    pitchCur += (pitchTarget - pitchCur) * smooth;
    bodyGroup.rotation.z = rollCur;
    bodyGroup.rotation.x = pitchCur;

    // Suspension bob: fine idle shiver on road, stronger shake off-road,
    // fading in with speed. Pivot base height is BODY_PIVOT_Y.
    const bobAmp = surface?.offroad ? 0.02 : 0.004;
    const bobFreq = surface?.offroad ? 17 : 11;
    const bobFade = Math.min(1, Math.abs(state.speed) / 12);
    bodyGroup.position.y =
      BODY_PIVOT_Y + Math.sin(clock * bobFreq) * bobAmp * bobFade;

    // Wheels: spin from each wheel's own angular velocity (per-wheel model
    // in dynamics.js), so a locked/spinning wheel visibly differs. Forward
    // rolling is rotation.x decreasing (see header note).
    const pw = Array.isArray(state.wheels) ? state.wheels : null;
    for (let i = 0; i < spinGroups.length; i++) {
      const omega = pw && pw[i] ? pw[i].omega : state.speed / WHEEL_R;
      spinGroups[i].rotation.x -= omega * step;
    }
    // Front wheels steer per-wheel (Ackermann); every wheel rides its own
    // ground height when the sim supplies wheelGround offsets.
    const wg = Array.isArray(surface?.wheelGround) ? surface.wheelGround : null;
    for (const s of steerGroups) {
      const wheel = pw && pw[s.idx];
      s.group.rotation.y = -(wheel ? wheel.steer : state.steer);
    }
    for (const h of wheelHolders) {
      const dh = wg && Number.isFinite(wg[h.idx]) ? THREE.MathUtils.clamp(wg[h.idx], -0.15, 0.15) : 0;
      h.group.position.y = h.baseY + dh;
    }
  }

  return { group, setPaint, setBrake, setHeadlights, setWipers, headlightAnchors, update };
}
