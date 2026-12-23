import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const brass = '#e5a54a', iron = '#253049', copper = '#a65332', green = '#497e37';
export const mint = '#25fff0', rose = '#ff3799', honey = '#ffce62', ivory = '#ffeec3';

// Build each multi-part model just once. Opaque and self-lit pieces share
// separate vertex-coloured meshes so even ornate props take only two draws.
export function model(name, sculpt, mobile = false) {
  const pieces = [[], []];
  function part(geom, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    const lit = color === mint || color === honey || color === rose;
    const c = new THREE.Color(color).multiplyScalar(lit ? 2.35 : 1);
    const g = geom.index ? geom.toNonIndexed() : geom;
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const colors = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute('color', colors);
    pieces[+lit].push(g);
  }
  const box = (color, x, y, z, w, h, d, ...rotation) =>
    part(new THREE.BoxGeometry(w, h, d), color, x, y, z, ...rotation);
  const round = (color, x, y, z, r, base, h, sides = 8, ...rotation) =>
    part(new THREE.CylinderGeometry(r, base, h, sides), color, x, y, z, ...rotation);
  const ring = (color, x, y, z, r, tube, ...rotation) =>
    part(new THREE.TorusGeometry(r, tube, mobile ? 3 : 5, r > 10 ? (mobile ? 64 : 96) : (mobile ? 14 : 24)),
      color, x, y, z, ...rotation);
  const pane = (color, x, y, z, w, h, yaw) =>
    part(new THREE.PlaneGeometry(w, h), color, x, y, z, 0, yaw);
  const gem = (color, x, y, z, rx, ry = rx, rz = rx) =>
    part(new THREE.OctahedronGeometry(1).scale(rx, ry, rz), color, x, y, z);
  sculpt({ box, round, ring, gem, pane });
  const result = new THREE.Group();
  result.name = name;
  pieces.forEach((bucket, i) => {
    if (!bucket.length) return;
    const mat = i ? new THREE.MeshBasicMaterial({ vertexColors: true }) :
      new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const mesh = new THREE.Mesh(mergeGeometries(bucket), mat);
    mesh.castShadow = mesh.receiveShadow = !i;
    result.add(mesh);
  });
  return result;
}

function lantern({ round, box, gem, ring }) {
  round(iron, 0, 0.25, 0, 0.19, 0.31, 0.76);
  round(brass, 0, 0.62, 0, 0.21, 0.22, 0.09);
  round(iron, 0, 1.88, 0, 0.072, 0.125, 2.55);
  for (const y of [0.82, 2.62, 2.88]) round(brass, 0, y, 0, 0.15, 0.15, 0.08);
  round(mint, 0, 0.95, 0, 0.13, 0.13, 0.07);
  box(mint, 0, 1.77, 0.106, 0.034, 1.28, 0.03);
  round(iron, 0, 1.12, 0, 0.16, 0.15, 0.15);
  for (const y of [3.04, 3.97]) round(mint, 0, y, 0, y > 3.5 ? 0.43 : 0.22, y > 3.5 ? 0.43 : 0.2, 0.04, 6);
  ring(rose, 0, 4.26, 0, 0.23, 0.018, Math.PI / 2);
  box(iron, 0, 2.74, 0, 1.15, 0.09, 0.09);
  for (const s of [-1, 1]) {
    box(iron, 0.21 * s, 2.54, 0, 0.06, 0.51, 0.07, 0, 0, -0.84 * s);
    gem(brass, 0.58 * s, 2.74, 0, 0.09, 0.15, 0.09);
  }
  round(iron, 0, 3.06, 0, 0.29, 0.11, 0.24);
  round(brass, 0, 3.17, 0, 0.29, 0.29, 0.065);
  round(honey, 0, 3.51, 0, 0.32, 0.21, 0.62, 6);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    box(iron, 0.28 * Math.sin(a), 3.5, 0.28 * Math.cos(a), 0.04, 0.67, 0.04, 0.18, a);
  }
  round(iron, 0, 3.87, 0, 0.44, 0.37, 0.14, 6);
  round(brass, 0, 3.95, 0, 0.42, 0.45, 0.05, 6);
  round('#205164', 0, 4.09, 0, 0.07, 0.42, 0.26, 6);
  gem(brass, 0, 4.27, 0, 0.09, 0.16, 0.09);
}

