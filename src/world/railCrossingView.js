// Blazeroads — railway level crossing view (three.js): the roadside
// picture for the pure crossings in railCrossings.js. Each crossing
// gets a ballast bed with twin rails and sleepers running off across
// the terrain, a plank deck flush with the tarmac, flashing-light
// signals with crossbucks guarding both approaches, striped barrier
// arms over each right-hand lane, and its freight train — locomotive
// plus wagons — rolling through on the timetable the pure module
// keeps. Assemblies are created as crossings enter the streamed
// window and dropped as they leave it; barrier arms, lamps and the
// train are re-posed every frame from trainStateAt(), so a long
// drive allocates nothing per frame.
import * as THREE from 'three';
import { trainStateAt, CROSSING_CAR_LEN_M, CROSSING_CAR_GAP_M } from './railCrossings.js';

const TRACK_HALF_M = 240;      // ballast runs this far each way
const TRACK_SEGMENTS = 20;     // …in segments that follow the ground
const TRAIN_Y = 0.42;          // rail-top height above the road surface
const WAGON_COLORS = [0x7a4a35, 0x4a5d68, 0x6b6f4e, 0x74553a, 0x5a4a5e, 0x3f5a52];

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }

export function createRailCrossings(scene) {
  const group = new THREE.Group();
  group.name = 'railCrossings';
  group.frustumCulled = false;
  scene.add(group);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c7, roughness: 0.35, metalness: 0.85 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.6, metalness: 0.6 });
  const ballastMat = new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 1, metalness: 0 });
  const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x4c3a28, roughness: 1, metalness: 0 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x6e5a44, roughness: 0.95, metalness: 0 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.6, metalness: 0 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.6, metalness: 0 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.55, metalness: 0.4 });
  const bogieMat = new THREE.MeshStandardMaterial({ color: 0x1e2126, roughness: 0.8, metalness: 0.3 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x141c26, roughness: 0.15, metalness: 0.6 });

  const segGeo = new THREE.BoxGeometry(TRACK_HALF_M * 2 / TRACK_SEGMENTS + 0.4, 0.2, 4.4);
  const railGeo = new THREE.BoxGeometry(TRACK_HALF_M * 2 / TRACK_SEGMENTS + 0.4, 0.16, 0.13);
  const sleeperGeo = new THREE.BoxGeometry(0.55, 0.1, 2.5);
  const deckGeo = new THREE.BoxGeometry(5.4, 0.16, 1); // Z scaled per crossing
  const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 3.9, 10);
  const bladeGeo = new THREE.BoxGeometry(1.7, 0.2, 0.045);
  const housingGeo = new THREE.BoxGeometry(0.95, 0.5, 0.28);
  const lampGeo = new THREE.SphereGeometry(0.13, 12, 10);
  const bellGeo = new THREE.BoxGeometry(0.34, 0.42, 0.2);
  const armSegGeo = new THREE.BoxGeometry(1, 0.24, 0.06); // X scaled per segment
  const counterGeo = new THREE.BoxGeometry(0.5, 0.5, 0.35);
  const pivotGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.4, 10);
  const wagonGeo = new THREE.BoxGeometry(CROSSING_CAR_LEN_M - 0.6, 2.7, 2.9);
  const bogieGeo = new THREE.BoxGeometry(2.6, 0.7, 2.3);
  const cabGeo = new THREE.BoxGeometry(3.4, 1.1, 2.7);
  const noseGeo = new THREE.BoxGeometry(4.2, 1.5, 2.7);
  const stripeGeo = new THREE.BoxGeometry(CROSSING_CAR_LEN_M - 0.5, 0.5, 2.96);
  const headlampGeo = new THREE.SphereGeometry(0.22, 10, 8);
  const signalBaseGeo = new THREE.BoxGeometry(0.7, 0.18, 0.7);
  const cabGlassGeo = new THREE.BoxGeometry(3.0, 0.65, 2.74);
  const wagonTopGeo = new THREE.BoxGeometry(CROSSING_CAR_LEN_M - 0.4, 0.3, 3.0);

  function mesh(geo, mat, x, y, z, parent) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // One flashing-light signal: post, crossbuck blades, twin-lamp
  // housing and a bell box, lamps facing local +Z (the traffic it
  // guards against). Lamp materials are per-assembly so each
  // crossing flashes on its own clock.
  function createSignal(mats) {
    const g = new THREE.Group();
    mesh(postGeo, darkSteelMat, 0, 1.95, 0, g);
    mesh(signalBaseGeo, darkSteelMat, 0, 0.09, 0, g);
    for (const dir of [-1, 1]) {
      const blade = mesh(bladeGeo, whiteMat, 0, 3.55, 0, g);
      blade.rotation.z = dir * 0.62;
    }
    mesh(housingGeo, housingMat, 0, 2.72, 0, g);
    mesh(bellGeo, steelMat, 0.34, 3.05, 0.05, g);
    const lampMatA = new THREE.MeshStandardMaterial({
      color: 0x3a0d0d, emissive: 0xff2a1e, emissiveIntensity: 0, roughness: 0.4,
    });
    const lampMatB = lampMatA.clone();
    mats.push(lampMatA, lampMatB);
    mesh(lampGeo, lampMatA, -0.24, 2.72, 0.17, g).castShadow = false;
    mesh(lampGeo, lampMatB, 0.24, 2.72, 0.17, g).castShadow = false;
    return { group: g, lampMatA, lampMatB };
  }

  // Striped barrier arm pivoting at the signal post; `sign` is the
  // lateral side (+1 arm reaches in −X, −1 reaches in +X).
  function createBarrier(sign, armLenM, mats) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 1.18, 0.28);
    const drum = mesh(pivotGeo, redMat, 0, 0, 0, pivot);
    drum.rotation.x = Math.PI / 2;
    const counter = mesh(counterGeo, darkSteelMat, sign * 0.55, 0, 0, pivot);
    counter.castShadow = true;
    const segs = Math.max(3, Math.round(armLenM / 0.9));
    const segLen = armLenM / segs;
    for (let i = 0; i < segs; i++) {
      const seg = new THREE.Mesh(armSegGeo, i % 2 ? redMat : whiteMat);
      seg.scale.x = segLen + 0.02;
      seg.position.set(-sign * (segLen / 2 + i * segLen), 0, 0);
      seg.castShadow = true;
      pivot.add(seg);
    }
    // One warning light mid-arm.
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0x3a0d0d, emissive: 0xff2a1e, emissiveIntensity: 0, roughness: 0.4,
    });
    mats.push(lampMat);
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(-sign * armLenM * 0.55, 0.22, 0);
    pivot.add(lamp);
    return { pivot, sign, lampMat };
  }

  function createLoco(color, mats) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe8b13a, roughness: 0.5, metalness: 0.2 });
    mats.push(bodyMat, stripeMat);
    mesh(wagonGeo, bodyMat, 0, 2.05, 0, g);
    mesh(stripeGeo, stripeMat, 0, 1.35, 0, g).castShadow = false;
    mesh(cabGeo, bodyMat, -3.4, 3.85, 0, g);
    mesh(cabGlassGeo, glassMat, -3.4, 4.05, 0, g).castShadow = false;
    mesh(noseGeo, bodyMat, 4.6, 1.85, 0, g);
    for (const x of [-4.6, 4.6]) mesh(bogieGeo, bogieMat, x, 0.5, 0, g);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0x444022, emissive: 0xffdf9e, emissiveIntensity: 2.4, roughness: 0.4,
    });
    mats.push(lampMat);
    const lamp = new THREE.Mesh(headlampGeo, lampMat);
    lamp.position.set(6.8, 2.5, 0);
    g.add(lamp);
    return g;
  }

  function createWagon(color, mats) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.25 });
    mats.push(bodyMat);
    mesh(wagonGeo, bodyMat, 0, 2.15, 0, g);
    mesh(wagonTopGeo, bogieMat, 0, 3.62, 0, g);
    for (const x of [-4.6, 4.6]) mesh(bogieGeo, bogieMat, x, 0.5, 0, g);
    return g;
  }

  function placeAssembly(crossing, road, terrain) {
    const mats = [];
    const smp = road.sampleAt(crossing.s);
    let hw = 3.6;
    try { hw = road.widthAt(crossing.s); } catch { /* default */ }
    const g = new THREE.Group();
    g.position.set(smp.x, smp.y, smp.z);
    g.rotation.y = smp.heading;

    // Ballast + rails, segmented so the bed climbs and dips with the
    // ground away from the road instead of floating or burying.
    const segLen = TRACK_HALF_M * 2 / TRACK_SEGMENTS;
    for (let i = 0; i < TRACK_SEGMENTS; i++) {
      const xOff = -TRACK_HALF_M + (i + 0.5) * segLen;
      const wx = smp.x + smp.rightX * xOff;
      const wz = smp.z + smp.rightZ * xOff;
      let groundY = smp.y;
      if (terrain && typeof terrain.heightAt === 'function') {
        try { groundY = terrain.heightAt(wx, wz); } catch { /* road height */ }
      }
      const blend = clamp((Math.abs(xOff) - 10) / 55, 0, 1);
      const y = lerp(smp.y, groundY, blend);
      mesh(segGeo, ballastMat, xOff, y - smp.y + 0.02, 0, g).castShadow = false;
      for (const z of [-0.75, 0.75]) {
        mesh(railGeo, steelMat, xOff, y - smp.y + 0.19, z, g).castShadow = false;
      }
      if (Math.abs(xOff) < 38) {
        for (let sx = xOff - segLen / 2 + 1; sx < xOff + segLen / 2; sx += 2) {
          mesh(sleeperGeo, sleeperMat, sx, y - smp.y + 0.13, 0, g).castShadow = false;
        }
      }
    }

    // Plank deck flush with the tarmac across the road.
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.scale.z = hw * 2 + 2.6;
    deck.position.set(0, -0.02, 0);
    deck.receiveShadow = true;
    g.add(deck);

    // Signals + barriers on both approaches, each guarding its own
    // right-hand lane (local +Z is back down the road).
    const lamps = [];
    const barriers = [];
    const armLen = hw + 1.7;
    for (const side of [1, -1]) {
      const sig = createSignal(mats);
      sig.group.position.set(side * (hw + 1.8), 0, side * 11);
      if (side < 0) sig.group.rotation.y = Math.PI;
      g.add(sig.group);
      lamps.push(sig);
      const barrier = createBarrier(side, armLen, mats);
      barrier.pivot.position.x = side * (hw + 1.8);
      barrier.pivot.position.z = side * 11 + (side > 0 ? -0.4 : 0.4);
      g.add(barrier.pivot);
      barriers.push(barrier);
    }

    // The train: locomotive first (front toward travel), then wagons.
    const train = new THREE.Group();
    train.position.y = TRAIN_Y;
    const cars = [];
    const paletteSeed = Math.abs(Math.floor(crossing.bucket * 2.7 + crossing.trainCars)) % WAGON_COLORS.length;
    const loco = createLoco(0x8c3b2e, mats);
    if (crossing.trackDir < 0) loco.rotation.y = Math.PI;
    train.add(loco);
    cars.push(loco);
    for (let i = 1; i < crossing.trainCars; i++) {
      const wagon = createWagon(WAGON_COLORS[(paletteSeed + i) % WAGON_COLORS.length], mats);
      train.add(wagon);
      cars.push(wagon);
    }
    train.visible = false;
    g.add(train);

    return { group: g, crossing, lamps, barriers, train, cars, mats };
  }

  const placed = new Map(); // crossing id -> assembly record

  function drop(record) {
    group.remove(record.group);
    for (const m of record.mats) m.dispose();
  }

  function update(crossings, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(crossings) ? crossings : [];
    const timeS = Number.isFinite(opts.timeS) ? opts.timeS : 0;
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, r] of [...placed]) { drop(r); placed.delete(id); }
      return;
    }
    const wanted = new Set(list.map((c) => c && c.id));
    for (const [id, r] of [...placed]) {
      if (!wanted.has(id)) { drop(r); placed.delete(id); }
    }
    for (const c of list) {
      if (!c || placed.has(c.id)) continue;
      let record = null;
      try { record = placeAssembly(c, road, opts.terrain || null); } catch { record = null; }
      if (!record) continue;
      group.add(record.group);
      placed.set(c.id, record);
    }
    // Pose barriers, lamps and train from the timetable.
    for (const record of placed.values()) {
      const st = trainStateAt(record.crossing, timeS);
      const raise = (1 - st.barrier) * 1.42;
      for (const b of record.barriers) {
        b.pivot.rotation.z = b.sign > 0 ? -raise : raise;
        b.lampMat.emissiveIntensity = st.lights && st.lampA ? 3.2 : 0;
      }
      for (const sig of record.lamps) {
        sig.lampMatA.emissiveIntensity = st.lights && st.lampA ? 3.5 : 0;
        sig.lampMatB.emissiveIntensity = st.lights && !st.lampA ? 3.5 : 0;
      }
      const showTrain = st.trainVisible && st.trainHeadOffsetM != null;
      record.train.visible = showTrain;
      if (showTrain) {
        const dir = record.crossing.trackDir > 0 ? 1 : -1;
        const head = st.trainHeadOffsetM;
        record.cars.forEach((car, i) => {
          car.position.x = dir * (head - i * (CROSSING_CAR_LEN_M + CROSSING_CAR_GAP_M)
            - CROSSING_CAR_LEN_M / 2);
        });
      }
    }
  }

  function dispose() {
    for (const r of placed.values()) drop(r);
    placed.clear();
    for (const geo of [segGeo, railGeo, sleeperGeo, deckGeo, postGeo, bladeGeo, housingGeo,
      lampGeo, bellGeo, armSegGeo, counterGeo, pivotGeo, wagonGeo, bogieGeo, cabGeo,
      noseGeo, stripeGeo, headlampGeo, signalBaseGeo, cabGlassGeo, wagonTopGeo]) geo.dispose();
    for (const m of [steelMat, darkSteelMat, ballastMat, sleeperMat, deckMat, whiteMat,
      redMat, housingMat, bogieMat, glassMat]) m.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
