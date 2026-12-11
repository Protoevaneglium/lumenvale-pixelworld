import { Noise2D, createRng, hashCoords } from './Noise.js';
import { pickBiome, generatePlaceName } from './Biomes.js';

// Lumenvale v0.3 — Macro-Landform World Generator
// Dramatic mountains, deep sheltered valleys, big rolling hills, winding continuous rivers,
// stepped plateaus, dense multi-species foliage, rare landmarks & ~100 curated distinct assets!

export const CHUNK_SEGMENTS = 24;
export const CHUNK_GRID = CHUNK_SEGMENTS + 1;
export const CHUNK_WORLD_SIZE = 36.0;
export const WATER_LEVEL = 0.0;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function smoothTerrace(h, step = 2.1, sharpness = 0.45) {
  const scaled = h / step;
  const base = Math.floor(scaled);
  const frac = scaled - base;
  const s = frac * frac * (3 - 2 * frac);
  return (base + frac * (1 - sharpness) + s * sharpness) * step;
}

const ALL_ROOFS = ['roofPink', 'roofBlue', 'roofGold', 'roofMint', 'roofLavender', 'roofTerracotta', 'roofSlate'];
const ALL_WALLS = ['cottageWall', 'cottagePeach', 'alpineTimber', 'abbeyStone', 'slateStone'];
const ALL_AWNINGS = ['awningCoral', 'awningBlue', 'awningMint', 'awningGold'];
const ALL_HOLOS = ['holoCross', 'holoSun', 'holoHeart', 'holoStar'];

export class ChunkGenerator {
  constructor(seed) {
    this.setSeed(seed);
  }

  setSeed(seed) {
    this.seed = seed;
    this.continentalNoise = new Noise2D(seed + 11);
    this.mountainNoise = new Noise2D(seed + 29);
    this.hillNoise = new Noise2D(seed + 41);
    this.warpNoiseX = new Noise2D(seed + 67);
    this.warpNoiseZ = new Noise2D(seed + 83);
    this.tempNoise = new Noise2D(seed + 53);
    this.cyberNoise = new Noise2D(seed + 97);
    this.roadNoise = new Noise2D(seed + 131);
    this.riverNoise = new Noise2D(seed + 173);
    this.lakeNoise = new Noise2D(seed + 211);
    this.groveNoise = new Noise2D(seed + 257);
  }

