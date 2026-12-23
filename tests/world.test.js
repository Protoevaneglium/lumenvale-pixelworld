import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4 } from 'three';
import { ChunkGenerator, CHUNK_GRID, CHUNK_WORLD_SIZE } from '../src/world/ChunkGenerator.js';
import { BIOMES } from '../src/world/Biomes.js';
import { WorldStore } from '../src/world/WorldStore.js';
import { WorldStreamer } from '../src/world/WorldStreamer.js';
import { planDistrict, planIsland, SkyDistrict } from '../src/world/SkyDistrict.js';
import { buildLandscape } from '../src/world/Landscape.js';
import { INHABITANTS_ENABLED, planInhabitants } from '../src/world/Inhabitants.js';
import { siteQueries, offset, radiusOf } from '../src/world/SitePlan.js';

const seed = new WorldStore().worldSeed;
const residents = new Set(['gardener', 'ranger', 'keeper', 'merchant', 'baker', 'engineer']);

test('revisiting a place is independent of generation order and does not edit saved terrain', () => {
  const generator = new ChunkGenerator(seed);
  const first = generator.generate(-3, -2);
  generator.generate(0, 0);
  const again = generator.generate(-3, -2);
  assert.deepEqual({ ...again, formedAt: first.formedAt }, first);
  // Legacy records have no planning flag. Their roads may be supplemented
  // for display, but the original arrays must stay intact.
  delete first.planned;
  const original = structuredClone(first);
  const scene = buildLandscape(first, seed);
  assert.deepEqual(first, original);
  assert.deepEqual(scene, buildLandscape(first, seed));
  assert.deepEqual(planInhabitants(scene, seed), planInhabitants(buildLandscape(first, seed), seed));
});

test('roads and elevation align across chunk boundaries', () => {
  const g = new ChunkGenerator(seed);
  for (const [x,z] of [[0,0],[-1,0],[1,2],[-5,-1],[-1,-1]]) {
    const chunk = g.generate(x, z), right = g.generate(x + 1, z), below = g.generate(x, z + 1);
    for (const field of ['heights', 'pathMask']) {
      for (let i = 0; i < CHUNK_GRID; i++) {
        assert.equal(chunk[field][(i + 1) * CHUNK_GRID - 1], right[field][i * CHUNK_GRID]);
        assert.equal(chunk[field][(CHUNK_GRID - 1) * CHUNK_GRID + i], below[field][i]);
      }
    }
  }
});

test('Abbey Commons defaults to scenery only and retains its optional resident routes', () => {
  assert.equal(INHABITANTS_ENABLED, false);
  const scene = buildLandscape(new ChunkGenerator(seed).generate(0, 0), seed);
  const actors = planInhabitants(scene, seed);
  assert.ok(actors.some(a => a.kind === 'baker' && !a.distance));
  assert.ok(actors.some(a => residents.has(a.kind) && a.distance >= 4));
  for (const type of ['apiary', 'flowerCart', 'relay', 'kiosk']) {
    assert.ok(scene.props.some(p => p.type === type), type);
  }
});

test('skyrail plans are stable and the two trains keep their spacing as the world streams', () => {
  const g = new ChunkGenerator(seed);
  const district = g.generate(0, -1);
  const plan = planDistrict(district, g);
  assert.deepEqual(plan, planDistrict(district, g));
  assert.notDeepEqual(plan.towers, planDistrict(district, new ChunkGenerator(42)).towers);
  assert.ok(plan.towers.length >= 3);
  for (const t of plan.towers) {
    const ground = g.sampleWorldHeight(t.x + CHUNK_WORLD_SIZE / 2, t.z - CHUNK_WORLD_SIZE);
    assert.ok(plan.altitude - t.height * 6.1 >= ground + 8.99);
  }
  const rail = new SkyDistrict(), scene = new Group(), store = new WorldStore();
  const streamer = new WorldStreamer(scene, store, g, {
    buildChunk(data, generator) {
      const group = new Group(), animables = [];
      const layout = planDistrict(data, generator);
      if (layout) rail.build(layout, group, animables);
      return { group, animables, cx: data.cx, cz: data.cz, dispose() { group.clear(); } };
    },
  });
  streamer.setViewRadius(1);
  streamer.update(18, 28, 3, 9);
  const trains = streamer.activeChunks.get('0,-1').animables;
  assert.equal(trains.length, 2);
  assert.equal(trains[0].obj.children.length, 3);
  const start = trains[0].obj.rotation.y;
  streamer.update(18, 28, 5);
  const angle = trains[0].obj.rotation.y;
  assert.ok(angle > start);
  assert.ok(Math.abs(trains[1].obj.rotation.y - angle - Math.PI) < 1e-6);
  streamer.update(540, 540, 5, 9);
  assert.ok(!streamer.activeChunks.has('0,-1'));
  streamer.update(18, 28, 5, 9);
  assert.equal(streamer.activeChunks.get('0,-1').animables[0].obj.rotation.y, angle);
});