function relay({ box, round, ring, gem }) {
  round(iron, 0, 0.14, 0, 0.61, 0.74, 0.56);
  round(brass, 0, 0.42, 0, 0.64, 0.64, 0.08);
  round('#36546a', 0, 0.85, 0, 0.35, 0.56, 0.84, 6);
  round(mint, 0, 1.27, 0, 0.36, 0.36, 0.07);
  round(iron, 0, 1.38, 0, 0.51, 0.41, 0.16);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    box(i % 2 ? green : '#80ac3e', Math.cos(a) * 0.54, 0.43, Math.sin(a) * 0.54, 0.28, 0.2, 0.29);
    gem(i % 2 ? '#ff7c66' : '#ffd858', Math.cos(a) * 0.54, 0.6, Math.sin(a) * 0.54, 0.09);
  }
  ring(brass, 0, 2.2, 0, 0.77, 0.068);
  ring(mint, 0, 2.2, 0, 0.66, 0.022);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    gem(i % 2 ? honey : brass, Math.sin(a) * 0.78, 2.2 + Math.cos(a) * 0.78, 0, 0.09, 0.16, 0.09);
  }
  gem(mint, 0, 2.2, 0, 0.23, 0.48, 0.23);
}

function flowerCart({ box, round, ring, gem }) {
  box(copper, 0, 0.66, 0, 1.9, 0.43, 0.92);
  for (const s of [-1, 1]) {
    box(iron, 0, 0.59, 0.47 * s, 1.93, 0.06, 0.07);
    box(brass, 0, 0.87, 0.47 * s, 2, 0.06, 0.09);
    ring(rose, -0.35, 0.45, 0.64 * s, 0.37, 0.021);
    ring(iron, -0.35, 0.45, 0.57 * s, 0.45, 0.065);
    for (let i = 0; i < 4; i++) box(copper, -0.35, 0.45, 0.57 * s, 0.87, 0.06, 0.06, 0, 0, i * Math.PI / 4);
    gem(brass, -0.35, 0.45, 0.65 * s, 0.13);
    box(copper, 1.06, 0.78, 0.37 * s, 1.13, 0.085, 0.085, 0, 0, 0.21);
    box(iron, 0.72, 0.23, 0.35 * s, 0.08, 0.54, 0.08);
  }
  for (let i = 0; i < 5; i++) {
    const x = -0.74 + i * 0.37;
    round('#ac4938', x, 0.94, 0, 0.21, 0.13, 0.4);
    for (let j = 0; j < 6; j++) {
      const u = x + 0.19 * Math.cos(j), v = Math.sin(j) * 0.3;
      const y = 1.15 + 0.12 * Math.sin(3 * i + j);
      gem(j % 2 ? green : '#96b738', u, y, v, 0.21, 0.19, 0.24);
      gem(['#ff5777', '#ffbb25', ivory, '#a970ee', '#ff794d'][i], u, y + 0.19, v, 0.14);
    }
  }
}

// A brass and enamel information terminal with a planted awning. The
// screen itself is unique to each location and gets built with its chunk.
function kiosk({ box, round, ring, gem }) {
  const enamel = '#31516b';
  box(iron, 0, 0.12, 0, 1.97, 0.72, 0.97);
  box(mint, 0, 0.45, 0, 1.99, 0.07, 0.99);
  box(enamel, 0, 1.64, 0, 1.77, 2.42, 0.62);
  box(iron, 0, 1.86, 0.31, 1.61, 1.65, 0.1);
  box(mint, 0, 1.86, 0.36, 1.46, 1.46, 0.03);
  box(iron, 0, 1.86, 0.38, 1.41, 1.41, 0.03);
  for (const s of [-1, 1]) {
    box(brass, s * 0.88, 1.61, 0, 0.12, 2.25, 0.68);
    box(iron, s * 0.92, 1.61, 0.07, 0.18, 2.04, 0.61);
    box(s === 1 ? mint : rose, s * 0.92, 1.85, 0.35, 0.08, 1.53, 0.1);
    for (let i = 0; i < 5; i++) box(iron, s * 0.5, 0.62 + i * 0.078, 0.32, 0.5, 0.04, 0.05);
  }
  box(iron, 0, 1.03, 0.44, 1.58, 0.11, 0.32);
  box(honey, 0, 1.02, 0.61, 0.26, 0.045, 0.025);
  box(iron, 0, 2.84, 0, 2.14, 0.23, 1.03);
  box(rose, 0, 2.82, 0, 2.16, 0.06, 1.05);
  box(brass, 0, 2.98, 0, 2.05, 0.1, 0.97);
  box(green, 0, 3.05, 0, 1.95, 0.1, 0.86);
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 0.2;
    round(i % 2 ? '#71b957' : '#33836c', x, 3.18, Math.sin(i) * 0.21, 0.02, 0.21, 0.3 + 0.28 * Math.cos(i) ** 2, 6);
  }
  // A compass rose above the display and a light strip on the back.
  round(iron, 0, 3.33, 0.39, 0.41, 0.41, 0.1, 12, Math.PI / 2);
  ring(mint, 0, 3.33, 0.45, 0.35, 0.023);
  gem(honey, 0, 3.33, 0.49, 0.095, 0.28, 0.04);
  gem(rose, 0, 3.33, 0.49, 0.25, 0.07, 0.04);
  box(mint, 0, 1.72, -0.33, 0.07, 1.63, 0.05);
}