  // Exact world-space continuous landform height:
  // Combines sweeping valleys, big hills, soaring ridged alpine mountains, plateaus & wide rivers!
  sampleWorldHeight(wx, wz) {
    // Domain-warp coordinates slightly so valleys, ridges & rivers curve organically like real geography
    const warpX = this.warpNoiseX.fbm(wx * 0.0085, wz * 0.0085, 2) * 18.0;
    const warpZ = this.warpNoiseZ.fbm(wx * 0.0085 + 31.4, wz * 0.0085 - 17.2, 2) * 18.0;
    const ux = wx + warpX;
    const uz = wz + warpZ;

    // 1. Continental macro-relief: separates broad valleys, big rolling hills, and mountain chains!
    const cont = this.continentalNoise.fbm(ux * 0.0042, uz * 0.0042, 3); // roughly [-0.7, 0.7]
    const bigHills = this.hillNoise.fbm(wx * 0.011, wz * 0.011, 3) * 4.8;
    const smallDetail = this.hillNoise.fbm(wx * 0.036, wz * 0.036, 2) * 1.1;

    // 2. Dramatic Ridged Mountains where continental elevation is high!
    const ridgeRaw = 1.0 - Math.abs(this.mountainNoise.fbm(ux * 0.0085, uz * 0.0085, 4));
    const ridgePeak = Math.pow(Math.max(0, ridgeRaw), 2.35);
    const mountainMask = smoothstep(0.06, 0.44, cont);
    const mountains = ridgePeak * mountainMask * 24.5;

    // 3. Sheltered Lush Valleys & Lake Basins where continental elevation dips low
    const valleyDip = smoothstep(-0.08, -0.45, cont) * 3.8;

    // Combine base height + soft storybook plateau feel on mid-elevation hills
    let h = 2.4 + cont * 4.5 + bigHills + smallDetail + mountains - valleyDip;
    if (h > 1.2 && h < 11.5 && mountainMask < 0.35) {
      h = smoothTerrace(h, 2.2, 0.38);
    }

    // 4. Broad Winding Continuous Rivers carving gracefully through valleys & hills!
    const rivRaw = Math.abs(this.riverNoise.fbm(ux * 0.0075 + 9.2, uz * 0.0075 - 5.4, 3));
    const riverWidth = 0.068 + smoothstep(0.25, -0.25, cont) * 0.035;
    if (rivRaw < riverWidth) {
      const riverCut = 1.0 - smoothstep(riverWidth * 0.25, riverWidth, rivRaw);
      // Carve smoothly down below water level to form real river channels & gentle riverbanks!
      const riverbedY = -1.35;
      h = h * (1 - riverCut * 0.88) + riverbedY * (riverCut * 0.88);
    }

    // Occasional serene mountain tarns / crystal lakes in sheltered bowls
    const lakeVal = this.lakeNoise.fbm(wx * 0.009 - 14.0, wz * 0.009 + 21.0, 2);
    if (lakeVal < -0.32 && mountainMask < 0.3) {
      const lakeCut = smoothstep(-0.32, -0.5, lakeVal);
      h -= lakeCut * 3.4;
    }

    // 5. Scenic Origin Sanctuary Valley around (18, 18) with panoramic hills rising in the distance!
    const ox = wx - 18.0;
    const oz = wz - 18.0;
    const originDist = Math.hypot(ox, oz);
    if (originDist < 26.0) {
      const blend = 1.0 - smoothstep(13.5, 26.0, originDist);
      let originH = 1.85 + (1.0 - smoothstep(3.5, 11.5, Math.hypot(wx - 18.0, wz - 9.0))) * 1.9;
      // Sparkling crystal river-cove hugging the eastern meadow
      const coveDist = Math.hypot((wx - 29.0) * 0.82, (wz - 24.5) * 0.72);
      if (coveDist < 7.4) {
        originH -= (1.0 - smoothstep(2.4, 7.4, coveDist)) * 2.85;
      }
      h = h * (1 - blend) + originH * blend;
    }

    return h;
  }

  samplePathMask(wx, wz, h) {
    if (h <= WATER_LEVEL + 0.3 || h > 13.5) return 0;

    let mask = 0;
    // Origin Abbey terrace & winding cobblestone village lane
    const dAbbey = Math.hypot(wx - 18.0, wz - 9.5);
    if (dAbbey < 6.4) mask = Math.max(mask, 1.0 - smoothstep(4.2, 6.4, dAbbey));

    const laneCenterX = 18.0 + Math.sin((wz - 18.0) * 0.14) * 2.2;
    const distLane = Math.abs(wx - laneCenterX);
    if (wz > 9 && wz < 35 && distLane < 2.9) {
      mask = Math.max(mask, 1.0 - smoothstep(1.2, 2.9, distLane));
    }

    // Winding regional dirt/cobblestone pilgrimage roads across the continent
    const rVal = Math.abs(this.roadNoise.fbm(wx * 0.017, wz * 0.017, 2));
    if (rVal < 0.036) {
      mask = Math.max(mask, 1.0 - smoothstep(0.014, 0.036, rVal));
    }
    return mask;
  }

