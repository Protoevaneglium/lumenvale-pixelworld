import * as THREE from 'three';

// Lumenvale v0.3 — Expanded Octopath Traveler HD-2D x Super Mario Painterly Atlas
// 12 distinct tree species, 8 shrubs/ferns/mushrooms/reeds, 8 wildflowers/grasses,
// 7 glazed roof palettes, 5 architectural wall styles, alpine snow/slate & shimmering water!

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function toTex(canvas, { repeat = false, srgb = true, linear = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  tex.minFilter = linear ? THREE.LinearMipmapLinearFilter : THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeBumpFromCanvas(srcCanvas, { repeat = false, boost = 1.45 } = {}) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const srcData = srcCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const { canvas, ctx } = makeCanvas(w, h);
  const out = ctx.createImageData(w, h);

  for (let i = 0; i < srcData.length; i += 4) {
    let lum = (srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114) / 255;
    lum = Math.max(0, Math.min(1, (lum - 0.5) * boost + 0.5));
    const v = Math.round(lum * 255);
    out.data[i] = v;
    out.data[i + 1] = v;
    out.data[i + 2] = v;
    out.data[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return toTex(canvas, { repeat, srgb: false, linear: false });
}

function pxHash(x, y, seed = 1) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileNoise(x, y, period, seed) {
  const gx = (x / period) * 8;
  const gy = (y / period) * 8;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const h00 = pxHash(((x0 % 8) + 8) % 8, ((y0 % 8) + 8) % 8, seed);
  const h10 = pxHash((((x0 + 1) % 8) + 8) % 8, ((y0 % 8) + 8) % 8, seed);
  const h01 = pxHash(((x0 % 8) + 8) % 8, (((y0 + 1) % 8) + 8) % 8, seed);
  const h11 = pxHash((((x0 + 1) % 8) + 8) % 8, (((y0 + 1) % 8) + 8) % 8, seed);
  const a = h00 + (h10 - h00) * sx;
  const b = h01 + (h11 - h01) * sx;
  return a + (b - a) * sy;
}

// ============================================================
// 1. TERRAIN TEXTURES (64x64 + BUMP MAPS)
// ============================================================

function paintPainterlyGrass(palette, flowerColors, seed) {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = tileNoise(x, y, size, seed);
      const n2 = tileNoise(x * 2, y * 2, size, seed + 17) * 0.45;
      const v = n1 * 0.72 + n2 * 0.28 + (pxHash(x, y, seed + 5) - 0.5) * 0.09;
      let col = palette[1];
      if (v < 0.34) col = palette[0];
      else if (v > 0.68) col = palette[2];
      if (v > 0.82) col = palette[3];
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  for (let i = 0; i < 42; i++) {
    const tx = Math.floor(pxHash(i, 1, seed + 40) * (size - 4)) + 2;
    const ty = Math.floor(pxHash(i, 2, seed + 40) * (size - 4)) + 2;
    ctx.fillStyle = palette[0];
    ctx.fillRect(tx - 1, ty + 1, 4, 1);
    ctx.fillStyle = palette[2];
    ctx.fillRect(tx, ty - 1, 1, 2);
    ctx.fillRect(tx + 1, ty - 2, 1, 3);
    ctx.fillRect(tx + 2, ty - 1, 1, 2);
    ctx.fillStyle = palette[4];
    ctx.fillRect(tx + 1, ty - 2, 1, 1);
  }

  for (let i = 0; i < 12; i++) {
    const fx = Math.floor(pxHash(i, 7, seed + 91) * (size - 4)) + 2;
    const fy = Math.floor(pxHash(i, 8, seed + 91) * (size - 4)) + 2;
    ctx.fillStyle = flowerColors[i % flowerColors.length];
    ctx.fillRect(fx, fy, 2, 1);
    ctx.fillRect(fx, fy - 1, 1, 2);
    ctx.fillStyle = '#fff9d6';
    ctx.fillRect(fx, fy, 1, 1);
  }

  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.5 }),
  };
}

// Broken courses of sandstone set in earth, with little chips, moss and
// contrasting bevels. Every course wraps exactly at the texture seam.
function paintStorybookCobble() {
  const { canvas, ctx } = makeCanvas(96, 96);
  const tones = [
    ['#948076', '#b99c83', '#cfb593', '#ebd2ac'],
    ['#876e65', '#a78774', '#bf9f80', '#e3bd95'],
    ['#7f7473', '#a89585', '#baa995', '#e0c8a5'],
    ['#896e63', '#b59173', '#cfa47a', '#efc798'],
  ];
  for (let row = 0; row < 9; row++) {
    const top = Math.round(row * 96 / 9), bottom = Math.round((row + 1) * 96 / 9);
    let start = 0;
    for (let col = 0; col < 7; col++) {
      const end = col === 6 ? 96 : Math.round((col + 1) * 96 / 7 + 6 * pxHash(row,col,62) - 3);
      const palette = tones[Math.floor(pxHash(row, col, 99) * tones.length)];
      for (let i = start; i < end; i++) {
        for (let j = top; j < bottom; j++) {
          const x = (i + row * 7) % 96;
          const dx = Math.min(i - start, end - 1 - i), dy = Math.min(j - top, bottom - 1 - j);
          const moss = tileNoise(x, j, 96, 53);
          const chip = pxHash(x, j, 73);
          const bed = dx + dy < 2 || i === start || j === top || (Math.min(dx, dy) <= 1 && chip < 0.13);
          const shade = j === bottom - 1 || i === end - 1 ? 0 : j === top + 1 || i === start + 1 ? 3 :
            tileNoise(x * 2, j * 2, 96, 312) + chip * 0.25 > 0.57 ? 2 : 1;
          ctx.fillStyle = bed ? moss > 0.67 ? '#71804c' : '#78604e' :
            moss > 0.79 && dx + dy < 5 ? '#99a158' : palette[shade];
          ctx.fillRect(x, j, 1, 1);
        }
      }
      start = end;
    }
  }
  return { map: toTex(canvas, { repeat: true }), bumpMap: makeBumpFromCanvas(canvas, { repeat: true }) };
}

