import { BIOMES } from './Biomes.js';
import { createRng, hashCoords } from './Noise.js';
import { CHUNK_WORLD_SIZE, siteQueries, radiusOf, spaced, connectDoors, dressSites } from './SitePlan.js';

// Derive undergrowth and soft contact shade at build time. Old saved
// chunks receive the same detail without rewriting their world records.
export function buildLandscape(chunk, seed) {
  const rng = createRng(hashCoords(chunk.cx, chunk.cz, seed ^ 9371));
  const scene = { ...chunk, pathMask: chunk.pathMask.slice() };
  if (!chunk.planned) connectDoors(scene);
  const { road, height, slope } = siteQueries(scene);
  const occupied = [
    ...chunk.structures.map(s => ({ ...s, r: radiusOf(s) })),
    ...chunk.props.map(p => ({ ...p, r: 0.72 })),
  ];
  scene.trees = chunk.trees.slice();
  if (!chunk.planned && !chunk.cx && !chunk.cz) {
    for (const [lx, lz, kind, scale] of [[11.9,13,'sakura',1.65], [24,9,'cypress',1.48], [13.1,21.6,'oak',1.68]]) {
      if (scene.trees.every(t => Math.hypot(lx - t.lx, lz - t.lz) > 2))
        scene.trees.push({ lx, lz, kind, scale, rot: 0, y: height(lx, lz) });
    }
  }
  for (const tree of scene.trees) occupied.push({ ...tree, r: 0.35 * tree.scale });
  dressSites(scene, rng, occupied);
  const clear = p => road(p.lx, p.lz) < 0.34 && spaced(p.lx, p.lz, occupied, 0.1);
  scene.bushes = chunk.bushes.filter(clear);
  scene.flowers = chunk.flowers.filter(clear);
  for (const f of scene.flowers.slice()) {
    const blades = f.kind.startsWith('grass');
    for (let i = 0; i < (blades ? 8 : 4); i++) {
      const lx = f.lx + (rng() - 0.5) * 4, lz = f.lz + (rng() - 0.5) * 4;
      if (lx < 0 || lx > CHUNK_WORLD_SIZE || lz < 0 || lz > CHUNK_WORLD_SIZE) continue;
      const y = height(lx, lz);
      if (y <= 0.26 || y > 14 || slope(lx, lz) > 0.62 || !clear({ lx, lz })) continue;
      const kind = rng() < 0.48 ? f.kind : 'grassTuft';
      scene.flowers.push({ lx, lz, y, scale: 0.32 + rng() * 0.52, kind });
    }
  }
  // Clumps at the verge rather than isolated flowers on the paving.
  const petals = BIOMES[chunk.biomeId].flowerTypes;
  for (let i = 0; i < 150; i++) {
    const x = rng() * CHUNK_WORLD_SIZE, z = rng() * CHUNK_WORLD_SIZE;
    if (road(x, z) < 0.04 || road(x, z) > 0.31) continue;
    const kind = petals[Math.floor(rng() * petals.length)];
    for (let j = 0; j < 6; j++) {
      const lx = x + rng() * 1.8 - 0.9, lz = z + rng() * 1.8 - 0.9;
      const y = height(lx, lz);
      if (Math.min(lx, lz, CHUNK_WORLD_SIZE - lx, CHUNK_WORLD_SIZE - lz) < 0 ||
          y < 0.38 || y > 12 || slope(lx, lz) > 0.48 || !clear({ lx, lz })) continue;
      scene.flowers.push({ lx, lz, y, kind: j < 2 ? kind : 'grassTuft', scale: 0.45 + rng() * 0.48 });
    }
  }
  return scene;
}