test('mobile skyrail keeps every carriage transform and reduces the distant tower geometry', () => {
  const g = new ChunkGenerator(seed);
  const plan = planDistrict(g.generate(0, -1), g);
  const desktop = new SkyDistrict(false), phone = new SkyDistrict(true);
  const trains = [], batches = [];
  desktop.build(plan, new Group(), trains);
  phone.build(plan, new Group(), batches);
  assert.equal(batches.length, trains.length);
  for (const [index, pivot] of batches.entries()) {
    const original = trains[index];
    assert.equal(pivot.phase, original.phase);
    assert.equal(pivot.speed, original.speed);
    for (const part of pivot.obj.children) {
      assert.ok(part.isInstancedMesh);
      assert.equal(part.count, original.obj.children.length);
      for (let i = 0; i < part.count; i++) {
        const car = original.obj.children[i];
        car.updateMatrix();
        const matrix = new Matrix4();
        part.getMatrixAt(i, matrix);
        assert.ok(matrix.elements.every((v, j) => Math.abs(v - car.matrix.elements[j]) < 1e-5));
      }
    }
  }
  const vertices = tower => tower.children.reduce((n, mesh) => n + mesh.geometry.attributes.position.count, 0);
  for (const [i, tower] of phone.towers.entries()) {
    assert.ok(vertices(tower) < vertices(desktop.towers[i]));
  }
});

test('sampled settlements, waterfronts and optional wildlife routes obey their site constraints', () => {
  const biomes = new Set(), props = new Set(), roles = new Set(), buildings = new Set();
  for (const worldSeed of [seed, 42, 1111]) {
    const g = new ChunkGenerator(worldSeed);
    for (let x = -10; x <= 10; x++) {
      for (let z = -10; z <= 10; z++) {
        if (!x && !z) continue;
        const c = buildLandscape(g.generate(x, z), worldSeed);
        const { height, road, slope, clearLine, nearest } = siteQueries(c);
        const at = [worldSeed, x, z].join('/');
        biomes.add(c.biomeId);
        c.props.forEach(p => props.add(p.type));
        if (planDistrict(c, g)) assert.equal(planIsland(c, worldSeed), null, at);
        for (const p of c.props) {
          if (p.type !== 'kiosk' && p.type !== 'solarTree') continue;
          assert.ok(p.y > 0.4 && slope(p.lx, p.lz) <= 0.24 && road(p.lx, p.lz) <= 0.23, at);
          if (p.type === 'kiosk') {
            const lane = nearest(p.lx, p.lz, (h, w) => h > 0.4 && w > 0.6, 3.8);
            assert.ok(lane && lane.d >= 1.65, at);
            const facing = offset(p, lane.d);
            assert.ok(Math.hypot(facing.lx - lane.lx, facing.lz - lane.lz) < 1e-6, at);
          } else {
            assert.ok(c.trees.every(t => Math.hypot(t.lx - p.lx, t.lz - p.lz) >= 2.15 * p.scale + 1.55 * t.scale), at);
          }
        }
        assert.equal(new Set(c.structures.map(s => s.type)).size, c.structures.length, at);
        for (const s of c.structures) {
          buildings.add(s.type);
          const entrance = offset(s, radiusOf(s) + 0.45);
          assert.ok(height(entrance.lx, entrance.lz) > 0.32, at);
          for (const t of c.structures) {
            if (s !== t) assert.ok(Math.hypot(s.lx - t.lx, s.lz - t.lz) >= radiusOf(s) + radiusOf(t), at);
          }
          if (s.type === 'lighthouse') assert.ok(nearest(s.lx, s.lz, y => y < 0, 6), at);
          if (s.type === 'waterwheelMill') {
            const rim = offset(s, 0, 3.4 * s.dna.scale);
            assert.ok(height(rim.lx, rim.lz) < 0, at);
          }
        }
        const actors = planInhabitants(c, worldSeed);
        if (c.structures.length) assert.ok(actors.some(a => residents.has(a.kind)), at);
        for (const a of actors) {
          roles.add(a.kind);
          assert.ok(clearLine(a.a, a.b, (u, v) => {
            if (Math.min(u, v, CHUNK_WORLD_SIZE - u, CHUNK_WORLD_SIZE - v) <= 0) return false;
            if (a.kind === 'duck') return height(u,v) < 0;
            if (residents.has(a.kind) && a.distance && road(u,v) < 0.26) return false;
            return height(u,v) > 0.36;
          }), at + ' ' + a.kind);
        }
      }
    }
  }
  assert.deepEqual(biomes, new Set(Object.keys(BIOMES)));
  for (const name of ['relay', 'apiary', 'flowerCart', 'ruin', 'solarTree', 'kiosk']) assert.ok(props.has(name), name);
  for (const name of ['duck', 'fox', 'hare', 'butterfly', 'drone', ...residents]) assert.ok(roles.has(name), name);
  for (const name of ['lighthouse', 'waterwheelMill']) assert.ok(buildings.has(name), name);
});
