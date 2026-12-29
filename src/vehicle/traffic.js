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
import {
  isCyclistIndex, cyclistCruiseMps, cyclistPose,
  CYCLIST_LENGTH_M, CYCLIST_WIDTH_M, CYCLIST_LANE_M,
} from './cyclists.js';
import {
  emergencyCruiseMps, emergencyLaneTarget, emergencyFlash,
  EMERGENCY_LENGTH_M, EMERGENCY_WIDTH_M, EMERGENCY_RIGHT_LANE_M,
} from './emergency.js';
import {
  isBusIndex, busCruiseMps, resetBusSchedule, stepBusSchedule, busStopping,
  BUS_LENGTH_M, BUS_WIDTH_M, BUS_LANE_M, BUS_STOP_LANE_M,
} from './buses.js';
import {
  isHorseIndex, horseCruiseMps, horseGait,
  HORSE_LENGTH_M, HORSE_WIDTH_M, HORSE_LANE_M,
} from './horses.js';
import { computeSpeedHump } from '../world/speedHumps.js';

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

// A cyclist (cyclists.js) modelled facing -z like the cars, so the
// lane/heading code is shared. In the hills: a bicycle (two torus
// wheels, a tube frame) under a rider whose legs pedal in update()
// and whose whole body leans with the weave. Offworld the bicycle
// becomes a hover skimmer — a glowing board under a standing rider —
// but the pace, weave and lamps are the same. One head lamp and one
// rear lamp: the pair a driver behind actually reads after dark.
const CYCLIST_PAINTS = [0xc0392b, 0x2471a3, 0x229954, 0xd4ac0d, 0x7d3c98];
const RIDER_KITS = [0xe67e22, 0x2980b9, 0x27ae60, 0xca6f1e, 0xc0392b];

function makeCyclist(rng, offworld) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const paint = new THREE.MeshStandardMaterial({
    color: offworld ? 0x8fd8d2 : CYCLIST_PAINTS[rng.int(CYCLIST_PAINTS.length)],
    roughness: 0.4, metalness: offworld ? 0.6 : 0.35,
    emissive: offworld ? 0x1f8a7a : 0x000000, emissiveIntensity: offworld ? 0.55 : 0,
  });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.6, metalness: 0.5 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 });
  const kitMat = new THREE.MeshStandardMaterial({ color: RIDER_KITS[rng.int(RIDER_KITS.length)], roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc98e6a, roughness: 0.8 });
  const wheels = [];
  function tube(x1, y1, z1, x2, y2, z2, r, mat) {
    const a = new THREE.Vector3(x1, y1, z1);
    const b = new THREE.Vector3(x2, y2, z2);
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    m.castShadow = true;
    group.add(m);
    return m;
  }

  let pedalL = null;
  let pedalR = null;
  if (!offworld) {
    // Bicycle: torus wheels on the centreline, a diamond tube frame.
    const wheelGeo = new THREE.TorusGeometry(0.33, 0.035, 10, 24);
    wheelGeo.rotateY(Math.PI / 2);
    for (const z of [-0.55, 0.55]) {
      const w = new THREE.Mesh(wheelGeo, tyreMat);
      w.position.set(0, 0.34, z);
      w.userData.radius = 0.34;
      w.castShadow = true;
      group.add(w);
      wheels.push(w);
    }
    tube(0, 0.34, -0.55, 0, 0.78, -0.28, 0.03, paint);   // fork
    tube(0, 0.78, -0.28, 0, 0.92, 0.06, 0.03, paint);    // top tube
    tube(0, 0.92, 0.06, 0, 0.5, 0.22, 0.03, paint);      // seat tube
    tube(0, 0.5, 0.22, 0, 0.34, 0.55, 0.025, paint);     // seat stays
    tube(0, 0.5, 0.22, 0, 0.34, -0.55, 0.025, paint);    // chain stays
    tube(0, 0.78, -0.28, 0, 0.97, -0.3, 0.025, darkMetal); // stem
    const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 8), darkMetal);
    bars.rotation.z = Math.PI / 2;
    bars.position.set(0, 0.97, -0.3);
    group.add(bars);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.28), darkMetal);
    saddle.position.set(0, 0.95, 0.1);
    group.add(saddle);
  } else {
    // Hover skimmer board: a slim glowing deck the rider stands on.
    const deck = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.09, 1.7, 2, 0.04), paint);
    deck.position.set(0, 0.16, 0);
    deck.castShadow = true;
    group.add(deck);
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x2a9d8f, emissive: 0x2bd9c0, emissiveIntensity: 1.4, roughness: 0.4,
    });
    const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 1.5), glowMat);
    glowStrip.position.set(0, 0.1, 0);
    group.add(glowStrip);
  }

  // Rider: leaning torso, helmeted head, arms to the bars (or a
  // relaxed stand on the skimmer), legs pedalling from the hips.
  const hipY = offworld ? 1.02 : 0.98;
  const shoulderY = offworld ? 1.5 : 1.34;
  const shoulderZ = offworld ? 0.02 : -0.32;
  tube(0, hipY, 0.08, 0, shoulderY, shoulderZ, 0.09, kitMat);       // torso
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), skinMat);
  head.position.set(0, shoulderY + 0.22, shoulderZ - 0.04);
  head.castShadow = true;
  group.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), paint);
  helmet.position.copy(head.position);
  helmet.position.y += 0.015;
  helmet.castShadow = true;
  group.add(helmet);
  const handY = offworld ? 1.32 : 0.97;
  const handZ = offworld ? -0.18 : -0.3;
  tube(-0.1, shoulderY, shoulderZ, -0.2, handY, handZ, 0.035, kitMat); // arms
  tube(0.1, shoulderY, shoulderZ, 0.2, handY, handZ, 0.035, kitMat);
  if (!offworld) {
    // Pedalling legs: hip pivots, swung in opposite phase in update().
    const mkLeg = (x) => {
      const leg = new THREE.Group();
      leg.position.set(x, hipY, 0.06);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.52, 8), kitMat);
      shin.position.y = -0.26;
      shin.castShadow = true;
      leg.add(shin);
      group.add(leg);
      return leg;
    };
    pedalL = mkLeg(-0.09);
    pedalR = mkLeg(0.09);
  } else {
    tube(-0.09, hipY, 0.06, -0.11, 0.22, 0.22, 0.05, kitMat);        // standing legs
    tube(0.09, hipY, 0.06, 0.11, 0.22, -0.18, 0.05, kitMat);
  }

  // Lamps: one head lamp up front, one red rear lamp — plus a short
  // beam cone so the lamp reads after dark like the cars' do.
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cf, emissive: 0xffdf9e, emissiveIntensity: 1.6, roughness: 0.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x550000, emissive: 0xff2211, emissiveIntensity: 1.2, roughness: 0.4,
  });
  const headlamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.06), headMat);
  headlamp.position.set(0, offworld ? 0.34 : 0.82, offworld ? -0.82 : -0.36);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.05), tailMat);
  tail.position.set(0, offworld ? 0.3 : 0.72, offworld ? 0.82 : 0.2);
  group.add(headlamp, tail);
  const beamLen = 9;
  const beamGeo = new THREE.CylinderGeometry(0.06, 0.55, beamLen, 12, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffdf9e, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, headlamp.position.y, headlamp.position.z - beamLen / 2);
  beam.renderOrder = 5;
  beam.visible = false;
  group.add(beam);
  return {
    group, wheels, length: CYCLIST_LENGTH_M, width: CYCLIST_WIDTH_M,
    tailMat, headMat, beam, beamMat, pedalL, pedalR,
  };
}

