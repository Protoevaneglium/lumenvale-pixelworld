import { createRng, hashCoords } from './Noise.js';

export const BIOMES = {
  ABBEY_MEADOW: {
    id: 'ABBEY_MEADOW',
    name: 'Abbey Meadow',
    subtitle: 'Sunlit Heartland Villages, Windmills & Chapels',
    mapColor: '#77dc6f',
    accentColor: '#ffd966',
    treeTypes: ['oak', 'birch', 'cypress', 'sakura', 'gold'],
    bushTypes: ['bushMeadow', 'bushBerry', 'bushFern', 'bushMushroom'],
    flowerTypes: ['flowerRed', 'flowerGold', 'flowerWhite', 'flowerPink'],
    prefixes: ['St. Clara', 'Lumen', 'Sunbell', 'Grace', 'Clover', 'Golden', 'Meadow', 'Covenant', 'Hearth'],
    suffixes: ['Meadow', 'Commons', 'Vale', 'Green', 'Abbeyfield', 'Hollow', 'Terrace', 'Shire'],
  },
  BLOSSOM_ORCHARD: {
    id: 'BLOSSOM_ORCHARD',
    name: 'Blossom Orchard',
    subtitle: 'Pastel Fruit Valleys, Bakeries & Markets',
    mapColor: '#ff9ec4',
    accentColor: '#ffe066',
    treeTypes: ['sakura', 'orange', 'oak', 'autumnRed', 'birch'],
    bushTypes: ['bushSakura', 'bushMeadow', 'bushBerry', 'bushLavender'],
    flowerTypes: ['flowerPink', 'flowerGold', 'flowerRed', 'flowerWhite'],
    prefixes: ['Peach', 'Blossom', 'Honey', 'Sunburst', 'Petal', 'Apricot', 'Rosebell', 'Jubilee'],
    suffixes: ['Orchard', 'Valley', 'Gardens', 'Bazaar', 'Hills', 'Pasture', 'Bluff'],
  },
  LANTERN_WOODS: {
    id: 'LANTERN_WOODS',
    name: 'Lantern Woods',
    subtitle: 'Enchanted Narnia Timberlands & Ancient Glades',
    mapColor: '#3eb882',
    accentColor: '#ffbe55',
    treeTypes: ['pineGreen', 'teal', 'gold', 'autumnRed', 'birch', 'oak'],
    bushTypes: ['bushFern', 'bushMushroom', 'bushGlowMoss', 'bushBerry'],
    flowerTypes: ['flowerCyan', 'flowerGold', 'flowerLavender', 'flowerWhite'],
    prefixes: ['Aslan', 'Spare-Oom', 'Lantern', 'Fawn', 'Starlight', 'Whisper', 'Cairn', 'Silver', 'Briar'],
    suffixes: ['Glade', 'Woods', 'Grove', 'Sanctuary', 'Thicket', 'Crossing', 'Dell', 'Timber'],
  },
  HIGHLAND_PEAKS: {
    id: 'HIGHLAND_PEAKS',
    name: 'Highland Peaks',
    subtitle: 'Snow-Capped Alpine Ridges, Watchtowers & Pines',
    mapColor: '#b7cee8',
    accentColor: '#e8f5ff',
    treeTypes: ['pine', 'pineGreen', 'cypress', 'birch', 'gold'],
    bushTypes: ['bushLavender', 'bushFern', 'bushBerry', 'bushMushroom'],
    flowerTypes: ['flowerLavender', 'flowerWhite', 'flowerCyan', 'flowerGold'],
    prefixes: ['Crown', 'Summit', 'Frostbell', 'Eagle', 'High', 'Alabaster', 'Cloud', 'Shepherd'],
    suffixes: ['Peaks', 'Ridge', 'Highlands', 'Pass', 'Crag', 'Overlook', 'Heights'],
  },
  NEON_SANCTUM: {
    id: 'NEON_SANCTUM',
    name: 'Neon Sanctum',
    subtitle: 'Redeemed Solarpunk Sky-Gardens & Observatories',
    mapColor: '#69e8e2',
    accentColor: '#ff85c0',
    treeTypes: ['holoPalm', 'sakura', 'teal', 'cypress', 'gold'],
    bushTypes: ['bushGlowMoss', 'bushSakura', 'bushLavender', 'bushFern'],
    flowerTypes: ['flowerCyan', 'flowerPink', 'flowerGold', 'flowerLavender'],
    prefixes: ['Halo', 'Prism', 'Jubilee', 'Aether', 'Nova', 'Seraph', 'Sol', 'Chroma'],
    suffixes: ['Plaza', 'Spire', 'Arcade', 'Promenade', 'Sanctum', 'Court', 'Observatory'],
  },
  CRYSTAL_HARBOR: {
    id: 'CRYSTAL_HARBOR',
    name: 'Crystal Springs',
    subtitle: 'Winding Rivers, Weeping Willows & Lighthouses',
    mapColor: '#5ad1f5',
    accentColor: '#ffe978',
    treeTypes: ['willow', 'sakura', 'teal', 'cypress', 'orange'],
    bushTypes: ['bushCattail', 'bushFern', 'bushSakura', 'bushGlowMoss'],
    flowerTypes: ['flowerCyan', 'flowerWhite', 'flowerPink', 'flowerGold'],
    prefixes: ['Azure', 'Pearl', 'Dewdrop', 'Zephyr', 'Miracle', 'Bell', 'Coral', 'Radiant'],
    suffixes: ['Springs', 'Lagoon', 'Basin', 'Isles', 'Cove', 'Shallows', 'Riverbend'],
  },
};

export function pickBiome(cx, cz, tempNoise, cyberNoise, mountNoise) {
  if (cx === 0 && cz === 0) return BIOMES.ABBEY_MEADOW;

  // Regional macro-scale biomes so regions feel broad, coherent, and distinct
  const m = mountNoise.fbm(cx * 0.11 - 12.3, cz * 0.11 + 8.7, 3);
  const t = tempNoise.fbm(cx * 0.12, cz * 0.12, 3);
  const c = cyberNoise.fbm(cx * 0.12 + 43.1, cz * 0.12 - 19.7, 3);

  if (m > 0.24) return BIOMES.HIGHLAND_PEAKS;
  if (c > 0.24) return BIOMES.NEON_SANCTUM;
  if (t < -0.18) return BIOMES.LANTERN_WOODS;
  if (c < -0.18) return BIOMES.CRYSTAL_HARBOR;
  if (t > 0.18) return BIOMES.BLOSSOM_ORCHARD;
  return BIOMES.ABBEY_MEADOW;
}

export function generatePlaceName(cx, cz, biome, seed) {
  if (cx === 0 && cz === 0) return 'Lumenvale Abbey Commons';
  const rng = createRng(hashCoords(cx, cz, seed ^ 0x51a7));
  const pre = biome.prefixes[Math.floor(rng() * biome.prefixes.length)];
  const suf = biome.suffixes[Math.floor(rng() * biome.suffixes.length)];
  return `${pre} ${suf}`;
}