function paintCyberSanctumPlaza() {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileNoise(x, y, size, 709);
      ctx.fillStyle = n > 0.62 ? '#698398' : n < 0.35 ? '#465a7d' : '#577087';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = '#263455';
  ctx.fillRect(0, 0, size, 2);
  ctx.fillRect(0, 0, 2, size);
  ctx.fillStyle = '#53f3e6';
  ctx.fillRect(0, 31, size, 2);
  ctx.fillRect(31, 0, 2, size);
  ctx.fillStyle = '#c4fffb';
  ctx.fillRect(0, 31, size, 1);

  for (let dy = -9; dy <= 9; dy++) {
    for (let dx = -9; dx <= 9; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= 8.5 && d >= 6.2) {
        ctx.fillStyle = '#ffd863';
        ctx.fillRect(32 + dx, 32 + dy, 1, 1);
      } else if (d < 4.5) {
        ctx.fillStyle = d < 2.2 ? '#fff9d6' : '#6cf7ee';
        ctx.fillRect(32 + dx, 32 + dy, 1, 1);
      }
    }
  }
  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.55 }),
  };
}

function paintSculptedCliff(grassColors, rockPalette, cyber = false) {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = tileNoise(x, y, size, cyber ? 911 : 411);
      const strata = Math.sin(y * 0.32 + n1 * 3.5) * 0.5 + 0.5;
      const v = strata * 0.55 + n1 * 0.45;
      let col = rockPalette[1];
      if (v < 0.32) col = rockPalette[3];
      else if (v < 0.5) col = rockPalette[2];
      else if (v > 0.72) col = rockPalette[0];
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  if (cyber) {
    ctx.fillStyle = '#b4c9db';
    ctx.fillRect(0, 22, size, 2);
    ctx.fillRect(0, 44, size, 2);
    ctx.fillRect(31, 14, 2, 50);
    ctx.fillStyle = '#4cf5e8';
    ctx.fillRect(0, 34, size, 3);
    ctx.fillStyle = '#d4fffb';
    ctx.fillRect(0, 35, size, 1);
  } else {
    const stones = [
      [8, 22, 16, 11], [28, 19, 18, 13], [50, 24, 13, 10],
      [4, 40, 19, 13], [26, 38, 16, 12], [46, 42, 16, 12],
      [14, 54, 18, 9], [38, 53, 17, 9],
    ];
    for (const [sx, sy, sw, sh] of stones) {
      for (let dy = 0; dy < sh; dy++) {
        for (let dx = 0; dx < sw; dx++) {
          const rx = (dx - sw / 2) / (sw / 2);
          const ry = (dy - sh / 2) / (sh / 2);
          const dist = rx * rx + ry * ry;
          if (dist > 0.96) continue;
          const px = (sx + dx) % size;
          const py = (sy + dy) % size;
          let col = rockPalette[1];
          if (ry < -0.35 || rx < -0.45) col = rockPalette[0];
          else if (ry > 0.45 || dist > 0.78) col = rockPalette[3];
          else if (ry > 0.15) col = rockPalette[2];
          ctx.fillStyle = col;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
  }

  for (let x = 0; x < size; x++) {
    const wave = Math.sin((x / size) * Math.PI * 6) * 3.2 + Math.cos((x / size) * Math.PI * 10 + 1.1) * 1.8;
    const lipH = Math.round(11 + wave);
    ctx.fillStyle = rockPalette[3];
    ctx.fillRect(x, lipH, 1, 4);
    for (let y = 0; y < lipH; y++) {
      let col = grassColors[1];
      if (y < 3) col = grassColors[3];
      else if (y < 6) col = grassColors[2];
      else if (y >= lipH - 2) col = grassColors[0];
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.8 }),
  };
}

function paintOctopathWater() {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = tileNoise(x, y, size, 801);
      const wave = Math.sin((x + y * 2) * Math.PI / 16 + n1 * 4.0);
      let col = '#2196ad';
      if (wave > 0.96) col = '#99f7ef';
      else if (wave > 0.68) col = '#3ececb';
      else if (wave < -0.52) col = '#1e6899';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const glints = [[10, 12], [38, 22], [22, 46], [52, 50], [16, 32], [46, 10]];
  for (const [gx, gy] of glints) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(gx, gy, 3, 1);
    ctx.fillRect(gx + 1, gy - 1, 1, 3);
  }
  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.1 }),
  };
}

// ============================================================
// 2. ARCHITECTURE TEXTURES (5 WALLS + 7 ROOFS + STRIPED AWNING)
// ============================================================

function paintAshlarStone(baseTones, accentLine, seed) {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = baseTones[3];
  ctx.fillRect(0, 0, size, size);
  const rowH = 8;
  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * 8;
    for (let col = 0; col < 4; col++) {
      const bx = (col * 16 + offset) % size;
      const by = row * rowH;
      for (let dy = 1; dy < rowH; dy++) {
        for (let dx = 1; dx < 16; dx++) {
          const px = (bx + dx) % size;
          const py = by + dy;
          const n = tileNoise(px, py, size, seed);
          let c = n > 0.6 ? baseTones[0] : n < 0.35 ? baseTones[2] : baseTones[1];
          if (dy === 1 || dx === 1) c = baseTones[0];
          else if (dy === rowH - 1 || dx === 15) c = baseTones[2];
          ctx.fillStyle = c;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
  }
  if (accentLine) {
    ctx.fillStyle = accentLine;
    ctx.fillRect(0, 31, size, 2);
  }
  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.7 }),
  };
}