// A horse and rider (horses.js) modelled facing -z like the cars, so
// the lane/heading code is shared. In the hills: a bay/chestnut/grey
// horse under a rider in a helmet and hi-vis vest. Offworld the horse
// becomes a tall pale strider beast with glowing tack bands, but the
// walk, sway and reflective rear tab are the same. The legs are
// hip/shoulder pivots swung in the four-beat walk by horseGait in
// update(); the neck pivot raises its head when a horn startles it.
const HORSE_COATS = [0x6b4026, 0x8a5a33, 0x3a3230, 0x9a938c, 0xc2a15c];
const STRIDER_COATS = [0xb8a8d8, 0x9fb4c8, 0xc8b8a8];

function makeHorse(rng, offworld) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const coatMat = new THREE.MeshStandardMaterial({
    color: offworld
      ? STRIDER_COATS[rng.int(STRIDER_COATS.length)]
      : HORSE_COATS[rng.int(HORSE_COATS.length)],
    roughness: 0.85, metalness: 0.05,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2b2320, roughness: 0.9 });
  const tackMat = new THREE.MeshStandardMaterial({
    color: offworld ? 0x2bd9c0 : 0x5a3a22, roughness: 0.6,
    emissive: offworld ? 0x1f8a7a : 0x000000, emissiveIntensity: offworld ? 0.9 : 0,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: 0xd97a16, roughness: 0.7,
    emissive: 0x9a5200, emissiveIntensity: 0.35,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc98e6a, roughness: 0.8 });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xd8d8d8, roughness: 0.35, metalness: 0.6,
    emissive: 0xaaaaaa, emissiveIntensity: 0.25,
  });
  function box(w, h, d, mat, x, y, z, parent = group) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.05), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function tube(parent, x1, y1, z1, x2, y2, z2, r, mat) {
    const a = new THREE.Vector3(x1, y1, z1);
    const b = new THREE.Vector3(x2, y2, z2);
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, len, 8), mat);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  // Body group (bobs with the gait in update()): barrel, chest and
  // hindquarters, withers at the front (-z).
  const bodyG = new THREE.Group();
  group.add(bodyG);
  box(0.62, 0.72, 1.95, coatMat, 0, 1.32, 0.05, bodyG);          // barrel
  box(0.56, 0.66, 0.55, coatMat, 0, 1.3, -0.95, bodyG);          // chest
  box(0.6, 0.68, 0.5, coatMat, 0, 1.34, 0.95, bodyG);            // hindquarters
  // Neck pivot at the withers: raised by horseGait when startled.
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 1.55, -1.05);
  bodyG.add(neckPivot);
  const neck = box(0.3, 0.95, 0.42, coatMat, 0, 0.32, -0.18, neckPivot);
  neck.rotation.x = 0.55;
  const mane = box(0.1, 0.9, 0.3, darkMat, 0, 0.42, -0.02, neckPivot);
  mane.rotation.x = 0.55;
  const head = box(0.26, 0.32, 0.72, coatMat, 0, 0.62, -0.55, neckPivot);
  head.rotation.x = 0.5;
  box(0.2, 0.22, 0.3, darkMat, 0, 0.42, -0.82, neckPivot);       // muzzle
  for (const sx of [-0.09, 0.09]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 8), coatMat);
    ear.position.set(sx, 0.88, -0.28);
    ear.castShadow = true;
    neckPivot.add(ear);
  }
  // Bridle brow band in glowing tack — the head's readable trim.
  box(0.3, 0.06, 0.06, tackMat, 0, 0.72, -0.42, neckPivot);
  // Tail pivot at the dock: swishes in update().
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 1.58, 1.18);
  bodyG.add(tailPivot);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.11, 0.85, 8), darkMat);
  tail.position.set(0, -0.38, 0.1);
  tail.rotation.x = -0.35;
  tail.castShadow = true;
  tailPivot.add(tail);
  // Legs: shoulder/hip pivots, swung by the gait in update(). Order
  // matches horseGait's legs: frontLeft, frontRight, hindLeft, hindRight.
  const gaitLegs = [];
  function leg(x, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.12, z);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.07, 1.05, 10), coatMat);
    upper.position.y = -0.52;
    upper.castShadow = true;
    pivot.add(upper);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10), darkMat);
    hoof.position.y = -1.06;
    pivot.add(hoof);
    bodyG.add(pivot);
    gaitLegs.push(pivot);
    return pivot;
  }
  leg(-0.22, -0.82); leg(0.22, -0.82); leg(-0.24, 0.82); leg(0.24, 0.82);

  // Saddle, blanket and the rider sitting over the withers.
  box(0.72, 0.08, 0.8, tackMat, 0, 1.72, 0.05, bodyG);           // blanket
  box(0.44, 0.14, 0.5, darkMat, 0, 1.8, 0.05, bodyG);            // saddle
  const riderG = new THREE.Group();
  riderG.position.set(0, 1.86, 0.08);
  bodyG.add(riderG);
  const torso = box(0.38, 0.56, 0.26, vestMat, 0, 0.28, -0.04, riderG); // hi-vis torso
  torso.rotation.x = 0.18;
  box(0.4, 0.07, 0.28, silverMat, 0, 0.3, -0.03, riderG);        // reflective band
  const riderHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), skinMat);
  riderHead.position.set(0, 0.68, -0.12);
  riderHead.castShadow = true;
  riderG.add(riderHead);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), darkMat);
  helmet.position.copy(riderHead.position);
  helmet.position.y += 0.015;
  helmet.castShadow = true;
  riderG.add(helmet);
  tube(riderG, -0.1, 0.46, -0.08, -0.16, 0.08, -0.52, 0.035, vestMat); // arms to reins
  tube(riderG, 0.1, 0.46, -0.08, 0.16, 0.08, -0.52, 0.035, vestMat);
  tube(bodyG, -0.14, 1.86, 0.05, -0.36, 1.42, -0.18, 0.05, darkMat);    // rider legs
  tube(bodyG, 0.14, 1.86, 0.05, 0.36, 1.42, -0.18, 0.05, darkMat);
  tube(bodyG, -0.36, 1.42, -0.18, -0.34, 1.1, -0.05, 0.04, darkMat);
  tube(bodyG, 0.36, 1.42, -0.18, 0.34, 1.1, -0.05, 0.04, darkMat);
  // Reins from the rider's hands to the bit.
  tube(bodyG, -0.16, 1.94, -0.44, -0.08, 2.12, -1.62, 0.015, darkMat);
  tube(bodyG, 0.16, 1.94, -0.44, 0.08, 2.12, -1.62, 0.015, darkMat);

  // Reflectors a following driver reads: a white chest band up front
  // and a red tab on the blanket's rear edge — the lamp pair of an
  // animal in the lane, lit by the same glow logic as the cars.
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xf2f0ea, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x550000, emissive: 0xff2211, emissiveIntensity: 1.4, roughness: 0.4,
  });
  box(0.3, 0.1, 0.05, headMat, 0, 1.45, -1.24, bodyG);
  box(0.34, 0.12, 0.05, tailMat, 0, 1.72, 1.24, bodyG);
  const beamLen = 7;
  const beamGeo = new THREE.CylinderGeometry(0.05, 0.5, beamLen, 12, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 1.45, -1.24 - beamLen / 2);
  beam.renderOrder = 5;
  beam.visible = false;
  group.add(beam);
  return {
    group, wheels: [], length: HORSE_LENGTH_M, width: HORSE_WIDTH_M,
    tailMat, headMat, beam, beamMat,
    gaitLegs, neckPivot, tailPivot, bodyG,
  };
}

