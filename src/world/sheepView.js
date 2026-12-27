// Blazeroads — sheep crossing view (three.js): the visible flock for
// the pure crossings in sheepCrossings.js — pooled woolly sheep posed
// from the tracker snapshots (road-space s/lat/state), ambling in a
// loose file when crossing, hurrying when startled, nibbling on the
// verge while they wait — plus the SHEEP CROSSING advance board on
// the approach verge. Sheep face -Z locally (like the vehicles); the
// snapshot heading is measured from road-forward toward road-right,
// which maps to rotation.y = roadHeading - heading (the contracts
// convention). Assemblies are created as crossings enter the
// streamed window and dropped (shared geometry/materials kept) as
// they leave it.
import * as THREE from 'three';

const POOL = 14;

function signTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 176;
  const g = cv.getContext('2d');
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 256, 176);
  g.strokeStyle = '#b91c1c';
  g.lineWidth = 12;
  g.strokeRect(6, 6, 244, 164);
  g.fillStyle = '#991b1b';
  g.textAlign = 'center';
  g.font = 'bold 42px sans-serif';
  g.fillText('SHEEP', 128, 68);
  g.fillText('CROSSING', 128, 114);
  g.font = 'bold 26px sans-serif';
  g.fillText('SLOW', 128, 152);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function std(color, roughness = 0.95) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
}
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// One sheep: a woolly cluster body, dark head on a neck pivot (so
// waiting sheep can dip to nibble), four legs on shoulder/hip pivots.
function createSheep() {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const wool = std(0xf2ead8);
  const dark = std(0x3b3128);
  const legMat = std(0x4a4038);

  const body = mesh(new THREE.SphereGeometry(0.55, 16, 12), wool, 0, 0.78, 0);
  body.scale.set(0.85, 0.8, 1.25);
  group.add(body);
  const shoulder = mesh(new THREE.SphereGeometry(0.42, 14, 10), wool, 0, 0.82, -0.42);
  shoulder.scale.set(0.9, 0.85, 1);
  group.add(shoulder);
  const rump = mesh(new THREE.SphereGeometry(0.4, 14, 10), wool, 0, 0.84, 0.42);
  rump.scale.set(0.88, 0.85, 1);
  group.add(rump);
  const topknot = mesh(new THREE.SphereGeometry(0.3, 12, 9), wool, 0, 1.12, -0.45);
  topknot.scale.set(1, 0.6, 1.1);
  group.add(topknot);

  const neck = new THREE.Group();
  neck.position.set(0, 0.92, -0.68);
  const head = mesh(new THREE.BoxGeometry(0.28, 0.3, 0.44), dark, 0, 0.1, -0.18);
  neck.add(head);
  const muzzle = mesh(new THREE.BoxGeometry(0.18, 0.18, 0.2), dark, 0, 0.02, -0.44);
  neck.add(muzzle);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.BoxGeometry(0.2, 0.07, 0.12), dark, sx * 0.22, 0.2, -0.08);
    ear.rotation.z = sx * -0.5;
    neck.add(ear);
    const eye = mesh(new THREE.SphereGeometry(0.032, 6, 5), std(0x14100c, 0.4), sx * 0.15, 0.14, -0.36);
    neck.add(eye);
  }
  group.add(neck);

  const tail = mesh(new THREE.SphereGeometry(0.16, 10, 8), wool, 0, 0.95, 0.72);
  group.add(tail);

  const legs = [];
  const legGeo = new THREE.CylinderGeometry(0.045, 0.035, 0.68, 7);
  legGeo.translate(0, -0.34, 0);
  for (const [lx, lz] of [[-0.2, -0.42], [0.2, -0.42], [-0.21, 0.45], [0.21, 0.45]]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.66, lz);
    pivot.add(mesh(legGeo, legMat, 0, 0, 0));
    group.add(pivot);
    legs.push(pivot);
  }
  return { group, wool, dark, neck, legs };
}

