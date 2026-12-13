import * as THREE from 'three';
import { sampleGrid, CHUNK_WORLD_SIZE } from '../world/SitePlan.js';

// Repeat the eight-pointed sun of the rose window on the cloth and waymarks.
function paint(width, height, fn) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const rect = (color, x, y, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const sun = (x, y, r) => {
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        const d = Math.hypot(i, j), a = Math.atan2(j, i);
        if (d < r * (0.66 + 0.32 * Math.cos(a * 8))) rect('#ffbd46', x + i, y + j);
        if (d <= r * 0.44) rect('#fff3ae', x + i, y + j);
        if (d < r * 0.25) rect('#3debdc', x + i, y + j);
      }
    }
  };
  fn(rect, sun);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  return map;
}

// A north-up survey of the actual local roads, shore and buildings.
// The pink locator marks this terminal, so it remains accurate for old saves.
export function kioskMap(scene, kiosk) {
  const size = 64, scale = size / CHUNK_WORLD_SIZE;
  return paint(size, size, rect => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / scale, v = (y + 0.5) / scale;
        const h = sampleGrid(scene.heights, u, v);
        const road = sampleGrid(scene.pathMask, u, v);
        const color = h < 0 ? '#026dc8' : road > 0.46 ? '#59eae4'
          : !(x % 8 && y % 8) ? '#274865' : Math.floor(h) % 2 ? '#161d3e' : '#123048';
        rect(color, x, y);
      }
    }
    for (const tree of scene.trees) {
      rect('#218f83', Math.floor(tree.lx * scale), Math.floor(tree.lz * scale), 2, 2);
    }
    for (const s of scene.structures) {
      const x = Math.floor(s.lx * scale), y = Math.floor(s.lz * scale);
      rect('#16162c', x - 3, y - 3, 7, 7);
      rect('#ffc346', x - 2, y - 1, 5, 4);
      rect('#fff5c3', x - 1, y - 2, 3);
      rect('#802f4c', x, y + 1, 1, 2);
    }
    const x = Math.floor(kiosk.lx * scale), y = Math.floor(kiosk.lz * scale);
    for (let d = -4; d <= 4; d++) {
      const half = 4 - Math.abs(d);
      rect('#ff2375', x - half, y + d, half * 2 + 1);
    }
    rect('#ffffff', x - 1, y - 1, 3, 3);
  });
}