const BUS_PAINTS = [0x1f7a6d, 0xb3392e, 0xd8cfb8, 0x2e5e8a];

// The bus (buses.js): a tall, long single-decker (a shuttle offworld,
// same silhouette, cooler trim) modelled facing -z like the cars.
// The window band, destination box and the sliding door on the verge
// side are what name it; in update() the door slides back and the
// corner hazards flash while the timetable dwell runs.
function makeBus(rng, offworld) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const paint = new THREE.MeshStandardMaterial({
    color: offworld ? 0xd8d3c3 : BUS_PAINTS[rng.int(BUS_PAINTS.length)],
    roughness: 0.4, metalness: 0.35,
  });
  const glass = new THREE.MeshStandardMaterial({ color: 0x141c26, roughness: 0.18, metalness: 0.35 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.7, metalness: 0.4 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: offworld ? 0x2bd9c0 : 0xf2f0ea, roughness: 0.45, metalness: 0.2,
    emissive: offworld ? 0x1f8a7a : 0x000000, emissiveIntensity: offworld ? 0.5 : 0,
  });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 });
  const len = BUS_LENGTH_M;
  function box(w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.06), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }
  box(BUS_WIDTH_M, 2.05, len, paint, 0, 1.62, 0);              // body
  box(BUS_WIDTH_M + 0.04, 0.8, len * 0.86, glass, 0, 2.12, 0.25); // window band
  box(BUS_WIDTH_M - 0.7, 0.85, 0.1, glass, 0, 2.05, -len / 2 - 0.01); // windshield
  box(BUS_WIDTH_M + 0.06, 0.3, len * 0.94, trimMat, 0, 1.18, 0);   // side stripe band
  box(BUS_WIDTH_M - 0.9, 0.22, len * 0.55, darkMetal, 0, 2.76, 0.3); // roof pod
  // Destination box over the windshield, lit like a sign at dusk.
  const destMat = new THREE.MeshStandardMaterial({
    color: 0x3a2a00, emissive: 0xffaa00, emissiveIntensity: 1.1, roughness: 0.4,
  });
  box(1.5, 0.34, 0.08, destMat, 0, 2.62, -len / 2 - 0.02);
  // Doorway recess + sliding door on the verge side (+x), behind the
  // front wheel. update() slides the panel rearward while dwelling.
  box(0.06, 1.85, 1.05, darkMetal, BUS_WIDTH_M / 2 + 0.01, 1.32, -3.35);
  const door = box(0.09, 1.85, 1.0, paint, BUS_WIDTH_M / 2 + 0.04, 1.32, -3.35);
  door.userData.baseZ = -3.35;
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.3, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1.08, 1.08]) for (const sz of [-len / 2 + 1.5, len / 2 - 1.6]) {
    const w = new THREE.Mesh(wheelGeo, tyreMat);
    w.position.set(sx, 0.48, sz);
    w.userData.radius = 0.48;
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cf, emissive: 0xffdf9e, emissiveIntensity: 1.6, roughness: 0.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x550000, emissive: 0xff2211, emissiveIntensity: 1.2, roughness: 0.4,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0x553300, emissive: 0xff9900, emissiveIntensity: 0.15, roughness: 0.4,
  });
  for (const sx of [-0.85, 0.85]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.06), headMat);
    h.position.set(sx, 0.95, -len / 2 - 0.02);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.06), tailMat);
    t.position.set(sx, 0.95, len / 2 + 0.02);
    const hzF = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.06), hazardMat);
    hzF.position.set(sx > 0 ? 1.14 : -1.14, 1.78, -len / 2 - 0.02);
    const hzR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.06), hazardMat);
    hzR.position.set(sx > 0 ? 1.14 : -1.14, 1.78, len / 2 + 0.02);
    group.add(h, t, hzF, hzR);
  }
  const beamGeo = new THREE.CylinderGeometry(0.14, 1.3, BEAM_LENGTH_M, 18, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffdf9e, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 0.95, -len / 2 - BEAM_LENGTH_M / 2);
  beam.renderOrder = 5;
  beam.visible = false;
  group.add(beam);
  return {
    group, wheels, length: len, width: BUS_WIDTH_M,
    tailMat, headMat, beam, beamMat, door, hazardMat,
  };
}

