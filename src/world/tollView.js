// Blazeroads — toll plaza view (three.js): the roadside picture
// for the pure tolls in tolls.js — a booth cabin on the right
// verge with its window at the stop line, a red-and-white striped
// barrier arm across the full width of the tarmac on its machine
// at the right verge (resting on a post at the left), a gantry
// sign overhead on the approach, and a stop line painted across
// the lane. Offworld the same furniture reads as a transit gate:
// pale pylons, glowing scanner lamps and a cyan sign. Assemblies
// are created as plazas enter the streamed window and dropped as
// they leave it; the arm and lamps are re-posed every frame from
// the tracker snapshot (barrier 1 = down, 0 = raised), so a long
// drive allocates nothing per frame.
import * as THREE from 'three';

function signTexture(lines, bg, fg) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 144;
  const g = cv.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 144);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 128);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 52px sans-serif';
  g.fillText(lines[0], 256, lines.length > 1 ? 52 : 72);
  if (lines.length > 1) {
    g.font = 'bold 34px sans-serif';
    g.fillText(lines[1], 256, 104);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTollPlazas(scene) {
  const group = new THREE.Group();
  group.name = 'toll-plazas';
  group.frustumCulled = false;
  scene.add(group);

  const boothMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.75, metalness: 0.05 });
  const boothDarkMat = new THREE.MeshStandardMaterial({ color: 0x3c4650, roughness: 0.6, metalness: 0.3 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8c4a34, roughness: 0.8, metalness: 0.05 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x18222c, roughness: 0.12, metalness: 0.7 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.4, metalness: 0.8 });
  const machineMat = new THREE.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.55, metalness: 0.25 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.6, metalness: 0 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.55, metalness: 0.1 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4b5157, roughness: 0.6, metalness: 0.6 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf5f2e8, roughness: 0.9, metalness: 0 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x6e6a60, roughness: 0.95, metalness: 0 });

  const texHills = signTexture(['TOLL', 'STOP · PAY HERE'], '#22543d', '#f2f7ee');
  const texGate = signTexture(['TRANSIT GATE', 'STOP · SCAN HERE'], '#173a4d', '#aee9ff');
  const faceMatHills = new THREE.MeshStandardMaterial({ map: texHills, roughness: 0.5, metalness: 0.05 });
  const faceMatGate = new THREE.MeshStandardMaterial({
    map: texGate, roughness: 0.45, metalness: 0.05,
    emissive: 0x2a7ea6, emissiveMap: texGate, emissiveIntensity: 0.55,
  });

  const boothGeo = new THREE.BoxGeometry(2.0, 2.5, 3.2);
  const boothSkirtGeo = new THREE.BoxGeometry(2.2, 0.35, 3.4);
  const roofGeo = new THREE.BoxGeometry(2.7, 0.18, 3.9);
  const windowGeo = new THREE.BoxGeometry(0.08, 0.85, 1.5);
  const machineGeo = new THREE.BoxGeometry(0.65, 1.15, 0.65);
  const pivotDrumGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.5, 12);
  const armSegGeo = new THREE.BoxGeometry(1, 0.26, 0.07); // X scaled per segment
  const tipPostGeo = new THREE.BoxGeometry(0.22, 1.18, 0.22);
  const lampGeo = new THREE.SphereGeometry(0.11, 12, 10);
  const lampHousingGeo = new THREE.BoxGeometry(0.24, 0.62, 0.18);
  const gantryPostGeo = new THREE.CylinderGeometry(0.11, 0.13, 5.4, 10);
  const gantryBeamGeo = new THREE.BoxGeometry(1, 0.3, 0.24); // X scaled to span
  const signBoardGeo = new THREE.BoxGeometry(4.6, 1.3, 0.1);
  const signFaceGeo = new THREE.PlaneGeometry(4.5, 1.26);
  const stopLineGeo = new THREE.BoxGeometry(1, 0.025, 0.5); // X scaled to span
  const islandGeo = new THREE.BoxGeometry(2.6, 0.14, 4.6);

  function mesh(geo, mat, x, y, z, parent) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // Striped warning lamps on the barrier machine: red while the
  // arm is down or paying, amber while it moves, green once open.
  // Materials are per-assembly, like the crossing signals.
  function createLampMats(mats) {
    const mk = (emissive) => {
      const m = new THREE.MeshStandardMaterial({
        color: 0x201a14, emissive, emissiveIntensity: 0, roughness: 0.4,
      });
      mats.push(m);
      return m;
    };
    return { red: mk(0xff2a1e), amber: mk(0xffb02e), green: mk(0x2eff7a) };
  }

  function placeAssembly(plaza, road) {
    const mats = [];
    const lampMats = createLampMats(mats);
    let hw = 3.6;
    try { hw = road.widthAt(plaza.s); } catch { /* default */ }
    if (!Number.isFinite(hw) || hw <= 0.6) hw = 3.6;
    const root = new THREE.Group();

    // --- Booth on the right verge, window beside the stop line ---
    try {
      const smp = road.sampleAt(plaza.stopS);
      const booth = new THREE.Group();
      booth.position.set(
        smp.x + smp.rightX * (hw + 2.1), smp.y, smp.z + smp.rightZ * (hw + 2.1),
      );
      booth.rotation.y = smp.heading;
      const island = mesh(islandGeo, padMat, 0, 0.07, 0, booth);
      island.castShadow = false;
      mesh(boothSkirtGeo, boothDarkMat, 0, 0.3, 0, booth);
      mesh(boothGeo, boothMat, 0, 1.72, 0, booth);
      mesh(roofGeo, roofMat, 0, 3.06, 0, booth);
      // The serving window faces the stopped driver (local -X).
      const win = mesh(windowGeo, glassMat, -1.02, 1.95, 0, booth);
      win.castShadow = false;
      mesh(windowGeo, glassMat, 0, 1.95, 1.62, booth).rotation.y = Math.PI / 2;
      root.add(booth);
    } catch { /* booth is garnish; the arm is the feature */ }

    // --- Barrier machine + striped arm at the barrier line ---
    let pivot = null;
    try {
      const smp = road.sampleAt(plaza.s);
      const rig = new THREE.Group();
      rig.position.set(smp.x, smp.y, smp.z);
      rig.rotation.y = smp.heading;
      mesh(machineGeo, machineMat, hw + 0.95, 0.58, 0, rig);
      // Signal head on the machine, facing back at the driver.
      const head = new THREE.Group();
      head.position.set(hw + 0.95, 1.62, 0.42);
      mesh(lampHousingGeo, postMat, 0, 0, 0, head).castShadow = false;
      const lampR = new THREE.Mesh(lampGeo, lampMats.red);
      lampR.position.set(0, 0.19, 0.12); lampR.castShadow = false; head.add(lampR);
      const lampA = new THREE.Mesh(lampGeo, lampMats.amber);
      lampA.position.set(0, 0, 0.12); lampA.castShadow = false; head.add(lampA);
      const lampG = new THREE.Mesh(lampGeo, lampMats.green);
      lampG.position.set(0, -0.19, 0.12); lampG.castShadow = false; head.add(lampG);
      rig.add(head);
      mesh(tipPostGeo, postMat, -(hw + 0.95), 0.59, 0, rig);

      pivot = new THREE.Group();
      pivot.position.set(hw + 0.95, 1.18, 0);
      const drum = mesh(pivotDrumGeo, postMat, 0, 0, 0, pivot);
      drum.rotation.x = Math.PI / 2;
      const armLen = hw * 2 + 1.9;
      const segs = Math.max(4, Math.round(armLen / 0.9));
      const segLen = armLen / segs;
      for (let i = 0; i < segs; i++) {
        const seg = new THREE.Mesh(armSegGeo, i % 2 ? whiteMat : redMat);
        seg.scale.x = segLen + 0.02;
        seg.position.set(-(segLen / 2 + i * segLen), 0, 0);
        seg.castShadow = true;
        pivot.add(seg);
      }
      // One warning lamp mid-arm, lit while the arm is down.
      const armLampMat = new THREE.MeshStandardMaterial({
        color: 0x201a14, emissive: 0xff2a1e, emissiveIntensity: 0, roughness: 0.4,
      });
      mats.push(armLampMat);
      const armLamp = new THREE.Mesh(lampGeo, armLampMat);
      armLamp.position.set(-armLen * 0.5, 0.24, 0);
      armLamp.castShadow = false;
      pivot.add(armLamp);
      rig.add(pivot);
      root.add(rig);

      // Stop line across the lane at the booth window.
      const smpStop = road.sampleAt(plaza.stopS);
      const line = new THREE.Mesh(stopLineGeo, lineMat);
      line.position.set(smpStop.x, smpStop.y + 0.03, smpStop.z);
      line.rotation.y = smpStop.heading;
      line.scale.x = hw * 2 + 0.4;
      line.receiveShadow = true;
      root.add(line);
    } catch { /* arm is the feature, but a failed sample draws nothing */ }

    // --- Approach gantry with the toll sign overhead ---
    const faces = [];
    try {
      const gantryS = Math.max(0, plaza.s - 17);
      const smp = road.sampleAt(gantryS);
      const rig = new THREE.Group();
      rig.position.set(smp.x, smp.y, smp.z);
      rig.rotation.y = smp.heading;
      for (const side of [-1, 1]) {
        mesh(gantryPostGeo, steelMat, side * (hw + 1.1), 2.7, 0, rig);
      }
      const beam = new THREE.Mesh(gantryBeamGeo, steelMat);
      beam.position.set(0, 5.35, 0);
      beam.scale.x = hw * 2 + 2.4;
      beam.castShadow = true;
      rig.add(beam);
      mesh(signBoardGeo, postMat, 0, 4.45, 0, rig);
      for (const mat of [faceMatHills, faceMatGate]) {
        const face = new THREE.Mesh(signFaceGeo, mat);
        face.position.set(0, 4.45, 0.07); // faces local +Z: back at the driver
        rig.add(face);
        faces.push(face);
      }
      root.add(rig);
    } catch { /* gantry is garnish */ }

    return { group: root, plaza, pivot, lampMats, faces, mats, armLampMat: pivot ? mats[mats.length - 1] : null };
  }

  const placed = new Map(); // plaza id -> assembly record

  function drop(record) {
    group.remove(record.group);
    for (const m of record.mats) m.dispose();
  }

  function update(plazas, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(plazas) ? plazas : [];
    const activeId = opts.activeId || null;
    const activeBarrier = Number.isFinite(opts.barrier) ? opts.barrier : 1;
    const activePhase = opts.phase || 'idle';
    const offworld = opts.location === 'offworld';
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, r] of [...placed]) { drop(r); placed.delete(id); }
      return;
    }
    const wanted = new Set(list.map((p) => p && p.id));
    for (const [id, r] of [...placed]) {
      if (!wanted.has(id)) { drop(r); placed.delete(id); }
    }
    for (const plaza of list) {
      if (!plaza || placed.has(plaza.id)) continue;
      let record = null;
      try { record = placeAssembly(plaza, road); } catch { record = null; }
      if (!record) continue;
      group.add(record.group);
      placed.set(plaza.id, record);
    }
    for (const record of placed.values()) {
      const isActive = record.plaza.id === activeId;
      const barrier = isActive ? activeBarrier : 1;
      const phase = isActive ? activePhase : 'idle';
      if (record.pivot) {
        // Arm reaches in local -X from the right verge; raising it
        // rotates the tip up toward +Y.
        record.pivot.rotation.z = -(1 - barrier) * 1.42;
      }
      const moving = phase === 'opening' || phase === 'passed';
      record.lampMats.red.emissiveIntensity = !moving && barrier > 0.05 ? 3.2 : 0;
      record.lampMats.amber.emissiveIntensity = moving && barrier > 0.05 && barrier < 0.95 ? 3.0 : 0;
      record.lampMats.green.emissiveIntensity = barrier <= 0.05 ? 3.0 : 0;
      if (record.armLampMat) record.armLampMat.emissiveIntensity = barrier > 0.5 ? 2.6 : 0;
      record.faces.forEach((face, i) => {
        face.visible = offworld ? i === 1 : i === 0;
      });
    }
  }

  function dispose() {
    for (const r of placed.values()) drop(r);
    placed.clear();
    texHills.dispose(); texGate.dispose();
    faceMatHills.dispose(); faceMatGate.dispose();
    for (const m of [boothMat, boothDarkMat, roofMat, glassMat, steelMat, machineMat,
      whiteMat, redMat, postMat, lineMat, padMat]) m.dispose();
    for (const geo of [boothGeo, boothSkirtGeo, roofGeo, windowGeo, machineGeo, pivotDrumGeo,
      armSegGeo, tipPostGeo, lampGeo, lampHousingGeo, gantryPostGeo, gantryBeamGeo,
      signBoardGeo, signFaceGeo, stopLineGeo, islandGeo]) geo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
