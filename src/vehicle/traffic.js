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
import { isTractorIndex, tractorCruiseMps, TRACTOR_LENGTH_M } from './tractors.js';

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

const TRACTOR_PAINTS = [0x2e7d32, 0xb03a2e, 0xc9a227];
const HAULER_PAINT = 0xb8b0a4;

// A tractor with a loaded trailer (tractors.js), modelled facing -z
// like the cars so the lane/heading code is shared. The trailer's
// tail lamps are what a following driver actually reads, so they sit
// at the very rear; the amber beacon on the cab roof pulses in
// update() so a slow vehicle announces itself round a bend.
function makeTractor(rng, offworld) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const paint = new THREE.MeshStandardMaterial({
    color: offworld ? HAULER_PAINT : TRACTOR_PAINTS[rng.int(TRACTOR_PAINTS.length)],
    roughness: 0.6, metalness: 0.25,
  });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.7, metalness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x18222e, roughness: 0.2, metalness: 0.3 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.5, metalness: 0.5 });
  const wheels = [];
  function wheel(x, y, z, radius, width) {
    const geo = new THREE.CylinderGeometry(radius, radius, width, 18);
    geo.rotateZ(Math.PI / 2);
    const w = new THREE.Mesh(geo, tyreMat);
    w.position.set(x, y, z);
    w.userData.radius = radius;
    const hubGeo = new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, width + 0.04, 12);
    hubGeo.rotateZ(Math.PI / 2);
    w.add(new THREE.Mesh(hubGeo, hubMat));
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
    return w;
  }
  function box(w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.04), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }

  // Tractor unit: front wheels small, rear wheels tall, cab high at
  // the back of the unit. Front of the whole vehicle is at -z.
  wheel(-0.82, 0.42, -2.65, 0.42, 0.3);
  wheel(0.82, 0.42, -2.65, 0.42, 0.3);
  wheel(-0.95, 0.72, -0.45, 0.72, 0.5);
  wheel(0.95, 0.72, -0.45, 0.72, 0.5);
  box(1.55, 0.85, 2.3, paint, 0, 1.12, -2.45);          // bonnet
  box(1.7, 0.5, 3.6, paint, 0, 0.88, -1.4);             // chassis spine
  box(1.75, 1.45, 1.55, glass, 0, 2.05, -0.55);         // cab glass
  box(1.9, 0.16, 1.7, paint, 0, 2.85, -0.55);           // cab roof
  box(0.35, 0.18, 1.1, darkMetal, -0.95, 1.52, -0.45);  // rear mudguards
  box(0.35, 0.18, 1.1, darkMetal, 0.95, 1.52, -0.45);
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.5, 10), darkMetal);
  stack.position.set(0.72, 2.1, -1.7);
  stack.castShadow = true;
  group.add(stack);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xcc7700, emissive: 0xff9900, emissiveIntensity: 1.5, roughness: 0.4,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 12), beaconMat);
  beacon.position.set(0, 3.02, -0.55);
  group.add(beacon);

  // Drawbar and trailer: floor, board sides and a load that reads at
  // a distance — round hay bales in the hills, crates and glowing
  // crystal shards offworld.
  box(0.22, 0.22, 1.3, darkMetal, 0, 0.8, 0.75);
  wheel(-0.95, 0.4, 2.55, 0.4, 0.32);
  wheel(0.95, 0.4, 2.55, 0.4, 0.32);
  box(2.05, 0.18, 2.85, darkMetal, 0, 0.98, 2.3);
  box(0.08, 0.75, 2.85, paint, -1.0, 1.42, 2.3);
  box(0.08, 0.75, 2.85, paint, 1.0, 1.42, 2.3);
  box(2.05, 0.75, 0.08, paint, 0, 1.42, 3.68);
  if (offworld) {
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x6b5b45, roughness: 0.85 });
    box(0.85, 0.7, 0.85, crateMat, -0.5, 1.45, 1.6);
    box(0.85, 0.7, 0.85, crateMat, 0.5, 1.45, 2.5);
    box(0.85, 0.7, 0.85, crateMat, -0.4, 1.45, 3.1);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x2a9d8f, emissive: 0x1f8a7a, emissiveIntensity: 0.9, roughness: 0.3,
    });
    for (const [x, z, s] of [[0.55, 1.55, 0.5], [-0.6, 2.6, 0.65]]) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(s), crystalMat);
      shard.position.set(x, 1.95, z);
      shard.scale.y = 1.8;
      shard.rotation.y = rng.range(0, Math.PI);
      shard.castShadow = true;
      group.add(shard);
    }
  } else {
    const hayMat = new THREE.MeshStandardMaterial({ color: 0xd8b25c, roughness: 1 });
    for (const [x, z] of [[-0.52, 1.55], [0.52, 1.55], [-0.52, 2.95], [0.52, 2.95]]) {
      const baleGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.95, 14);
      baleGeo.rotateZ(Math.PI / 2);
      const bale = new THREE.Mesh(baleGeo, hayMat);
      bale.position.set(x, 1.62, z);
      bale.castShadow = true;
      bale.receiveShadow = true;
      group.add(bale);
    }
  }

  // Lamps: head lamps on the bonnet nose, tail lamps on the trailer
  // rear — the pair the car behind has to read.
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cf, emissive: 0xffdf9e, emissiveIntensity: 1.6, roughness: 0.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x550000, emissive: 0xff2211, emissiveIntensity: 1.2, roughness: 0.4,
  });
  for (const sx of [-0.55, 0.55]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.06), headMat);
    h.position.set(sx, 1.15, -3.62);
    group.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.06), tailMat);
    t.position.set(sx, 1.15, TRACTOR_LENGTH_M / 2 + 0.02);
    group.add(t);
  }
  const beamGeo = new THREE.CylinderGeometry(0.14, 1.3, BEAM_LENGTH_M, 18, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffdf9e, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 1.15, -TRACTOR_LENGTH_M / 2 - BEAM_LENGTH_M / 2);
  beam.renderOrder = 5;
  beam.visible = false;
  group.add(beam);
  return { group, wheels, length: TRACTOR_LENGTH_M, tailMat, headMat, beam, beamMat, beaconMat };
}

