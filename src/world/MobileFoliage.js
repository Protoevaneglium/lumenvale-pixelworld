import * as THREE from 'three';

// Pack the original paintings once. One upright quad per plant keeps the
// silhouette from every viewing angle, including when walking between trees.
export class MobileFoliage {
  constructor(materials, wind) {
    const canvas = document.createElement('canvas');
    canvas.width = 8 * 128;
    canvas.height = 4 * 128;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    this.tiles = new Map();
    for (const [name, mat] of Object.entries(materials)) {
      if (!/^(tree|flower|grass|bush)/.test(name)) continue;
      const i = this.tiles.size;
      const x = i % 8, y = Math.floor(i / 8);
      // Leave a gutter between neighbouring mipmapped tiles.
      ctx.drawImage(mat.map.image, x * 128 + 4, y * 128 + 4, 120, 120);
      const glow = mat.emissive.clone().multiplyScalar(mat.emissiveIntensity);
      this.tiles.set(name, { x, y: 3 - y, glow });
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestMipmapLinearFilter;

    const opts = { map, alphaTest: 0.42, side: THREE.DoubleSide };
    this.material = new THREE.MeshLambertMaterial(opts);
    this.depth = new THREE.MeshDepthMaterial({ ...opts, depthPacking: THREE.RGBADepthPacking });
    for (const material of [this.material, this.depth]) {
      material.onBeforeCompile = shader => {
        shader.uniforms.uWind = wind;
        shader.vertexShader = `
          uniform float uWind;
          attribute vec2 tile;
          attribute vec3 glow;
          varying vec3 vGlow;
        ` + shader.vertexShader.replace('#include <uv_vertex>', `
          #include <uv_vertex>
          vMapUv = (tile + (4.0 + 120.0 * uv) / 128.0) / vec2(8.0, 4.0);
          vGlow = glow;
        `).replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vec3 base = (modelMatrix * instanceMatrix[3]).xyz;
          vec2 right = normalize(vec2(viewMatrix[0].x, viewMatrix[2].x));
          float gust = sin(uWind * 1.8 + 0.72 * base.x + 0.43 * base.z);
          transformed.xz = right * (transformed.x + 0.027 * gust * uv.y);
        `);
        if (material === this.material) {
          shader.fragmentShader = 'varying vec3 vGlow;\n' + shader.fragmentShader.replace(
            '#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow;');
        }
      };
    }
  }

  build(scene, group, disposables) {
    const count = scene.trees.length + scene.bushes.length + scene.flowers.length;
    if (!count) return;
    const card = new THREE.PlaneGeometry().translate(0, 0.5, 0);
    for (let i = 0; i < 4; i++) card.attributes.normal.setXYZ(i, 0, 1, 0);
    const tiles = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
    const glow = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    card.setAttribute('tile', tiles);
    card.setAttribute('glow', glow);
    disposables.push(card);
    const mesh = new THREE.InstancedMesh(card, this.material, count);
    mesh.customDepthMaterial = this.depth;
    mesh.castShadow = true;
    const matrix = new THREE.Matrix4();
    let i = 0;
    const add = (plant, key, w, h, sink) => {
      const tile = this.tiles.get(key);
      if (!tile) return;
      const width = plant.scale * w;
      matrix.makeScale(width, plant.scale * h, width);
      matrix.setPosition(plant.lx, plant.y - sink, plant.lz);
      mesh.setMatrixAt(i, matrix);
      tiles.setXY(i, tile.x, tile.y);
      glow.setXYZ(i, tile.glow.r, tile.glow.g, tile.glow.b);
      i++;
    };
    for (const t of scene.trees) {
      const cypress = t.kind === 'cypress';
      const key = 'tree' + t.kind[0].toUpperCase() + t.kind.slice(1);
      add(t, key, (cypress ? 3.2 : 4.8) * (0.98 + 0.13 * Math.sin(t.rot || 0)), cypress ? 6.2 : 5.4, 0.21);
    }
    for (const b of scene.bushes) add(b, b.kind, 1.7, 1.65, 0.08);
    for (const f of scene.flowers) add(f, f.kind, 0.65, 0.74, 0.05);
    mesh.count = i;
    group.add(mesh);
  }
}
