// Lightweight traffic: simple cars circulating on the road ribbon.
// Same-direction cars use the right lane, oncoming cars the left —
// like the player's car they pass through scenery (zen rules: no
// crashes) — but not through each other or the player: traffic follows
// its leader (trafficFollow.js) and the player resolves gently out of
// an overlap instead of ghosting through (collision.js).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createRNG } from '../world/rng.js';
import { stepTrafficAgents, clearRespawnS, applyHornReaction, hornEdgeOffsetM } from './trafficFollow.js';
import { beamOpacity, lampGlow } from './trafficLights.js';

// Fake headlight beam length (m). The cone is additive and unlit, so it
// costs no real lights; trafficLights.js decides how visible it is.
const BEAM_LENGTH_M = 20;
const BEAM_MAX_OPACITY = 0.16;

const PAINTS = [0x446688, 0xc0c4c8, 0x70788089 & 0xffffff, 0x8a3324, 0x2e5e4e, 0xd8d3c3, 0x365f8a, 0x7a6a3a];

function makeTrafficCar(rng) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const paint = new THREE.MeshStandardMaterial({
    color: PAINTS[rng.int(PAINTS.length)], roughness: 0.45, metalness: 0.4,
  });
  const glass = new THREE.MeshStandardMaterial({ color: 0x141c26, roughness: 0.25, metalness: 0.3 });
  const len = rng.range(4.1, 4.9);
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.62, len, 3, 0.1), paint);
  body.position.y = 0.62;
  body.castShadow = true;
  const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.52, len * 0.48, 3, 0.09), glass);
  cabin.position.set(0, 1.12, len * 0.05);
  cabin.castShadow = true;
  group.add(body, cabin);
  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 });
  const wheels = [];
  for (const sx of [-0.82, 0.82]) for (const sz of [-len / 2 + 0.85, len / 2 - 0.85]) {
    const w = new THREE.Mesh(wheelGeo, tyreMat);
    w.position.set(sx, 0.33, sz);
    group.add(w);
    wheels.push(w);
  }
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cf, emissive: 0xffdf9e, emissiveIntensity: 1.6, roughness: 0.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x550000, emissive: 0xff2211, emissiveIntensity: 1.2, roughness: 0.4,
  });
  for (const sx of [-0.6, 0.6]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.06), headMat);
    h.position.set(sx, 0.72, -len / 2 - 0.02);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), tailMat);
    t.position.set(sx, 0.72, len / 2 + 0.02);
    group.add(h, t);
  }
  // Headlight beam cone: narrow at the lamps, opening forward (-z, the
  // modelled facing). CylinderGeometry's +Y end carries the first radius
  // (narrow), and rotateX(+π/2) swings +Y to +Z — toward the car — so
  // the narrow end sits at the lamps and the wide end opens ahead.
  const beamGeo = new THREE.CylinderGeometry(0.14, 1.3, BEAM_LENGTH_M, 18, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffdf9e, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 0.72, -len / 2 - BEAM_LENGTH_M / 2);
  beam.renderOrder = 5;
  beam.visible = false;
  group.add(beam);
  return { group, wheels, length: len, tailMat, headMat, beam, beamMat };
}