export function createTraffic({ road, seed, count = 9, location = 'hills' }) {
  const group = new THREE.Group();
  const rng = createRNG(seed).fork('traffic');
  const agents = [];
  const offworld = location === 'offworld';
  for (let i = 0; i < count; i++) {
    const oncoming = i % 3 === 2; // every third car comes the other way
    // Two of the same-direction slots are tractors with trailers at
    // farm pace (tractors.js): slow leaders the cars behind — and the
    // player — must follow or overtake.
    const tractor = !oncoming && isTractorIndex(i);
    const built = tractor ? makeTractor(rng, offworld) : makeTrafficCar(rng);
    const { group: carGroup, wheels, length, tailMat, headMat, beam, beamMat } = built;
    group.add(carGroup);
    const cruise = tractor
      ? tractorCruiseMps(rng.next())
      : oncoming ? rng.range(17, 25) : rng.range(15, 23);
    agents.push({
      group: carGroup,
      wheels,
      tailMat,
      headMat,
      beam,
      beamMat,
      beaconMat: built.beaconMat || null,
      beaconPhase: rng.range(0, Math.PI * 2),
      kind: tractor ? 'tractor' : 'car',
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
  const snapshot = agents.map(() => ({ s: 0, lane: 0, dir: 1, speed: 0, length: 4.6, braking: false, horned: false, beam: 0, kind: 'car' }));
  let elapsedS = 0; // beacon pulse clock (tractors only)
  return {
    group,
    getAgents() {
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i], s = snapshot[i];
        s.s = a.s; s.lane = a.occupiedLane; s.dir = a.dir; s.speed = a.speed; s.length = a.length; s.braking = !!a.braking;
        s.horned = (a.hornT || 0) > 0 || (a.edgeT || 0) > 0;
        s.beam = a.beamK || 0;
        s.kind = a.kind || 'car';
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
      elapsedS += stepDt;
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
        // Tractor beacon: a steady pulse so a slow vehicle reads from
        // behind and round bends; brighter in dim scenes.
        if (a.beaconMat) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsedS * 5 + (a.beaconPhase || 0));
          a.beaconMat.emissiveIntensity = (0.6 + 2.2 * pulse) * (0.45 + 0.55 * Math.min(1, Math.max(0, glow || 0)));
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
        for (const w of a.wheels) w.rotation.x += (-a.speed * stepDt) / (w.userData.radius || 0.33);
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