  // Pick a distinct non-repetitive architectural archetype based on biome, elevation, water proximity & regional pacing
  _pickArchetype(cx, cz, biomeId, h, nearWater, rng, isLandmarkCell) {
    // Arches are now genuinely RARE special gateways (~3-4% chance)!
    if (rng() < 0.035) {
      return biomeId === 'NEON_SANCTUM' ? 'cyberArch' : 'stoneArch';
    }

    // Waterfront specialists when perched right next to a river or crystal lake!
    if (nearWater && rng() < 0.58) {
      const r = rng();
      if (r < 0.42) return 'waterwheelMill';
      if (r < 0.72) return 'lighthouse';
      return 'bellPavilion';
    }

    // High mountain / ridge specialists!
    if (h > 8.5) {
      const r = rng();
      if (r < 0.34) return 'watchtower';
      if (r < 0.62) return 'observatory';
      if (r < 0.82) return 'windmill';
      return 'cottage'; // alpine chalet!
    }

    // Grand regional landmarks only appear in designated landmark cells so they NEVER spam every chunk!
    if (isLandmarkCell) {
      if (biomeId === 'ABBEY_MEADOW') {
        const pool = ['abbey', 'clocktower', 'windmill', 'library', 'greenhouse'];
        return pool[Math.floor(rng() * pool.length)];
      }
      if (biomeId === 'BLOSSOM_ORCHARD') {
        const pool = ['windmill', 'bakery', 'greenhouse', 'clocktower', 'marketStall'];
        return pool[Math.floor(rng() * pool.length)];
      }
      if (biomeId === 'LANTERN_WOODS') {
        const pool = ['crystalShrine', 'library', 'watchtower', 'waterwheelMill', 'abbey'];
        return pool[Math.floor(rng() * pool.length)];
      }
      if (biomeId === 'HIGHLAND_PEAKS') {
        const pool = ['observatory', 'watchtower', 'windmill', 'abbey', 'clocktower'];
        return pool[Math.floor(rng() * pool.length)];
      }
      if (biomeId === 'NEON_SANCTUM') {
        const pool = ['cyberSpire', 'observatory', 'greenhouse', 'solarGardenPod', 'clocktower'];
        return pool[Math.floor(rng() * pool.length)];
      }
      // CRYSTAL_HARBOR
      const pool = ['lighthouse', 'bellPavilion', 'waterwheelMill', 'crystalShrine', 'marketStall'];
      return pool[Math.floor(rng() * pool.length)];
    }

    // Everyday varied village / countryside structures (NOT just houses & churches!)
    const everydayByBiome = {
      ABBEY_MEADOW: ['bakery', 'marketStall', 'wellPlaza', 'windmill', 'cottage', 'library', 'greenhouse'],
      BLOSSOM_ORCHARD: ['bakery', 'marketStall', 'greenhouse', 'windmill', 'wellPlaza', 'cottage'],
      LANTERN_WOODS: ['watchtower', 'wellPlaza', 'library', 'cottage', 'crystalShrine', 'bellPavilion'],
      HIGHLAND_PEAKS: ['watchtower', 'cottage', 'windmill', 'wellPlaza', 'observatory'],
      NEON_SANCTUM: ['solarGardenPod', 'greenhouse', 'observatory', 'marketStall', 'bakery', 'clocktower'],
      CRYSTAL_HARBOR: ['marketStall', 'bellPavilion', 'waterwheelMill', 'bakery', 'wellPlaza', 'cottage'],
    };
    const list = everydayByBiome[biomeId] || everydayByBiome.ABBEY_MEADOW;
    return list[Math.floor(rng() * list.length)];
  }

  _makeDna(rng, biomeId) {
    return {
      roof: ALL_ROOFS[Math.floor(rng() * ALL_ROOFS.length)],
      wall:
        biomeId === 'HIGHLAND_PEAKS'
          ? rng() < 0.6
            ? 'alpineTimber'
            : 'slateStone'
          : ALL_WALLS[Math.floor(rng() * ALL_WALLS.length)],
      awning: ALL_AWNINGS[Math.floor(rng() * ALL_AWNINGS.length)],
      holo: ALL_HOLOS[Math.floor(rng() * ALL_HOLOS.length)],
      variant: Math.floor(rng() * 4), // wing/turret/story/silhouette variant!
      scale: 0.88 + rng() * 0.28,
      hasChimney: rng() < 0.65,
      hasBanner: rng() < 0.5,
      hasFence: rng() < 0.45,
      hasBalcony: rng() < 0.45,
    };
  }

