// Spatial queries shared by settlement planning, ground cover and moving inhabitants.
// Use the same diagonal as the two rendered triangles in each terrain cell.
export const CHUNK_SEGMENTS = 24;
export const CHUNK_GRID = CHUNK_SEGMENTS + 1;
export const CHUNK_WORLD_SIZE = 36;
export const WATER_LEVEL = 0;
const STEP = CHUNK_WORLD_SIZE / CHUNK_SEGMENTS;

export function sampleGrid(grid, x, z) {
  const u = Math.max(0, Math.min(CHUNK_SEGMENTS, x / STEP));
  const v = Math.max(0, Math.min(CHUNK_SEGMENTS, z / STEP));
  const ix = Math.min(CHUNK_SEGMENTS - 1, Math.floor(u));
  const iz = Math.min(CHUNK_SEGMENTS - 1, Math.floor(v));
  const i = iz * CHUNK_GRID + ix;
  const dx = u - ix, dz = v - iz;
  const b = grid[i + 1], c = grid[i + CHUNK_GRID];
  if (dx + dz <= 1) return grid[i] * (1 - dx - dz) + b * dx + c * dz;
  return grid[i + CHUNK_GRID + 1] * (dx + dz - 1) + b * (1 - dz) + c * (1 - dx);
}

export function siteQueries({ heights, pathMask }) {
  const height = (x, z) => sampleGrid(heights, x, z);
  const road = (x, z) => sampleGrid(pathMask, x, z);
  const slope = (x, z) => Math.hypot(
    height(x + 1, z) - height(x - 1, z),
    height(x, z + 1) - height(x, z - 1)
  ) / 2;

  // Only use straight segments that stay in the same habitat along their full length.
  function clearLine(a, b, check) {
    const steps = Math.ceil(Math.hypot(b.lx - a.lx, b.lz - a.lz) / 0.4) || 1;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (!check(a.lx + (b.lx - a.lx) * t, a.lz + (b.lz - a.lz) * t)) return false;
    }
    return true;
  }

  function nearest(lx, lz, test, maxDistance) {
    let best = null;
    for (let i = 0; i < heights.length; i++) {
      if (!test(heights[i], pathMask[i])) continue;
      const x = (i % CHUNK_GRID) * STEP, z = Math.floor(i / CHUNK_GRID) * STEP;
      const d = Math.hypot(x - lx, z - lz);
      if (d < maxDistance) {
        best = { lx: x, lz: z, d };
        maxDistance = d;
      }
    }
    return best;
  }

  return { height, slope, road, nearest, clearLine };
}

const RADII = {
  abbey: 4.8, windmill: 3.4, bakery: 3.4, wellPlaza: 1.6, library: 3.5,
  greenhouse: 3.1, cottage: 3.2, waterwheelMill: 3.2, marketStall: 3.5,
  observatory: 3.4, stoneArch: 2.8, cyberArch: 2.9, lighthouse: 3,
};

export function radiusOf(s) {
  return (RADII[s.type] || 2.8) * (s.dna?.scale || 1);
}

// a +Z-facing entrance rotated around Y
export function offset(s, forward, side = 0) {
  const sin = Math.sin(s.rot || 0), cos = Math.cos(s.rot || 0);
  return { lx: s.lx + sin * forward + cos * side, lz: s.lz + cos * forward - sin * side };
}

export function spaced(x, z, objects, gap) {
  return objects.every(p => (x - p.lx) ** 2 + (z - p.lz) ** 2 >= (p.r + gap) ** 2);
}