// The emergency vehicle (emergency.js): a tall white van — a rescue
// unit offworld, same silhouette, cooler trim — modelled facing -z
// like the cars. What makes it read at 300 m is the light bar: red
// and blue halves strobing in alternation (emergencyFlash) in
// update(), plus the lamp pair at both ends like any other traffic.
function makeEmergencyVehicle(rng, offworld) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const paint = new THREE.MeshStandardMaterial({
    color: offworld ? 0xd8d3c3 : 0xf2f0ea, roughness: 0.35, metalness: 0.3,
  });
  const glass = new THREE.MeshStandardMaterial({ color: 0x141c26, roughness: 0.25, metalness: 0.3 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: offworld ? 0x1f8a7a : 0xc0392b, roughness: 0.5, metalness: 0.2,
    emissive: offworld ? 0x1f8a7a : 0x000000, emissiveIntensity: offworld ? 0.35 : 0,
  });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.7, metalness: 0.4 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 });
  const len = EMERGENCY_LENGTH_M;
  function box(w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.05), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    group.add(m);
    return m;
  }
  box(1.9, 1.15, len, paint, 0, 1.18, 0);                 // van body
  box(1.72, 0.62, 0.9, glass, 0, 1.32, -len / 2 + 0.4);   // cab glass band
  box(1.94, 0.26, len * 0.92, trimMat, 0, 0.82, 0.1);     // side stripe band
  box(1.7, 0.4, len * 0.5, paint, 0, 1.95, 0.6);          // raised roof pod
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.26, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const sx of [-0.88, 0.88]) for (const sz of [-len / 2 + 0.95, len / 2 - 0.95]) {
    const w = new THREE.Mesh(wheelGeo, tyreMat);
    w.position.set(sx, 0.38, sz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }
  // Light bar: split red/blue halves on the roof pod, strobed in
  // update() (emergencyFlash) so the unit reads from far astern.
  const flashRedMat = new THREE.MeshStandardMaterial({
    color: 0x550000, emissive: 0xff2211, emissiveIntensity: 2, roughness: 0.3,
  });
  const flashBlueMat = new THREE.MeshStandardMaterial({
    color: 0x000055, emissive: 0x2266ff, emissiveIntensity: 2, roughness: 0.3,
  });
  box(0.62, 0.18, 0.44, flashRedMat, -0.42, 2.26, 0.6);
  box(0.62, 0.18, 0.44, flashBlueMat, 0.42, 2.26, 0.6);
  box(1.5, 0.1, 0.5, darkMetal, 0, 2.14, 0.6);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cf, emissive: 0xffdf9e, emissiveIntensity: 1.6, roughness: 0.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x550000, emissive: 0xff2211, emissiveIntensity: 1.2, roughness: 0.4,
  });
  for (const sx of [-0.62, 0.62]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.06), headMat);
    h.position.set(sx, 0.95, -len / 2 - 0.02);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.06), tailMat);
    t.position.set(sx, 1.05, len / 2 + 0.02);
    group.add(h, t);
  }
  const beamGeo = new THREE.CylinderGeometry(0.14, 1.3, BEAM_LENGTH_M, 18, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffdf9e, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 0.95, -len / 2 - BEAM_LENGTH_M / 2);
  beam.renderOrder = 5;
  beam.visible = false;
  group.add(beam);
  return {
    group, wheels, length: len, width: EMERGENCY_WIDTH_M,
    tailMat, headMat, beam, beamMat, flashRedMat, flashBlueMat,
  };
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
    // player — must follow or overtake. Two more same-direction slots
    // (4 and 7, cyclists.js) ride at pedalling pace along the verge:
    // the slowest, narrowest leaders on the road.
    const tractor = !oncoming && isTractorIndex(i);
    const cyclist = !oncoming && isCyclistIndex(i);
    // One same-direction slot (index 3, buses.js) is the bus: it works
    // a timetable of verge stops instead of holding a constant pace.
    const bus = !oncoming && isBusIndex(i);
    const built = cyclist ? makeCyclist(rng, offworld)
      : bus ? makeBus(rng, offworld)
      : tractor ? makeTractor(rng, offworld) : makeTrafficCar(rng);
    const { group: carGroup, wheels, length, tailMat, headMat, beam, beamMat } = built;
    group.add(carGroup);
    const cruise = cyclist
      ? cyclistCruiseMps(rng.next())
      : bus ? busCruiseMps(rng.next())
      : tractor ? tractorCruiseMps(rng.next())
      : oncoming ? rng.range(17, 25) : rng.range(15, 23);
    const agent = {
      group: carGroup,
      wheels,
      tailMat,
      headMat,
      beam,
      beamMat,
      beaconMat: built.beaconMat || null,
      beaconPhase: rng.range(0, Math.PI * 2),
      pedalL: built.pedalL || null,
      pedalR: built.pedalR || null,
      door: built.door || null,
      doorK: 0, // 0 shut → 1 open (bus dwell slide, set in update())
      hazardMat: built.hazardMat || null,
      // Bus timetable state (buses.js): armed by resetBusSchedule below.
      busState: 'running', busDwelling: false, dwellT: 0, nextStopS: 0,
      width: built.width || 1.8,
      kind: cyclist ? 'cyclist' : bus ? 'bus' : tractor ? 'tractor' : 'car',
      beamK: 0, // current beam strength (trafficLights.js), for debug/tests
      length,
      s: 250 + i * 140 + rng.range(0, 80),
      speed: cruise, // current speed (drops when following a slower leader)
      cruise,        // free-road pace it pulls back up to
      braking: false,
      dir: oncoming ? -1 : 1,
      hornT: 0, edgeT: 0, // horn-reaction timers (see trafficFollow.js)
      lane: oncoming ? -1.75 : cyclist ? CYCLIST_LANE_M : bus ? BUS_LANE_M : 1.75,
      occupiedLane: oncoming ? -1.75 : cyclist ? CYCLIST_LANE_M : bus ? BUS_LANE_M : 1.75, // width-clamped lane, set in update()
    };
    if (bus) resetBusSchedule(agent, seed);
    agents.push(agent);
  }
  // One emergency vehicle beyond the roster (emergency.js): it starts
  // astern of the player and catches up at urgency pace, swinging out
  // around whatever is in its way. It recycles astern rather than
  // ahead — it always comes from behind.
  {
    const built = makeEmergencyVehicle(rng, offworld);
    group.add(built.group);
    const cruise = emergencyCruiseMps(rng.next());
    agents.push({
      group: built.group,
      wheels: built.wheels,
      tailMat: built.tailMat,
      headMat: built.headMat,
      beam: built.beam,
      beamMat: built.beamMat,
      beaconMat: null,
      flashRedMat: built.flashRedMat,
      flashBlueMat: built.flashBlueMat,
      beaconPhase: rng.range(0, Math.PI * 2),
      pedalL: null,
      pedalR: null,
      width: built.width,
      kind: 'emergency',
      beamK: 0,
      length: built.length,
      s: -230,
      speed: cruise,
      cruise,
      braking: false,
      dir: 1,
      hornT: 0, edgeT: 0,
      lane: EMERGENCY_RIGHT_LANE_M,
      occupiedLane: EMERGENCY_RIGHT_LANE_M,
    });
  }
  // One horse and rider beyond the roster (horses.js): the slowest
  // leader on the road, walking in the driving lane. Appended after
  // the roster exactly like the emergency unit, so the nine roster
  // slots (cars, tractors, bus, cyclists, oncoming) are untouched;
  // isHorseIndex(agents.length - 1 before the push) holds for it.
  {
    const built = makeHorse(rng, offworld);
    group.add(built.group);
    const cruise = horseCruiseMps(rng.next());
    agents.push({
      group: built.group,
      wheels: built.wheels,
      tailMat: built.tailMat,
      headMat: built.headMat,
      beam: built.beam,
      beamMat: built.beamMat,
      beaconMat: null,
      beaconPhase: rng.range(0, Math.PI * 2),
      pedalL: null,
      pedalR: null,
      width: built.width,
      gaitLegs: built.gaitLegs,
      neckPivot: built.neckPivot,
      tailPivot: built.tailPivot,
      bodyG: built.bodyG,
      kind: 'horse',
      beamK: 0,
      length: built.length,
      s: 420 + rng.range(0, 60),
      speed: cruise,
      cruise,
      braking: false,
      dir: 1,
      hornT: 0, edgeT: 0,
      lane: HORSE_LANE_M,
      occupiedLane: HORSE_LANE_M,
    });
  }
  // Reused snapshot for slipstream drafting (drafting.js): plain data,
  // refreshed in update(); getAgents() itself never allocates.
  const snapshot = agents.map((a) => ({ s: 0, lane: 0, dir: 1, speed: 0, length: 4.6, width: a.width || 1.8, braking: false, horned: false, beam: 0, kind: 'car', dwelling: false, stopping: false, nextStopS: NaN }));
  let elapsedS = 0; // beacon pulse clock (tractors only)
  return {
    group,
    getAgents() {
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i], s = snapshot[i];
        s.s = a.s; s.lane = a.occupiedLane; s.dir = a.dir; s.speed = a.speed; s.length = a.length; s.width = a.width || 1.8; s.braking = !!a.braking;
        s.horned = (a.hornT || 0) > 0 || (a.edgeT || 0) > 0;
        s.beam = a.beamK || 0;
        s.kind = a.kind || 'car';
        // Bus timetable picture (buses.js): the HUD names a dwelling or
        // stopping bus ahead, and autodrive sees its real pace.
        s.dwelling = a.kind === 'bus' && (a.busState === 'dwell' || !!a.busDwelling);
        s.stopping = a.kind === 'bus' && busStopping(a);
        s.nextStopS = a.kind === 'bus' ? a.nextStopS : NaN;
      }
      return snapshot;
    },
    // `lightGlow` is the scene lamp level 0..1 (trafficLights.js
    // trafficGlow, computed by main from time/weather); a bare number or
    // { glow } both work. Defaults to a lit scene so headless callers
    // without a scene still get sensible lamps.
    update(dt, focusS, honk = null, lightGlow = 0.8, player = null) {
      const glow = typeof lightGlow === 'number' ? lightGlow : lightGlow?.glow;
      const stepDt = Math.min(Math.max(dt || 0, 0), 0.1);
      elapsedS += stepDt;
      // The emergency unit steers for its passing lane before the
      // follow step runs (emergency.js): toward home, or out around
      // the nearest slower vehicle ahead — the player included.
      const unit = agents.find((a) => a.kind === 'emergency');
      if (unit && stepDt > 0) {
        let target = emergencyLaneTarget({
          s: unit.s, cruiseMps: unit.cruise, agents,
          player: player && Number.isFinite(player.s)
            ? { s: player.s, lane: player.lat || 0, speed: Math.abs(player.speed || 0) }
            : null,
        });
        // A committed pass is finished, not aborted (the same rule
        // Autodrive's overtaking uses): oncoming traffic entering the
        // window mid-swing must not send the unit weaving back across
        // the leader it is alongside. The commitment releases once
        // the blocker is well behind the unit (or recycled far away).
        if (unit._commitLane != null) {
          const b = unit._commitBlocker;
          const bS = b && b.kind === 'player' ? (player && Number.isFinite(player.s) ? player.s : NaN) : b?.s;
          const relB = Number.isFinite(bS) ? bS - unit.s : NaN;
          if (!Number.isFinite(relB) || relB < -25 || relB > 220) {
            unit._commitLane = null;
            unit._commitBlocker = null;
          } else {
            target = { lane: unit._commitLane, passing: true, blocker: b };
          }
        }
        if (target.passing) {
          unit._commitLane = target.lane;
          unit._commitBlocker = target.blocker && target.blocker.kind !== undefined
            ? target.blocker
            : { kind: 'player' };
        }
        const k = Math.min(1, stepDt * 2.2);
        unit.lane += (target.lane - unit.lane) * k;
      }
      // The bus works its timetable (buses.js) before the follow step
      // reads it: advance running→dwell at its stop, and edge toward
      // the shelter lane as the stop comes up so the dwell reads as a
      // stop at the kerb, not a car that simply halted mid-lane.
      for (const a of agents) {
        if (a.kind !== 'bus') continue;
        stepBusSchedule(a, stepDt, seed);
        const distToStop = Number.isFinite(a.nextStopS) ? a.nextStopS - a.s : Infinity;
        const laneTarget = (a.busDwelling || distToStop < 120) ? BUS_STOP_LANE_M : BUS_LANE_M;
        a.lane += (laneTarget - a.lane) * Math.min(1, stepDt * 1.2);
      }
      // A held horn startles the nearest car ahead (pull-away / edge hug).
      if (honk) applyHornReaction(agents, honk);
      // Car following: a faster car settling in behind a slower leader
      // (and pulling away again once clear) instead of passing through
      // it. Oncoming cars follow their own lane-mates the same way.
      stepTrafficAgents(agents, stepDt);
      // The player is not a traffic agent, so the follow step cannot
      // keep the unit from running into them while it still waits
      // behind them for a passing lane: hold a road gap behind a
      // player who is in (or near) its lane, exactly as it would a car.
      if (unit && player && Number.isFinite(player.s)) {
        const pLat = player.lat || 0;
        if (Math.abs((unit.occupiedLane ?? unit.lane) - pLat) <= 1.6) {
          const pSpeed = Math.abs(player.speed || 0);
          const wantGap = 4 + pSpeed * 0.9 + (unit.length + (player.length || 4.6)) / 2;
          const gapToPlayer = player.s - unit.s;
          if (gapToPlayer > 0 && gapToPlayer < wantGap) {
            unit.s = player.s - wantGap;
            unit.speed = Math.min(unit.speed, pSpeed);
          }
        }
      }
      for (const a of agents) {
        const rel = a.s - focusS;
        // The emergency unit recycles astern, and only once it is far
        // astern again (outrun) or far ahead (long past): the generic
        // -160 m rule would teleport it back every frame while it is
        // legitimately approaching from behind.
        const recycle = a.kind === 'emergency'
          ? (rel < -520 || rel > 1150)
          : (rel < -160 || rel > 1150);
        if (recycle) {
          // Recycle ahead of the player, clear of same-lane traffic —
          // except the emergency unit, which always comes from behind.
          a.s = a.kind === 'emergency'
            ? clearRespawnS(focusS - 320 - rng.range(0, 120), a, agents)
            : clearRespawnS(focusS + 650 + rng.range(0, 400), a, agents);
          a.speed = a.cruise;
          a.braking = false;
          a.hornT = 0; a.edgeT = 0;
          // A recycled bus re-arms its timetable from the new arclength
          // (buses.js) instead of dwelling at a stale stop behind it.
          if (a.kind === 'bus') { resetBusSchedule(a, seed); a.lane = BUS_LANE_M; a.doorK = 0; }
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
        // Emergency light bar (emergency.js): red and blue halves
        // strobing in alternation, readable from far astern at any hour.
        if (a.flashRedMat && a.flashBlueMat) {
          const flash = emergencyFlash(elapsedS + (a.beaconPhase || 0));
          a.flashRedMat.emissiveIntensity = 0.25 + 3.2 * flash.red;
          a.flashBlueMat.emissiveIntensity = 0.25 + 3.2 * flash.blue;
        }
        // Bus dwell picture (buses.js): the door slides rearward open
        // while the bus sits at its stop and the corner hazards flash,
        // so a following driver reads "stopped for passengers" rather
        // than a mysteriously halted wagon.
        if (a.kind === 'bus') {
          const doorTarget = (a.busState === 'dwell' || a.busDwelling) ? 1 : 0;
          a.doorK = a.doorK || 0;
          a.doorK += (doorTarget - a.doorK) * Math.min(1, stepDt * 5);
          if (a.door) a.door.position.z = (a.door.userData.baseZ || 0) + a.doorK * 1.02;
          if (a.hazardMat) {
            a.hazardMat.emissiveIntensity = doorTarget
              ? (Math.sin(elapsedS * 6 + (a.beaconPhase || 0)) > 0 ? 3.2 : 0.15)
              : 0.15;
          }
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
        // Cyclists weave as they pedal (cyclists.js): a gentle balance
        // sway, wobblier for a few seconds after a horn startles them.
        // The weave rides on top of the lane and the edge hug, then the
        // same verge clamp keeps rider and tyres on the tarmac.
        let weaveM = 0;
        if (a.kind === 'cyclist') {
          const pose = cyclistPose({
            t: elapsedS, phase: a.beaconPhase || 0, speedMps: a.speed,
            startled: (a.hornT || 0) > 0 || (a.edgeT || 0) > 0,
          });
          weaveM = pose.weaveM;
          a.group.rotation.z = pose.leanRad;
          if (a.pedalL && a.pedalR) {
            const swing = 0.55 * Math.sin(pose.pedalPhase);
            a.pedalL.rotation.x = swing;
            a.pedalR.rotation.x = -swing;
          }
        } else if (a.kind === 'horse') {
          // The four-beat walk (horses.js): legs swing on their own
          // phases, the body bobs and sways with them, the tail
          // swishes, and a horn-raised head comes up high — the
          // startled picture a following driver reads at a glance.
          const gait = horseGait({
            t: elapsedS, phase: a.beaconPhase || 0, speedMps: a.speed,
            startled: (a.hornT || 0) > 0 || (a.edgeT || 0) > 0,
          });
          a.group.rotation.z = gait.swayRad;
          if (a.bodyG) a.bodyG.position.y = gait.bobM;
          if (a.gaitLegs) {
            const L = gait.legs;
            a.gaitLegs[0].rotation.x = L.frontLeft;
            a.gaitLegs[1].rotation.x = L.frontRight;
            a.gaitLegs[2].rotation.x = L.hindLeft;
            a.gaitLegs[3].rotation.x = L.hindRight;
          }
          if (a.neckPivot) a.neckPivot.rotation.x = -gait.headRaise * 0.38;
          if (a.tailPivot) a.tailPivot.rotation.z = gait.tailSwish * 0.4;
        } else {
          a.group.rotation.z = 0;
        }
        const lane = Math.max(-hw * 0.68, Math.min(hw * 0.68,
          Math.sign(a.lane) * Math.min(Math.abs(a.lane), hw * 0.55) + edgeShift + weaveM));
        a.occupiedLane = lane; // snapshot lane = the lane actually occupied
        // Village speed humps are real ground for traffic too
        // (speedHumps.js): ride the ridge by the same profile the
        // player feels, flat for a bus over a short wheelbase.
        const humpHit = computeSpeedHump({
          s: a.s, lat: lane, halfWidth: hw, seed,
          vehicle: a.kind === 'bus' || a.kind === 'coach' ? 'coach'
            : a.kind === 'cyclist' || a.kind === 'horse' ? 'bike' : 'coupe',
        });
        a.group.position.set(
          smp.x + smp.rightX * lane,
          smp.y + 0.07 + (humpHit ? humpHit.riseM : 0),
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
