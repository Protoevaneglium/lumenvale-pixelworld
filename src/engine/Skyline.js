import * as THREE from 'three';
import { Noise2D } from '../world/Noise.js';

// A continuous pixel panorama on the sky dome. Encode depth, light and snow
// separately so every ridge can take on the current hour's palette.
export function createSkyline() {
  const width = 2048, height = 192;
  const pixels = new Uint8Array(width * height * 4);
  const noise = new Noise2D(91231);
  for (let layer = 0; layer < 3; layer++) {
    const profile = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      const a = x / width * 2 * Math.PI;
      const r = 2.1 + layer * 1.6;
      const u = r * Math.cos(a) + 12.3 * layer, v = r * Math.sin(a) - 3.2 * layer;
      const ridge = 1 - Math.abs(noise.fbm(u, v, 4));
      profile[x] = Math.max(1, (28 + 78 * ridge ** 3 + 38 * noise.sample(u * 0.65, v * 0.65)) *
        [1, 0.64, 0.34][layer]);
    }
    for (let x = 0; x < width; x++) {
      const top = profile[x];
      const slope = profile[(x + 4) % width] - profile[(x + width - 4) % width];
      for (let y = 0; y < top; y++) {
        const k = (y * width + x) * 4;
        const fold = noise.sample(x / 10 + y / 22, y / 26);
        pixels[k] = 60 + layer * 77;
        pixels[k + 1] = slope + 18 * fold > 0 ? 40 : 200;
        pixels[k + 2] = y + fold * 20 > 72 + 0.28 * (top - y) ? 255 : 0;
        pixels[k + 3] = 255;
      }
    }
  }
  const map = new THREE.DataTexture(pixels, width, height);
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}
