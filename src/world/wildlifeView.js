// Blazeroads — wildlife view (three.js): pooled low-poly herds rendered
// from the pure tracker snapshots in wildlife.js (road-space s/lat/state).
// Animals face -Z locally (like the vehicles); the snapshot heading is
// measured from road-forward toward road-right, which maps to
// rotation.y = roadHeading - heading under the contracts convention
// (forward = (-sinθ, -cosθ), right = (cosθ, -sinθ)). Grazing animals dip
// their heads and stand still, alert ones face the road head-up, and
// fleeing ones gallop — legs swinging in diagonal pairs, bodies bobbing —
// away from the verge. Deer (hills) and taller, violet-coated grazers
// (offworld) share one pooled rig; coat tint follows season/species.
import * as THREE from 'three';

const POOL = 18;

const COATS = {
  deer: { spring: 0x9c7448, summer: 0xa87c4c, autumn: 0xa56334, winter: 0xbfb09a },
  grazer: { spring: 0x7d7195, summer: 0x857aa3, autumn: 0x8d7690, winter: 0xa9a3bc },
};

function std(color, roughness = 0.9) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
}
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// One quadruped: legs pivot at the shoulder/hip, the head group pivots at
// the neck so grazing is a pitch, not a teleport.
function createAnimal() {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const coat = std(0x9c7448);
  const cream = std(0xe8dcc4);
  const dark = std(0x2e2620);

  const body = mesh(new THREE.SphereGeometry(0.62, 18, 12), coat, 0, 1.08, 0);
  body.scale.set(0.72, 0.78, 1.35);
  group.add(body);
  const chest = mesh(new THREE.SphereGeometry(0.42, 14, 10), coat, 0, 1.12, -0.62);
  chest.scale.set(0.85, 0.95, 1);
  group.add(chest);
  const belly = mesh(new THREE.SphereGeometry(0.5, 14, 10), cream, 0, 0.95, 0.05);
  belly.scale.set(0.62, 0.62, 1.25);
  group.add(belly);

  // Neck + head (pitch group at the withers).
  const neck = new THREE.Group();
  neck.position.set(0, 1.32, -0.78);
  const neckMesh = mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.62, 10), coat, 0, 0.22, -0.1);
  neckMesh.rotation.x = 0.5;
  neck.add(neckMesh);
  const head = mesh(new THREE.BoxGeometry(0.3, 0.34, 0.52), coat, 0, 0.5, -0.34);
  head.rotation.x = 0.35;
  neck.add(head);
  const muzzle = mesh(new THREE.BoxGeometry(0.2, 0.2, 0.26), cream, 0, 0.38, -0.62);
  neck.add(muzzle);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.09, 0.3, 6), coat, sx * 0.24, 0.62, -0.2);
    ear.rotation.z = sx * -0.7;
    neck.add(ear);
    const eye = mesh(new THREE.SphereGeometry(0.035, 6, 5), dark, sx * 0.17, 0.52, -0.52);
    neck.add(eye);
  }
  // Deer antlers (small, two tines) — hidden on grazers.
  const antlers = new THREE.Group();
  for (const sx of [-1, 1]) {
    const main = mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.44, 5), cream, sx * 0.14, 0.82, -0.22);
    main.rotation.z = sx * -0.35;
    main.rotation.x = -0.25;
    antlers.add(main);
    const tine = mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.22, 5), cream, sx * 0.2, 0.92, -0.3);
    tine.rotation.z = sx * -0.9;
    antlers.add(tine);
  }
  neck.add(antlers);
  // Grazer horns: pale crescents sweeping back — hidden on deer.
  const horns = new THREE.Group();
  for (const sx of [-1, 1]) {
    const hornGeo = new THREE.TorusGeometry(0.22, 0.035, 6, 10, Math.PI * 0.9);
    const horn = mesh(hornGeo, cream, sx * 0.2, 0.66, -0.16);
    horn.rotation.set(0.4, sx * 0.5, sx * 2.2);
    horns.add(horn);
  }
  horns.visible = false;
  neck.add(horns);
  group.add(neck);

  // Tail.
  const tail = mesh(new THREE.ConeGeometry(0.09, 0.42, 6), cream, 0, 1.28, 0.82);
  tail.rotation.x = 2.6;
  group.add(tail);

  // Legs: pivot groups at the top so rotation.x swings the hoof fore/aft.
  const legs = [];
  const legGeo = new THREE.CylinderGeometry(0.055, 0.04, 0.92, 7);
  legGeo.translate(0, -0.46, 0);
  for (const [lx, lz] of [[-0.24, -0.55], [0.24, -0.55], [-0.26, 0.6], [0.26, 0.6]]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 1.0, lz);
    const leg = mesh(legGeo, coat, 0, 0, 0);
    const hoof = mesh(new THREE.BoxGeometry(0.11, 0.09, 0.16), dark, 0, -0.9, -0.02);
    pivot.add(leg, hoof);
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, coat, neck, legs, antlers, horns };
}

