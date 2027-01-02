// Blazeroads — waystone view (three.js): the roadside picture for
// the pure waystones in waystones.js. A small pooled set of
// stacked-stone cairns with a glowing heart-stone (lone crystal
// shards offworld), each ringed by a ground halo at touching
// distance, posed each frame from the road sample and the
// terrain under the stone so the view and the HUD always agree.
// Unfound stones breathe their glow; found ones settle dim
// (collectedIds in waystones.js decides). Stones are scenery you
// can roll up to, never obstacles: no collision.
import * as THREE from 'three';

const POOL_SIZE = 6;
const HALO_RADIUS_M = 5; // WAYSTONE_TOUCH_M, drawn at the stone's feet

export function createWaystones(scene) {
  const group = new THREE.Group();
  group.name = 'waystones';
  group.frustumCulled = false;
  scene.add(group);

  const stoneGeo = new THREE.DodecahedronGeometry(0.55, 0);
  const heartGeo = new THREE.OctahedronGeometry(0.34, 0);
  const shardGeo = new THREE.OctahedronGeometry(1, 0);
  const haloGeo = new THREE.RingGeometry(HALO_RADIUS_M - 0.35, HALO_RADIUS_M, 40);
  const plinthGeo = new THREE.CylinderGeometry(1.15, 1.45, 0.5, 9);

  function createAssembly() {
    const g = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x8d8474, roughness: 0.95, metalness: 0, flatShading: true,
    });
    const heartMat = new THREE.MeshStandardMaterial({
      color: 0xffc766, roughness: 0.35, metalness: 0.1,
      emissive: 0xcc8a2a, emissiveIntensity: 1.2, flatShading: true,
    });
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0x9fb8ff, roughness: 0.25, metalness: 0.1,
      emissive: 0x4a5fd0, emissiveIntensity: 1.1, flatShading: true,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffd98a, transparent: true, opacity: 0.5,
      side: THREE.DoubleSide, depthWrite: false,
    });

    const plinth = new THREE.Mesh(plinthGeo, stoneMat);
    plinth.position.y = 0.1;
    g.add(plinth);

    // The cairn: three stacked stones (hills) …
    const cairn = new THREE.Group();
    const s1 = new THREE.Mesh(stoneGeo, stoneMat);
    s1.scale.set(1.5, 0.8, 1.5); s1.position.y = 0.75;
    const s2 = new THREE.Mesh(stoneGeo, stoneMat);
    s2.scale.set(1.15, 0.7, 1.15); s2.position.y = 1.45; s2.rotation.y = 0.7;
    const s3 = new THREE.Mesh(stoneGeo, stoneMat);
    s3.scale.set(0.8, 0.6, 0.8); s3.position.y = 2.05; s3.rotation.y = 1.9;
    const heart = new THREE.Mesh(heartGeo, heartMat);
    heart.position.y = 2.75;
    cairn.add(s1, s2, s3, heart);
    g.add(cairn);

    // …or the lone shard (offworld): elongated, tilted, glowing.
    const shard = new THREE.Group();
    const blade = new THREE.Mesh(shardGeo, shardMat);
    blade.scale.set(0.55, 1.7, 0.55); blade.position.y = 1.7;
    blade.rotation.z = 0.12;
    shard.add(blade);
    g.add(shard);

    // Ground halo marking touching distance, pulsing while unfound.
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.18;
    halo.renderOrder = 2;
    g.add(halo);

    g.visible = false;
    group.add(g);
    return {
      group: g, cairn, shard, heart, blade, heartMat, shardMat, haloMat,
      waystoneId: null,
    };
  }

  const pool = [];
  for (let i = 0; i < POOL_SIZE; i++) pool.push(createAssembly());

  // opts: { road, terrain, location, time, collectedIds }
  // list entries are waystoneLayout() stones inside the streamed
  // window. Height comes from the terrain under the stone so a
  // cairn on a slope never floats or sinks.
  function update(stones, opts = {}) {
    const road = opts.road || null;
    const terrain = opts.terrain || null;
    const list = Array.isArray(stones) ? stones : [];
    const time = Number.isFinite(opts.time) ? opts.time : 0;
    const offworld = opts.location === 'offworld';
    const collected = opts.collectedIds || null;
    const isCollected = (id) => Boolean(
      collected && (typeof collected.has === 'function'
        ? collected.has(id)
        : Array.isArray(collected) && collected.includes(id)),
    );
    let used = 0;
    if (road && typeof road.sampleAt === 'function') {
      for (const stone of list) {
        if (!stone || used >= POOL_SIZE) break;
        if (!Number.isFinite(stone.sAt) || !Number.isFinite(stone.latM)) continue;
        let smp;
        try { smp = road.sampleAt(stone.sAt); } catch { continue; }
        const entry = pool[used++];
        entry.waystoneId = stone.id;
        const x = smp.x + smp.rightX * stone.latM;
        const z = smp.z + smp.rightZ * stone.latM;
        let groundY = smp.y;
        try {
          const ty = terrain?.heightAt?.(x, z);
          if (Number.isFinite(ty)) groundY = ty;
        } catch { /* keep the road height */ }
        entry.group.position.set(x, groundY - 0.15, z);
        entry.group.rotation.y = stone.phase || 0;
        entry.cairn.visible = !offworld;
        entry.shard.visible = offworld;
        const key = offworld ? stone.offworldKind : stone.kind;
        const h = (offworld ? stone.offworldHeightM : stone.heightM) || 2.4;
        if (offworld) entry.shard.scale.setScalar(Math.max(0.6, h / 3.2));
        else entry.cairn.scale.setScalar(Math.max(0.6, h / 2.9));
        const found = isCollected(stone.id);
        const pulse = 0.78 + 0.22 * Math.sin(time * 1.6 + (stone.phase || 0) * 2.7);
        entry.heartMat.emissiveIntensity = found ? 0.12 : 1.5 * pulse;
        entry.shardMat.emissiveIntensity = found ? 0.15 : 1.3 * pulse;
        entry.heart.visible = !found;
        entry.haloMat.opacity = found ? 0.06 : 0.34 + 0.2 * pulse;
        entry.haloMat.color.set(found ? 0x9a8f7a : (offworld ? 0xa8c0ff : 0xffd98a));
        entry.group.visible = true;
      }
    }
    for (let i = used; i < POOL_SIZE; i++) {
      pool[i].group.visible = false;
      pool[i].waystoneId = null;
    }
  }

  function dispose() {
    for (const e of pool) {
      e.heartMat.dispose(); e.shardMat.dispose(); e.haloMat.dispose();
    }
    stoneGeo.dispose(); heartGeo.dispose(); shardGeo.dispose();
    haloGeo.dispose(); plinthGeo.dispose();
    scene.remove(group);
  }

  return { group, update, dispose };
}
