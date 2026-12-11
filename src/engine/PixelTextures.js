import * as THREE from 'three';

// Octopath Traveler (HD-2D painterly pixel art + bump depth)
// mixed with Super Mario (vibrant storybook charm, rounded motifs, warm sunlit palettes)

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
  tex.minFilter = linear ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
  tex.generateMipmaps = linear;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Generate a crisp pixel-art height/bump map directly from luminance + contrast of any painted texture
// This gives Octopath Traveler's signature light-catching relief on cobbles, cliffs, roofs & timber!
function makeBumpFromCanvas(srcCanvas, { repeat = false, invert = false, boost = 1.35 } = {}) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d');
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const { canvas, ctx } = makeCanvas(w, h);
  const out = ctx.createImageData(w, h);

  for (let i = 0; i < srcData.length; i += 4) {
    let lum = (srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114) / 255;
    if (invert) lum = 1 - lum;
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

// Smooth periodic 2D value noise on a tileable grid so 64x64 textures tile seamlessly without grid lines!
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
// 1. OCTOPATH x MARIO PAINTERLY TERRAIN (64x64 + BUMP MAPS)
// ============================================================

function paintPainterlyGrass(palette, flowerColors, seed) {
  // palette: [deepShadow, midBase, sunlitMid, brightTip, cloverHighlight]
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);

  // Soft painterly mottled ground (no Minecraft checkerboard!)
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

  // Sculpted Super Mario / Octopath curved grass blade tufts & clover clusters
  for (let i = 0; i < 42; i++) {
    const tx = Math.floor(pxHash(i, 1, seed + 40) * (size - 4)) + 2;
    const ty = Math.floor(pxHash(i, 2, seed + 40) * (size - 4)) + 2;
    // Soft shadow under tuft
    ctx.fillStyle = palette[0];
    ctx.fillRect(tx - 1, ty + 1, 4, 1);
    // Curved 3-blade Mario tuft
    ctx.fillStyle = palette[2];
    ctx.fillRect(tx, ty - 1, 1, 2);
    ctx.fillRect(tx + 1, ty - 2, 1, 3);
    ctx.fillRect(tx + 2, ty - 1, 1, 2);
    // Sunlit tip pixel
    ctx.fillStyle = palette[4];
    ctx.fillRect(tx + 1, ty - 2, 1, 1);
  }

  // Tiny cheerful storybook clover specks & miniature meadow blossoms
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

function paintStorybookCobble() {
  // Warm Octopath village flagstones + rounded Mario Toad Town cobblestones
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);

  // Soft mossy-ochre mortar base
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileNoise(x, y, size, 303);
      ctx.fillStyle = n > 0.56 ? '#8aa36a' : '#8c7e62';
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Rounded hand-laid flagstones (4 staggered rows)
  const tones = [
    ['#f5e6c8', '#fff6e0', '#d8c096', '#b89e74'],
    ['#edd8b4', '#faebd0', '#ceb489', '#aa8f66'],
    ['#f0dec2', '#fff3db', '#d4bb94', '#b09770'],
    ['#e5d5ba', '#f7ebd5', '#c7b394', '#a38f72'],
  ];

  const rowH = 16;
  for (let row = 0; row < 4; row++) {
    let x = (row % 2) * 8;
    const y0 = row * rowH;
    let stoneIdx = 0;
    while (x < size + 8) {
      const w = 13 + Math.floor(pxHash(row, stoneIdx, 501) * 7);
      const h = rowH - 3;
      const t = tones[(row * 3 + stoneIdx) % tones.length];

      // Draw rounded stone (wrapped horizontally for seamless tiling!)
      for (let dy = 1; dy <= h; dy++) {
        for (let dx = 1; dx < w - 1; dx++) {
          const isCorner = (dy === 1 || dy === h) && (dx === 1 || dx === w - 2);
          if (isCorner) continue;
          const sx = (x + dx) % size;
          const sy = (y0 + dy) % size;

          let col = t[0];
          if (dy <= 2 || dx <= 2) col = t[1]; // sunlit top-left bevel
          else if (dy >= h - 1 || dx >= w - 3) col = t[2]; // bottom-right shadow
          if (dy === h) col = t[3]; // deep undercut
          if (pxHash(sx, sy, 88) > 0.85) col = t[1];
          ctx.fillStyle = col;
          ctx.fillRect(sx, sy, 1, 1);
        }
      }
      x += w;
      stoneIdx++;
    }
  }

  // Little Octopath sunlit grass wisps tucked into mortar seams
  ctx.fillStyle = '#73cc68';
  const tufts = [[6, 15], [29, 31], [50, 15], [14, 47], [41, 62]];
  for (const [gx, gy] of tufts) {
    ctx.fillRect(gx, gy, 2, 2);
    ctx.fillStyle = '#a4f084';
    ctx.fillRect(gx, gy, 1, 1);
    ctx.fillStyle = '#73cc68';
  }

  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.85 }),
  };
}

