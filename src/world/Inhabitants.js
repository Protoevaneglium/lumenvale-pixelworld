import { createRng, hashCoords } from './Noise.js';
import { offset, radiusOf, siteQueries, spaced, CHUNK_GRID, CHUNK_SEGMENTS, CHUNK_WORLD_SIZE } from './SitePlan.js';

// Keep the roster available for a later build, without changing saved chunks.
export const INHABITANTS_ENABLED = false;

const STEP = CHUNK_WORLD_SIZE / CHUNK_SEGMENTS;
const workers = {
  cottage: 'gardener', bellPavilion: 'keeper',
  abbey: 'keeper', library: 'keeper', bakery: 'baker', marketStall: 'merchant',
  greenhouse: 'gardener', windmill: 'gardener', waterwheelMill: 'merchant',
  solarGardenPod: 'engineer', cyberSpire: 'engineer', observatory: 'engineer',
  lighthouse: 'keeper', watchtower: 'ranger', clocktower: 'merchant',
};
const wildByBiome = {
  ABBEY_MEADOW: ['hare', 'hare', 'fox'],
  BLOSSOM_ORCHARD: ['hare', 'fox', 'hare'],
  HIGHLAND_PEAKS: ['fox', 'hare'],
  LANTERN_WOODS: ['fox', 'hare', 'fox'],
  CRYSTAL_HARBOR: ['hare', 'fox'],
  NEON_SANCTUM: ['drone', 'hare', 'drone'],
};

// Plan short, unobstructed beats. Only store endpoints and a phase. The
// simulation can rejoin the same beat on reload with no per-frame pathfinding.
export function planInhabitants(chunk, seed) {
  const rng = createRng(hashCoords(chunk.cx, chunk.cz, seed ^ 0x9af4));
  const { height, slope, road, clearLine } = siteQueries(chunk);
  const actors = [], occupied = [
    ...chunk.structures.map(s => ({ ...s, r: radiusOf(s) - 0.18 })),
    ...chunk.props.map(p => ({ ...p, r: p.type === 'lamppost' ? 0.25 : 0.84 })),
    ...chunk.trees.map(p => ({ ...p, r: 0.38 * p.scale })),
    ...chunk.bushes.map(p => ({ ...p, r: 0.36 * p.scale })),
  ];
  const pick = a => a[Math.floor(rng() * a.length)];
  const origin = !chunk.cx && !chunk.cz;
  const cyber = chunk.biomeId === 'NEON_SANCTUM';
  const inside = (x, z) => Math.min(x, z, CHUNK_WORLD_SIZE - x, CHUNK_WORLD_SIZE - z) > 0.8;
  const clear = (x, z) => inside(x, z) && spaced(x, z, occupied, 0.36);
  const dry = (x, z) => clear(x, z) && height(x, z) > 0.36 && slope(x, z) < 0.46;
  const lane = (x, z) => dry(x, z) && road(x, z) >= 0.26;
  const woods = (x, z) => dry(x, z) && road(x, z) < 0.24;
  const pond = (x, z) => inside(x, z) && height(x, z) < -0.16 && spaced(x, z, occupied, 0.28);
  const add = (kind, a, b, check) => {
    if (!clearLine(a, b, check)) return false;
    const distance = Math.hypot(a.lx - b.lx, a.lz - b.lz);
    const phase = rng();
    actors.push({ kind, a, b, distance, phase, scale: 0.9 + rng() * 0.2 });
    // Reserve the route so another animal or villager cannot walk through it.
    const steps = Math.max(1, Math.ceil(distance / 0.6));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      occupied.push({ lx: a.lx + (b.lx - a.lx) * t, lz: a.lz + (b.lz - a.lz) * t, r: 0.5 });
    }
    return true;
  };
  for (const s of chunk.structures) {
    const kind = s.type === 'cottage' ? pick(cyber ? ['gardener', 'engineer'] : ['gardener', 'ranger', 'merchant']) : workers[s.type];
    if (!kind || (!origin && actors.length && rng() < 0.24)) continue;
    // Try the doorstep and each side of the entrance in turn.
    for (const side of [0.65, -1.05, 1.6, -1.8]) {
      const a = offset(s, radiusOf(s) + 0.48, side);
      if (add(kind, a, a, dry)) break;
    }
  }

  function roam(kind, check, length, attempts, starts) {
    for (let i = 0; i < attempts; i++) {
      const a = starts ? pick(starts) : { lx: rng() * CHUNK_WORLD_SIZE, lz: rng() * CHUNK_WORLD_SIZE };
      if (!check(a.lx, a.lz)) continue;
      const angle = rng() * Math.PI * 2, d = length * (0.4 + 0.6 * rng());
      const b = { lx: a.lx + d * Math.cos(angle), lz: a.lz + d * Math.sin(angle) };
      if (add(kind, a, b, check)) return true;
    }
    return false;
  }

  if (origin) {
    add('ranger', { lx: 18.3, lz: 22.7 }, { lx: 17.2, lz: 16.8 }, lane);
    add('merchant', { lx: 20.3, lz: 22.4 }, { lx: 20.1, lz: 18.3 }, lane);
  }
  const residents = cyber ? ['engineer', 'drone', 'keeper'] : ['gardener', 'merchant', 'ranger', 'keeper'];
  const lanes = [];
  chunk.pathMask.forEach((w, i) => {
    if (w >= 0.45) lanes.push({ lx: i % CHUNK_GRID * STEP, lz: Math.floor(i / CHUNK_GRID) * STEP });
  });
  if (lanes.length) {
    const walkers = origin ? 1 : chunk.structures.length || (rng() < 0.22 ? 1 : 0);
    for (let i = 0; i < walkers; i++) roam(pick(residents), lane, 7, 42, lanes);
  }
  if (chunk.structures.length && !actors.some(a => a.kind !== 'drone')) {
    // In a cramped hamlet a resident can still tend the clearing.
    for (const s of chunk.structures) {
      let placed = false;
      for (let j = 0; j < 12 && !placed; j++) {
        const a = offset({ ...s, rot: s.rot + j * Math.PI / 6 }, radiusOf(s) + 0.85);
        placed = add(workers[s.type] || 'keeper', a, a, dry);
      }
      if (placed) break;
    }
  }
  if (chunk.heights.some(h => h < -0.22) && (origin || rng() < 0.68)) {
    const flock = 1 + Math.floor(rng() * 3);
    if (roam('duck', pond, 4.8, 48)) {
      const first = actors[actors.length - 1];
      for (let i = 1; i < flock; i++) {
        const shift = (i === 1 ? 1 : -1) * 1.35 / first.distance;
        const beside = p => ({
          lx: p.lx + (first.b.lz - first.a.lz) * shift,
          lz: p.lz - (first.b.lx - first.a.lx) * shift,
        });
        add('duck', beside(first.a), beside(first.b), pond);
      }
    }
  }
  const wildlife = pick(wildByBiome[chunk.biomeId]);
  const count = chunk.structures.length ? (rng() < 0.6 ? 1 : 0) : 1 + Math.floor(rng() * 3);
  for (let i = 0; i < count; i++) roam(wildlife, woods, 5, 36);
  if (chunk.flowers.length) {
    const beds = chunk.flowers.filter(f => !f.kind.startsWith('grass'));
    if (beds.length) {
      const swarm = Math.floor(rng() * (chunk.biomeId === 'BLOSSOM_ORCHARD' ? 7 : 4));
      for (let i = 0; i < swarm; i++) roam('butterfly', woods, 2.2, 10, beds);
    }
  }
  return actors;
}
