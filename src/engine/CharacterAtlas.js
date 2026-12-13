import * as THREE from 'three';

// Original 32px cutouts. Each row has a rest pose, two stride poses and
// a blink. Skin, hair, uniform, shadow, trim and scarf vary with the trade.
const costumes = {
  ranger: ['#f3b181', '#713c32', '#329184', '#154258', '#83d3a7', '#ffd255'],
  gardener: ['#b66a40', '#3d2430', '#688642', '#304b42', '#bbd261', '#ff9f47'],
  keeper: ['#f1bb91', '#d09161', '#53519d', '#34305a', '#c9b4ef', '#ffda74'],
  baker: ['#ce8354', '#62353c', '#eecc9d', '#9b5343', '#ffefd1', '#e35547'],
  merchant: ['#eea66c', '#572836', '#c53c55', '#65254f', '#ff955f', '#72e4df'],
  engineer: ['#a35d45', '#272748', '#336b93', '#212644', '#7ce8ee', '#ffbf4c'],
};
const dyes = {
  ranger: ['#804481','#492844','#eb83ac'],
  gardener: ['#4584ae','#273d63','#7be6e5'],
  keeper: ['#237783','#233b60','#78ded9'],
  baker: ['#ecdcc7','#935445','#fff8d8'],
  merchant: ['#d4792f','#893141','#ffbb43'],
  engineer: ['#7e3d78','#36253c','#ec7aa9'],
};
const sizes = { hare: 0.72, duck: 0.84, fox: 1.24, butterfly: 0.52, drone: 1.05 };
const jobs = /* @__PURE__ */ Object.keys(costumes);
const kinds = /* @__PURE__ */ jobs.concat(jobs, Object.keys(sizes), 'firefly');
const ink = '#251c38', cream = '#fff0c8', gold = '#ffbc43', mint = '#69faff';

function drawPerson(draw, job, pose, alternate) {
  const [skin, hair, , , , scarf] = costumes[job];
  const [coat, dark, trim] = alternate ? dyes[job] : costumes[job].slice(2);
  const step = [0, -1, 1, 0][pose];
  const lift = step ? -1 : 0;
  const d = (x, y, w, h, c) => draw(x, y + lift, w, h, c);
  for (const dir of [-1, 1]) {
    const x = 14 + (3 + step * 2) * dir;
    draw(x, 24, 4, 7, ink);
    draw(x + 1, 26, 3, 3, '#80443f');
    draw(x, 30 - (dir * step > 0 ? 1 : 0), 5, 2, ink);
    draw(x + 1, 30 - (dir * step > 0 ? 1 : 0), 3, 1, '#bf7341');
  }
  // Cloak, turned cuffs, shoulder satchel and double belt.
  d(9, 16, 14, 11, ink);
  d(8, 23, 16, 4, ink);
  d(9, 23, 14, 3, dark);
  d(10, 17, 12, 7, coat);
  d(11, 18, 3, 7, dark);
  d(17, 18, 2, 7, trim);
  d(10, 25, 12, 1, trim);
  d(11, 21, 10, 2, '#5b3231');
  d(16, 21, 3, 2, gold);
  d(17, 21, 1, 1, cream);
  for (const dir of [-1, 1]) {
    const x = 14 + dir * (6 - step);
    d(x, 18, 4, 6, ink);
    d(x + 1, 18, 2, 4, coat);
    d(x, 21, 4, 1, trim);
    d(x + 1, 22, 2, 2, skin);
  }
  d(10, 16, 12, 2, scarf);
  d(12, 18, 3, 2, scarf);
  d(12, 18, 1, 1, cream);
  d(10, 20, 2, 2, scarf);
  // Fringe, curls, ear, cheek and eyes.
  d(9, 6, 14, 10, ink);
  d(8, 8, 16, 6, ink);
  d(10, 6, 12, 9, hair);
  d(13, 9, 10, 5, skin);
  d(14, 14, 8, 2, skin);
  d(10, 12, 3, 2, skin);
  d(11, 9, 3, 4, hair);
  d(14, 9, 3, 2, hair);
  d(17, 9, 3, 1, hair);
  for (const x of [16, 21]) {
    d(x, pose === 3 ? 13 : 11, 1, pose === 3 ? 1 : 3, ink);
    if (pose !== 3) d(x + 1, 11, 1, 1, cream);
  }
  d(14, 14, 2, 1, '#e67354');
  d(9, 14, 2, 3, hair);
  d(10, 13, 1, 2, gold);
  if (job === 'baker') {
    d(8, 4, 16, 5, ink);
    d(10, 1, 12, 7, ink);
    d(9, 4, 14, 3, cream);
    d(11, 2, 10, 5, cream);
    d(11, 7, 10, 1, '#d5ae9b');
    d(15, 18, 6, 8, cream);
  } else if (job === 'gardener' || job === 'ranger') {
    const straw = job === 'gardener';
    d(5, 7, 22, 2, ink);
    d(9, 4, 13, 4, ink);
    d(11, 2, 9, 3, ink);
    d(10, 4, 11, 3, straw ? gold : coat);
    d(12, 3, 7, 2, straw ? '#ffe096' : trim);
    d(10, 6, 12, 1, dark);
    d(6, 7, 20, 1, straw ? gold : trim);
    d(9, 5, 2, 2, scarf);
    if (!straw) {
      d(6, 2, 2, 3, '#ef5c39');
      d(7, 3, 3, 2, '#ff9b4d');
      d(5, 1, 2, 2, gold);
    }
  } else {
    d(9, 5, 14, 4, ink);
    d(11, 3, 10, 3, ink);
    d(10, 5, 12, 3, coat);
    d(12, 4, 8, 2, trim);
    d(9, 7, 14, 1, scarf);
    d(10, 6, 3, 3, gold);
    d(11, 6, 1, 2, cream);
    if (job === 'engineer') {
      d(14, 6, 10, 4, ink);
      d(15, 7, 3, 2, mint);
      d(20, 7, 3, 2, mint);
    }
    if (job === 'keeper') {
      d(9, 8, 2, 10, trim);
      d(9, 18, 2, 5, scarf);
      d(16, 4, 3, 2, scarf);
    }
  }
}

