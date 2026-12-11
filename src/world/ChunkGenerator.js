import { Noise2D, createRng, hashCoords } from './Noise.js';
import { pickBiome, generatePlaceName } from './Biomes.js';

// Smooth Sculpted Octopath Traveler x Super Mario Terrain Grid
// Continuous seamless world-space heightfield + gentle storybook terraces + winding rivers & cobble lanes!
export const CHUNK_SEGMENTS = 24; // 24x24 smooth sculpted quads per chunk
export const CHUNK_GRID = CHUNK_SEGMENTS + 1; // 25x25 vertices (shared edges stitch seamlessly!)
export const CHUNK_WORLD_SIZE = 36.0; // 36x36 world units per chunk
export const WATER_LEVEL = 0.0;

// Soft terrace shaping function (Super Mario / Octopath gentle layered hills — never rigid Minecraft cubes!)
function smoothTerrace(h, step = 1.6, sharpness = 0.55) {
  const scaled = h / step;
  const base = Math.floor(scaled);
  const frac = scaled - base;
  // Smooth S-curve transition between plateaus so hills curve organically!
  const s = frac * frac * (3 - 2 * frac);
  const blended = frac * (1 - sharpness) + s * sharpness;
  return (base + blended) * step;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class ChunkGenerator {
  constructor(seed) {
    this.setSeed(seed);
  }

  setSeed(seed) {
    this.seed = seed;
    this.heightNoise = new Noise2D(seed + 11);
    this.ridgeNoise = new Noise2D(seed + 29);
    this.tempNoise = new Noise2D(seed + 53);
    this.cyberNoise = new Noise2D(seed + 97);
    this.roadNoise = new Noise2D(seed + 131);
    this.riverNoise = new Noise2D(seed + 173);
  }

  // Exact world-space continuous terrain height so neighboring chunks match seamlessly at borders!
  sampleWorldHeight(wx, wz) {
    // 1. Hand-sculpted picturesque Origin Sanctuary Valley around (18, 18) in Chunk (0, 0)
    const ox = wx - 18.0;
    const oz = wz - 18.0;
    const originDist = Math.hypot(ox, oz);

    // Procedural base hills (Octopath layered highlands + Mario rolling meadows)
    const macro = this.heightNoise.fbm(wx * 0.014, wz * 0.014, 4);
    const detail = this.ridgeNoise.fbm(wx * 0.042, wz * 0.042, 2) * 0.55;
    let rawH = macro * 5.8 + detail * 1.15 + 1.35;

    // Carve graceful winding storybook rivers/creeks!
    const riv = Math.abs(this.riverNoise.fbm(wx * 0.016 + 7.2, wz * 0.016 - 4.1, 3));
    if (riv < 0.095) {
      const carve = 1.0 - smoothstep(0.025, 0.095, riv);
      rawH -= carve * 3.1;
    }

    // Apply soft storybook terracing above water
    let h = rawH > 0.15 ? smoothTerrace(rawH, 1.55, 0.62) : rawH;

    // Blend seamlessly into Origin Abbey Commons hilltop + scenic east crystal brook
    if (originDist < 22.0) {
      const blend = 1.0 - smoothstep(12.5, 22.0, originDist);
      // Gentle elevated Sanctuary Terrace on north side (z ~ 8..13) overlooking village plaza (z ~ 15..26)
      let originH = 1.65 + (1.0 - smoothstep(3.5, 11.5, Math.hypot(wx - 18.0, wz - 9.5))) * 1.55;
      // Scenic sparkling crystal cove on the east-south corner (wx ~ 26..33, wz ~ 19..30)
      const coveDist = Math.hypot((wx - 28.5) * 0.85, (wz - 24.5) * 0.72);
      if (coveDist < 7.2) {
        originH -= (1.0 - smoothstep(2.6, 7.2, coveDist)) * 2.75;
      }
      h = h * (1 - blend) + originH * blend;
    }

    return h;
  }

  // Returns [0..1] how strongly a world coordinate belongs to a winding cobblestone/marble path
  samplePathMask(wx, wz, h) {
    if (h <= WATER_LEVEL + 0.25) return 0;

    let mask = 0;
    // Origin cross-promenade & Abbey forecourt
    const dAbbey = Math.hypot(wx - 18.0, wz - 10.5);
    if (dAbbey < 6.5) mask = Math.max(mask, 1.0 - smoothstep(4.2, 6.5, dAbbey));

    // Curved cobblestone village lane running north-south through Origin Commons
    const laneCenterX = 18.0 + Math.sin((wz - 18.0) * 0.14) * 2.2;
    const distLane = Math.abs(wx - laneCenterX);
    if (wz > 10 && wz < 35 && distLane < 3.0) {
      mask = Math.max(mask, 1.0 - smoothstep(1.3, 3.0, distLane));
    }

    // Winding cross-lane heading west toward neighboring biomes
    const crossCenterZ = 20.5 + Math.sin((wx - 18.0) * 0.16) * 1.8;
    const distCross = Math.abs(wz - crossCenterZ);
    if (wx > 1 && wx < 24 && distCross < 2.6) {
      mask = Math.max(mask, 1.0 - smoothstep(1.1, 2.6, distCross));
    }

    // Procedural winding pilgrimage roads across the whole infinite world
    const rVal = Math.abs(this.roadNoise.fbm(wx * 0.022, wz * 0.022, 2));
    if (rVal < 0.048) {
      mask = Math.max(mask, 1.0 - smoothstep(0.018, 0.048, rVal));
    }

    return mask;
  }

  generate(cx, cz) {
    const biome = pickBiome(cx, cz, this.tempNoise, this.cyberNoise);
    const placeName = generatePlaceName(cx, cz, biome, this.seed);
    const rng = createRng(hashCoords(cx, cz, this.seed ^ 0x9e3779b9));

    const originX = cx * CHUNK_WORLD_SIZE;
    const originZ = cz * CHUNK_WORLD_SIZE;
    const step = CHUNK_WORLD_SIZE / CHUNK_SEGMENTS;

    // 1. Sample 25x25 continuous vertex heightfield & path weights
    const heights = new Array(CHUNK_GRID * CHUNK_GRID);
    const pathMask = new Array(CHUNK_GRID * CHUNK_GRID);

    for (let gz = 0; gz < CHUNK_GRID; gz++) {
      for (let gx = 0; gx < CHUNK_GRID; gx++) {
        const idx = gz * CHUNK_GRID + gx;
        const wx = originX + gx * step;
        const wz = originZ + gz * step;
        const h = this.sampleWorldHeight(wx, wz);
        heights[idx] = Math.round(h * 100) / 100; // compact & exact
        pathMask[idx] = Math.round(this.samplePathMask(wx, wz, h) * 100) / 100;
      }
    }

    // Helper to sample bilinearly from this chunk's height grid
    const sampleLocalH = (lx, lz) => {
      const fx = Math.max(0, Math.min(CHUNK_SEGMENTS - 0.001, (lx / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      const fz = Math.max(0, Math.min(CHUNK_SEGMENTS - 0.001, (lz / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      const x0 = Math.floor(fx);
      const z0 = Math.floor(fz);
      const tx = fx - x0;
      const tz = fz - z0;
      const h00 = heights[z0 * CHUNK_GRID + x0];
      const h10 = heights[z0 * CHUNK_GRID + x0 + 1];
      const h01 = heights[(z0 + 1) * CHUNK_GRID + x0];
      const h11 = heights[(z0 + 1) * CHUNK_GRID + x0 + 1];
      const a = h00 + (h10 - h00) * tx;
      const b = h01 + (h11 - h01) * tx;
      return a + (b - a) * tz;
    };

    const sampleLocalSlope = (lx, lz) => {
      const d = 1.2;
      const hx = Math.abs(sampleLocalH(lx + d, lz) - sampleLocalH(lx - d, lz)) / (2 * d);
      const hz = Math.abs(sampleLocalH(lx, lz + d) - sampleLocalH(lx, lz - d)) / (2 * d);
      return Math.hypot(hx, hz);
    };

    // Keep track of occupied circular footprints (lx, lz, radius) so nothing clips!
    const footprints = [];
    const isClear = (lx, lz, rad) => {
      if (lx < rad + 2.0 || lx > CHUNK_WORLD_SIZE - rad - 2.0) return false;
      if (lz < rad + 2.0 || lz > CHUNK_WORLD_SIZE - rad - 2.0) return false;
      const h = sampleLocalH(lx, lz);
      if (h < WATER_LEVEL + 0.45) return false;
      if (sampleLocalSlope(lx, lz) > 0.42) return false;
      for (const fp of footprints) {
        if (Math.hypot(lx - fp.x, lz - fp.z) < rad + fp.r) return false;
      }
      return true;
    };

    // Gently flatten a cozy pad under a placed landmark (staying well inside chunk border so edges stay 100% seamless!)
    const flattenPad = (lx, lz, innerR, outerR, addPlaza = false) => {
      const targetH = Math.max(0.65, sampleLocalH(lx, lz));
      for (let gz = 1; gz < CHUNK_GRID - 1; gz++) {
        for (let gx = 1; gx < CHUNK_GRID - 1; gx++) {
          const vx = gx * step;
          const vz = gz * step;
          const dist = Math.hypot(vx - lx, vz - lz);
          if (dist < outerR) {
            const w = 1.0 - smoothstep(innerR, outerR, dist);
            const idx = gz * CHUNK_GRID + gx;
            heights[idx] = Math.round((heights[idx] * (1 - w) + targetH * w) * 100) / 100;
            if (addPlaza && dist < innerR + 1.4) {
              pathMask[idx] = Math.max(pathMask[idx], Math.round(w * 100) / 100);
            }
          }
        }
      }
      return targetH;
    };

    const structures = [];
    const trees = [];
    const bushes = [];
    const props = [];
    const flowers = [];

    // 2. Origin Chunk (0, 0) — Handcrafted Octopath x Mario Storybook Sanctuary Village!
    if (cx === 0 && cz === 0) {
      // Elevated Golden Christendom Rose-Window Abbey overlooking the village square
      const abbeyY = flattenPad(18, 9.5, 4.4, 7.5, true);
      footprints.push({ x: 18, z: 9.5, r: 5.5 });
      structures.push({ type: 'abbey', lx: 18, lz: 9.5, y: abbeyY, rot: 0, roof: 'roofGold' });

      // Two charming Octopath x Mario Tudor Pastel Cottages curving around the plaza
      const cot1Y = flattenPad(8.5, 16.5, 2.8, 5.2, false);
      footprints.push({ x: 8.5, z: 16.5, r: 4.0 });
      structures.push({ type: 'cottage', lx: 8.5, lz: 16.5, y: cot1Y, rot: 0.72, roof: 'roofPink' });

      const cot2Y = flattenPad(27.5, 13.5, 2.8, 5.2, false);
      footprints.push({ x: 27.5, z: 13.5, r: 4.0 });
      structures.push({ type: 'cottage', lx: 27.5, lz: 13.5, y: cot2Y, rot: -0.78, roof: 'roofBlue' });

      // Redeemed Solarpunk / Mario-Galaxy Celestial Holo-Arch framing the southern lane
      const archY = flattenPad(18.5, 27.5, 2.6, 5.0, true);
      footprints.push({ x: 18.5, z: 27.5, r: 3.6 });
      structures.push({ type: 'cyberArch', lx: 18.5, lz: 27.5, y: archY, rot: 0.08, holo: 'holoCross' });

      // Zelda-Narnia Crystal Shrine nestled beside the crystal cove
      const shrineY = flattenPad(22.0, 21.0, 2.2, 4.2, true);
      footprints.push({ x: 22.0, z: 21.0, r: 3.0 });
      structures.push({ type: 'crystalShrine', lx: 22.0, lz: 21.0, y: shrineY, rot: 0 });

      // Iconic Narnia Lampposts illuminating the winding village lanes!
      const lampSpots = [[13.8, 17.5], [14.2, 24.0], [22.2, 15.2]];
      for (const [lx, lz] of lampSpots) {
        footprints.push({ x: lx, z: lz, r: 1.4 });
        props.push({ type: 'lamppost', lx, lz, y: sampleLocalH(lx, lz) });
      }

      // Cheerful cartoon smiling-sun hologram sign on the western crossroads
      footprints.push({ x: 10.5, z: 23.5, r: 1.5 });
      props.push({ type: 'holoSign', lx: 10.5, lz: 23.5, y: sampleLocalH(10.5, 23.5), holo: 'holoSun' });
    } else {
      // 3. Procedural Landmarks tailored per Biome
      const roofPool = ['roofPink', 'roofBlue', 'roofGold', 'roofMint'];
      const holoPool = ['holoCross', 'holoSun', 'holoHeart', 'holoStar'];
      const landmarkCount = biome.id === 'NEON_SANCTUM' ? 3 : 2;

      for (let i = 0; i < landmarkCount; i++) {
        for (let attempt = 0; attempt < 22; attempt++) {
          const lx = 6 + rng() * (CHUNK_WORLD_SIZE - 12);
          const lz = 6 + rng() * (CHUNK_WORLD_SIZE - 12);
          const rot = (rng() - 0.5) * 1.4; // natural storybook facing angles (not rigid 90-deg grid!)
          const pick = rng();

          let type = 'cottage';
          let rad = 3.8;
          let padIn = 2.6;
          let padOut = 5.0;
          let plaza = false;

          if (biome.id === 'ABBEY_MEADOW') {
            if (i === 0 && pick < 0.52) {
              type = 'abbey';
              rad = 5.4;
              padIn = 4.2;
              padOut = 7.2;
              plaza = true;
            } else if (pick < 0.82) {
              type = 'cottage';
            } else {
              type = 'bellPavilion';
              plaza = true;
            }
          } else if (biome.id === 'LANTERN_WOODS') {
            if (pick < 0.42) {
              type = 'crystalShrine';
              rad = 3.2;
              plaza = true;
            } else if (pick < 0.72) {
              type = 'stoneArch';
              rad = 3.2;
            } else {
              type = 'cottage';
            }
          } else if (biome.id === 'NEON_SANCTUM') {
            if (i === 0 && pick < 0.55) {
              type = 'cyberSpire';
              rad = 4.8;
              padIn = 3.6;
              padOut = 6.6;
              plaza = true;
            } else if (pick < 0.85) {
              type = 'cyberArch';
              rad = 3.5;
              plaza = true;
            } else {
              type = 'abbey';
              rad = 5.4;
              padIn = 4.2;
              padOut = 7.2;
              plaza = true;
            }
          } else {
            if (pick < 0.45) {
              type = 'bellPavilion';
              plaza = true;
            } else if (pick < 0.78) {
              type = 'crystalShrine';
              rad = 3.2;
            } else {
              type = 'cottage';
            }
          }

          if (isClear(lx, lz, rad)) {
            const y = flattenPad(lx, lz, padIn, padOut, plaza);
            footprints.push({ x: lx, z: lz, r: rad });
            structures.push({
              type,
              lx,
              lz,
              y,
              rot,
              roof: roofPool[Math.floor(rng() * roofPool.length)],
              holo: holoPool[Math.floor(rng() * holoPool.length)],
            });
            break;
          }
        }
      }

      // Narnia Lampposts & Cheerful Hologram Signs
      const lampCount = biome.id === 'LANTERN_WOODS' ? 3 : 2;
      for (let i = 0; i < lampCount; i++) {
        for (let attempt = 0; attempt < 16; attempt++) {
          const lx = 4 + rng() * (CHUNK_WORLD_SIZE - 8);
          const lz = 4 + rng() * (CHUNK_WORLD_SIZE - 8);
          if (isClear(lx, lz, 1.5)) {
            footprints.push({ x: lx, z: lz, r: 1.5 });
            const useHolo = biome.id === 'NEON_SANCTUM' ? rng() < 0.65 : rng() < 0.25;
            props.push({
              type: useHolo ? 'holoSign' : 'lamppost',
              lx,
              lz,
              y: sampleLocalH(lx, lz),
              holo: holoPool[Math.floor(rng() * holoPool.length)],
            });
            break;
          }
        }
      }
    }

    // 4. Lush HD-2D Painterly Trees (Octopath Traveler x Super Mario!)
    const treeTarget =
      biome.id === 'LANTERN_WOODS'
        ? 22
        : biome.id === 'ABBEY_MEADOW'
        ? 15
        : biome.id === 'CRYSTAL_HARBOR'
        ? 12
        : 10;

    for (let i = 0; i < treeTarget; i++) {
      const lx = 2.0 + rng() * (CHUNK_WORLD_SIZE - 4.0);
      const lz = 2.0 + rng() * (CHUNK_WORLD_SIZE - 4.0);
      if (!isClear(lx, lz, 2.0)) continue;
      // Don't plant right in the middle of cobblestone roads
      const gx = Math.min(CHUNK_SEGMENTS, Math.round((lx / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      const gz = Math.min(CHUNK_SEGMENTS, Math.round((lz / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      if (pathMask[gz * CHUNK_GRID + gx] > 0.35) continue;

      footprints.push({ x: lx, z: lz, r: 1.9 });
      const kind = biome.treeTypes[Math.floor(rng() * biome.treeTypes.length)];
      trees.push({
        lx,
        lz,
        y: sampleLocalH(lx, lz),
        kind,
        scale: 0.88 + rng() * 0.44,
        rot: rng() * Math.PI,
      });
    }

    // 5. Cute Super Mario-style Rounded Flowering Bushes
    const bushTarget = 14;
    for (let i = 0; i < bushTarget; i++) {
      const lx = 1.8 + rng() * (CHUNK_WORLD_SIZE - 3.6);
      const lz = 1.8 + rng() * (CHUNK_WORLD_SIZE - 3.6);
      if (!isClear(lx, lz, 1.1)) continue;
      const gx = Math.min(CHUNK_SEGMENTS, Math.round((lx / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      const gz = Math.min(CHUNK_SEGMENTS, Math.round((lz / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      if (pathMask[gz * CHUNK_GRID + gx] > 0.3) continue;

      bushes.push({
        lx,
        lz,
        y: sampleLocalH(lx, lz),
        kind: rng() < 0.55 ? 'bushMeadow' : 'bushSakura',
        scale: 0.8 + rng() * 0.5,
      });
    }

    // 6. Swaying 2.5D Pixel Wildflowers, Meadow Grass Tufts & Water Lily Pads
    for (let i = 0; i < 95; i++) {
      const lx = 1.0 + rng() * (CHUNK_WORLD_SIZE - 2.0);
      const lz = 1.0 + rng() * (CHUNK_WORLD_SIZE - 2.0);
      const y = sampleLocalH(lx, lz);
      if (y < WATER_LEVEL - 0.15) {
        if (rng() < 0.22) {
          props.push({ type: 'lilyPad', lx, lz, y: WATER_LEVEL + 0.04, rot: rng() * Math.PI * 2 });
        }
        continue;
      }
      if (y < WATER_LEVEL + 0.2 || sampleLocalSlope(lx, lz) > 0.5) continue;
      const gx = Math.min(CHUNK_SEGMENTS, Math.round((lx / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      const gz = Math.min(CHUNK_SEGMENTS, Math.round((lz / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      if (pathMask[gz * CHUNK_GRID + gx] > 0.35) continue;

      const roll = rng();
      const kind =
        roll < 0.45
          ? 'grassTuft'
          : biome.flowerTypes[Math.floor(rng() * biome.flowerTypes.length)];
      flowers.push({
        lx,
        lz,
        y,
        kind,
        scale: 0.72 + rng() * 0.48,
      });
    }

    return {
      v: 2,
      cx,
      cz,
      biomeId: biome.id,
      biomeName: biome.name,
      placeName,
      formedAt: Date.now(),
      heights,
      pathMask,
      structures,
      trees,
      bushes,
      props,
      flowers,
    };
  }
}