function paintCyberSanctumPlaza() {
  // Super Mario Galaxy Observatory x Bright Solarpunk Marble Plaza (warm ivory + gold/cyan filigree)
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);

  // Pearlescent sunlit marble base
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileNoise(x, y, size, 709);
      ctx.fillStyle = n > 0.62 ? '#f7fafd' : n < 0.35 ? '#d9e5f0' : '#eaf2f8';
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Rounded diamond-and-medallion golden-aqua filigree inlay
  ctx.fillStyle = '#c0d3e4';
  ctx.fillRect(0, 0, size, 2);
  ctx.fillRect(0, 0, 2, size);
  ctx.fillRect(31, 0, 2, size);
  ctx.fillRect(0, 31, size, 2);

  // Luminous pastel aqua energy channels
  ctx.fillStyle = '#53f3e6';
  ctx.fillRect(0, 31, size, 2);
  ctx.fillRect(31, 0, 2, size);
  ctx.fillStyle = '#c4fffb';
  ctx.fillRect(0, 31, size, 1);

  // Golden celestial sunburst medallion in center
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

  // Soft mossy blooming corners reclaiming the plaza
  const corners = [[3, 3], [57, 4], [4, 57], [56, 56]];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#59c76c';
    ctx.fillRect(cx, cy, 4, 4);
    ctx.fillStyle = '#8ef086';
    ctx.fillRect(cx, cy, 2, 2);
    ctx.fillStyle = '#ff92be';
    ctx.fillRect(cx + 2, cy + 1, 2, 2);
  }

  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.55 }),
  };
}

function paintSculptedCliff(grassColors, rockPalette, cyber = false) {
  // Super Mario World / Octopath sculpted layered rock cliff with lush overhanging scalloped grass lip!
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);

  // 1. Rich painterly rock strata / Mario rounded earth boulders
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
    // Sunlit future-ruin sculpted marble panels + luminous aqua seam + hanging vines
    ctx.fillStyle = '#b4c9db';
    ctx.fillRect(0, 22, size, 2);
    ctx.fillRect(0, 44, size, 2);
    ctx.fillRect(31, 14, 2, 50);
    ctx.fillStyle = '#f5fafe';
    ctx.fillRect(0, 24, size, 2);
    ctx.fillRect(0, 46, size, 2);
    // Radiant pastel cyan strip
    ctx.fillStyle = '#4cf5e8';
    ctx.fillRect(0, 34, size, 3);
    ctx.fillStyle = '#d4fffb';
    ctx.fillRect(0, 35, size, 1);
  } else {
    // Mario-style rounded embedded cliff stones & Octopath shadow crevices
    const stones = [
      [8, 22, 16, 11],
      [28, 19, 18, 13],
      [50, 24, 13, 10],
      [4, 40, 19, 13],
      [26, 38, 16, 12],
      [46, 42, 16, 12],
      [14, 54, 18, 9],
      [38, 53, 17, 9],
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
          if (ry < -0.35 || rx < -0.45) col = rockPalette[0]; // sunlit top bevel
          else if (ry > 0.45 || dist > 0.78) col = rockPalette[3]; // rounded crevice shadow
          else if (ry > 0.15) col = rockPalette[2];
          ctx.fillStyle = col;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
  }

  // 2. Super Mario / Octopath lush scalloped grassy overhang along top lip!
  for (let x = 0; x < size; x++) {
    const wave =
      Math.sin((x / size) * Math.PI * 6) * 3.2 +
      Math.cos((x / size) * Math.PI * 10 + 1.1) * 1.8;
    const lipH = Math.round(11 + wave);

    // Deep soft drop shadow right beneath the grassy lip (gives HUGE 3D pop!)
    ctx.fillStyle = rockPalette[3];
    ctx.fillRect(x, lipH, 1, 4);

    for (let y = 0; y < lipH; y++) {
      let col = grassColors[1];
      if (y < 3) col = grassColors[3]; // bright sunlit rim
      else if (y < 6) col = grassColors[2];
      else if (y >= lipH - 2) col = grassColors[0]; // dark curled turf edge
      else if (pxHash(x, y, 77) > 0.75) col = grassColors[2];
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // 3. Cute hanging flowering ivy vines draping down cliff face
  const vineXs = [10, 29, 51];
  for (let vi = 0; vi < vineXs.length; vi++) {
    const vx = vineXs[vi];
    const len = 18 + (vi % 2) * 12;
    for (let vy = 10; vy < 10 + len; vy++) {
      const sway = Math.round(Math.sin(vy * 0.4 + vi) * 1.4);
      ctx.fillStyle = '#3ca857';
      ctx.fillRect((vx + sway + size) % size, vy, 2, 2);
      ctx.fillStyle = '#8ef084';
      ctx.fillRect((vx + sway + size) % size, vy, 1, 1);
      if (vy % 7 === 0) {
        ctx.fillStyle = vi % 2 === 0 ? '#ff85b3' : '#ffe36e';
        ctx.fillRect((vx + sway + 1 + size) % size, vy, 2, 2);
      }
    }
  }

  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.8 }),
  };
}

