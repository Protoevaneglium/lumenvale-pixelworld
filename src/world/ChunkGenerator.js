import { Noise2D, createRng, hashCoords } from './Noise.js';
import { pickBiome, generatePlaceName } from './Biomes.js';

import {
  CHUNK_SEGMENTS, CHUNK_GRID, CHUNK_WORLD_SIZE, WATER_LEVEL,
  siteQueries, radiusOf, connectDoors, offset, spaced,
} from './SitePlan.js';
export { CHUNK_SEGMENTS, CHUNK_GRID, CHUNK_WORLD_SIZE, WATER_LEVEL };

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

  // Local maxima give hubs a one-chunk buffer, including across negative
  // coordinates. No dependence on which neighbours have already been visited.
  _isHub(cx, cz) {
    if (Math.abs(cx) <= 1 && Math.abs(cz) <= 1) return false;
    const rank = (x, z) => hashCoords(x, z, this.seed ^ 0x1981);
    const here = rank(cx, cz);
    for (let z = cz - 1; z <= cz + 1; z++) {
      for (let x = cx - 1; x <= cx + 1; x++) {
        if (rank(x, z) > here) return false;
      }
    }
    return true;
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

    for (let gz = 0; gz < CHUNK_GRID; gz++) {
      for (let gx = 0; gx < CHUNK_GRID; gx++) {
        const idx = gz * CHUNK_GRID + gx;
        const wx = originX + gx * step;
        const wz = originZ + gz * step;
        const h = this.sampleWorldHeight(wx, wz);
        heights[idx] = Math.round(h * 100) / 100;
        pathMask[idx] = Math.round(this.samplePathMask(wx, wz, h) * 100) / 100;
      }
    }

    const site = siteQueries({ heights, pathMask });
    const { height: sampleLocalH, slope: sampleLocalSlope } = site;
    const footprints = [];
    const isClear = (lx, lz, r, maxSlope) =>
      Math.min(lx, lz, CHUNK_WORLD_SIZE - lx, CHUNK_WORLD_SIZE - lz) > r + 0.3 &&
      sampleLocalH(lx, lz) > 0.4 && sampleLocalSlope(lx, lz) <= maxSlope &&
      spaced(lx, lz, footprints, r);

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
    const origin = cx === 0 && cz === 0;
    const trees = [];
    const bushes = [];
    const props = [];
    const flowers = [];

    // 2. Origin Chunk (0, 0) — Welcoming Showcase Village (Abbey + Bakery + Windmill + Market + Lampposts!)
    if (origin) {
      const abbeyY = flattenPad(18, 9.0, 4.4, 7.2, true);
      footprints.push({ lx: 18, lz: 9.0, r: 5.4 });
      structures.push({
        type: 'abbey',
        lx: 18,
        lz: 9.0,
        y: abbeyY,
        rot: 0,
        dna: { roof: 'roofGold', wall: 'abbeyStone', awning: 'awningGold', holo: 'holoCross', variant: 0, scale: 1.0, hasChimney: false, hasBanner: true },
      });

      const bakY = flattenPad(8.8, 17.5, 2.8, 5.0, false);
      footprints.push({ lx: 8.8, lz: 17.5, r: 4.0 });
      structures.push({
        type: 'bakery',
        lx: 8.8,
        lz: 17.5,
        y: bakY,
        rot: 0.78,
        dna: { roof: 'roofPink', wall: 'cottagePeach', awning: 'awningCoral', holo: 'holoHeart', variant: 1, scale: 1.0, hasChimney: true, hasFence: true },
      });

      const millY = flattenPad(27.5, 11.5, 2.8, 5.0, false);
      footprints.push({ lx: 27.5, lz: 11.5, r: 4.2 });
      structures.push({
        type: 'windmill',
        lx: 27.5,
        lz: 11.5,
        y: millY,
        rot: -0.65,
        dna: { roof: 'roofBlue', wall: 'abbeyStone', awning: 'awningBlue', variant: 0, scale: 1.05 },
      });

      const mktY = flattenPad(12.2, 26.0, 2.2, 4.0, true);
      footprints.push({ lx: 12.2, lz: 26.0, r: 3.2 });
      structures.push({
        type: 'marketStall',
        lx: 12.2,
        lz: 26.0,
        y: mktY,
        rot: 0.35,
        dna: { roof: 'roofMint', awning: 'awningMint', variant: 2, scale: 1.0 },
      });

      const wellY = flattenPad(22.5, 19.2, 1.8, 3.4, true);
      footprints.push({ lx: 22.5, lz: 19.2, r: 2.5 });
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
        footprints.push({ lx, lz, r: 1.3 });
        props.push({ type: 'lamppost', lx, lz, y: sampleLocalH(lx, lz) });
      }
      props.push({ type: 'signpost', lx: 16.02, lz: 26.0, y: sampleLocalH(16.02, 26.0), rot: 0.62 });
      props.push({ type: 'bench', lx: 14.8, lz: 19.5, y: sampleLocalH(14.8, 19.5), rot: Math.PI / 2 });
      props.push({ type: 'hayBale', lx: 29.8, lz: 15.0, y: sampleLocalH(29.8, 15.0), rot: 0.6 });
    } else {
      const hub = this._isHub(cx, cz);
      const habitability = this.groveNoise.fbm(cx * 0.38 + 11.2, cz * 0.38 - 7.4, 2);
      const hasRoad = pathMask.some((v, i) => v > 0.55 && heights[i] > 0.6);
      const count = hub ? 3 + Math.floor(rng() * 2)
        : habitability > 0.08 && hasRoad ? 2 : habitability > -0.08 && hasRoad ? 1
        : rng() < 0.17 ? 1 : 0;
      const pick = list => list[Math.floor(rng() * list.length)];
      const landmarks = {
        ABBEY_MEADOW: ['abbey', 'clocktower', 'windmill', 'library'],
        BLOSSOM_ORCHARD: ['windmill', 'clocktower', 'greenhouse'],
        LANTERN_WOODS: ['crystalShrine', 'stoneArch', 'library'],
        HIGHLAND_PEAKS: ['observatory', 'watchtower', 'abbey'],
        NEON_SANCTUM: ['cyberSpire', 'cyberArch', 'observatory'],
        CRYSTAL_HARBOR: ['bellPavilion', 'crystalShrine', 'clocktower'],
      };
      const trades = {
        ABBEY_MEADOW: ['bakery', 'windmill', 'greenhouse'],
        BLOSSOM_ORCHARD: ['greenhouse', 'bakery', 'marketStall'],
        LANTERN_WOODS: ['library', 'bellPavilion', 'crystalShrine'],
        HIGHLAND_PEAKS: ['watchtower', 'windmill', 'observatory'],
        NEON_SANCTUM: ['solarGardenPod', 'greenhouse', 'marketStall'],
        CRYSTAL_HARBOR: ['bellPavilion', 'greenhouse', 'bakery'],
      };
      const used = type => structures.some(s => s.type === type);
      for (let slot = 0; slot < count; slot++) {
        // Score alternative sites before levelling any land. Leave the road
        // itself free. Later buildings prefer the first one's neighbourhood.
        let best = null;
        for (let attempt = 0; attempt < 32; attempt++) {
          const lx = 6 + rng() * 24, lz = 6 + rng() * 24;
          if (!isClear(lx, lz, 3.7, 0.35) || site.road(lx, lz) > 0.5) continue;
          const lane = site.nearest(lx, lz, (h, w) => h > 0.4 && w > 0.6, 21);
          const shore = site.nearest(lx, lz, h => h < -0.05, 5.5);
          const center = structures[0] || { lx: 18, lz: 18 };
          const d = Math.hypot(lx - center.lx, lz - center.lz);
          const score = Math.abs((lane?.d ?? 14) - 5) * 0.55 + Math.abs(d - 10) * 0.18 +
            sampleLocalSlope(lx, lz) * 6 + rng() * 2 - (shore ? 2 : 0);
          if (!best || score < best.score) best = { lx, lz, score, lane, shore, center };
        }
        if (!best) break;
        const { lx, lz, lane, shore, center } = best;
        const h = sampleLocalH(lx, lz);
        const dna = this._makeDna(rng, biome.id);
        const aim = lane || center;
        let rot = Math.atan2(aim.lx - lx, aim.lz - lz);
        let type;
        if (shore && !used('lighthouse') && !used('waterwheelMill')) {
          // The wheel is on local +X. Only allow it if its rim reaches water.
          const wheelRot = Math.atan2(lz - shore.lz, shore.lx - lx);
          const rim = offset({ lx, lz, rot: wheelRot }, 0, 3.4 * dna.scale);
          if (h < 1.15 && sampleLocalH(rim.lx, rim.lz) < -0.12) {
            type = 'waterwheelMill';
            rot = wheelRot;
          } else if ((hub || rng() < 0.055) && shore.d < 5) type = 'lighthouse';
        }
        if (!type && h > 9) type = pick(['observatory', 'watchtower', 'cottage'].filter(t => !used(t)));
        if (!type && hub && slot === 0) type = pick(landmarks[biome.id]);
        if (!type && !lane && !hub) type = pick(['cottage', 'watchtower', 'crystalShrine'].filter(t => !used(t)));
        if (!type && !used('cottage') && (slot === 1 || rng() < 0.35)) type = 'cottage';
        if (!type) {
          const options = [...trades[biome.id]];
          if (hub && slot > 1) options.push('wellPlaza', 'marketStall');
          type = pick(options.filter(t => !used(t))) || 'cottage';
        }
        const building = { type, lx, lz, rot, dna };
        const radius = radiusOf(building);
        if (!isClear(lx, lz, radius + 0.75, 0.35)) continue;
        const door = offset(building, radius + 0.45);
        if (sampleLocalH(door.lx, door.lz) < 0.4) continue;
        const pad = type === 'waterwheelMill' ? 1.55 : radius;
        const before = type === 'waterwheelMill' ? heights.slice() : null;
        building.y = flattenPad(lx, lz, pad, pad + (type === 'waterwheelMill' ? 0.5 : 1.7),
          type === 'wellPlaza' || type === 'marketStall' || type === 'abbey');
        if (type === 'waterwheelMill') {
          building.wheelOffset = 3.4;
          const rim = offset(building, 0, building.wheelOffset * dna.scale);
          if (sampleLocalH(rim.lx, rim.lz) >= 0) {
            heights.splice(0, heights.length, ...before);
            continue;
          }
        }
        structures.push(building);
        footprints.push({ lx, lz, r: radius + 0.5 });
      }
    }

    connectDoors({ structures, heights, pathMask });
    // Furniture belongs to a trade or a trail. Wilderness has small groups
    // of natural features instead of a fixed quota of village objects.
    if (!origin) {
      const furniture = {
        bakery: ['crates', 'planter'], greenhouse: ['planter'], marketStall: ['crates'],
        cottage: ['planter', 'crates'], windmill: ['hayBale'], waterwheelMill: ['crates'],
        abbey: ['bench', 'lamppost'], library: ['bench'], wellPlaza: ['bench', 'lamppost'],
        cyberSpire: ['holoSign'], solarGardenPod: ['holoSign'],
      };
      for (const s of structures) {
        const options = furniture[s.type] || ['lanternPost'];
        for (const side of [-1, 1]) {
          if (rng() < 0.28) continue;
          const { lx, lz } = offset(s, radiusOf(s) + 1.1, side * (2.5 + rng() * 1.3));
          if (!isClear(lx, lz, 1.25, 0.28) || site.road(lx, lz) > 0.38) continue;
          const type = options[side === 1 ? options.length - 1 : 0];
          props.push({ type, lx, lz, y: sampleLocalH(lx, lz), rot: s.rot - side * 0.72, holo: s.dna.holo });
          footprints.push({ lx, lz, r: 1.25 });
        }
      }
      const wild = !structures.length;
      const target = Math.floor(rng() * (wild ? 6 : 3)) + 1;
      for (let n = 0; n < target * 4 && footprints.length < structures.length + target; n++) {
        const lx = 2 + rng() * 32, lz = 2 + rng() * 32;
        if (!isClear(lx, lz, 1.4, 0.4) || site.road(lx, lz) > 0.25) continue;
        const y = sampleLocalH(lx, lz);
        const trail = site.nearest(lx, lz, (_, w) => w > 0.5, 3.4);
        const type = trail && trail.d > 1.25 && !props.some(p => p.type === 'signpost')
          ? y > 8 ? 'cairn' : 'signpost'
          : y > 8 || y < 1 ? 'boulder'
          : biome.id === 'NEON_SANCTUM' || rng() < 0.14 ? 'crystalCluster'
          : biome.id === 'LANTERN_WOODS' || rng() < 0.38 ? 'fallenLog' : 'boulder';
        const rot = trail ? Math.atan2(trail.lx - lx, trail.lz - lz) : rng() * Math.PI * 2;
        props.push({ type, lx, lz, y, rot, scale: 0.8 + rng() * 0.55 });
        footprints.push({ lx, lz, r: 1.4 });
      }
    } else {
      for (const p of props) if (p.type !== 'lamppost') footprints.push({ ...p, r: 1 });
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
    const dominant = biome.treeTypes[Math.floor(rng() * biome.treeTypes.length)];
    const plant = (lx, lz, kind, scale) => {
      footprints.push({ lx, lz, r: 0.95 });
      trees.push({ lx, lz, y: sampleLocalH(lx, lz), kind, scale, rot: rng() * Math.PI * 2 });
    };
    if (origin) {
      for (const [x, z, kind, size] of [
        [11.9, 13, 'sakura', 1.65], [24, 9, 'cypress', 1.48], [12.7, 7, 'cypress', 1.26],
        [8.2, 9, 'oak', 1.45], [29, 18, 'gold', 1.3], [12, 21.2, 'oak', 1.42],
        [24.5, 27, 'willow', 1.45], [6.2, 23, 'birch', 1.28], [22, 4, 'oak', 1.48],
      ]) if (sampleLocalH(x, z) > 0.1) plant(x, z, kind, size);
    }


    for (let i = 0; i < treeTarget * 4 && trees.length < treeTarget; i++) {
      const lx = 1.8 + rng() * (CHUNK_WORLD_SIZE - 3.6);
      const lz = 1.8 + rng() * (CHUNK_WORLD_SIZE - 3.6);
      if (!isClear(lx, lz, 1.25, 0.6) || site.road(lx, lz) > 0.28) continue;
      if (origin && lx > 11 && lx < 26 && lz > 6 && lz < 31) continue;
      const grove = this.groveNoise.sample((originX + lx) * 0.065, (originZ + lz) * 0.065);
      if (grove < -0.05 && rng() < 0.85) continue;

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
        kind = rng() < 0.55 ? dominant : biome.treeTypes[Math.floor(rng() * biome.treeTypes.length)];
      }


      // Wide natural size range: young saplings to towering ancient canopy trees!
      const isAncient = rng() < 0.14;
      const scale = isAncient ? 1.38 + rng() * 0.42 : 0.72 + rng() * 0.56;
      plant(lx, lz, kind, scale);
    }

    // 6. Rich Undergrowth Foliage: Ferns, Flowering Bushes, Berries, Lavender, Mushrooms & River Cattails!
    const bushTarget = 46;
    for (let i = 0; i < bushTarget; i++) {
      const lx = 1.4 + rng() * (CHUNK_WORLD_SIZE - 2.8);
      const lz = 1.4 + rng() * (CHUNK_WORLD_SIZE - 2.8);
      const y = sampleLocalH(lx, lz);
      if (y < WATER_LEVEL - 0.1 || y > 15.5) continue;
      if (sampleLocalSlope(lx, lz) > 0.62 || site.road(lx, lz) > 0.28 ||
          !spaced(lx, lz, footprints, 0.35)) continue;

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

      footprints.push({ lx, lz, r: 0.6 });
      bushes.push({ lx, lz, y: Math.max(WATER_LEVEL - 0.05, y), kind, scale: 0.72 + rng() * 0.62 });
    }

    // 7. Abundant Swaying 2.5D Wildflowers, Meadow Grasses & Floating Water Lilies/Lanterns!
    for (let i = 0; i < 120; i++) {
      const lx = 0.8 + rng() * (CHUNK_WORLD_SIZE - 1.6);
      const lz = 0.8 + rng() * (CHUNK_WORLD_SIZE - 1.6);
      const y = sampleLocalH(lx, lz);
      if (y < WATER_LEVEL - 0.15) {
        if (rng() < 0.08 && spaced(lx, lz, footprints, 0.65)) {
          footprints.push({ lx, lz, r: 0.65 });
          props.push({
            type: structures.length && rng() < 0.2 ? 'waterLantern' : 'lilyPad',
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
      if (pathMask[gz * CHUNK_GRID + gx] > 0.34 || site.road(lx, lz) > 0.35 ||
          !spaced(lx, lz, footprints, 0.05)) continue;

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
      planned: true,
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