function paintOctopathCottageWall(plasterCol = '#fcf1d8', shutterCol = '#53a6d8', seed = 61) {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileNoise(x, y, size, seed);
      ctx.fillStyle = n > 0.65 ? '#fffdf5' : n < 0.3 ? '#ebd9b7' : plasterCol;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  for (let y = 50; y < 64; y++) {
    for (let x = 0; x < size; x++) {
      const brick = ((x >> 3) + ((y - 50) >> 2)) % 2;
      ctx.fillStyle = brick ? '#cbb796' : '#baa482';
      if (y === 50 || y === 57 || x % 8 === 0) ctx.fillStyle = '#8f7b5d';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const drawBeam = (x, y, w, h) => {
    ctx.fillStyle = '#7c4d2e';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#a66b43';
    ctx.fillRect(x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2));
  };
  drawBeam(0, 0, 64, 5);
  drawBeam(0, 46, 64, 4);
  drawBeam(0, 0, 5, 50);
  drawBeam(59, 0, 5, 50);
  for (let i = 0; i < 11; i++) {
    ctx.fillStyle = '#8f5936';
    ctx.fillRect(5 + i, 5 + i, 3, 3);
    ctx.fillRect(56 - i, 5 + i, 3, 3);
  }
  // Shutters + glowing arched hearth window
  ctx.fillStyle = shutterCol;
  ctx.fillRect(12, 16, 8, 22);
  ctx.fillRect(44, 16, 8, 22);
  for (let y = 13; y < 38; y++) {
    for (let x = 21; x < 43; x++) {
      const dx = x - 32;
      const dy = y - 22;
      if (y < 22 && dx * dx + dy * dy > 121) continue;
      const glow = Math.hypot(dx, y - 28);
      ctx.fillStyle = glow < 5 ? '#fffce0' : glow < 9 ? '#ffe88c' : '#ffca57';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = '#7a4b2c';
  ctx.fillRect(31, 12, 2, 26);
  ctx.fillRect(21, 24, 22, 2);
  ctx.fillRect(20, 37, 24, 3);
  // Flowerbox
  ctx.fillStyle = '#9c5e38';
  ctx.fillRect(18, 39, 28, 6);
  ctx.fillStyle = '#4ec75c';
  ctx.fillRect(19, 36, 26, 4);
  const blooms = [[22, 34, '#ff6392'], [28, 33, '#ffe159'], [35, 34, '#ff6392'], [41, 33, '#73f5eb']];
  for (const [bx, by, bc] of blooms) {
    ctx.fillStyle = bc;
    ctx.fillRect(bx, by, 3, 3);
  }
  return {
    map: toTex(canvas, { repeat: false }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: false, boost: 1.5 }),
  };
}

function paintAlpineTimberWall() {
  // Cozy Narnia / Alpine Chalet horizontal honey-cedar logs + glowing golden window
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  for (let y = 0; y < size; y++) {
    const logRow = y % 8;
    for (let x = 0; x < size; x++) {
      let c = '#b87d4b';
      if (logRow <= 1) c = '#d69c65';
      else if (logRow >= 6) c = '#784a26';
      else if (pxHash(x, y, 42) > 0.8) c = '#9e6638';
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Glowing hearth window
  ctx.fillStyle = '#5e381c';
  ctx.fillRect(18, 16, 28, 24);
  ctx.fillStyle = '#ffe994';
  ctx.fillRect(21, 19, 22, 18);
  ctx.fillStyle = '#fffce0';
  ctx.fillRect(24, 21, 7, 7);
  ctx.fillStyle = '#5e381c';
  ctx.fillRect(31, 19, 2, 18);
  ctx.fillRect(21, 27, 22, 2);
  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.65 }),
  };
}

function paintStorybookRoof(base, highlight, midDark, deepShadow) {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = deepShadow;
  ctx.fillRect(0, 0, size, size);
  const rowH = 8;
  const tileW = 8;
  for (let row = 0; row < 8; row++) {
    const y0 = row * rowH;
    const shift = (row % 2) * (tileW / 2);
    for (let col = -1; col <= 8; col++) {
      const x0 = col * tileW + shift;
      for (let dy = 0; dy < rowH; dy++) {
        for (let dx = 1; dx < tileW; dx++) {
          const nx = (dx - tileW / 2) / (tileW / 2);
          const bottomCurve = rowH - 1 - Math.round(nx * nx * 2.4);
          if (dy > bottomCurve) continue;
          const px = ((x0 + dx) % size + size) % size;
          const py = ((y0 + dy) % size + size) % size;
          let c = base;
          if (dy === 1 || dx === 2) c = highlight;
          else if (dy >= bottomCurve) c = deepShadow;
          else if (dy >= bottomCurve - 2 || dx >= tileW - 1) c = midDark;
          ctx.fillStyle = c;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
  }
  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.85 }),
  };
}

function paintStripedAwning(colA, colB) {
  const { canvas, ctx } = makeCanvas(32, 32);
  for (let x = 0; x < 32; x++) {
    ctx.fillStyle = Math.floor(x / 4) % 2 === 0 ? colA : colB;
    ctx.fillRect(x, 0, 1, 32);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(0, 27, 32, 5);
  return toTex(canvas, { repeat: true });
}

function paintClockFace() {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#3b2d47';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - 32, y - 32);
      if (d < 29 && d > 25) {
        ctx.fillStyle = '#ffd966';
        ctx.fillRect(x, y, 1, 1);
      } else if (d <= 25) {
        ctx.fillStyle = d < 18 ? '#fffdf0' : '#ffefc2';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  // Hour ticks & hands
  ctx.fillStyle = '#4a3525';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.fillRect(Math.round(32 + Math.cos(a) * 20) - 1, Math.round(32 + Math.sin(a) * 20) - 1, 3, 3);
  }
  ctx.fillRect(31, 15, 2, 18);
  ctx.fillRect(31, 31, 14, 2);
  ctx.fillStyle = '#a63446';
  ctx.fillRect(30, 30, 4, 4);
  return toTex(canvas, { repeat: false });
}

function paintStainedGlass() {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#2a2238';
  ctx.fillRect(0, 0, size, size);
  const cx = 32;
  const cy = 24;
  for (let y = 4; y < 60; y++) {
    for (let x = 6; x < 58; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (y < cy && dx * dx + dy * dy > 26 * 26) continue;
      const dist = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const onCross =
        (Math.abs(dx) <= 2.6 && y >= 8 && y <= 54) ||
        (Math.abs(y - 24) <= 2.6 && Math.abs(dx) <= 18);
      let color = '#3c8dff';
      if (onCross) color = Math.abs(dx) <= 1.2 || Math.abs(y - 24) <= 1.2 ? '#ffffff' : '#ffe88a';
      else if (dist < 9) color = '#ffd24d';
      else if (dist < 17) {
        const petal = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * 12);
        color = petal % 3 === 0 ? '#ff5487' : petal % 3 === 1 ? '#45f0df' : '#ffad42';
      } else {
        const diamond = (Math.floor((x + y) / 4) + Math.floor((x - y) / 4)) % 4;
        color = diamond === 0 ? '#3dc4ff' : diamond === 1 ? '#ffba49' : diamond === 2 ? '#7ef082' : '#ff6e9c';
      }
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = '#f7d174';
  ctx.fillRect(4, 24, 2, 36);
  ctx.fillRect(58, 24, 2, 36);
  ctx.fillRect(4, 59, 56, 3);
  return toTex(canvas, { repeat: false });
}

function paintCyberTowerPanel() {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileNoise(x, y, size, 991);
      ctx.fillStyle = n > 0.6 ? '#f4f9fd' : n < 0.35 ? '#d4e2ee' : '#e5eff7';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = '#b4c9dc';
  ctx.fillRect(0, 0, 3, size);
  ctx.fillRect(61, 0, 3, size);
  ctx.fillStyle = '#ffe073';
  ctx.fillRect(4, 28, 56, 2);
  const drawStrip = (y, col, core) => {
    ctx.fillStyle = '#2d3f59';
    ctx.fillRect(10, y - 1, 44, 8);
    ctx.fillStyle = col;
    ctx.fillRect(12, y, 40, 6);
    ctx.fillStyle = core;
    ctx.fillRect(14, y + 1, 36, 2);
  };
  drawStrip(8, '#42f5e8', '#d4fffb');
  drawStrip(19, '#ffd65c', '#fff7cc');
  drawStrip(40, '#ff80bc', '#ffd9ec');
  drawStrip(51, '#42f5e8', '#d4fffb');
  for (let y = 26; y < 64; y++) {
    const sw = Math.round(Math.sin(y * 0.35) * 2);
    ctx.fillStyle = '#47b85f';
    ctx.fillRect(5 + sw, y, 4, 2);
    if (y % 9 === 0) {
      ctx.fillStyle = '#ff72a6';
      ctx.fillRect(8 + sw, y, 3, 3);
    }
  }
  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.5 }),
  };
}