  generate(cx, cz) {
    const biome = pickBiome(cx, cz, this.tempNoise, this.cyberNoise, this.mountainNoise);
    const placeName = generatePlaceName(cx, cz, biome, this.seed);
    const rng = createRng(hashCoords(cx, cz, this.seed ^ 0x9e3779b9));

    const originX = cx * CHUNK_WORLD_SIZE;
    const originZ = cz * CHUNK_WORLD_SIZE;
    const step = CHUNK_WORLD_SIZE / CHUNK_SEGMENTS;

    // 1. Sample 25x25 continuous vertex heightfield & path weights
    const heights = new Array(CHUNK_GRID * CHUNK_GRID);
    const pathMask = new Array(CHUNK_GRID * CHUNK_GRID);
    let minH = 999;
    let maxH = -999;

    for (let gz = 0; gz < CHUNK_GRID; gz++) {
      for (let gx = 0; gx < CHUNK_GRID; gx++) {
        const idx = gz * CHUNK_GRID + gx;
        const wx = originX + gx * step;
        const wz = originZ + gz * step;
        const h = this.sampleWorldHeight(wx, wz);
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
        heights[idx] = Math.round(h * 100) / 100;
        pathMask[idx] = Math.round(this.samplePathMask(wx, wz, h) * 100) / 100;
      }
    }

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
      return (h00 + (h10 - h00) * tx) * (1 - tz) + (h01 + (h11 - h01) * tx) * tz;
    };

    const sampleLocalSlope = (lx, lz) => {
      const d = 1.4;
      const hx = Math.abs(sampleLocalH(lx + d, lz) - sampleLocalH(lx - d, lz)) / (2 * d);
      const hz = Math.abs(sampleLocalH(lx, lz + d) - sampleLocalH(lx, lz - d)) / (2 * d);
      return Math.hypot(hx, hz);
    };

