// Downloaded realistic coupe (Ferrari 458 GLB from the three.js examples
// repo, DRACO-compressed) presented through the same interface as car.js.
// A procedural coupe is shown until the model arrives, then swapped in:
// wheels are re-pivoted for spin/steer, body material is repaintable,
// headlight/taillight materials are driven by setHeadlights/setBrake.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { createCar } from './car.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

let templatePromise = null;
function loadTemplate() {
  if (!templatePromise) {
    const draco = new DRACOLoader().setDecoderPath('/draco/');
    const loader = new GLTFLoader().setDRACOLoader(draco);
    templatePromise = loader.loadAsync('/models/ferrari.glb');
  }
  return templatePromise;
}

function cloneMaterialsAndGeometry(root) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.geometry = o.geometry.clone();
      if (Array.isArray(o.material)) o.material = o.material.map((m) => m.clone());
      else if (o.material) o.material = o.material.clone();
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });
}

export function createModelCar(paintHex = 0xb3392e) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const fallback = createCar(paintHex);
  group.add(fallback.group);

  // Wipers for the GLB body (the procedural fallback carries its own
  // in car.js). Hidden until the model arrives and the fallback —
  // with its own wipers — is swapped out. Pivots sit at the base of
  // the 458's windscreen, tilted back with the glass.
  const glbWipers = new THREE.Group();
  const glbWiperSwings = [];
  {
    const armMat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.7, metalness: 0.2 });
    for (const sx of [-0.36, 0.36]) {
      const tilt = new THREE.Group();
      tilt.position.set(sx, 0.88, -1.08);
      tilt.rotation.x = 0.48;
      const swing = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.44, 0.015), armMat);
      arm.position.y = 0.22;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.02), armMat);
      blade.position.y = 0.44;
      swing.add(arm, blade);
      tilt.add(swing);
      glbWipers.add(tilt);
      glbWiperSwings.push(swing);
    }
  }
  glbWipers.visible = false;
  group.add(glbWipers);
  let glbLoaded = false;
  // Hidden in hood/cockpit views (see car.js): the through-glass
  // cameras sit too close to the blades for real-scale geometry.
  function setGlbWipers(angleDeg, show = true) {
    const deg = Number.isFinite(angleDeg) ? angleDeg : -55;
    for (const s of glbWiperSwings) s.rotation.z = -deg * Math.PI / 180;
    glbWipers.visible = glbLoaded && show !== false;
  }
  setGlbWipers(-55);

  let model = null; // { root, wheels:[{spin,steer,front}], bodyMat, tailMat, headMat, spots }
  let rollCur = 0, pitchCur = 0, clock = 0;

  loadTemplate().then((gltf) => {
    const root = gltf.scene.clone(true);
    cloneMaterialsAndGeometry(root);
    root.name = 'ferrari';
    root.updateMatrixWorld(true);

    // Re-pivot wheels: steerG (yaw) → spinG (roll about axle X) → wheel node.
    const wheels = [];
    const wheelNodes = [];
    root.traverse((o) => { if (/^wheel_(fl|fr|rl|rr)$/.test(o.name)) wheelNodes.push(o); });
    for (const w of wheelNodes) {
      const parent = w.parent;
      const steerG = new THREE.Group();
      steerG.name = `${w.name}_steer`;
      steerG.position.copy(w.position);
      parent.add(steerG);
      const spinG = new THREE.Group();
      spinG.name = `${w.name}_spin`;
      steerG.add(spinG);
      spinG.attach(w);
      // Map GLB wheel names onto dynamics wheel order FL, FR, RL, RR.
      const idx = /_fl$/.test(w.name) ? 0 : /_fr$/.test(w.name) ? 1 : /_rl$/.test(w.name) ? 2 : 3;
      wheels.push({ spin: spinG, steer: steerG, front: /_f[lr]$/.test(w.name), idx, baseY: steerG.position.y });
    }

    // Materials by name.
    let bodyMat = null, tailMat = null, headMat = null;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.name === 'Body_Color') bodyMat = m;
        if (m.name === 'Taillight_Glass') tailMat = m;
        if (m.name === 'Projector_Glass') headMat = m;
      }
    });
    if (bodyMat) { bodyMat.color.set(paintHex); bodyMat.metalness = 0.85; bodyMat.roughness = 0.32; bodyMat.envMapIntensity = 1.25; }
    if (tailMat) { tailMat.emissive = new THREE.Color(0xff2010); tailMat.emissiveIntensity = 0.8; }
    if (headMat) { headMat.emissive = new THREE.Color(0xffe9bb); headMat.emissiveIntensity = 0.25; }

    // Real headlight beams (model front is -Z; bbox z ±2.27).
    const spots = [];
    for (const sx of [-0.72, 0.72]) {
      const spot = new THREE.SpotLight(0xffe6bb, 0, 130, 0.42, 0.55, 1.2);
      spot.position.set(sx, 0.66, -2.1);
      const tgt = new THREE.Object3D();
      tgt.position.set(sx * 0.6, -0.5, -36);
      group.add(tgt);
      spot.target = tgt;
      group.add(spot);
      spots.push(spot);
    }

    model = { root, wheels, bodyMat, tailMat, headMat, spots };
    group.remove(fallback.group);
    group.add(root);
    glbLoaded = true;
    glbWipers.visible = true;
    if (api._lightsOn) api.setHeadlights(true, api._beam);
  }).catch((err) => {
    console.warn('[blazeroads] ferrari.glb failed to load, keeping procedural coupe:', err);
  });

  const api = {
    group,
    headlightAnchors: [],
    _lightsOn: false,
    setPaint(hex) {
      fallback.setPaint?.(hex);
      if (model?.bodyMat) model.bodyMat.color.set(hex);
      api._paint = hex;
    },
    setBrake(on) {
      fallback.setBrake?.(on);
      if (model?.tailMat) model.tailMat.emissiveIntensity = on ? 3.0 : 0.8;
    },
    setWipers(angleDeg, show) {
      fallback.setWipers?.(angleDeg, show);
      setGlbWipers(angleDeg, show);
    },
    setHeadlights(on, beam) {
      api._lightsOn = on;
      api._beam = beam || null;
      fallback.setHeadlights?.(on, beam);
      if (model) {
        const intensityScale = beam && Number.isFinite(beam.intensityScale) ? beam.intensityScale : 1;
        const distanceScale = beam && Number.isFinite(beam.distanceScale) ? beam.distanceScale : 1;
        const angleScale = beam && Number.isFinite(beam.angleScale) ? beam.angleScale : 1;
        for (const s of model.spots) {
          s.intensity = on ? 280 * intensityScale : 0;
          s.distance = 130 * distanceScale;
          s.angle = 0.42 * angleScale;
        }
        if (model.headMat) model.headMat.emissiveIntensity = on ? (intensityScale >= 2 ? 6 : 4) : 0.25;
      }
    },
    update(state, dt, surface) {
      if (!model) { fallback.update?.(state, dt, surface); return; }
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      clock += dt;
      group.position.set(state.x, state.y || 0, state.z);
      group.rotation.y = state.heading;
      const spd = state.speed || 0;
      // Per-wheel angular velocity / Ackermann steer / ground height.
      const pw = Array.isArray(state.wheels) ? state.wheels : null;
      const wg = Array.isArray(surface?.wheelGround) ? surface.wheelGround : null;
      for (const w of model.wheels) {
        const wheel = pw && pw[w.idx];
        w.spin.rotation.x -= (wheel ? wheel.omega : spd / 0.335) * dt;
        if (w.front) w.steer.rotation.y = -(wheel ? wheel.steer : state.steer || 0);
        const dh = wg && Number.isFinite(wg[w.idx]) ? clamp(wg[w.idx], -0.15, 0.15) : 0;
        w.steer.position.y = w.baseY + dh;
      }
      const rollTarget = clamp((state.yawRate || 0) * spd * 0.006, -0.05, 0.05);
      rollCur = damp(rollCur, rollTarget, 6, dt);
      model.root.rotation.z = rollCur;
      const pitchTarget = Math.atan(surface?.slope || 0) * 0.92 + clamp(-(state.accelLong || 0) * 0.005, -0.045, 0.06);
      pitchCur = damp(pitchCur, pitchTarget, 7, dt);
      model.root.rotation.x = pitchCur;
      model.root.position.y = surface?.offroad && Math.abs(spd) > 4 ? Math.sin(clock * 17) * 0.012 : 0;
    },
  };
  api._paint = paintHex;
  return api;
}