function drawCreature(d, kind, frame) {
  const lift = frame % 2;
  if (kind === 'firefly') {
    const glow = frame % 2 === 0 ? mint : '#ffe675';
    d(14, 14, 4, 4, glow);
    d(11, 15, 10, 2, glow);
    d(15, 11, 2, 10, glow);
    d(15, 15, 2, 2, '#ffffff');
  } else if (kind === 'butterfly') {
    for (const dir of [-1, 1]) {
      const w = [8, 4, 2, 5][frame], x = dir < 0 ? 15 - w : 17;
      d(x, 8, w, 9, '#1a457b');
      d(x, 10, w, 5, mint);
      d(x, 18, w, 4, '#339eef');
      d(x, 10, 2, 2, cream);
    }
    d(15, 12, 2, 10, '#3b275a');
  } else if (kind === 'drone') {
    d(8, 10, 16, 12, ink);
    d(6, 13, 20, 6, gold);
    d(9, 11, 14, 9, cream);
    d(11, 13, 12, 6, '#235473');
    d(15, 14, 2, 3, mint);
    d(20, 14, 2, 3, mint);
    d(14, 7, 4, 3, gold);
    d(7 + lift * 4, 6, 18 - lift * 8, 1, mint);
    d(12, 22, 8, 2 + lift, mint);
  } else if (kind === 'duck') {
    d(4, 29, 24, 2, '#90e7eb');
    d(5, 21, 18, 8, '#673750');
    d(7, 24, 15, 5, cream);
    d(4, 20, 4, 4, ink);
    d(8, 22, 9, 4, '#b87756');
    d(17, 14 + lift, 8, 9, '#174151');
    d(18, 15 + lift, 6, 4, '#348778');
    d(22, 16 + lift, 1, 2, ink);
    d(24, 19 + lift, 5, 2, gold);
    d(18, 22, 6, 2, cream);
  } else {
    const fox = kind === 'fox', fur = fox ? '#e75c25' : '#e2bc99';
    d(6, 20, 17, 10, ink);
    d(7, 19, 16, 9, fur);
    d(9, 26, 12, 3, cream);
    d(6 + lift * 2, 29, 6, 3, ink);
    d(18 - lift * 2, 29, 5, 3, ink);
    d(16, 14, 11, 11, ink);
    d(17, 15, 9, 8, fur);
    d(22, 21, 6, 3, cream);
    d(27, 20, 2, 2, ink);
    d(23, 17, 2, 3, ink);
    d(23, 17, 1, 1, cream);
    for (let x of [16, 22]) {
      d(x, fox ? 11 : 5 + lift, 3, fox ? 5 : 11, ink);
      d(x + 1, fox ? 13 : 6 + lift, 2, fox ? 3 : 10, fur);
      d(x + 1, fox ? 14 : 7 + lift, 1, fox ? 2 : 8, '#fc917b');
    }
    if (fox) {
      d(3, 17 + lift, 6, 9, fur);
      d(1, 13 + lift, 6, 6, cream);
    } else d(3, 20 + lift, 5, 5, cream);
  }
}

export function characterMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32 * kinds.length;
  const ctx = canvas.getContext('2d');
  kinds.forEach((kind, row) => {
    for (let frame = 0; frame < 4; frame++) {
      const draw = (x, y, w, h, color) => {
        ctx.fillStyle = color;
        ctx.fillRect(x + frame * 32, y + row * 32, w, h);
      };
      if (costumes[kind]) drawPerson(draw, kind, frame, row >= jobs.length);
      else drawCreature(draw, kind, frame);
    }
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  const mat = new THREE.MeshBasicMaterial({ map, alphaTest: 0.5 });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 pose; varying float vGlow;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>', `#include <uv_vertex>
       vGlow = step(${kinds.indexOf('firefly')}.0, pose.y);
       vMapUv.x = (pose.x + 0.5 + pose.z * (uv.x - 0.5)) * 0.25;
       vMapUv.y = 1.0 - (pose.y + 1.0 - uv.y) / ${kinds.length}.0;`);
    shader.fragmentShader = 'varying float vGlow;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= 1.0 + 6.0 * vGlow;');
  };
  return mat;
}

export function characterRow(kind, alternate = false) {
  const index = kinds.indexOf(kind) + (alternate && costumes[kind] ? jobs.length : 0);
  return { index, height: sizes[kind] || 1.72 };
}