    const isNearWater = (lx, lz) => {
      for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
        const nx = Math.max(1, Math.min(CHUNK_WORLD_SIZE - 1, lx + dx));
        const nz = Math.max(1, Math.min(CHUNK_WORLD_SIZE - 1, lz + dz));
        if (sampleLocalH(nx, nz) <= WATER_LEVEL + 0.15) return true;
      }
      return false;
    };

    const footprints = [];
    const isClear = (lx, lz, rad, maxSlope = 0.45) => {
      if (lx < rad + 2.0 || lx > CHUNK_WORLD_SIZE - rad - 2.0) return false;
      if (lz < rad + 2.0 || lz > CHUNK_WORLD_SIZE - rad - 2.0) return false;
      const h = sampleLocalH(lx, lz);
      if (h < WATER_LEVEL + 0.4) return false;
      if (sampleLocalSlope(lx, lz) > maxSlope) return false;
      for (const fp of footprints) {
        if (Math.hypot(lx - fp.x, lz - fp.z) < rad + fp.r) return false;
      }
      return true;
    };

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

    // 2. Origin Chunk (0, 0) — Welcoming Showcase Village (Abbey + Bakery + Windmill + Market + Lampposts!)
    if (cx === 0 && cz === 0) {
      const abbeyY = flattenPad(18, 9.0, 4.4, 7.2, true);
      footprints.push({ x: 18, z: 9.0, r: 5.4 });
      structures.push({
        type: 'abbey',
        lx: 18,
        lz: 9.0,
        y: abbeyY,
        rot: 0,
        dna: { roof: 'roofGold', wall: 'abbeyStone', awning: 'awningGold', holo: 'holoCross', variant: 0, scale: 1.0, hasChimney: false, hasBanner: true },
      });

      const bakY = flattenPad(8.8, 17.5, 2.8, 5.0, false);
      footprints.push({ x: 8.8, z: 17.5, r: 4.0 });
      structures.push({
        type: 'bakery',
        lx: 8.8,
        lz: 17.5,
        y: bakY,
        rot: 0.78,
        dna: { roof: 'roofPink', wall: 'cottagePeach', awning: 'awningCoral', holo: 'holoHeart', variant: 1, scale: 1.0, hasChimney: true, hasFence: true },
      });

      const millY = flattenPad(27.5, 11.5, 2.8, 5.0, false);
      footprints.push({ x: 27.5, z: 11.5, r: 4.2 });
      structures.push({
        type: 'windmill',
        lx: 27.5,
        lz: 11.5,
        y: millY,
        rot: -0.65,
        dna: { roof: 'roofBlue', wall: 'abbeyStone', awning: 'awningBlue', variant: 0, scale: 1.05 },
      });

      const mktY = flattenPad(12.2, 26.0, 2.2, 4.0, true);
      footprints.push({ x: 12.2, z: 26.0, r: 3.2 });
      structures.push({
        type: 'marketStall',
        lx: 12.2,
        lz: 26.0,
        y: mktY,
        rot: 0.35,
        dna: { roof: 'roofMint', awning: 'awningMint', variant: 2, scale: 1.0 },
      });

      const wellY = flattenPad(22.5, 19.2, 1.8, 3.4, true);
      footprints.push({ x: 22.5, z: 19.2, r: 2.5 });
      structures.push({
        type: 'wellPlaza',
        lx: 22.5,
        lz: 19.2,
        y: wellY,
        rot: 0.2,
        dna: { roof: 'roofTerracotta', variant: 0, scale: 1.0 },
      });

      // Iconic Narnia Lampposts + cozy village props
      for (const [lx, lz] of [[14.5, 16.5], [15.5, 23.0], [21.8, 14.5]]) {
        footprints.push({ x: lx, z: lz, r: 1.3 });
        props.push({ type: 'lamppost', lx, lz, y: sampleLocalH(lx, lz) });
      }
      props.push({ type: 'signpost', lx: 19.5, lz: 25.0, y: sampleLocalH(19.5, 25.0), rot: -0.4 });
      props.push({ type: 'bench', lx: 14.8, lz: 19.5, y: sampleLocalH(14.8, 19.5), rot: Math.PI / 2 });
      props.push({ type: 'hayBale', lx: 29.8, lz: 15.0, y: sampleLocalH(29.8, 15.0), rot: 0.6 });
    } else {
      // 3. Regional Anti-Repetition Settlement vs Wilderness Pacing!
      // Decide whether this chunk is Wild Nature (~42%), Cozy Outpost (~36%), or Regional Landmark/Hamlet (~22%)
      const settlementNoise = this.groveNoise.fbm(cx * 0.38 + 11.2, cz * 0.38 - 7.4, 2);
      const isHighMountainChunk = minH > 11.5;

      // Regional 2x2 macro-cell landmark lottery so grand buildings are genuinely rare & unforgettable!
      const regionHash = hashCoords(Math.floor(cx / 2), Math.floor(cz / 2), this.seed ^ 0x33a1);
      const landmarkSubX = regionHash & 1;
      const landmarkSubZ = (regionHash >> 1) & 1;
      const isLandmarkCell =
        (((cx % 2) + 2) % 2) === landmarkSubX &&
        (((cz % 2) + 2) % 2) === landmarkSubZ &&
        ((regionHash >> 3) % 3 !== 0); // ~1 in 6 chunks gets a true grand regional landmark!

      let targetBuildings = 0;
      if (isLandmarkCell) targetBuildings = 1 + (rng() < 0.4 ? 1 : 0);
      else if (settlementNoise > 0.14 && !isHighMountainChunk) targetBuildings = 2;
      else if (settlementNoise > -0.1 && !isHighMountainChunk) targetBuildings = 1;
      else targetBuildings = 0; // Pure untamed scenic wilderness (forests, valleys, mountains, rivers)!

      for (let i = 0; i < targetBuildings; i++) {
        for (let attempt = 0; attempt < 22; attempt++) {
          const lx = 6 + rng() * (CHUNK_WORLD_SIZE - 12);
          const lz = 6 + rng() * (CHUNK_WORLD_SIZE - 12);
          const h = sampleLocalH(lx, lz);
          const nearW = isNearWater(lx, lz);
          const type = this._pickArchetype(cx, cz, biome.id, h, nearW, rng, isLandmarkCell && i === 0);

          const isGrand = ['abbey', 'cyberSpire', 'observatory', 'clocktower', 'windmill', 'lighthouse'].includes(type);
          const rad = isGrand ? 5.0 : 3.6;
          if (!isClear(lx, lz, rad, isGrand ? 0.38 : 0.46)) continue;

          const y = flattenPad(lx, lz, isGrand ? 3.8 : 2.5, isGrand ? 6.8 : 4.8, isGrand || type === 'marketStall' || type === 'wellPlaza');
          footprints.push({ x: lx, z: lz, r: rad });
          const dna = this._makeDna(rng, biome.id);
          structures.push({
            type,
            lx,
            lz,
            y,
            rot: (rng() - 0.5) * Math.PI * 1.4,
            dna,
          });
          break;
        }
      }

      // 4. Curated Natural & Village Micro-Props (Boulders, Cairns, Logs, Benches, Barrels, Signposts, Lampposts!)
      const propPool =
        targetBuildings > 0
          ? ['lamppost', 'bench', 'crates', 'signpost', 'planter', 'hayBale', 'lanternPost', 'holoSign', 'boulder']
          : ['boulder', 'cairn', 'fallenLog', 'crystalCluster', 'signpost', 'lamppost', 'lanternPost'];

      const propTarget = targetBuildings > 0 ? 5 : 6;
      for (let i = 0; i < propTarget; i++) {
        for (let attempt = 0; attempt < 12; attempt++) {
          const lx = 3 + rng() * (CHUNK_WORLD_SIZE - 6);
          const lz = 3 + rng() * (CHUNK_WORLD_SIZE - 6);
          if (!isClear(lx, lz, 1.4, 0.72)) continue;
          footprints.push({ x: lx, z: lz, r: 1.35 });
          const pType = propPool[Math.floor(rng() * propPool.length)];
          props.push({
            type: pType,
            lx,
            lz,
            y: sampleLocalH(lx, lz),
            rot: rng() * Math.PI * 2,
            scale: 0.75 + rng() * 0.65,
            holo: ALL_HOLOS[Math.floor(rng() * ALL_HOLOS.length)],
          });
          break;
        }
      }
    }

    // 5. Lush Multi-Species Foliage Ecosystem! (12 Tree Species + Altitude Adaptation + Riverbank Willows!)
    const forestDensity = 0.55 + Math.max(0, this.groveNoise.fbm(cx * 0.28 - 4.1, cz * 0.28 + 9.3, 2) + 0.45);
    const baseTreeCount =
      biome.id === 'LANTERN_WOODS'
        ? 34
        : biome.id === 'BLOSSOM_ORCHARD'
        ? 26
        : biome.id === 'ABBEY_MEADOW'
        ? 22
        : biome.id === 'HIGHLAND_PEAKS'
        ? 24
        : biome.id === 'CRYSTAL_HARBOR'
        ? 18
        : 15;
    const treeTarget = Math.round(baseTreeCount * forestDensity);

    for (let i = 0; i < treeTarget; i++) {
      const lx = 1.8 + rng() * (CHUNK_WORLD_SIZE - 3.6);
      const lz = 1.8 + rng() * (CHUNK_WORLD_SIZE - 3.6);
      if (!isClear(lx, lz, 1.7, 0.62)) continue;

      const gx = Math.min(CHUNK_SEGMENTS, Math.round((lx / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      const gz = Math.min(CHUNK_SEGMENTS, Math.round((lz / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      if (pathMask[gz * CHUNK_GRID + gx] > 0.35) continue;

      const y = sampleLocalH(lx, lz);
      if (y > 17.5) continue; // Above snowy alpine treeline!

      // Ecological species selection!
      let kind;
      if (y > 10.5) {
        kind = rng() < 0.68 ? 'pine' : 'pineGreen'; // Alpine mountain evergreens!
      } else if (y < WATER_LEVEL + 1.1 && rng() < 0.62) {
        kind = biome.id === 'NEON_SANCTUM' ? 'holoPalm' : 'willow'; // Graceful waterside willows!
      } else {
        kind = biome.treeTypes[Math.floor(rng() * biome.treeTypes.length)];
      }

      footprints.push({ x: lx, z: lz, r: 1.55 });
      // Wide natural size range: young saplings to towering ancient canopy trees!
      const isAncient = rng() < 0.14;
      const scale = isAncient ? 1.38 + rng() * 0.42 : 0.72 + rng() * 0.56;
      trees.push({ lx, lz, y, kind, scale, rot: rng() * Math.PI * 2 });
    }

    // 6. Rich Undergrowth Foliage: Ferns, Flowering Bushes, Berries, Lavender, Mushrooms & River Cattails!
    const bushTarget = 28;
    for (let i = 0; i < bushTarget; i++) {
      const lx = 1.4 + rng() * (CHUNK_WORLD_SIZE - 2.8);
      const lz = 1.4 + rng() * (CHUNK_WORLD_SIZE - 2.8);
      const y = sampleLocalH(lx, lz);
      if (y < WATER_LEVEL - 0.1 || y > 15.5) continue;
      if (sampleLocalSlope(lx, lz) > 0.68) continue;

      const gx = Math.min(CHUNK_SEGMENTS, Math.round((lx / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      const gz = Math.min(CHUNK_SEGMENTS, Math.round((lz / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      if (pathMask[gz * CHUNK_GRID + gx] > 0.32) continue;

      let kind;
      if (y < WATER_LEVEL + 0.55) {
        kind = 'bushCattail'; // Reeds & cattails hugging the water's edge!
      } else if (y > 9.5) {
        kind = rng() < 0.65 ? 'bushLavender' : 'bushFern';
      } else {
        kind = biome.bushTypes[Math.floor(rng() * biome.bushTypes.length)];
      }

      bushes.push({ lx, lz, y: Math.max(WATER_LEVEL - 0.05, y), kind, scale: 0.72 + rng() * 0.62 });
    }

    // 7. Abundant Swaying 2.5D Wildflowers, Meadow Grasses & Floating Water Lilies/Lanterns!
    for (let i = 0; i < 120; i++) {
      const lx = 0.8 + rng() * (CHUNK_WORLD_SIZE - 1.6);
      const lz = 0.8 + rng() * (CHUNK_WORLD_SIZE - 1.6);
      const y = sampleLocalH(lx, lz);
      if (y < WATER_LEVEL - 0.15) {
        if (rng() < 0.18) {
          props.push({
            type: rng() < 0.25 ? 'waterLantern' : 'lilyPad',
            lx,
            lz,
            y: WATER_LEVEL + 0.04,
            rot: rng() * Math.PI * 2,
          });
        }
        continue;
      }
      if (y < WATER_LEVEL + 0.18 || y > 14.2 || sampleLocalSlope(lx, lz) > 0.58) continue;
      const gx = Math.min(CHUNK_SEGMENTS, Math.round((lx / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      const gz = Math.min(CHUNK_SEGMENTS, Math.round((lz / CHUNK_WORLD_SIZE) * CHUNK_SEGMENTS));
      if (pathMask[gz * CHUNK_GRID + gx] > 0.34) continue;

      const roll = rng();
      const kind =
        roll < 0.32
          ? 'grassTuft'
          : roll < 0.48
          ? 'grassTall'
          : biome.flowerTypes[Math.floor(rng() * biome.flowerTypes.length)];
      flowers.push({ lx, lz, y, kind, scale: 0.68 + rng() * 0.58 });
    }

    return {
      v: 3,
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