function paintOctopathWater() {
  // Shimmering HD-2D crystal water with painterly caustic ripples & Mario-bright turquoise sparkles
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = tileNoise(x, y, size, 801);
      const wave = Math.sin((x + y * 0.5) * 0.25 + n1 * 4.0);
      let col = '#2dbbe6';
      if (wave > 0.55) col = '#63e3fa';
      else if (wave > 0.85) col = '#b8f7ff';
      else if (wave < -0.5) col = '#1c9bcf';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Crisp sunlit diamond sparkles (Octopath signature water glints!)
  const glints = [[10, 12], [38, 22], [22, 46], [52, 50], [16, 32], [46, 10]];
  for (const [gx, gy] of glints) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(gx, gy, 3, 1);
    ctx.fillRect(gx + 1, gy - 1, 1, 3);
    ctx.fillStyle = '#b8faff';
    ctx.fillRect(gx - 2, gy, 2, 1);
    ctx.fillRect(gx + 3, gy, 2, 1);
  }

  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.1 }),
  };
}

// ============================================================
// 2. OCTOPATH x MARIO ARCHITECTURE TEXTURES (64x64 + BUMP)
// ============================================================

function paintAbbeyStone() {
  // Rich Octopath Cathedral dressed cream-gold limestone blocks + sculpted relief
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#b59d74';
  ctx.fillRect(0, 0, size, size);

  const rowH = 16;
  for (let row = 0; row < 4; row++) {
    const offset = (row % 2) * 16;
    for (let col = 0; col < 2; col++) {
      const bx = (col * 32 + offset) % size;
      const by = row * rowH;
      for (let dy = 1; dy < rowH - 1; dy++) {
        for (let dx = 1; dx < 31; dx++) {
          const px = (bx + dx) % size;
          const py = by + dy;
          const n = tileNoise(px, py, size, 19);
          let c = n > 0.6 ? '#faf0d7' : n < 0.35 ? '#e4d0a6' : '#f1e1bf';
          if (dy <= 2 || dx <= 2) c = '#fff9e8'; // warm sunlit bevel
          else if (dy >= rowH - 3 || dx >= 29) c = '#ccb488'; // carved ashlar shadow
          ctx.fillStyle = c;
          ctx.fillRect(px, py, 1, 1);
        }
      }
    }
  }
  // Subtle golden decorative frieze line
  ctx.fillStyle = '#e5be60';
  ctx.fillRect(0, 31, size, 2);

  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.7 }),
  };
}

function paintStainedGlass() {
  // 64x64 Luminous Christendom Gothic Rose Window (jewel mosaic + gold tracery)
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
      const insideArch = y >= cy || dx * dx + dy * dy <= 26 * 26;
      if (!insideArch) continue;

      const dist = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const onCross =
        (Math.abs(dx) <= 2.6 && y >= 8 && y <= 54) ||
        (Math.abs(y - 24) <= 2.6 && Math.abs(dx) <= 18);

      let color = '#3c8dff';
      if (onCross) {
        color = Math.abs(dx) <= 1.2 || Math.abs(y - 24) <= 1.2 ? '#ffffff' : '#ffe88a';
      } else if (dist < 9) {
        color = '#ffd24d';
      } else if (dist < 17) {
        const petal = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * 12);
        color = petal % 3 === 0 ? '#ff5487' : petal % 3 === 1 ? '#45f0df' : '#ffad42';
      } else if (y > 32) {
        const diamond = (Math.floor((x + y) / 4) + Math.floor((x - y) / 4)) % 4;
        color =
          diamond === 0
            ? '#3dc4ff'
            : diamond === 1
            ? '#ffba49'
            : diamond === 2
            ? '#7ef082'
            : '#ff6e9c';
      } else {
        color = ((x >> 2) + (y >> 2)) % 2 === 0 ? '#6e6bff' : '#ff7aa8';
      }

      // Ornate Gothic lead tracery rings & mullions
      if (!onCross) {
        if (Math.abs(dist - 9) < 0.9 || Math.abs(dist - 17) < 0.9) color = '#352947';
        if (y > 32 && (x === 18 || x === 46 || y === 42 || y === 52)) color = '#352947';
      }

      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Carved golden stone arch frame
  ctx.fillStyle = '#f7d174';
  ctx.fillRect(4, 24, 2, 36);
  ctx.fillRect(58, 24, 2, 36);
  ctx.fillRect(4, 59, 56, 3);

  return toTex(canvas, { repeat: false });
}