// Channels carry the two conductive inlays and the surrounding dark grout.
// The repeat is eight metres in world space, independent of chunk boundaries.
function pavingCircuit() {
  const map = paint(128, 128, rect => {
    rect('#000000', 0, 0, 128, 128);
    for (const strip of [5, 1]) {
      const line = (x, y, rose = false) => {
        const color = strip > 1 ? '#0000ff' : rose ? '#00ff00' : '#ff0000';
        rect(color, x - (strip >> 1), y - (strip >> 1), strip, strip);
      };
      for (let i = 0; i < 128; i++) {
        const turn = Math.max(0, Math.min(7, i - 34, 92 - i));
        for (const x of [16, 80]) {
          line(x + turn, i);
          if (i % 32 < 22) line(x + turn - 4, i, true);
        }
        if (i < 14 || i >= 24) line(i, 56 + turn);
        if (i > 23 && i < 56) line(i, 20, true);
        if (i > 64 && i < 106) line(i, 102, true);
      }
      for (const [x,y] of [[23,63],[87,63],[56,20],[64,102],[106,102]]) {
        for (let i = -4; i <= 4; i++) {
          line(x + i, y + 4 - Math.abs(i));
          line(x + i, y - 4 + Math.abs(i));
        }
        line(x, y, true);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

export function villageArt() {
  const rose = paint(96, 96, (rect, sun) => {
    const jewels = ['#1594ae', '#58f0e0', '#e45163', '#8c60d8', '#ffa83a', '#3175cc'];
    for (let y = -48; y < 48; y++) {
      for (let x = -48; x < 48; x++) {
        const r = Math.hypot(x, y), a = Math.atan2(y, x) + Math.PI;
        if (r > 47) continue;
        const ring = Math.floor((r + 3 * Math.cos(12 * a)) / 9);
        const petal = Math.floor(12 * a / Math.PI);
        let c = jewels[(petal + 2 * ring) % 6];
        if (Math.abs(Math.sin(12 * a)) * r < 6 || (r + 3 * Math.cos(12 * a)) % 9 < 1.8) c = '#291e43';
        if (r > 38) c = r < 40 || r > 45 ? '#edac4b' : '#192144';
        if (r > 40 && r < 45 && Math.cos(24 * a) > 0.24) c = '#2cdccf';
        rect(c, x + 48, y + 48);
      }
    }
    sun(48, 48, 27);
  });
  const banner = paint(32, 80, (rect, sun) => {
    for (let x = 0; x < 32; x++) {
      const y = 79 - Math.abs(x - 16);
      rect('#ffc660', x, 0, 1, y);
      if (x < 2 || x > 29) continue;
      rect(x % 9 < 4 ? '#126579' : '#0a4867', x, 3, 1, y - 6);
      rect('#50e8cf', x, y - 8);
    }
    rect('#e6a040', 4, 7, 24, 1);
    rect('#ffcd69', 15, 39, 2, 24);
    rect('#4efaea', 12, 49, 1, 7);
    rect('#4efaea', 19, 49, 1, 7);
    sun(16, 29, 13);
  });
  const sail = paint(24, 64, (rect, sun) => {
    rect('#132342', 0, 0, 24, 64);
    for (let y = 3; y < 63; y += 6) {
      for (let x = 2; x < 23; x += 7) {
        rect(y + x > 48 ? '#20567c' : '#299399', x, y, 6, 5);
        rect('#75ccc0', x, y, 6, 1);
      }
    }
    rect('#e7a656', 0, 0, 2, 64);
    rect('#f5d082', 22, 0, 2, 64);
    rect('#1a1938', 4, 8, 16, 16);
    sun(12, 16, 8);
  });
  const sailLights = paint(24, 64, rect => {
    rect('#000000', 0, 0, 24, 64);
    for (const y of [1, 5, 58]) rect('#39fcf4', 0, y, 24, 1);
    rect('#38e8fe', 20, 8, 1, 48);
    rect('#ff4094', 3, 28, 1, 27);
  });
  const door = paint(48, 64, (rect, sun) => {
    rect('#12192e', 0, 0, 48, 64);
    for (let x = 2; x < 48; x += 6) {
      rect(x % 4 ? '#284364' : '#253350', x, 1, 5, 62);
      rect('#427385', x, 3, 1, 57);
    }
    for (const x of [0, 25]) {
      for (const y of [10, 47]) {
        rect('#242139', x, y, 23, 5);
        for (let i = 0; i < 3; i++) rect('#dfa854', x + 3 + 7 * i, y + 1, 2, 2);
      }
    }
    rect('#392033', 23, 0, 2, 64);
    sun(24, 24, 8);
    for (const x of [17, 27]) {
      rect('#f1a543', x, 33, 5, 6);
      rect('#3b2031', x + 1, 35, 3, 3);
      rect('#ffdf7d', x + 1, 32, 2, 2);
    }
  });
  const sign = (right, color) => paint(56, 18, (rect, sun) => {
    rect('#10162b', 0, 0, 56, 18);
    rect(color, 1, 1, 54, 16);
    rect('#131d39', 2, 2, 52, 14);
    for (let y = 3; y < 16; y += 2) rect('#253459', 2, y, 52, 1);
    const at = x => right ? x : 55 - x;
    for (let i = 0; i < 6; i++) {
      for (const x of [48, 42, 36]) {
        rect(color, at(x - i), 8 - i, 2, 2);
        rect(color, at(x - i), 8 + i, 2, 2);
      }
    }
    rect(color, 20, 8, 10, 2);
    sun(at(10), 9, 7);
    for (const x of [3, 51]) rect('#fff0ab', x, 8, 2, 2);
  });
  // Pixel tube signs readable without language or external fonts.
  const shop = kind => paint(48, 64, (rect, sun) => {
    rect('#11142c', 0, 0, 48, 64);
    const bright = kind === 'bread' ? '#ff578b' : '#42ffeb';
    rect(bright, 2, 2, 44, 60);
    rect('#191c3d', 4, 4, 40, 56);
    for (let i = 0; i < 5; i++) rect(bright, 9 + 6 * i, 51, 4, 3);
    if (kind === 'bread') {
      rect('#ffa648', 9, 29, 30, 12);
      rect('#ffa648', 12, 25, 24, 18);
      rect('#fff2a2', 12, 27, 24, 3);
      for (const x of [16, 23, 30]) {
        rect('#771d4b', x, 25, 3, 7);
        rect('#ff66c1', x, 12, 2, 8);
        rect('#ff66c1', x + 2, 10, 2, 4);
      }
    } else {
      sun(24, 25, 16);
      rect('#ff5199', 12, 42, 24, 2);
    }
  });
  return { rose, banner, sail, sailLights, door, circuit: pavingCircuit(),
    bakery: shop('bread'), market: shop('sun'),
    right: sign(true, '#35fcfc'), left: sign(false, '#ff3986') };
}