export function createSheepCrossings(scene) {
  const group = new THREE.Group();
  group.name = 'sheep-crossings';
  group.frustumCulled = false;
  scene.add(group);

  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const sh = createSheep();
    sh.group.visible = false;
    group.add(sh.group);
    pool.push({ ...sh, tintKey: '' });
  }

  // ---- advance boards (one assembly per crossing in the window) ----
  const steel = std(0x9aa3ab, 0.5);
  steel.metalness = 0.7;
  const boardMat = std(0xd8d3c3, 0.8);
  const faceMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });
  const signPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.6, 10);
  const boardGeo = new THREE.BoxGeometry(1.7, 1.15, 0.06);
  const faceGeo = new THREE.PlaneGeometry(1.64, 1.09);

  function createSign() {
    const g = new THREE.Group();
    g.add(mesh(signPostGeo, steel, -0.6, 1.3, 0), mesh(signPostGeo, steel, 0.6, 1.3, 0));
    const board = mesh(boardGeo, boardMat, 0, 2.15, 0);
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(0, 2.15, 0.04);
    g.add(board, face);
    return g;
  }

  const placed = new Map(); // crossing id -> sign group

  function update(snapshots, opts = {}) {
    const road = opts.road || null;
    const terrain = opts.terrain || null;
    const time = Number.isFinite(opts.time) ? opts.time : 0;
    const offworld = opts.location === 'offworld';
    const list = Array.isArray(snapshots) ? snapshots : [];

    // Sheep from the tracker snapshots (posed each frame).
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
      let hw = 3.6;
      try { hw = road.widthAt(a.s); } catch { /* keep default */ }
      const y = (Math.abs(a.lat) <= hw + 0.4 || !terrain || typeof terrain.heightAt !== 'function')
        ? smp.y : terrain.heightAt(x, z);

      const tintKey = offworld ? 'offworld' : 'hills';
      if (slot.tintKey !== tintKey) {
        slot.tintKey = tintKey;
        slot.wool.color.setHex(offworld ? 0xb9a8d8 : 0xf2ead8);
        slot.dark.color.setHex(offworld ? 0x4c3a5e : 0x3b3128);
      }

      const scatter = a.state === 'scatter';
      const crossing = a.state === 'crossing';
      const moving = scatter || crossing;
      const gait = a.phase + time * (scatter ? 11 : 6);
      const swing = scatter ? 0.7 : crossing ? 0.42 : 0;
      slot.legs[0].rotation.x = Math.sin(gait) * swing;
      slot.legs[3].rotation.x = Math.sin(gait) * swing;
      slot.legs[1].rotation.x = Math.sin(gait + Math.PI) * swing;
      slot.legs[2].rotation.x = Math.sin(gait + Math.PI) * swing;

      // Head: up and hurrying when moving, dipped to nibble while waiting.
      slot.neck.rotation.x = moving
        ? 0.15
        : 0.75 + Math.sin(time * 0.7 + a.phase * 3) * 0.14;

      const bob = moving ? Math.abs(Math.sin(gait)) * 0.045 : 0;
      slot.group.position.set(x, y + bob, z);
      slot.group.rotation.y = smp.heading - (a.heading || 0);
      slot.group.rotation.z = moving ? Math.sin(gait) * 0.04 : 0;
      const sc = a.scale || 1;
      slot.group.scale.set(sc, sc, sc);
      slot.group.visible = true;
    }

    // Advance boards for crossings in the streamed window.
    const crossings = Array.isArray(opts.crossings) ? opts.crossings : [];
    const wanted = new Set(crossings.map((c) => c && c.id));
    for (const [key, entry] of [...placed]) {
      if (!wanted.has(key)) { group.remove(entry); placed.delete(key); }
    }
    if (road && typeof road.sampleAt === 'function') {
      for (const c of crossings) {
        if (!c || placed.has(c.id)) continue;
        try {
          const signS = Math.max(0, c.sCross - 28);
          const smp = road.sampleAt(signS);
          let hw0 = 3.6;
          try { hw0 = road.widthAt(signS); } catch { /* default */ }
          const lat = hw0 + 2.0;
          const sign = createSign();
          sign.position.set(smp.x + smp.rightX * lat, smp.y, smp.z + smp.rightZ * lat);
          sign.rotation.y = smp.heading;
          group.add(sign);
          placed.set(c.id, sign);
        } catch { /* the sign is garnish; the flock is the feature */ }
      }
    }
  }

  function dispose() {
    for (const entry of placed.values()) group.remove(entry);
    placed.clear();
    group.traverse((o) => {
      o.geometry?.dispose?.();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose?.());
    });
    scene.remove(group);
  }

  return { group, update, dispose };
}