// ============================================================
// 3. 12 DISTINCT HD-2D PAINTERLY TREE SPECIES (64x64)
// ============================================================

function paintRoundTreeSprite(foliagePalette, fruitColor, seed, barkStyle = 'oak') {
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  // Irregular bark stripes, flared roots and forked boughs behind
  // individually shaded leaf clusters.
  const bark = barkStyle === 'birch'
    ? ['#655553', '#ad9281', '#f1d6ac', '#ffedbd']
    : ['#3e2631', '#5d3530', '#8d4d35', '#b57544'];
  for (let y = 30; y < 64; y++) {
    const flare = Math.max(0, y - 55);
    const radius = (barkStyle === 'birch' ? 2 : 3) + flare * 0.55;
    const center = 32 + Math.sin((y + seed) * 0.24) * (64 - y) * 0.11;
    for (let x = Math.floor(center - radius); x <= center + radius; x++) {
      const v = (x - center) / radius;
      let tone = v < -0.68 ? 0 : v < -0.12 ? 1 : v < 0.64 ? 2 : 3;
      if (pxHash(x, y >> 2, seed) < 0.28) tone = Math.max(0, tone - 1);
      if (barkStyle === 'birch' && y % 6 === 0 && v < 0.1) tone = 0;
      ctx.fillStyle = bark[tone];
      ctx.fillRect(x, y, 1, 1);
    }
    if (y > 32 && y < 49) {
      for (const dir of [-1,1]) {
        ctx.fillStyle = bark[1];
        ctx.fillRect(31 + Math.floor(dir * (49 - y) * 0.85), y, 3, 2);
      }
    }
  }

  for (const [cx,cy,rx,ry] of [
    [31,32,21,11], [16,33,12,9], [47,33,12,10], [20,23,14,11],
    [43,19,11,11], [33,14,13,11], [33,29,12,9], [49,26,11,8],
  ]) {
    for (let y = cy - ry; y <= cy + ry; y++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry;
        const leaves = tileNoise(x * 2, y * 2, size, seed + cx);
        const grain = pxHash(x, y, seed + cy);
        const d = dx * dx + dy * dy + (leaves - 0.5) * 0.54 + (grain - 0.5) * 0.18;
        if (d > 0.9) continue;
        const light = 0.46 + dx * 0.15 - dy * 0.38 - d * 0.24 + (30 - y) * 0.014
          + (leaves - 0.5) * 0.52 + (grain - 0.5) * 0.18;
        const tone = Math.max(0, Math.min(4, Math.floor(light * 5)));
        ctx.fillStyle = foliagePalette[tone];
        ctx.fillRect(x, y, 1, 1);
        if (tone > 0 && grain > 0.93) {
          ctx.fillStyle = foliagePalette[Math.min(4, tone + 1)];
          ctx.fillRect(x - 1, y - 1, 2, 1);
        }
      }
    }
  }
  if (fruitColor) {
    const spots = Array.from({ length: 9 }, (_, i) =>
      [13 + Math.floor(pxHash(i, 1, seed) * 38), 16 + Math.floor(pxHash(i, 9, seed) * 20)]);
    for (const [fx, fy] of spots) {
      ctx.fillStyle = foliagePalette[0];
      ctx.fillRect(fx, fy + 1, 3, 2);
      ctx.fillStyle = fruitColor;
      ctx.fillRect(fx, fy, 3, 2);
      ctx.fillRect(fx + 1, fy - 1, 1, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(fx + 1, fy, 1, 1);
    }
  }
  return toTex(canvas, { repeat: false });
}