// A clockwork blossom. Each branch carries a tilted solar panel with
// thin conducting ribs. Hanging lamps pick out the silhouette at night.
function solarTree({ box, round, ring, gem }) {
  round(iron, 0, 0.24, 0, 0.53, 0.84, 0.92);
  round(brass, 0, 0.71, 0, 0.56, 0.56, 0.1);
  round('#2b5561', 0, 2.08, 0, 0.18, 0.39, 2.73);
  for (const y of [0.95, 2.38, 2.55]) round(mint, 0, y, 0, 0.46 - y * 0.067, 0.46 - y * 0.067, 0.065);
  round(brass, 0, 3.43, 0, 0.55, 0.26, 0.7);
  ring(rose, 0, 3.77, 0, 0.57, 0.04, Math.PI / 2);
  gem(honey, 0, 4.18, 0, 0.31, 0.75, 0.31);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, u = Math.sin(a), v = Math.cos(a);
    const tilt = i % 2 ? 0.36 : 0.74;
    const y = 3.5 + Math.sin(tilt) * 0.96;
    const r = 0.51 + Math.cos(tilt) * 0.86;
    box(brass, 0.62 * u, 3.18, 0.62 * v, 0.14, 0.16, 1.53, -0.75, a);
    box(iron, r * u, y, r * v, 0.77, 0.16, 1.69, -tilt, a);
    box(i % 2 ? '#2f93a6' : '#4446a5', r * u, y, r * v, 0.68, 0.18, 1.54, -tilt, a);
    for (let j = -2; j <= 2; j++) {
      const d = r + j * 0.365 * Math.cos(tilt);
      box(j === 2 ? (i % 2 ? mint : rose) : '#81d2ec', u * d,
        y + j * 0.365 * Math.sin(tilt), v * d, 0.72, 0.21, j === 2 ? 0.084 : 0.023, -tilt, a);
    }
    if (i % 2) {
      round(brass, r * u, y - 0.58, r * v, 0.022, 0.022, 1.14, 5);
      gem(mint, r * u, y - 1.31, r * v, 0.12, 0.29, 0.12);
    }
    gem(i % 2 ? green : '#8bb945', 0.61 * u, 0.47, 0.61 * v, 0.26, 0.27, 0.26);
  }
}

// Trays fit between the stall posts. Slatted crates keep the merchandise
// visible above the rim from the player's eye level.
function goods({ box, round, gem }, stock) {
  for (let i = 0; i < 3; i++) {
    const x = -0.68 + i * 0.68;
    box('#643834', x, 0.11, 0, 0.64, 0.22, 0.88);
    for (const z of [-0.45, 0.45]) {
      for (const h of [0.07, 0.19]) box('#c67946', x, h, z, 0.66, 0.095, 0.04);
      box(iron, x, 0.11, z * 1.08, 0.32, 0.145, 0.03);
      box(i === 1 ? rose : honey, x, 0.11, z * 1.12, 0.18, 0.035, 0.02);
    }
    for (let j = 0; j < 6; j++) {
      const u = x + (j % 2 ? 0.14 : -0.14), v = 0.27 * (Math.floor(j / 2) - 1);
      if (stock === 'bread') {
        round(i === 0 ? '#ad5527' : '#ffa34b', u, 0.27, v, 0.09, 0.145, 0.19);
        box('#ffe2a7', u, 0.37, v, 0.145, 0.03, 0.038, 0, 0.54);
      } else if (stock === 'fruit') {
        gem(['#bf3047', '#ffae26', '#97dc46'][i], u, 0.31, v, 0.167, 0.18, 0.16);
        box(green, u + 0.045, 0.48, v, 0.11, 0.06, 0.085, 0, 0, 0.62);
      } else {
        const h = 0.15 + 0.22 * Math.sin(i + j) ** 2;
        gem(j % 3 === 0 ? [mint, honey, rose][i] : ['#16ae9f', '#f78631', '#af519e'][i],
          u, 0.24 + h * 0.6, v, 0.11, h, 0.11);
      }
    }
  }
}