// Link each doorstep to the nearest accessible lane, or to another doorstep on
// isolated plots. Only edit interior vertices, so neighbouring chunks still match.
export function connectDoors(chunk) {
  const { structures, pathMask, heights } = chunk;
  const { height, slope, clearLine } = siteQueries(chunk);
  const doors = structures.map(s => offset(s, radiusOf(s) + 0.45));
  const targets = [];
  for (let i = 0; i < pathMask.length; i++) {
    if (pathMask[i] < 0.6 || heights[i] < 0.4) continue;
    targets.push({ lx: (i % CHUNK_GRID) * STEP, lz: Math.floor(i / CHUNK_GRID) * STEP });
  }

  for (let n = 0; n < structures.length; n++) {
    const door = doors[n], structure = structures[n];
    const safe = (x, z) => height(x, z) > 0.32 && slope(x, z) < 0.72 &&
      structures.every(s => s === structure || Math.hypot(x - s.lx, z - s.lz) > radiusOf(s) - 0.1);
    if (!safe(door.lx, door.lz)) continue;
    const distance = p => Math.hypot(p.lx - door.lx, p.lz - door.lz);
    const end = [...targets, ...doors.filter(p => p !== door)]
      .filter(p => distance(p) < 23)
      .sort((a, b) => distance(a) - distance(b))
      .find(p => clearLine(door, p, safe)) || door;
    const start = offset(structure, radiusOf(structure) * 0.42);
    const dx = end.lx - door.lx, dz = end.lz - door.lz;
    for (let j = 1; j < CHUNK_SEGMENTS; j++) {
      for (let i = 1; i < CHUNK_SEGMENTS; i++) {
        const index = j * CHUNK_GRID + i;
        if (heights[index] < 0.32) continue;
        const x = i * STEP, z = j * STEP;
        const t = Math.max(0, Math.min(1, ((x - door.lx) * dx + (z - door.lz) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.min(Math.hypot(x - door.lx - dx * t, z - door.lz - dz * t),
          Math.hypot(x - (start.lx + door.lx) / 2, z - (start.lz + door.lz) / 2));
        if (d < 2 && safe(x, z)) pathMask[index] = Math.max(pathMask[index], Math.min(1, 2 - d));
      }
    }
    targets.push(door);
  }
}

// Dress saved and newly created areas alike. Prefer intact machinery near
// settlements, fragments on the frontier, hives near blossom and garden plots.
export function dressSites(scene, rng, occupied) {
  const { height, slope, road, nearest, clearLine } = siteQueries(scene);
  const { structures, biomeId } = scene;
  const cyber = biomeId === 'NEON_SANCTUM';
  const orchard = biomeId === 'BLOSSOM_ORCHARD';
  const origin = !scene.cx && !scene.cz;
  scene.props = scene.props.slice();
  function place(type, lx, lz, rot, r, curated = false) {
    if (Math.min(lx, lz, CHUNK_WORLD_SIZE - lx, CHUNK_WORLD_SIZE - lz) < r ||
      height(lx, lz) < 0.42 || !spaced(lx, lz, occupied, r)) return false;
    if (!curated && (road(lx, lz) > 0.23 || slope(lx, lz) > 0.24)) return false;
    const p = { type, lx, lz, rot, y: height(lx, lz) };
    occupied.push({ ...p, r });
    scene.props.push(p);
    return true;
  }
  // The local map is read from the lane. Keep its approach clear as well
  // as the footprint, and turn the screen towards the closest paving.
  function kiosk(lx, lz) {
    if (road(lx, lz) > 0.23 || slope(lx, lz) > 0.18) return false;
    const lane = nearest(lx, lz, (h, w) => h > 0.4 && w > 0.6, 3.8);
    if (!lane || lane.d < 1.65 || !clearLine({ lx, lz }, lane, (x, z) =>
      height(x, z) > 0.36 && slope(x, z) < 0.32 && spaced(x, z, occupied, 0.45))) return false;
    return place('kiosk', lx, lz, Math.atan2(lane.lx - lx, lane.lz - lz), 1.28);
  }
  if (origin) {
    place('relay', 21.96, 23.75, -0.55, 0.77, true);
    place('flowerCart', 15.95, 21.05, 0.23, 0.91, true);
    place('apiary', 5.2, 14.6, 0.6, 0.7, true);
    kiosk(16, 32);
    return;
  }
  for (const s of structures) {
    const garden = ['greenhouse', 'bakery', 'marketStall'].includes(s.type);
    const type = cyber || ['observatory', 'solarGardenPod'].includes(s.type)
      ? 'relay' : garden ? (orchard || s.type === 'greenhouse' ? 'apiary' : 'flowerCart') : null;
    if (!type || rng() > 0.8 || scene.props.some(p => p.type === type)) continue;
    for (let i = 0; i < 12; i++) {
      const { lx, lz } = offset(s, radiusOf(s) + 0.8 + rng() * 2, (i % 2 ? 1 : -1) * (2 + rng() * 4));
      if (place(type, lx, lz, s.rot, type === 'flowerCart' ? 1.36 : 0.8)) break;
    }
  }
  if (structures.length >= 2 || cyber || (structures.length && rng() < 0.28)) {
    for (let i = 0; i < 38; i++) {
      if (kiosk(3 + rng() * 30, 3 + rng() * 30)) break;
    }
  }
  // Collectors need a clearing in the canopy. Give the wider crown
  // extra space and vary the height of the installation with the seed.
  const grove = biomeId === 'LANTERN_WOODS' || orchard;
  if (rng() < (cyber ? 0.82 : grove ? 0.45 : 0.15)) {
    for (let i = 0; i < 24; i++) {
      const lx = 4 + rng() * 28, lz = 4 + rng() * 28;
      const scale = 0.82 + rng() * 0.42;
      if (height(lx, lz) > 15 || scene.trees.some(t =>
        Math.hypot(lx - t.lx, lz - t.lz) < 2.15 * scale + 1.55 * t.scale)) continue;
      if (!place('solarTree', lx, lz, rng() * Math.PI * 2, 2.15 * scale)) continue;
      scene.props.at(-1).scale = scale;
      break;
    }
  } else if (!structures.length && rng() < (cyber ? 0.85 : 0.33)) {
    for (let i = 0; i < 16; i++) {
      if (place('ruin', 4 + rng() * 28, 4 + rng() * 28, rng() * Math.PI * 2, 1.35)) break;
    }
  }
}