function paintPineTreeSprite(palette, snowTipped, seed) {
  // Layered Narnia / Mario Alpine Evergreen Pine (64x64)
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  // Sturdy trunk
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(28, 48, 8, 16);
  ctx.fillStyle = '#915c37';
  ctx.fillRect(29, 48, 3, 16);

  // 4 tiered conical evergreen boughs
  const tiers = [
    { topY: 3, botY: 22, maxW: 13 },
    { topY: 14, botY: 34, maxW: 18 },
    { topY: 25, botY: 46, maxW: 23 },
    { topY: 36, botY: 54, maxW: 26 },
  ];

  for (const tier of tiers) {
    const h = tier.botY - tier.topY;
    for (let y = tier.topY; y <= tier.botY; y++) {
      const frac = (y - tier.topY) / h;
      const halfW = Math.max(1, frac * tier.maxW);
      for (let x = Math.floor(32 - halfW); x <= Math.ceil(32 + halfW); x++) {
        // Scalloped bough bottom fringe
        const scallop = Math.sin(x * 0.85) * 1.4;
        if (y > tier.botY - 2 + scallop) continue;
        const nx = (x - 32) / halfW;
        const n = pxHash(x, y, seed);
        let col = palette[2];
        if (snowTipped && (frac < 0.34 || (frac < 0.5 && n > 0.55))) {
          col = nx < 0.2 ? '#ffffff' : '#dceeff';
        } else if (nx < -0.28 || frac < 0.25) {
          col = n > 0.6 ? palette[4] : palette[3];
        } else if (nx > 0.35 || frac > 0.82) {
          col = palette[0];
        } else if (n < 0.28) {
          col = palette[1];
        }
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return toTex(canvas, { repeat: false });
}

function paintCypressTreeSprite(palette, seed) {
  // Tall slender Christendom / Mediterranean Abbey Cypress
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#6e472b';
  ctx.fillRect(30, 52, 4, 12);

  for (let y = 3; y < 56; y++) {
    const t = (y - 3) / 53;
    const halfW = Math.sin(Math.pow(t, 0.72) * Math.PI) * 11.5;
    for (let x = Math.floor(32 - halfW); x <= Math.ceil(32 + halfW); x++) {
      const nx = (x - 32) / Math.max(1, halfW);
      const n = pxHash(x, y, seed);
      let col = palette[2];
      if (nx < -0.3) col = n > 0.5 ? palette[4] : palette[3];
      else if (nx > 0.35 || t > 0.85) col = palette[0];
      else if (n < 0.3) col = palette[1];
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return toTex(canvas, { repeat: false });
}

function paintWillowTreeSprite(palette, glowTips, seed) {
  // Graceful riverside Weeping Willow (or glowing Solarpunk Crystal-Frond Tree!)
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  // Curved trunk
  for (let y = 30; y < 64; y++) {
    const lean = Math.sin((y - 30) * 0.08) * 2.2;
    ctx.fillStyle = '#7c5132';
    ctx.fillRect(Math.round(30 + lean), y, 5, 1);
    ctx.fillStyle = '#a36e47';
    ctx.fillRect(Math.round(30 + lean), y, 2, 1);
  }

  // Crown dome
  for (let y = 6; y < 32; y++) {
    for (let x = 8; x < 56; x++) {
      const dx = (x - 32) / 23;
      const dy = (y - 20) / 13;
      if (dx * dx + dy * dy + (pxHash(x, y, seed) - 0.5) * 0.2 > 0.92) continue;
      const shade = (24 - y) * 0.05 + (32 - x) * 0.02;
      ctx.fillStyle = shade > 0.45 ? palette[4] : shade > 0.15 ? palette[3] : shade < -0.25 ? palette[0] : palette[2];
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Flowing cascading weeping vines/fronds!
  for (let vx = 10; vx <= 54; vx += 3) {
    const edgeDist = Math.abs(vx - 32) / 22;
    const vineLen = Math.round(22 + (1 - edgeDist) * 14 + pxHash(vx, 1, seed) * 10);
    for (let y = 20; y < Math.min(58, 20 + vineLen); y++) {
      const sway = Math.round(Math.sin(y * 0.18 + vx) * 1.1);
      const isTip = y > 20 + vineLen - 4;
      ctx.fillStyle = isTip && glowTips ? glowTips : y % 4 === 0 ? palette[3] : palette[1];
      ctx.fillRect(vx + sway, y, 2, 1);
    }
  }
  return toTex(canvas, { repeat: false });
}

// ============================================================
// 4. 8 DISTINCT BUSHES, FERNS, MUSHROOMS, CATTAILS & 8 FLOWERS
// ============================================================

function paintBushSprite(foliagePalette, accentColor, shape = 'round') {
  const size = 32;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  if (shape === 'fern') {
    // Lush Octopath woodland fern radiating fronds
    const fronds = [[-10, -14], [-6, -19], [0, -21], [6, -19], [10, -14], [-12, -8], [12, -8]];
    for (const [fx, fy] of fronds) {
      for (let t = 0; t <= 12; t++) {
        const p = t / 12;
        const x = Math.round(16 + fx * p);
        const y = Math.round(30 + fy * p + p * p * 4);
        ctx.fillStyle = p > 0.65 ? foliagePalette[4] : p > 0.35 ? foliagePalette[2] : foliagePalette[0];
        ctx.fillRect(x - 1, y, 3, 2);
      }
    }
  } else if (shape === 'mushroom') {
    // Super Mario cute spotted toadstool cluster!
    const shrooms = [
      { cx: 11, cy: 19, rx: 7, ry: 5, stH: 10 },
      { cx: 22, cy: 22, rx: 5, ry: 4, stH: 8 },
    ];
    for (const m of shrooms) {
      ctx.fillStyle = '#fff3d6';
      ctx.fillRect(m.cx - 2, m.cy + 2, 5, m.stH);
      ctx.fillStyle = '#e0cca3';
      ctx.fillRect(m.cx + 1, m.cy + 2, 2, m.stH);
      for (let y = m.cy - m.ry; y <= m.cy + 2; y++) {
        for (let x = m.cx - m.rx; x <= m.cx + m.rx; x++) {
          const d = Math.pow((x - m.cx) / m.rx, 2) + Math.pow((y - m.cy) / m.ry, 2);
          if (d > 1) continue;
          ctx.fillStyle = y < m.cy - 2 ? accentColor : foliagePalette[0];
          ctx.fillRect(x, y, 1, 1);
        }
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(m.cx - 3, m.cy - 2, 2, 2);
      ctx.fillRect(m.cx + 1, m.cy - 3, 2, 2);
    }
  } else if (shape === 'cattail') {
    // Waterside reeds & brown velvet cattails
    const stalks = [[8, 12], [13, 7], [17, 10], [22, 8], [26, 14]];
    for (const [sx, topY] of stalks) {
      ctx.fillStyle = '#3ea855';
      ctx.fillRect(sx, topY, 2, 32 - topY);
      ctx.fillStyle = '#8ef084';
      ctx.fillRect(sx, topY, 1, 10);
      if (topY < 11) {
        ctx.fillStyle = '#7d4a26';
        ctx.fillRect(sx - 1, topY + 2, 4, 7);
        ctx.fillStyle = '#a8693b';
        ctx.fillRect(sx, topY + 3, 2, 5);
      }
    }
  } else if (shape === 'lavender') {
    // Fragrant alpine purple lavender spires
    for (let i = 0; i < 7; i++) {
      const sx = 6 + i * 3;
      const topY = 7 + (i % 3) * 3;
      ctx.fillStyle = '#48a85e';
      ctx.fillRect(sx, topY + 7, 2, 25 - topY);
      ctx.fillStyle = '#9f7aff';
      ctx.fillRect(sx - 1, topY, 3, 10);
      ctx.fillStyle = '#d4bfff';
      ctx.fillRect(sx, topY, 1, 6);
    }
  } else {
    const puffs = [
      { cx: 10, cy: 23, rx: 8, ry: 7 },
      { cx: 22, cy: 23, rx: 8, ry: 7 },
      { cx: 16, cy: 17, rx: 10, ry: 9 },
    ];
    for (let y = 6; y < 31; y++) {
      for (let x = 2; x < 30; x++) {
        let best = 999;
        for (const p of puffs) {
          const d = Math.pow((x - p.cx) / p.rx, 2) + Math.pow((y - p.cy) / p.ry, 2) + (pxHash(x, y, 31) - 0.5) * 0.16;
          if (d < best) best = d;
        }
        if (best > 0.92) continue;
        const shade = (18 - y) * 0.055 + (1 - best) * 0.45;
        let col = foliagePalette[2];
        if (y > 26 || shade < 0.08) col = foliagePalette[0];
        else if (shade < 0.3) col = foliagePalette[1];
        else if (shade > 0.65) col = foliagePalette[4];
        else if (shade > 0.45) col = foliagePalette[3];
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    if (accentColor) {
      for (const [bx, by] of [[11, 20], [17, 14], [22, 21], [15, 23]]) {
        ctx.fillStyle = accentColor;
        ctx.fillRect(bx, by, 3, 2);
        ctx.fillRect(bx + 1, by - 1, 1, 4);
        ctx.fillStyle = '#fff9cc';
        ctx.fillRect(bx + 1, by, 1, 1);
      }
    }
  }
  return toTex(canvas, { repeat: false });
}

function paintFlowerSprite(petal, light, heart) {
  const { canvas, ctx } = makeCanvas(32, 32);
  const dot = (color, x, y, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  for (const [x, y] of [[7, 17], [24, 13], [15, 7], [19, 21]]) {
    dot('#295836', x, y, 1, 32 - y);
    dot('#72933c', x + 1, y, 1, 32 - y);
    dot('#438742', x - 3, y + 6, 3, 2);
    dot('#9fc844', x - 4, y + 5, 3, 1);
    dot('#60a13a', x + 2, y + 4, 3, 2);
    dot('#c3d658', x + 4, y + 3, 2, 1);
    for (const [dx, dy] of [[0,-3],[-3,-1],[3,-1],[-2,2],[2,2]]) {
      dot(petal, x + dx - 1, y + dy - 1, 3, 3);
      dot(light, x + dx, y + dy - 1, 2);
    }
    dot(heart, x - 1, y - 1, 3, 3);
    dot('#fff5ca', x, y - 1, 2);
  }
  return toTex(canvas);
}

function paintGrassTuftSprite(baseCol, tipCol) {
  const { canvas, ctx } = makeCanvas(32, 32);
  for (let i = 0; i < 23; i++) {
    const bx = 4 + Math.floor(pxHash(i, 1, 75) * 24);
    const length = 5 + Math.floor(pxHash(i, 1, 89) * 24);
    for (let y = 0; y < length; y++) {
      const f = y / length;
      ctx.fillStyle = f < 0.25 ? '#396137' : f < 0.78 ? baseCol : tipCol;
      ctx.fillRect(bx + Math.round((bx - 12) * f * f * 0.35), 31 - y, f < 0.72 ? 2 : 1, 1);
    }
  }
  return toTex(canvas);
}

function paintPainterlyCloud() {
  const { canvas, ctx } = makeCanvas(64, 32);
  ctx.clearRect(0, 0, 64, 32);
  const puffs = [
    { cx: 16, cy: 21, rx: 12, ry: 8 },
    { cx: 48, cy: 21, rx: 12, ry: 8 },
    { cx: 26, cy: 15, rx: 13, ry: 11 },
    { cx: 40, cy: 16, rx: 12, ry: 10 },
    { cx: 32, cy: 22, rx: 18, ry: 7 },
  ];
  for (let y = 2; y < 31; y++) {
    for (let x = 2; x < 62; x++) {
      let best = 999;
      for (const p of puffs) {
        const d = Math.pow((x - p.cx) / p.rx, 2) + Math.pow((y - p.cy) / p.ry, 2);
        if (d < best) best = d;
      }
      if (best > 0.96) continue;
      ctx.fillStyle = y > 24 ? '#d7e6f7' : y > 20 ? '#eef4fc' : '#ffffff';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return toTex(canvas, { repeat: false });
}

function paintHoloEmblem(kind) {
  const { canvas, ctx } = makeCanvas(32, 32);
  ctx.clearRect(0, 0, 32, 32);
  const frameColor = kind === 'cross' ? '#ffe073' : kind === 'sun' ? '#ffb84d' : kind === 'heart' ? '#ff7eb6' : '#53f3e6';
  ctx.fillStyle = frameColor;
  ctx.fillRect(2, 2, 28, 2);
  ctx.fillRect(2, 28, 28, 2);
  ctx.fillRect(2, 2, 2, 28);
  ctx.fillRect(28, 2, 2, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(4, 4, 24, 24);

  if (kind === 'cross') {
    ctx.fillStyle = '#53f3e6';
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      ctx.fillRect(Math.round(16 + Math.cos(ang) * 8), Math.round(13 + Math.sin(ang) * 8), 2, 2);
    }
    ctx.fillStyle = '#fff5bd';
    ctx.fillRect(14, 6, 4, 20);
    ctx.fillRect(9, 11, 14, 4);
  } else if (kind === 'sun') {
    ctx.fillStyle = '#ffe159';
    ctx.fillRect(10, 10, 12, 12);
    ctx.fillRect(12, 8, 8, 16);
    ctx.fillRect(8, 12, 16, 8);
    ctx.fillStyle = '#5c3b1e';
    ctx.fillRect(12, 13, 2, 2);
    ctx.fillRect(18, 13, 2, 2);
    ctx.fillRect(13, 18, 6, 1);
  } else if (kind === 'heart') {
    ctx.fillStyle = '#ff5e9c';
    ctx.fillRect(10, 10, 5, 6);
    ctx.fillRect(17, 10, 5, 6);
    ctx.fillRect(11, 15, 10, 4);
    ctx.fillRect(13, 19, 6, 3);
    ctx.fillRect(15, 22, 2, 2);
  } else {
    ctx.fillStyle = '#6cf8ee';
    ctx.fillRect(15, 6, 2, 20);
    ctx.fillRect(6, 15, 20, 2);
    ctx.fillRect(11, 11, 10, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(13, 13, 6, 6);
  }
  return toTex(canvas, { repeat: false });
}

function paintWoodBark() {
  const { canvas, ctx } = makeCanvas(32, 32);
  ctx.fillStyle = '#8b5a36';
  ctx.fillRect(0, 0, 32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const ridge = Math.sin(x * 0.75 + tileNoise(x, y, 32, 5) * 2.5);
      ctx.fillStyle = ridge > 0.45 ? '#a87046' : ridge < -0.45 ? '#663f24' : '#855534';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return toTex(canvas, { repeat: true });
}

function paintSoftGlow() {
  const { canvas, ctx } = makeCanvas(64, 64);
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 245, 210, 0.74)');
  grad.addColorStop(0.55, 'rgba(255, 220, 150, 0.22)');
  grad.addColorStop(1.0, 'rgba(255, 210, 120, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return toTex(canvas, { repeat: false, linear: true });
}

function paintGodRayBeam() {
  const { canvas, ctx } = makeCanvas(64, 128);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(255, 248, 215, 0.0)');
  grad.addColorStop(0.15, 'rgba(255, 244, 198, 0.52)');
  grad.addColorStop(0.6, 'rgba(255, 232, 170, 0.24)');
  grad.addColorStop(1.0, 'rgba(255, 224, 150, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, 64, 0);
  hGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.25, 'rgba(0,0,0,0.85)');
  hGrad.addColorStop(0.5, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.75, 'rgba(0,0,0,0.85)');
  hGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 64, 128);
  return toTex(canvas, { repeat: false, linear: true });
}

export function createPixelTextures() {
  return {
    // 6 Biome Terrain Grounds + Cliffs + Paths + Water
    grassMeadow: paintPainterlyGrass(['#508745', '#81b54c', '#abc953', '#cbdc68', '#e9eb83'], ['#ffe366', '#ff82ab', '#ffffff'], 11),
    grassWoods: paintPainterlyGrass(['#1f6155', '#398963', '#67b872', '#7ce3a6', '#aef7c5'], ['#7af5ec', '#ffe678', '#c8f7ff'], 22),
    grassHarbor: paintPainterlyGrass(['#328061', '#65b871', '#90d574', '#b0f79e', '#d6ffbd'], ['#fff082', '#ff9ec4', '#8cf7ff'], 33),
    grassHighland: paintPainterlyGrass(['#4d8f61', '#65ab74', '#85c488', '#a8db9e', '#d6f5c6'], ['#b49eff', '#ffffff', '#ffe680'], 44),
    grassOrchard: paintPainterlyGrass(['#719243', '#a5ba56', '#ccd768', '#c2ff8f', '#e8ffb5'], ['#ff82b8', '#ffe159', '#ffffff'], 55),
    grassSanctum: paintPainterlyGrass(['#225762','#358e80','#63c4a1','#8bebc4','#bbffdc'], ['#58efef','#ffc183','#fb90aa'], 66),
    cyberPlaza: paintCyberSanctumPlaza(),
    cobblePath: paintStorybookCobble(),
    water: paintOctopathWater(),

    cliffMeadow: paintSculptedCliff(['#3d9943', '#5ec758', '#83e36d', '#b8fc8d'], ['#e6c391', '#cf9f68', '#b07e4a', '#7d5430'], false),
    cliffWoods: paintSculptedCliff(['#297a57', '#42ab77', '#66cf93', '#9cf2b6'], ['#b5c2b9', '#92a39b', '#70827c', '#4c5e5a'], false),
    cliffHighland: paintSculptedCliff(['#5c9e6c', '#7db884', '#a6d6a6', '#e8f5ff'], ['#cad3de', '#a2b0c2', '#7e8da1', '#566478'], false),
    cliffCyber: paintSculptedCliff(['#45b563', '#6ad97c', '#98f296', '#c9ffb8'], ['#f5faff', '#dde8f2', '#bccede', '#8fa5ba'], true),

    // 5 Architectural Walls + Clock + Stained Glass + Awnings
    abbeyStone: paintAshlarStone(['#fff1cc', '#e1c8a7', '#c4a290', '#a28377'], '#e5be60', 19),
    slateStone: paintAshlarStone(['#e8eff5', '#cfd9e3', '#adbccb', '#7f91a6'], '#96adc2', 29),
    cottageWall: paintOctopathCottageWall('#fcf1d8', '#53a6d8', 61),
    cottagePeach: paintOctopathCottageWall('#ffe8dc', '#52c49b', 71),
    alpineTimber: paintAlpineTimberWall(),
    cyberTower: paintCyberTowerPanel(),
    stainedGlass: paintStainedGlass(),
    clockFace: paintClockFace(),
    awningCoral: paintStripedAwning('#ff6b93', '#fff8eb'),
    awningBlue: paintStripedAwning('#20679e', '#fff8eb'),
    awningMint: paintStripedAwning('#237d78', '#fff8eb'),
    awningGold: paintStripedAwning('#f2b438', '#fff8eb'),
    bark: paintWoodBark(),

    // 7 Glazed Ceramic Storybook Roofs
    roofPink: paintStorybookRoof('#cd3b52', '#ff794d', '#a63446', '#682244'),
    roofBlue: paintStorybookRoof('#20679e', '#4eaac9', '#214575', '#1e244b'),
    roofGold: paintStorybookRoof('#f2b438', '#ffda78', '#c98a1e', '#945f0e'),
    roofMint: paintStorybookRoof('#237d78', '#49b199', '#185169', '#162d51'),
    roofLavender: paintStorybookRoof('#a678f5', '#c8abff', '#7f54cc', '#573699'),
    roofTerracotta: paintStorybookRoof('#e86f4a', '#ff9b7a', '#bf4d2c', '#8c3118'),
    roofSlate: paintStorybookRoof('#5d7799', '#88a3c4', '#415775', '#2a3a52'),

    // 12 Distinct HD-2D Painterly Tree Species!
    treeOak: paintRoundTreeSprite(['#153f42', '#226349', '#448b46', '#79b344', '#bfd95c'], '#ff526c', 101, 'oak'),
    treeSakura: paintRoundTreeSprite(['#873966', '#c35477', '#f58493', '#ffb2aa', '#ffdfca'], '#fff5fa', 102, 'oak'),
    treeGold: paintRoundTreeSprite(['#a66b1c', '#d19228', '#f5bf3d', '#ffe173', '#fff6bd'], '#ff704d', 103, 'oak'),
    treeTeal: paintRoundTreeSprite(['#1d6e60', '#2d9981', '#48c4a2', '#7be8c5', '#bdfcf0'], '#7efcf5', 104, 'oak'),
    treeOrange: paintRoundTreeSprite(['#2f8543', '#49b052', '#6bd463', '#9cf07a', '#d2ff9e'], '#ffa630', 105, 'oak'),
    treeAutumnRed: paintRoundTreeSprite(['#8c2424', '#bd3c2c', '#e65b35', '#ff8c47', '#ffd166'], '#ffe36e', 106, 'oak'),
    treeBirch: paintRoundTreeSprite(['#345944', '#538448', '#80ae42', '#b6d658', '#ebffa6'], null, 107, 'birch'),
    treePine: paintPineTreeSprite(['#1e4d42', '#2b6b59', '#3d8f74', '#5eb594', '#8ce0ba'], true, 108),
    treePineGreen: paintPineTreeSprite(['#1c5e3a', '#29804c', '#3ea65f', '#65cc78', '#9cf099'], false, 109),
    treeCypress: paintCypressTreeSprite(['#1f5443', '#2c735a', '#3d9674', '#5ec298', '#90e8bf'], 110),
    treeWillow: paintWillowTreeSprite(['#2c7850', '#3fa168', '#5ec77e', '#8ce899', '#c2ffb8'], '#d9ffb8', 111),
    treeHoloPalm: paintWillowTreeSprite(['#29789e', '#3ca6cc', '#57d4eb', '#8cf2ff', '#d4fcff'], '#ffe375', 112),

    // 8 Distinct Shrubs, Ferns, Mushrooms, Reeds & Glow Moss!
    bushMeadow: paintBushSprite(['#2f8540', '#48b051', '#6ad464', '#97f07d', '#caffab'], '#ff6b9c', 'round'),
    bushBerry: paintBushSprite(['#246e48', '#359460', '#4dba78', '#78de98', '#b0fabd'], '#6bc2ff', 'round'),
    bushSakura: paintBushSprite(['#2d8064', '#45ad84', '#67d4a1', '#9bf0c2', '#ccffe3'], '#ffe159', 'round'),
    bushFern: paintBushSprite(['#256e38', '#389448', '#54bd5c', '#82e378', '#b8ff9e'], null, 'fern'),
    bushLavender: paintBushSprite(['#48a85e', '#48a85e', '#9f7aff', '#c2a6ff', '#e8dbff'], null, 'lavender'),
    bushCattail: paintBushSprite(['#3ea855', '#3ea855', '#5ec76d', '#8ef084', '#b8ffa6'], null, 'cattail'),
    bushMushroom: paintBushSprite(['#e63956', '#ff5978', '#ff6e88', '#ffa6b8', '#ffffff'], '#ff4d6d', 'mushroom'),
    bushGlowMoss: paintBushSprite(['#1f6e78', '#2f9ca6', '#4ad4d4', '#7ef7f0', '#c7fffa'], '#ffe873', 'round'),

    // 8 Distinct Wildflowers & Meadow Grasses!
    flowerRed: paintFlowerSprite('#ff5482', '#ff8fb0', '#ffe45e'),
    flowerGold: paintFlowerSprite('#ffcf3d', '#ffea8a', '#704214'),
    flowerCyan: paintFlowerSprite('#42f0e4', '#9efff8', '#ffe975'),
    flowerPink: paintFlowerSprite('#ff8fc8', '#ffc4e2', '#ffe975'),
    flowerLavender: paintFlowerSprite('#a57dff', '#d1baff', '#fff5b8'),
    flowerWhite: paintFlowerSprite('#f2f7ff', '#ffffff', '#ffd954'),
    grassTuft: paintGrassTuftSprite('#76ae3c', '#c6df66'),
    grassTall: paintGrassTuftSprite('#6db84b', '#f2e074'),

    // Sky, Holograms & Lighting Helpers
    cloudSprite: paintPainterlyCloud(),
    holoCross: paintHoloEmblem('cross'),
    holoSun: paintHoloEmblem('sun'),
    holoHeart: paintHoloEmblem('heart'),
    holoStar: paintHoloEmblem('star'),
    softGlow: paintSoftGlow(),
    godRayBeam: paintGodRayBeam(),
  };
}