function paintOctopathCottageWall() {
  // 64x64 Octopath Traveler Tudor Timber-Frame Plaster + Super Mario cozy round glowing window & flowerbox!
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);

  // Warm sunlit cream plaster with gentle painterly texture
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileNoise(x, y, size, 61);
      ctx.fillStyle = n > 0.65 ? '#fffaf0' : n < 0.35 ? '#efe0c0' : '#fcf1d8';
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Stone storybook foundation skirt along bottom (Octopath village hallmark!)
  for (let y = 50; y < 64; y++) {
    for (let x = 0; x < size; x++) {
      const brick = ((x >> 3) + ((y - 50) >> 2)) % 2;
      ctx.fillStyle = brick ? '#cbb796' : '#baa482';
      if (y === 50 || y === 57 || x % 8 === 0) ctx.fillStyle = '#8f7b5d';
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Rich carved chestnut Tudor timber beams (frame + diagonal braces)
  const drawBeam = (x, y, w, h) => {
    ctx.fillStyle = '#7c4d2e';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#a66b43';
    ctx.fillRect(x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2));
    ctx.fillStyle = '#5c361e';
    ctx.fillRect(x, y + h - 1, w, 1);
  };
  drawBeam(0, 0, 64, 5);
  drawBeam(0, 46, 64, 4);
  drawBeam(0, 0, 5, 50);
  drawBeam(59, 0, 5, 50);
  // Diagonal storybook corner braces
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = '#8f5936';
    ctx.fillRect(5 + i, 5 + i, 3, 3);
    ctx.fillRect(56 - i, 5 + i, 3, 3);
  }

  // Arched glowing warm window with shutters!
  // Cute wooden shutters
  ctx.fillStyle = '#53a6d8';
  ctx.fillRect(12, 16, 8, 22);
  ctx.fillRect(44, 16, 8, 22);
  ctx.fillStyle = '#78c7f5';
  ctx.fillRect(13, 17, 6, 20);
  ctx.fillRect(45, 17, 6, 20);
  ctx.fillStyle = '#3a7eab';
  for (let sy = 19; sy < 36; sy += 4) {
    ctx.fillRect(13, sy, 6, 1);
    ctx.fillRect(45, sy, 6, 1);
  }

  // Arched warm hearth-glow windowpanes
  for (let y = 13; y < 38; y++) {
    for (let x = 21; x < 43; x++) {
      const dx = x - 32;
      const dy = y - 22;
      const inArch = y >= 22 || dx * dx + dy * dy <= 11 * 11;
      if (!inArch) continue;
      // Warm radial hearth light gradient
      const glow = Math.hypot(dx, y - 28);
      ctx.fillStyle = glow < 5 ? '#fffce0' : glow < 9 ? '#ffe88c' : '#ffca57';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Wooden window frame & cross mullions
  ctx.fillStyle = '#7a4b2c';
  ctx.fillRect(31, 12, 2, 26);
  ctx.fillRect(21, 24, 22, 2);
  ctx.fillRect(20, 37, 24, 3);

  // Cute Mario-style brimming flowerbox beneath window!
  ctx.fillStyle = '#9c5e38';
  ctx.fillRect(18, 39, 28, 6);
  ctx.fillStyle = '#c47b4e';
  ctx.fillRect(19, 40, 26, 2);
  ctx.fillStyle = '#4ec75c';
  ctx.fillRect(19, 36, 26, 4);
  ctx.fillStyle = '#8ef084';
  ctx.fillRect(21, 35, 22, 2);
  // Cheerful blossoms
  const blooms = [[22, 34, '#ff6392'], [28, 33, '#ffe159'], [35, 34, '#ff6392'], [41, 33, '#73f5eb']];
  for (const [bx, by, bc] of blooms) {
    ctx.fillStyle = bc;
    ctx.fillRect(bx, by, 3, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx, by, 1, 1);
  }

  return {
    map: toTex(canvas, { repeat: false }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: false, boost: 1.5 }),
  };
}

