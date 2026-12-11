import { createRng, hashCoords } from './Noise.js';

export const BIOMES = {
  ABBEY_MEADOW: {
    id: 'ABBEY_MEADOW',
    name: 'Abbey Meadow',
    subtitle: 'Sunlit Chapels & Cozy Cottages',
    mapColor: '#77dc6f',
    accentColor: '#ffd966',
    topTex: 'grassMeadow',
    cliffTex: 'cliffMeadow',
    pathTex: 'cobblePath',
    treeTypes: ['oak', 'sakura', 'gold'],
    flowerTypes: ['flowerRed', 'flowerGold', 'flowerPink'],
    prefixes: ['St. Clara', 'Lumen', 'Sunbell', 'Grace', 'Clover', 'Golden', 'Meadow', 'Covenant'],
    suffixes: ['Meadow', 'Commons', 'Orchard', 'Green', 'Abbeyfield', 'Hollow', 'Terrace'],
  },
  LANTERN_WOODS: {
    id: 'LANTERN_WOODS',
    name: 'Lantern Woods',
    subtitle: 'Enchanted Narnia Glades & Ancient Shrines',
    mapColor: '#4ac28a',
    accentColor: '#ffbe55',
    topTex: 'grassWoods',
    cliffTex: 'cliffWoods',
    pathTex: 'cobblePath',
    treeTypes: ['teal', 'gold', 'oak'],
    flowerTypes: ['flowerCyan', 'flowerGold', 'flowerPink'],
    prefixes: ['Aslan', 'Spare-Oom', 'Lantern', 'Fawn', 'Starlight', 'Whisper', 'Cairn', 'Silver'],
    suffixes: ['Glade', 'Woods', 'Grove', 'Sanctuary', 'Thicket', 'Crossing', 'Dell'],
  },
  NEON_SANCTUM: {
    id: 'NEON_SANCTUM',
    name: 'Neon Sanctum',
    subtitle: 'Redeemed Solarpunk Plazas & Holo-Arches',
    mapColor: '#69e8e2',
    accentColor: '#ff85c0',
    topTex: 'cyberPlaza',
    cliffTex: 'cliffCyber',
    pathTex: 'cyberPlaza',
    treeTypes: ['sakura', 'teal', 'gold'],
    flowerTypes: ['flowerCyan', 'flowerPink', 'flowerGold'],
    prefixes: ['Halo', 'Prism', 'Jubilee', 'Aether', 'Nova', 'Seraph', 'Sol', 'Chroma'],
    suffixes: ['Plaza', 'Spire', 'Arcade', 'Promenade', 'Sanctum', 'Court', 'Overlook'],
  },
  CRYSTAL_HARBOR: {
    id: 'CRYSTAL_HARBOR',
    name: 'Crystal Springs',
    subtitle: 'Sparkling Lagoons & Pastel Pavilions',
    mapColor: '#5ad1f5',
    accentColor: '#ffe978',
    topTex: 'grassHarbor',
    cliffTex: 'cliffMeadow',
    pathTex: 'cobblePath',
    treeTypes: ['sakura', 'oak', 'teal'],
    flowerTypes: ['flowerCyan', 'flowerPink', 'flowerRed'],
    prefixes: ['Azure', 'Pearl', 'Dewdrop', 'Zephyr', 'Miracle', 'Bell', 'Coral', 'Radiant'],
    suffixes: ['Springs', 'Lagoon', 'Basin', 'Isles', 'Cove', 'Shallows', 'Gardens'],
  },
};

export function pickBiome(cx, cz, tempNoise, cyberNoise) {
  if (cx === 0 && cz === 0) return BIOMES.ABBEY_MEADOW;

  const t = tempNoise.fbm(cx * 0.16, cz * 0.16, 3);
  const c = cyberNoise.fbm(cx * 0.16 + 43.1, cz * 0.16 - 19.7, 3);

  if (c > 0.18) return BIOMES.NEON_SANCTUM;
  if (t < -0.14) return BIOMES.LANTERN_WOODS;
  if (c < -0.16) return BIOMES.CRYSTAL_HARBOR;
  return BIOMES.ABBEY_MEADOW;
}

export function generatePlaceName(cx, cz, biome, seed) {
  if (cx === 0 && cz === 0) return 'Lumenvale Abbey Commons';
  const rng = createRng(hashCoords(cx, cz, seed ^ 0x51a7));
  const pre = biome.prefixes[Math.floor(rng() * biome.prefixes.length)];
  const suf = biome.suffixes[Math.floor(rng() * biome.suffixes.length)];
  return `${pre} ${suf}`;
}