export function createWildlife(scene) {
  const group = new THREE.Group();
  group.name = 'wildlife';
  group.frustumCulled = false;
  scene.add(group);
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const a = createAnimal();
    a.group.visible = false;
    group.add(a.group);
    pool.push({ ...a, slot: i, tintKey: '' });
  }

  function update(snapshots, opts = {}) {
    const road = opts.road || null;
    const terrain = opts.terrain || null;
    const season = COATS.deer[opts.season] ? opts.season : 'summer';
    const time = Number.isFinite(opts.time) ? opts.time : 0;
    const list = Array.isArray(snapshots) ? snapshots : [];

    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      const a = list[i];
      if (!a || !road || typeof road.sampleAt !== 'function') {
        slot.group.visible = false;
        continue;
      }
      const smp = road.sampleAt(a.s);
      const x = smp.x + smp.rightX * a.lat;
      const z = smp.z + smp.rightZ * a.lat;
      let y;
      let hw = 3.6;
      try { hw = road.widthAt(a.s); } catch { /* keep default */ }
      if (Math.abs(a.lat) <= hw + 0.4 || !terrain || typeof terrain.heightAt !== 'function') {
        y = smp.y;
      } else {
        y = terrain.heightAt(x, z);
      }
      const grazer = a.species === 'grazer';
      const tintKey = `${a.species}:${season}`;
      if (slot.tintKey !== tintKey) {
        slot.tintKey = tintKey;
        slot.coat.color.setHex(COATS[grazer ? 'grazer' : 'deer'][season]);
      }
      slot.antlers.visible = !grazer && i % 2 === 0;
      slot.horns.visible = grazer;

      const fleeing = a.state === 'flee';
      const alert = a.state === 'alert';
      const gait = a.phase + time * (fleeing ? 11 : 0);
      const swing = fleeing ? 0.75 : 0;
      slot.legs[0].rotation.x = Math.sin(gait) * swing;
      slot.legs[3].rotation.x = Math.sin(gait) * swing;
      slot.legs[1].rotation.x = Math.sin(gait + Math.PI) * swing;
      slot.legs[2].rotation.x = Math.sin(gait + Math.PI) * swing;

      // Head: dipped and bobbing while grazing, up and watching on alert/flee.
      slot.neck.rotation.x = fleeing || alert
        ? 0.12
        : -0.95 + Math.sin(time * 0.6 + a.phase * 3) * 0.18;

      const bob = fleeing ? Math.abs(Math.sin(gait)) * 0.09 : 0;
      slot.group.position.set(x, y + bob, z);
      slot.group.rotation.y = smp.heading - (a.heading || 0);
      slot.group.rotation.x = fleeing ? -0.06 : 0;
      const sc = (a.scale || 1) * (grazer ? 1.3 : 1);
      slot.group.scale.set(sc * (grazer ? 1.12 : 1), sc * (grazer ? 1.32 : 1), sc * (grazer ? 1.12 : 1));
      slot.group.visible = true;
    }
  }

  function dispose() {
    group.traverse((o) => {
      o.geometry?.dispose?.();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose?.());
    });
    scene.remove(group);
  }

  return { group, update, dispose };
}