export function createTraffic({ road, seed, count = 9 }) {
  const group = new THREE.Group();
  const rng = createRNG(seed).fork('traffic');
  const agents = [];
  for (let i = 0; i < count; i++) {
    const { group: carGroup, wheels, length, tailMat, headMat, beam, beamMat } = makeTrafficCar(rng);
    group.add(carGroup);
    const oncoming = i % 3 === 2; // every third car comes the other way
    const cruise = oncoming ? rng.range(17, 25) : rng.range(15, 23);
    agents.push({
      group: carGroup,
      wheels,
      tailMat,
      headMat,
      beam,
      beamMat,
      beamK: 0, // current beam strength (trafficLights.js), for debug/tests
      length,
      s: 250 + i * 140 + rng.range(0, 80),
      speed: cruise, // current speed (drops when following a slower leader)
      cruise,        // free-road pace it pulls back up to
      braking: false,
      dir: oncoming ? -1 : 1,
      hornT: 0, edgeT: 0, // horn-reaction timers (see trafficFollow.js)
      lane: oncoming ? -1.75 : 1.75,
      occupiedLane: oncoming ? -1.75 : 1.75, // width-clamped lane, set in update()
    });
  }
  // Reused snapshot for slipstream drafting (drafting.js): plain data,
  // refreshed in update(); getAgents() itself never allocates.
  const snapshot = agents.map(() => ({ s: 0, lane: 0, dir: 1, speed: 0, length: 4.6, braking: false, horned: false, beam: 0 }));
  return {
    group,
    getAgents() {
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i], s = snapshot[i];
        s.s = a.s; s.lane = a.occupiedLane; s.dir = a.dir; s.speed = a.speed; s.length = a.length; s.braking = !!a.braking;
        s.horned = (a.hornT || 0) > 0 || (a.edgeT || 0) > 0;
        s.beam = a.beamK || 0;
      }
      return snapshot;
    },
    // `lightGlow` is the scene lamp level 0..1 (trafficLights.js
    // trafficGlow, computed by main from time/weather); a bare number or
    // { glow } both work. Defaults to a lit scene so headless callers
    // without a scene still get sensible lamps.
    update(dt, focusS, honk = null, lightGlow = 0.8) {
      const glow = typeof lightGlow === 'number' ? lightGlow : lightGlow?.glow;
      const stepDt = Math.min(Math.max(dt || 0, 0), 0.1);
      // A held horn startles the nearest car ahead (pull-away / edge hug).
      if (honk) applyHornReaction(agents, honk);
      // Car following: a faster car settling in behind a slower leader
      // (and pulling away again once clear) instead of passing through
      // it. Oncoming cars follow their own lane-mates the same way.
      stepTrafficAgents(agents, stepDt);
      for (const a of agents) {
        const rel = a.s - focusS;
        if (rel < -160 || rel > 1150) {
          // Recycle ahead of the player, clear of same-lane traffic.
          a.s = clearRespawnS(focusS + 650 + rng.range(0, 400), a, agents);
          a.speed = a.cruise;
          a.braking = false;
          a.hornT = 0; a.edgeT = 0;
        }
        // Lamp glow by scene + distance (trafficLights.js): oncoming
        // lamps announce a car well beyond its beam cone, and fade to
        // plain daylight fittings at noon. Brake lights flare while
        // following/closing, steady otherwise, dimmed with the scene.
        const oncoming = a.dir < 0;
        const distM = Math.abs(a.s - focusS);
        a.beamK = beamOpacity({ glow, distanceM: distM, oncoming });
        if (a.beam && a.beamMat) {
          a.beamMat.opacity = BEAM_MAX_OPACITY * a.beamK;
          a.beam.visible = a.beamK > 0.02;
        }
        if (a.headMat) {
          a.headMat.emissiveIntensity = 0.35 + 2.4 * lampGlow({ glow, distanceM: distM, oncoming });
        }
        const tailLevel = (a.braking ? 3.4 : 1.2) * (0.55 + 0.45 * Math.min(1, Math.max(0, glow || 0)));
        if (a.tailMat && a.tailMat.emissiveIntensity !== tailLevel) {
          a.tailMat.emissiveIntensity = tailLevel;
        }
        const smp = road.sampleAt(a.s);
        const hw = road.widthAt(a.s);
        // Honked-at oncoming cars hug the edge: shift outward (clamped so
        // they stay on the tarmac) on top of the usual lane clamp.
        const edgeShift = Math.sign(a.lane || -1.75) * hornEdgeOffsetM(a);
        const lane = Math.max(-hw * 0.68, Math.min(hw * 0.68,
          Math.sign(a.lane) * Math.min(Math.abs(a.lane), hw * 0.55) + edgeShift));
        a.occupiedLane = lane; // snapshot lane = the lane actually occupied
        a.group.position.set(
          smp.x + smp.rightX * lane,
          smp.y + 0.07,
          smp.z + smp.rightZ * lane,
        );
        a.group.rotation.y = a.dir > 0 ? smp.heading : smp.heading + Math.PI;
        const spin = (-a.speed * stepDt) / 0.33;
        for (const w of a.wheels) w.rotation.x += spin;
      }
    },
    dispose() {
      group.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose?.());
      });
      group.clear();
    },
  };
}