function paintStorybookRoof(base, highlight, midDark, deepShadow) {
  // 64x64 Sculpted rounded Mario-storybook / Octopath glazed ceramic roof shingles!
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = deepShadow;
  ctx.fillRect(0, 0, size, size);

  const rowH = 12;
  const tileW = 16;
  for (let row = 0; row < 6; row++) {
    const y0 = row * rowH;
    const shift = (row % 2) * (tileW / 2);
    for (let col = -1; col <= 4; col++) {
      const x0 = col * tileW + shift;
      for (let dy = 0; dy < rowH; dy++) {
        for (let dx = 1; dx < tileW - 1; dx++) {
          // Rounded scalloped bottom edge of each ceramic roof tile!
          const nx = (dx - tileW / 2) / (tileW / 2);
          const bottomCurve = rowH - 1 - Math.round(nx * nx * 2.4);
          if (dy > bottomCurve) continue;
          const px = ((x0 + dx) % size + size) % size;
          const py = ((y0 + dy) % size + size) % size;

          let c = base;
          if (dy <= 2 || dx <= 3) c = highlight;
          else if (dy >= bottomCurve - 1) c = deepShadow;
          else if (dy >= bottomCurve - 3 || dx >= tileW - 3) c = midDark;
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

function paintCyberTowerPanel() {
  // Bright Solarpunk / Mario Galaxy Observatory ivory-pearl tower with sculpted gold/cyan trims & climbing rose vines
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileNoise(x, y, size, 991);
      ctx.fillStyle = n > 0.6 ? '#f4f9fd' : n < 0.35 ? '#d4e2ee' : '#e5eff7';
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Sculpted architectural panel ribs & gold bevels
  ctx.fillStyle = '#b4c9dc';
  ctx.fillRect(0, 0, 3, size);
  ctx.fillRect(61, 0, 3, size);
  ctx.fillRect(0, 30, size, 3);
  ctx.fillStyle = '#ffe073';
  ctx.fillRect(4, 28, 56, 2);

  // Glowing rounded pastel holo-windows (aqua + coral + gold)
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

  // Lush painterly climbing ivy + little roses reclaiming the futuristic stone!
  for (let y = 26; y < 64; y++) {
    const sw = Math.round(Math.sin(y * 0.35) * 2);
    ctx.fillStyle = '#47b85f';
    ctx.fillRect(5 + sw, y, 4, 2);
    ctx.fillStyle = '#8ef084';
    ctx.fillRect(6 + sw, y, 2, 1);
    if (y % 9 === 0) {
      ctx.fillStyle = '#ff72a6';
      ctx.fillRect(8 + sw, y, 3, 3);
      ctx.fillStyle = '#ffe680';
      ctx.fillRect(9 + sw, y + 1, 1, 1);
    }
  }

  return {
    map: toTex(canvas, { repeat: true }),
    bumpMap: makeBumpFromCanvas(canvas, { repeat: true, boost: 1.5 }),
  };
}

// ============================================================
// 3. OCTOPATH x MARIO HD-2D PAINTERLY TREE & BUSH SPRITES (64x64)
// ============================================================

function paintPainterlyTreeSprite(foliagePalette, fruitColor, seed) {
  // 64x64 lush rounded Mario-storybook tree painted in Octopath Traveler HD-2D pixel-art style!
  // foliagePalette: [deepShadow, midShadow, baseColor, sunlitHighlight, topSparkle]
  const size = 64;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  // 1. Sturdy curved storybook wood trunk with root flare & bark highlights
  for (let y = 36; y < 64; y++) {
    const flare = y > 56 ? (y - 56) * 0.65 : 0;
    const halfW = 4.2 + flare;
    for (let x = Math.floor(32 - halfW); x <= Math.ceil(32 + halfW); x++) {
      const nx = (x - 32) / halfW;
      let col = '#8c5a37';
      if (nx < -0.35) col = '#b37a4e'; // sunlit left bark
      else if (nx > 0.35) col = '#5e3820'; // shadowed right bark
      else if (pxHash(x, y, seed + 12) > 0.72) col = '#734628';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // 2. Plump overlapping Mario-style rounded foliage puffs (5 cloud-like lobes!)
  const puffs = [
    { cx: 32, cy: 28, rx: 22, ry: 16 }, // wide lush main crown
    { cx: 19, cy: 31, rx: 13, ry: 11 }, // left cheek puff
    { cx: 45, cy: 31, rx: 13, ry: 11 }, // right cheek puff
    { cx: 25, cy: 19, rx: 14, ry: 12 }, // upper-left crown
    { cx: 39, cy: 18, rx: 14, ry: 12 }, // upper-right crown
    { cx: 32, cy: 13, rx: 12, ry: 10 }, // top bouncy crest
  ];

  // Fill pixel-by-pixel using max lobe density + Octopath leafy dithering
  for (let y = 2; y < 48; y++) {
    for (let x = 3; x < 61; x++) {
      let bestDist = 999;
      let hitPuff = null;
      for (const p of puffs) {
        const dx = (x - p.cx) / p.rx;
        const dy = (y - p.cy) / p.ry;
        // Organic leafy fringe wobble
        const edgeJitter = (pxHash(x >> 1, y >> 1, seed) - 0.5) * 0.22;
        const d = dx * dx + dy * dy + edgeJitter;
        if (d < bestDist) {
          bestDist = d;
          hitPuff = p;
        }
      }
      if (bestDist > 0.92) continue;

      // Rich directional lighting across whole canopy + per-puff rounding (Octopath painterly shading!)
      const globalLight = (32 - x) * 0.015 + (24 - y) * 0.032;
      const puffRim = 1.0 - bestDist;
      const leafTex = (pxHash(x, y, seed + 7) - 0.5) * 0.22;
      const shade = globalLight + puffRim * 0.48 + leafTex;

      let col = foliagePalette[2];
      if (y > 37 || shade < 0.02) col = foliagePalette[0];
      else if (shade < 0.24) col = foliagePalette[1];
      else if (shade > 0.68) col = foliagePalette[4];
      else if (shade > 0.44) col = foliagePalette[3];

      // Crisp dark-tinted storybook outline along bottom/outer silhouette
      if (bestDist > 0.82 && y > 26) col = foliagePalette[0];

      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // 3. Cute glossy Mario apples / radiant blossoms nestled in the canopy!
  if (fruitColor) {
    const spots = [
      [21, 27],
      [35, 22],
      [44, 30],
      [28, 35],
      [31, 13],
    ];
    for (const [fx, fy] of spots) {
      ctx.fillStyle = foliagePalette[0];
      ctx.fillRect(fx, fy + 2, 4, 2); // tiny drop shadow
      ctx.fillStyle = fruitColor;
      ctx.fillRect(fx, fy, 4, 3);
      ctx.fillRect(fx + 1, fy - 1, 2, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(fx + 1, fy, 1, 1); // glossy cartoon shine!
    }
  }

  return toTex(canvas, { repeat: false });
}

function paintStorybookBushSprite(foliagePalette, berryColor) {
  // Classic Super Mario rounded smiling-style hill bush (without creepy eyes, just pure lush cuteness!)
  const size = 32;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { cx: 10, cy: 23, rx: 8, ry: 7 },
    { cx: 22, cy: 23, rx: 8, ry: 7 },
    { cx: 16, cy: 17, rx: 10, ry: 9 },
  ];

  for (let y = 6; y < 31; y++) {
    for (let x = 2; x < 30; x++) {
      let best = 999;
      for (const p of puffs) {
        const dx = (x - p.cx) / p.rx;
        const dy = (y - p.cy) / p.ry;
        const d = dx * dx + dy * dy + (pxHash(x, y, 31) - 0.5) * 0.16;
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

  // Cheerful blossoms
  const spots = [[11, 20], [17, 14], [22, 21]];
  for (const [bx, by] of spots) {
    ctx.fillStyle = berryColor;
    ctx.fillRect(bx, by, 3, 2);
    ctx.fillRect(bx + 1, by - 1, 1, 4);
    ctx.fillStyle = '#fff9cc';
    ctx.fillRect(bx + 1, by, 1, 1);
  }
  return toTex(canvas, { repeat: false });
}

function paintFlowerSprite(petalColor, petalLight, centerColor) {
  const { canvas, ctx } = makeCanvas(24, 24);
  ctx.clearRect(0, 0, 24, 24);
  // Curved lush green stem & plump Mario leaves
  ctx.fillStyle = '#3da34d';
  ctx.fillRect(11, 12, 2, 12);
  ctx.fillRect(7, 16, 4, 3);
  ctx.fillRect(13, 15, 4, 3);
  ctx.fillStyle = '#7ef078';
  ctx.fillRect(8, 16, 2, 1);
  ctx.fillRect(14, 15, 2, 1);
  // Plump rounded cartoon flower head
  ctx.fillStyle = petalColor;
  ctx.fillRect(8, 4, 8, 9);
  ctx.fillRect(6, 6, 12, 5);
  ctx.fillStyle = petalLight;
  ctx.fillRect(9, 4, 5, 3);
  ctx.fillRect(7, 6, 3, 2);
  // Glowing golden center
  ctx.fillStyle = centerColor;
  ctx.fillRect(10, 7, 4, 3);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(10, 7, 1, 1);
  return toTex(canvas, { repeat: false });
}

function paintGrassTuftSprite() {
  const { canvas, ctx } = makeCanvas(24, 24);
  ctx.clearRect(0, 0, 24, 24);
  // Graceful Octopath-style swaying pixel grass clump
  const blades = [
    [5, 13, 2, 11, '#3da84f', '#89ed7b'],
    [9, 9, 2, 15, '#4ac25c', '#a9f788'],
    [13, 11, 2, 13, '#3da84f', '#89ed7b'],
    [17, 14, 2, 10, '#369447', '#7ce072'],
  ];
  for (const [bx, by, bw, bh, base, tip] of blades) {
    ctx.fillStyle = base;
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = tip;
    ctx.fillRect(bx, by - 2, bw, 4);
  }
  return toTex(canvas, { repeat: false });
}

function paintPainterlyCloud() {
  // Plump Mario Wonder / Octopath storybook pixel-art cloud sprite (64x32)!
  const w = 64;
  const h = 32;
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  const puffs = [
    { cx: 16, cy: 21, rx: 12, ry: 8 },
    { cx: 48, cy: 21, rx: 12, ry: 8 },
    { cx: 26, cy: 15, rx: 13, ry: 11 },
    { cx: 40, cy: 16, rx: 12, ry: 10 },
    { cx: 32, cy: 22, rx: 18, ry: 7 },
  ];

  for (let y = 2; y < h - 1; y++) {
    for (let x = 2; x < w - 2; x++) {
      let best = 999;
      for (const p of puffs) {
        const dx = (x - p.cx) / p.rx;
        const dy = (y - p.cy) / p.ry;
        const d = dx * dx + dy * dy;
        if (d < best) best = d;
      }
      if (best > 0.96) continue;

      let col = '#fffdf7';
      if (y > 24) col = '#d7e6f7'; // soft pastel lavender-sky underside
      else if (y > 20) col = '#eef4fc';
      else if (y < 11) col = '#ffffff';
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return toTex(canvas, { repeat: false });
}

function paintHoloEmblem(kind) {
  const { canvas, ctx } = makeCanvas(32, 32);
  ctx.clearRect(0, 0, 32, 32);

  const frameColor =
    kind === 'cross'
      ? '#ffe073'
      : kind === 'sun'
      ? '#ffb84d'
      : kind === 'heart'
      ? '#ff7eb6'
      : '#53f3e6';

  ctx.fillStyle = frameColor;
  ctx.fillRect(2, 2, 28, 2);
  ctx.fillRect(2, 28, 28, 2);
  ctx.fillRect(2, 2, 2, 28);
  ctx.fillRect(28, 2, 2, 28);

  ctx.fillStyle =
    kind === 'cross'
      ? 'rgba(255, 224, 115, 0.18)'
      : kind === 'sun'
      ? 'rgba(255, 184, 77, 0.18)'
      : kind === 'heart'
      ? 'rgba(255, 126, 182, 0.18)'
      : 'rgba(83, 243, 230, 0.18)';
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
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(15, 7, 2, 18);
    ctx.fillRect(10, 12, 12, 2);
  } else if (kind === 'sun') {
    ctx.fillStyle = '#ffe159';
    ctx.fillRect(10, 10, 12, 12);
    ctx.fillRect(12, 8, 8, 16);
    ctx.fillRect(8, 12, 16, 8);
    ctx.fillStyle = '#ff9f43';
    ctx.fillRect(15, 5, 2, 2);
    ctx.fillRect(15, 25, 2, 2);
    ctx.fillRect(5, 15, 2, 2);
    ctx.fillRect(25, 15, 2, 2);
    ctx.fillRect(8, 8, 2, 2);
    ctx.fillRect(22, 8, 2, 2);
    ctx.fillRect(8, 22, 2, 2);
    ctx.fillRect(22, 22, 2, 2);
    ctx.fillStyle = '#5c3b1e';
    ctx.fillRect(12, 13, 2, 2);
    ctx.fillRect(18, 13, 2, 2);
    ctx.fillRect(13, 18, 6, 1);
    ctx.fillRect(12, 17, 1, 1);
    ctx.fillRect(19, 17, 1, 1);
    ctx.fillStyle = '#ff7b9c';
    ctx.fillRect(10, 16, 2, 1);
    ctx.fillRect(20, 16, 2, 1);
  } else if (kind === 'heart') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(5, 12, 4, 2);
    ctx.fillRect(6, 14, 3, 2);
    ctx.fillRect(23, 12, 4, 2);
    ctx.fillRect(23, 14, 3, 2);
    ctx.fillStyle = '#ff5e9c';
    ctx.fillRect(10, 10, 5, 6);
    ctx.fillRect(17, 10, 5, 6);
    ctx.fillRect(11, 15, 10, 4);
    ctx.fillRect(13, 19, 6, 3);
    ctx.fillRect(15, 22, 2, 2);
    ctx.fillStyle = '#ffd1e4';
    ctx.fillRect(11, 11, 2, 2);
  } else {
    ctx.fillStyle = '#6cf8ee';
    ctx.fillRect(15, 6, 2, 20);
    ctx.fillRect(6, 15, 20, 2);
    ctx.fillRect(11, 11, 10, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(13, 13, 6, 6);
    ctx.fillStyle = '#ffe57f';
    ctx.fillRect(15, 15, 2, 2);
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
  const grassMeadow = paintPainterlyGrass(
    ['#48a84a', '#5fc959', '#7be067', '#9df078', '#c6ff9c'],
    ['#ffe366', '#ff82ab', '#ffffff'],
    11
  );
  const grassWoods = paintPainterlyGrass(
    ['#2a855e', '#3ca674', '#56c78c', '#7ce3a6', '#aef7c5'],
    ['#7af5ec', '#ffe678', '#c8f7ff'],
    22
  );
  const grassHarbor = paintPainterlyGrass(
    ['#4cb866', '#69d478', '#8beb8a', '#b0f79e', '#d6ffbd'],
    ['#fff082', '#ff9ec4', '#8cf7ff'],
    33
  );
  const cyberPlaza = paintCyberSanctumPlaza();
  const cobblePath = paintStorybookCobble();
  const water = paintOctopathWater();

  const cliffMeadow = paintSculptedCliff(
    ['#3d9943', '#5ec758', '#83e36d', '#b8fc8d'],
    ['#e6c391', '#cf9f68', '#b07e4a', '#7d5430'],
    false
  );
  const cliffWoods = paintSculptedCliff(
    ['#297a57', '#42ab77', '#66cf93', '#9cf2b6'],
    ['#b5c2b9', '#92a39b', '#70827c', '#4c5e5a'],
    false
  );
  const cliffCyber = paintSculptedCliff(
    ['#45b563', '#6ad97c', '#98f296', '#c9ffb8'],
    ['#f5faff', '#dde8f2', '#bccede', '#8fa5ba'],
    true
  );

  const abbeyStone = paintAbbeyStone();
  const cottageWall = paintOctopathCottageWall();
  const cyberTower = paintCyberTowerPanel();
  const roofPink = paintStorybookRoof('#ff6e99', '#ff9eb9', '#d94c79', '#a63258');
  const roofBlue = paintStorybookRoof('#46a8f5', '#80cbff', '#2e82c9', '#1f5b94');
  const roofGold = paintStorybookRoof('#f2b438', '#ffda78', '#c98a1e', '#945f0e');
  const roofMint = paintStorybookRoof('#44cf9e', '#82f0c6', '#2aa379', '#1b7355');

  return {
    // Terrain pairs ({ map, bumpMap })
    grassMeadow,
    grassWoods,
    grassHarbor,
    cyberPlaza,
    cobblePath,
    water,
    cliffMeadow,
    cliffWoods,
    cliffCyber,

    // Architecture pairs ({ map, bumpMap })
    abbeyStone,
    cottageWall,
    cyberTower,
    roofPink,
    roofBlue,
    roofGold,
    roofMint,
    stainedGlass: paintStainedGlass(),
    bark: paintWoodBark(),

    // HD-2D Painterly Trees (Octopath Traveler x Super Mario!)
    treeOak: paintPainterlyTreeSprite(
      ['#2d7a3c', '#42a349', '#61c957', '#8ef073', '#c8ff99'],
      '#ff526c',
      101
    ),
    treeSakura: paintPainterlyTreeSprite(
      ['#b8517a', '#de769e', '#ff9bc0', '#ffc2d9', '#ffe8f2'],
      '#fff5fa',
      102
    ),
    treeGold: paintPainterlyTreeSprite(
      ['#a66b1c', '#d19228', '#f5bf3d', '#ffe173', '#fff6bd'],
      '#ff704d',
      103
    ),
    treeTeal: paintPainterlyTreeSprite(
      ['#1d6e60', '#2d9981', '#48c4a2', '#7be8c5', '#bdfcf0'],
      '#7efcf5',
      104
    ),

    // Cute Mario-style rounded flowering bushes
    bushMeadow: paintStorybookBushSprite(
      ['#2f8540', '#48b051', '#6ad464', '#97f07d', '#caffab'],
      '#ff6b9c'
    ),
    bushSakura: paintStorybookBushSprite(
      ['#2d8064', '#45ad84', '#67d4a1', '#9bf0c2', '#ccffe3'],
      '#ffe159'
    ),

    // 2.5D Flora sprites
    flowerRed: paintFlowerSprite('#ff5482', '#ff8fb0', '#ffe45e'),
    flowerGold: paintFlowerSprite('#ffcf3d', '#ffea8a', '#ffffff'),
    flowerCyan: paintFlowerSprite('#42f0e4', '#9efff8', '#ffe975'),
    flowerPink: paintFlowerSprite('#ff8fc8', '#ffc4e2', '#ffe975'),
    grassTuft: paintGrassTuftSprite(),

    // Painterly storybook cloud
    cloudSprite: paintPainterlyCloud(),

    // Cheerful Holograms
    holoCross: paintHoloEmblem('cross'),
    holoSun: paintHoloEmblem('sun'),
    holoHeart: paintHoloEmblem('heart'),
    holoStar: paintHoloEmblem('star'),

    // Lighting helpers
    softGlow: paintSoftGlow(),
    godRayBeam: paintGodRayBeam(),
  };
}