function apiary({ box, round }) {
  for (const x of [-0.34, 0.34]) box(copper, x, 0.2, 0, 0.12, 0.61, 0.5);
  box('#744232', 0, 0.48, 0, 1.08, 0.12, 0.93);
  for (let i = 0; i < 7; i++) {
    const r = 0.46 - 0.008 * i * i;
    round(i % 2 ? '#e29832' : '#ffc747', 0, 0.6 + i * 0.14, 0, r, r + 0.035, 0.15, 10);
  }
  box(iron, 0, 0.68, 0.46, 0.22, 0.21, 0.08);
  box(brass, 0, 0.59, 0.53, 0.45, 0.05, 0.21);
}

function ruin({ box, round, gem }) {
  for (let i = 0; i < 3; i++) {
    const x = i * 0.72 - 0.72, h = [1.22, 3.05, 1.91][i];
    box('#495770', x, h / 2 - 0.2, 0, 0.69, h + 0.4, 0.68, 0, 0, (1 - i) * 0.09);
    box('#697486', x, h, 0, 0.76, 0.26, 0.73);
    box(green, x, h + 0.16, 0, 0.81, 0.17, 0.82);
    box(mint, x, h * 0.61, 0.36, 0.055, h * 0.57, 0.025);
    for (let j = 0; j < 4; j++) {
      const length = 0.26 + 0.56 * Math.sin(4 * i + j) ** 2;
      box(j % 2 ? '#6c9843' : green, x + 0.18 * j - 0.28, h - length / 2 + 0.18, 0.4, 0.12, length, 0.1);
    }
  }
  round(brass, 0, 1.95, 0.42, 0.34, 0.34, 0.085, 8, Math.PI / 2);
  gem(mint, 0, 1.95, 0.5, 0.18, 0.28, 0.1);
}

// An abandoned fragment of the old sky transit network, now a hanging garden.
function island({ round, box, ring, gem }) {
  round('#484659', 0, -1.7, 0, 4.3, 1.7, 3.5);
  round('#304359', 0, -4.15, 0, 1.8, 0.42, 1.7);
  round(mint, 0, -3.5, 0, 1.88, 1.88, 0.17);
  round('#728d46', 0, 0.15, 0, 4.55, 4.45, 0.68, 10);
  ring(brass, 0, 2.9, 0, 3.2, 0.23);
  ring(mint, 0, 2.9, 0, 2.85, 0.07);
  gem(honey, 0, 3, 0, 0.45, 1.1, 0.45);
  for (let i = 0; i < 11; i++) {
    const x = Math.cos(2.4 * i), z = Math.sin(2.4 * i);
    const y = 0.6 + (i * 7 % 4);
    box('#465e43', 4.2 * x, -y / 2, 4.2 * z, 0.45, y, 0.38);
    if (i % 3) {
      round(i % 2 ? '#2e6657' : '#6a973b', x * 3.4, 1.15 + 0.26 * y, z * 3.4, 0, 0.8, y);
    } else {
      box('#d2bd96', x * 3.4, y / 2, z * 3.4, 0.94, y, 0.94);
      round('#146374', x * 3.4, y + 0.9, z * 3.4, 0, 0.89, 1.9, 6);
    }
  }
}

// A kinetic dial of suspended copper teeth and illuminated hour marks.
function dial({ ring, box, gem }) {
  ring(brass, 0, 0, 0, 1.13, 0.036);
  ring(mint, 0, 0, 0, 1.03, 0.024);
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16;
    const x = Math.sin(a), y = Math.cos(a);
    const major = i % 4 === 0;
    box(major ? honey : mint, 1.23 * x, 1.23 * y, 0, major ? 0.092 : 0.052,
      major ? 0.25 : 0.085, 0.04, 0, 0, -a);
    if (major) gem(rose, 1.45 * x, 1.45 * y, 0, 0.084, 0.084, 0.084);
  }
}

function spring({ round, ring, gem }) {
  round(iron, 0, 1.04, 0, 1.16, 1.18, 0.16, 12);
  ring(mint, 0, 1.07, 0, 1.17, 0.044, Math.PI / 2);
  round('#217984', 0, 1.13, 0, 0.99, 0.99, 0.04, 12);
  ring(rose, 0, 1.16, 0, 0.74, 0.024, Math.PI / 2);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    gem(i % 2 ? mint : honey, Math.sin(a) * 0.56, 1.37, Math.cos(a) * 0.56, 0.065, 0.18, 0.065);
  }
}

export function createRelics(mobile) {
  const models = Object.fromEntries(Object.entries({ lantern, relay, flowerCart, apiary, ruin, island, dial, spring, kiosk, solarTree })
    .map(([name, sculpt]) => [name, model(name, sculpt, mobile)]));
  for (const stock of ['bread', 'fruit', 'crystals']) models[stock] = model(stock, parts => goods(parts, stock));
  return models;
}
