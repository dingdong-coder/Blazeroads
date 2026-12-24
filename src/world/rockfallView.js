// Blazeroads — rockfall view (three.js): the roadside picture for the
// pure zones in rockfall.js. Each zone gets a yellow FALLING ROCKS
// board on its hill verge, a scree slope rising from the shoulder,
// a scatter of fallen stones at its foot, and its scheduled stones
// still on the face — which let go and drop to the shoulder as the
// car closes in (progress from rockFallProgress, the same number the
// HUD and tracker read). Assemblies are created as zones enter the
// streamed window and dropped (shared geometry/materials kept) as
// they leave it, so a long drive allocates nothing per frame. Stones
// resting on or beside the tarmac are solid: getObstacles() reports
// them, and any scheduled stone once it has landed, to
// propCollision.js like any other roadside boulder.
import * as THREE from 'three';
import { rockFallProgress, ROCKFALL_DROP_M } from './rockfall.js';

function signTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 192;
  const g = cv.getContext('2d');
  g.fillStyle = '#f7f3e6';
  g.fillRect(0, 0, 256, 192);
  g.strokeStyle = '#22262b';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 248, 184);
  g.fillStyle = '#f2c41c';
  g.beginPath();
  g.moveTo(70, 22); g.lineTo(122, 22); g.lineTo(148, 66); g.lineTo(96, 66);
  g.closePath(); g.fill();
  g.strokeStyle = '#22262b';
  g.lineWidth = 5; g.stroke();
  // Falling stones: bouncing dots down a slope line.
  g.fillStyle = '#22262b';
  g.beginPath(); g.arc(112, 38, 6, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(104, 54, 5, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(96, 68, 6, 0, Math.PI * 2); g.fill();
  g.font = 'bold 30px sans-serif';
  g.textAlign = 'center';
  g.fillText('FALLING', 128, 112);
  g.fillText('ROCKS', 128, 146);
  g.font = 'bold 22px sans-serif';
  g.fillText('SLOW DOWN', 128, 176);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRockfalls(scene) {
  const group = new THREE.Group();
  group.name = 'rockfalls';
  group.frustumCulled = false;
  scene.add(group);

  const steel = new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.55, metalness: 0.65 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, roughness: 0.8, metalness: 0.05 });
  const signMat = new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.55, metalness: 0 });
  const screeMat = new THREE.MeshStandardMaterial({ color: 0x8a7a63, roughness: 1, metalness: 0 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7d7468, roughness: 0.95, metalness: 0.02, flatShading: true });
  const faceMat = new THREE.MeshStandardMaterial({ color: 0x6e6252, roughness: 1, metalness: 0, flatShading: true });

  const postGeo = new THREE.BoxGeometry(0.09, 2.6, 0.09);
  const boardGeo = new THREE.BoxGeometry(2.2, 1.65, 0.07);
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _sc = new THREE.Vector3();

  function placeInfo(road, terrain, s, lat) {
    const smp = road.sampleAt(s);
    const x = smp.x + smp.rightX * lat;
    const z = smp.z + smp.rightZ * lat;
    let y = smp.y;
    if (terrain && typeof terrain.heightAt === 'function') {
      try { y = terrain.heightAt(x, z); } catch { /* road height */ }
    }
    return { x, y, roadY: smp.y, z, heading: smp.heading };
  }

  function createSign() {
    const g = new THREE.Group();
    const p1 = new THREE.Mesh(postGeo, steel); p1.position.set(-0.8, 1.3, 0); p1.castShadow = true;
    const p2 = new THREE.Mesh(postGeo, steel); p2.position.set(0.8, 1.3, 0); p2.castShadow = true;
    const board = new THREE.Mesh(boardGeo, cabinetMat); board.position.set(0, 2.2, 0); board.castShadow = true;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.56), signMat);
    face.position.set(0, 2.2, 0.045);
    g.add(p1, p2, board, face);
    return g;
  }

  // Scree slope: a ribbon rising from the shoulder edge toward the
  // hill side across the zone, faceted like a fresh cutting face.
  function buildSlope(zone, road, terrain) {
    const hwAt = (s) => { try { return road.widthAt(s); } catch { return 3.6; } };
    const rows = [ // [metres past the edge line toward the hill, height above road]
      [0.2, 0.0], [1.6, 0.9], [3.4, 2.6], [5.6, 4.8], [8.2, 7.0],
    ];
    const step = 9;
    const cols = Math.max(2, Math.round(zone.lengthM / step) + 1);
    const pos = [];
    const idx = [];
    for (let c = 0; c < cols; c++) {
      const s = zone.s0 + (c / (cols - 1)) * zone.lengthM;
      const hw = hwAt(s);
      for (const [past, h] of rows) {
        const lat = zone.side * (hw + past);
        const p = placeInfo(road, terrain, s, lat);
        pos.push(p.x, p.roadY + h, p.z);
      }
    }
    for (let c = 0; c < cols - 1; c++) {
      for (let r = 0; r < rows.length - 1; r++) {
        const a = c * rows.length + r;
        const b = a + rows.length;
        if (zone.side > 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, screeMat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  function placeAssembly(zone, road, terrain) {
    const g = new THREE.Group();
    const hwAt = (s) => { try { return road.widthAt(s); } catch { return 3.6; } };
    const put = (unit, s, lat) => {
      const p = placeInfo(road, terrain, s, lat);
      unit.position.set(p.x, p.y, p.z);
      unit.rotation.y = p.heading;
      g.add(unit);
      return p;
    };

    // Advance board on the hill verge, facing the traffic it warns.
    put(createSign(), zone.s0 - 90, zone.side * (hwAt(zone.s0 - 90) + 2.2));

    g.add(buildSlope(zone, road, terrain));

    // Fallen stones at the foot of the slope, instanced per zone.
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, zone.rocks.length));
    rocks.castShadow = true;
    const rockObstacles = [];
    zone.rocks.forEach((rock, i) => {
      const lat = zone.side * (hwAt(rock.s) + rock.edgeM);
      const p = placeInfo(road, terrain, rock.s, lat);
      _e.set(rock.spin, rock.spin * 1.7, rock.spin * 0.6); _q.setFromEuler(_e);
      _p.set(p.x, p.roadY + rock.radiusM * 0.55, p.z);
      _sc.set(rock.radiusM, rock.radiusM * 0.8, rock.radiusM * 0.9);
      _m.compose(_p, _q, _sc);
      rocks.setMatrixAt(i, _m);
      if (rock.edgeM < 2.2) rockObstacles.push({ x: p.x, z: p.z, radius: rock.radiusM * 0.95, kind: 'rockfall' });
    });
    rocks.count = zone.rocks.length;
    g.add(rocks);

    // Scheduled stones on the face: posed every frame in update().
    const falls = zone.falls.map((fall) => {
      const mesh = new THREE.Mesh(rockGeo, faceMat);
      mesh.castShadow = true;
      mesh.scale.set(fall.radiusM, fall.radiusM * 0.85, fall.radiusM * 0.9);
      g.add(mesh);
      return { fall, mesh, obstacle: null };
    });

    return { group: g, zone, falls, rockObstacles };
  }

  const placed = new Map(); // zone id -> entry
  let obstacleCache = [];

  function refreshObstacles() {
    obstacleCache = [];
    for (const a of placed.values()) {
      obstacleCache.push(...a.rockObstacles);
      for (const f of a.falls) if (f.obstacle) obstacleCache.push(f.obstacle);
    }
  }

  function drop(entry) {
    group.remove(entry.group);
    entry.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose?.();
      if (o.isMesh && o.geometry && o.geometry !== rockGeo && o.geometry.type !== 'BoxGeometry') {
        o.geometry.dispose();
      }
    });
  }

  function poseFalls(entry, road, terrain, carS) {
    const zone = entry.zone;
    const hwAt = (s) => { try { return road.widthAt(s); } catch { return 3.6; } };
    let changed = false;
    for (const f of entry.falls) {
      const fall = f.fall;
      const progress = rockFallProgress(fall, carS);
      const dropped = progress * progress; // gravity easing
      // From partway up the face (edgeM + 3.5 m in, full drop height)
      // to its resting spot at the foot of the slope.
      const latFrom = zone.side * (hwAt(fall.s) + fall.edgeM + 3.5);
      const latTo = zone.side * (hwAt(fall.s) + fall.edgeM);
      const lat = latFrom + (latTo - latFrom) * progress;
      const p = placeInfo(road, terrain, fall.s, lat);
      f.mesh.position.set(p.x, p.roadY + (1 - dropped) * ROCKFALL_DROP_M + fall.radiusM * 0.6, p.z);
      f.mesh.rotation.set(fall.spin + progress * 4.5, fall.spin * 1.3 + progress * 3, 0);
      const landed = progress >= 1;
      const next = landed ? { x: p.x, z: p.z, radius: fall.radiusM * 0.95, kind: 'rockfall' } : null;
      const was = f.obstacle;
      f.obstacle = next;
      if (Boolean(was) !== Boolean(next)) changed = true;
    }
    return changed;
  }

  function update(zones, opts = {}) {
    const road = opts.road || null;
    const list = Array.isArray(zones) ? zones : [];
    const carS = Number.isFinite(opts.carS) ? opts.carS : 0;
    if (!road || typeof road.sampleAt !== 'function') {
      for (const [id, a] of [...placed]) { drop(a); placed.delete(id); }
      refreshObstacles();
      return;
    }
    const wanted = new Set(list.map((z) => z.id));
    let changed = false;
    for (const [id, a] of [...placed]) {
      if (!wanted.has(id)) { drop(a); placed.delete(id); changed = true; }
    }
    for (const zone of list) {
      if (!zone || placed.has(zone.id)) continue;
      const entry = placeAssembly(zone, road, opts.terrain || null);
      group.add(entry.group);
      placed.set(zone.id, entry);
      changed = true;
    }
    for (const entry of placed.values()) {
      if (poseFalls(entry, road, opts.terrain || null, carS)) changed = true;
    }
    if (changed) refreshObstacles();
  }

  function dispose() {
    for (const a of placed.values()) drop(a);
    placed.clear();
    for (const m of [steel, cabinetMat, signMat, screeMat, rockMat, faceMat]) {
      if (m === signMat) m.map?.dispose();
      m.dispose();
    }
    postGeo.dispose(); boardGeo.dispose(); rockGeo.dispose();
    scene.remove(group);
  }

  return {
    group,
    update,
    getObstacles: () => obstacleCache,
    dispose,
  };
}
