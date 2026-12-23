import * as THREE from 'three';
import { createSkyline } from './Skyline.js';
import { pixelRatio } from './PowerBudget.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// Screen-space rays are reserved for profiles that use postprocessing.
const VolumetricGodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.72, 0.78) },
    uSunColor: { value: new THREE.Color('#ffe8a6') },
    uIntensity: { value: 0.42 },
    uDecay: { value: 0.94 },
    uDensity: { value: 0.68 },
    uExposure: { value: 0.36 },
    uSamples: { value: 24 },
    uTiltShift: { value: 0.28 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreenPos;
    uniform vec3 uSunColor;
    uniform float uIntensity;
    uniform float uDecay;
    uniform float uDensity;
    uniform float uExposure;
    uniform float uTiltShift;
    varying vec2 vUv;

    void main() {
      // Octopath Traveler signature subtle Tilt-Shift Diorama Depth-of-Field
      // Crisp center focus band, dreamy miniature softness at distant horizon & extreme foreground
      float topBlur = smoothstep(0.74, 0.99, vUv.y);
      float botBlur = 1.0 - smoothstep(0.0, 0.15, vUv.y);
      float blurAmt = max(topBlur, botBlur * 0.7) * 0.0028 * uTiltShift;

      vec4 base = texture2D(tDiffuse, vUv);
      if (blurAmt > 0.00015) {
        vec3 b = base.rgb * 0.36;
        b += texture2D(tDiffuse, clamp(vUv + vec2(blurAmt, blurAmt * 0.7), 0.001, 0.999)).rgb * 0.16;
        b += texture2D(tDiffuse, clamp(vUv + vec2(-blurAmt, blurAmt * 0.7), 0.001, 0.999)).rgb * 0.16;
        b += texture2D(tDiffuse, clamp(vUv + vec2(blurAmt, -blurAmt * 0.7), 0.001, 0.999)).rgb * 0.16;
        b += texture2D(tDiffuse, clamp(vUv + vec2(-blurAmt, -blurAmt * 0.7), 0.001, 0.999)).rgb * 0.16;
        base.rgb = b;
      }

      vec3 finalCol = base.rgb;

      if (uIntensity > 0.001) {
        vec2 delta = (vUv - uSunScreenPos) * (uDensity / 24.0);
        vec2 coord = vUv;
        float illuminationDecay = 1.0;
        vec3 accum = vec3(0.0);

        for (int i = 0; i < 24; i++) {
          coord -= delta;
          vec2 cClamped = clamp(coord, 0.001, 0.999);
          vec3 s = texture2D(tDiffuse, cClamped).rgb;
          float lum = dot(s, vec3(0.299, 0.587, 0.114));
          float bright = smoothstep(0.68, 1.35, lum);
          accum += min(s, vec3(1.6)) * bright * illuminationDecay;
          illuminationDecay *= uDecay;
        }

        float distToSun = length((vUv - uSunScreenPos) * vec2(1.45, 1.0));
        float halo = exp(-distToSun * 3.3) * 0.14;

        vec3 rays = (accum * (uExposure / 24.0) + halo) * uSunColor * uIntensity;
        finalCol += rays;
      }

      // Subtle warm Octopath storybook diorama vignette
      vec2 centered = (vUv - 0.5) * vec2(1.15, 1.0);
      float vig = 1.0 - smoothstep(0.30, 0.82, length(centered)) * 0.38;
      finalCol *= vig;

      gl_FragColor = vec4(finalCol, base.a);
    }
  `,
};

// Procedural Sky Dome with warm atmospheric scattering, glowing sun disc, and dusk stars
const SkyDomeShader = {
  uniforms: {
    uTopColor: { value: new THREE.Color('#4aa6ff') },
    uHorizonColor: { value: new THREE.Color('#ffe8c8') },
    uGroundColor: { value: new THREE.Color('#a8e6b4') },
    uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.4).normalize() },
    uSunColor: { value: new THREE.Color('#fff5cc') },
    uStarAlpha: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec3 vWorldDir;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldDir = normalize(position);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D uSkyline;
    uniform vec3 uTopColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uGroundColor;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform float uStarAlpha;
    uniform float uTime;
    varying vec3 vWorldDir;

    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      float h = dir.y;

      vec3 col = mix(uHorizonColor, uTopColor, smoothstep(0.01, 0.74, h) * 0.72 + 0.28 * smoothstep(0.0, 0.28, h));
      col = mix(col, uGroundColor, 1.0 - smoothstep(-0.25, 0.0, h));

      // Warm Mie-like sun scatter glow + crisp radiant sun disc
      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      col += uSunColor * pow(sunDot, 9.0) * 0.26;
      col += uSunColor * pow(sunDot, 64.0) * 0.85;
      col += vec3(1.0, 0.99, 0.94) * smoothstep(0.9965, 0.9992, sunDot) * 1.4;

      // Slow ribbons of polar light above the far peaks.
      float az = atan(dir.z, dir.x);
      if (uStarAlpha > 0.1) {
        float curtain = h - 0.36 - 0.085 * sin(az * 6.0 + uTime * 0.08)
          - 0.035 * cos(az * 13.0 - uTime * 0.14);
        float band = smoothstep(-0.05, 0.02, curtain) * exp(-max(curtain, 0.0) * 9.5);
        vec3 aurora = mix(vec3(0.015,0.46,0.36), vec3(0.26,0.08,0.57), smoothstep(0.0,0.17,curtain));
        col += aurora * (0.45 + 0.14 * sin(az * 64.0 + uTime * 0.22)) * band * uStarAlpha;
      }

      // Subtle twinkling storybook stars at twilight/dusk
      if (uStarAlpha > 0.01 && h > 0.08) {
        vec3 cell = floor(dir * 275.0);
        float r = hash31(cell);
        if (r > 0.9985) {
          float tw = 0.58 + 0.38 * sin(uTime * 1.6 + r * 7732.0);
          col += vec3(1.0, 0.96, 0.85) * uStarAlpha * tw * smoothstep(0.08, 0.35, h);
        }
      }

      vec4 peak = texture2D(uSkyline, vec2(az * 0.159154943 + 0.5, h * 2.4));
      vec3 shade = mix(uHorizonColor, uTopColor * vec3(0.32,0.38,0.61), 0.47 + peak.r * 0.49);
      shade = mix(shade, uHorizonColor, 0.25 * peak.g);
      shade = mix(shade, mix(uHorizonColor, uSunColor, 0.5), peak.b * (0.55 + 0.42 * peak.g));
      col = mix(col, shade, peak.a * smoothstep(-0.12, 0.14, h));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

// Keyframes across 24-hour day for warm, joyous, radiant lighting
const TIME_KEYS = [
  {
    hour: 0,
    top: '#16133e',
    horizon: '#414581',
    fog: '#343362',
    sunColor: '#99baff',
    sunInt: 0.75,
    hemiSky: '#6b86cc',
    hemiGround: '#324852',
    hemiInt: 0.85,
    rayInt: 0.16,
    lampBoost: 1.55,
    stars: 0.95,
    shaftOpacity: 0.16,
  },
  {
    hour: 6.2,
    top: '#645299',
    horizon: '#ffb68b',
    fog: '#f4af9f',
    sunColor: '#ffcb80',
    sunInt: 2.35,
    hemiSky: '#ffd9ba',
    hemiGround: '#7eb57a',
    hemiInt: 1.05,
    rayInt: 0.62,
    lampBoost: 0.95,
    stars: 0.15,
    shaftOpacity: 0.28,
  },
  {
    hour: 9.5,
    top: '#2269c7',
    horizon: '#9ad9ed',
    fog: '#a6c8da',
    sunColor: '#ffdfaa',
    sunInt: 3.45,
    hemiSky: '#a1cfff',
    hemiGround: '#987188',
    hemiInt: 1.36,
    rayInt: 0.46,
    lampBoost: 0.52,
    stars: 0.0,
    shaftOpacity: 0.22,
  },
  {
    hour: 13.0,
    top: '#1c6bca',
    horizon: '#9ce6ff',
    fog: '#a1cadd',
    sunColor: '#fff8e0',
    sunInt: 3.05,
    hemiSky: '#c7ecff',
    hemiGround: '#998682',
    hemiInt: 1.25,
    rayInt: 0.36,
    lampBoost: 0.38,
    stars: 0.0,
    shaftOpacity: 0.18,
  },
  {
    hour: 17.6,
    top: '#493d91',
    horizon: '#ff955e',
    fog: '#e99989',
    sunColor: '#ff9654',
    sunInt: 2.65,
    hemiSky: '#b8a6e9',
    hemiGround: '#825274',
    hemiInt: 1.3,
    rayInt: 0.68,
    lampBoost: 1.2,
    stars: 0.2,
    shaftOpacity: 0.3,
  },
  {
    hour: 20.8,
    top: '#14153b',
    horizon: '#4d4d8b',
    fog: '#3d4176',
    sunColor: '#a6c1ff',
    sunInt: 0.88,
    hemiSky: '#758ed4',
    hemiGround: '#384f59',
    hemiInt: 0.9,
    rayInt: 0.2,
    lampBoost: 1.55,
    stars: 0.9,
    shaftOpacity: 0.18,
  },
  {
    hour: 24.0,
    top: '#16133e',
    horizon: '#414581',
    fog: '#343362',
    sunColor: '#99baff',
    sunInt: 0.75,
    hemiSky: '#6b86cc',
    hemiGround: '#324852',
    hemiInt: 0.85,
    rayInt: 0.16,
    lampBoost: 1.55,
    stars: 0.95,
    shaftOpacity: 0.16,
  },
];

export class LightingSystem {
  constructor(renderer, scene, camera, textures, mobile) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.tex = textures;
    this.mobile = mobile;

    this.timeOfDay = 9.5; // Warm Radiant Golden Morning
    this.autoCycle = false;
    this.godRaysEnabled = true;
    this.bloomEnabled = true;
    this.godRayStrength = 1.0;

    this._sunDir = new THREE.Vector3(0.55, 0.65, 0.45).normalize();
    this._sunWorldPos = new THREE.Vector3();
    this._sunNdc = new THREE.Vector3();
    this._tmpColorA = new THREE.Color();
    this._tmpColorB = new THREE.Color();

    this.moteTint = new THREE.Color('#ffe999');
    this.moteFall = 0;
    this._setupLights();
    this._setupSkyAndClouds();
    this._setupDustMotes();
    this._setupSpatialLightPool(mobile ? 1 : 8);

    this.applyTimeOfDay(this.timeOfDay);
  }

  _setupLights() {
    // Primary Sun / Moon Directional Light with crisp soft PCF shadows
    this.sunLight = new THREE.DirectionalLight('#ffdfaa', 2.85);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.shadowFrustum = 48;
    this.sunLight.shadow.camera.left = -this.shadowFrustum;
    this.sunLight.shadow.camera.right = this.shadowFrustum;
    this.sunLight.shadow.camera.top = this.shadowFrustum;
    this.sunLight.shadow.camera.bottom = -this.shadowFrustum;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.bias = -0.00055;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Warm Sky / Meadow Bounce Hemisphere Light (simulates sunlit global illumination!)
    this.hemiLight = new THREE.HemisphereLight('#a1cfff', '#987188', 1.15);
    this.scene.add(this.hemiLight);

    // Subtle cool-pastel rim fill opposite the sun so shadows stay colorful, never muddy
    this.rimLight = new THREE.DirectionalLight('#9dcaff', 0.48);
    this.rimLight.position.set(-30, 18, -28);
    this.scene.add(this.rimLight);

    // Atmospheric distance fog
    this.scene.fog = new THREE.FogExp2('#b7d7e3', 0.019);
  }

  _setupSkyAndClouds() {
    const skyGeom = new THREE.SphereGeometry(260, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(SkyDomeShader.uniforms),
      vertexShader: SkyDomeShader.vertexShader,
      fragmentShader: SkyDomeShader.fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyMat.uniforms.uSkyline = { value: createSkyline() };
    this.skyDome = new THREE.Mesh(skyGeom, this.skyMat);
    // Draw after opaque terrain so early depth testing can skip covered sky.
    this.skyDome.renderOrder = 10;
    this.scene.add(this.skyDome);

    // Painterly Mario x Octopath plump storybook clouds drifting across the sky!
    this.cloudGroup = new THREE.Group();
    this.cloudMat = new THREE.SpriteMaterial({
      map: this.tex.cloudSprite,
      color: '#fffbf0',
      transparent: true,
      opacity: 0.92,
      fog: false,
      depthWrite: false,
    });

    this.clouds = [];
    for (let i = 0; i < 20; i++) {
      const sp = new THREE.Sprite(this.cloudMat);
      const angle = (i / 20) * Math.PI * 2;
      const dist = 62 + (i % 4) * 34;
      const y = 49 + (i % 3) * 11;
      const wScale = 34 + (i % 4) * 7;
      sp.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
      sp.scale.set(wScale, wScale * 0.5, 1);
      this.cloudGroup.add(sp);
      this.clouds.push({
        group: sp,
        baseX: sp.position.x,
        baseZ: sp.position.z,
        speed: 0.55 + (i % 5) * 0.16,
      });
    }
    this.scene.add(this.cloudGroup);
  }

  setBiome(id) {
    const colors = {
      HIGHLAND_PEAKS: '#cbe8ff', LANTERN_WOODS: '#acef7d',
      BLOSSOM_ORCHARD: '#ff8ab1', NEON_SANCTUM: '#59eaf6', CRYSTAL_HARBOR: '#8ae7ff',
    };
    this.moteTint.set(colors[id] || '#ffe999');
    this.moteFall = id === 'HIGHLAND_PEAKS' ? 1.1 : id === 'BLOSSOM_ORCHARD' ? 0.63 : 0;
  }

  _setupDustMotes() {
    // 260 radiant golden floating dust motes around the camera
    const count = 260;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 64;
      positions[i * 3 + 1] = 1.5 + Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 64;
      phases[i] = Math.random() * Math.PI * 2;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.motePhases = phases;
    this.moteBasePos = new Float32Array(positions);

    this.moteMat = new THREE.PointsMaterial({
      map: this.tex.softGlow,
      color: '#ffe999',
      size: 0.32,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.motes = new THREE.Points(geom, this.moteMat);
    this.scene.add(this.motes);
  }

  _setupSpatialLightPool(poolSize) {
    this.lightPool = [];
    for (let i = 0; i < poolSize; i++) {
      const pl = new THREE.PointLight(0xffd57a, 0, 16, 1.6);
      pl.castShadow = false;
      this.scene.add(pl);
      this.lightPool.push({
        light: pl,
        targetIntensity: 0,
        targetPos: new THREE.Vector3(),
        targetColor: new THREE.Color(0xffd57a),
      });
    }
    this._lampBoost = 0.6;
  }

  _setupPostProcessing() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.composer = new EffectComposer(this.renderer);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    // Soft radiant Unreal Bloom for stained glass, lanterns, holograms, crystals
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.27, 0.36, 1.05);
    this.composer.addPass(this.bloomPass);

    // Volumetric Crepuscular God Rays pass
    this.godRaysPass = new ShaderPass(VolumetricGodRaysShader);
    this.godRaysPass.uniforms.uSunColor.value.copy(this.sunLight.color);
    this.composer.addPass(this.godRaysPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  setQuality(profile, width, height) {
    this.profile = profile;
    // Smooth uses contact shading baked into the terrain. Skip both the
    // depth pass and per-fragment shadow filtering for these profiles.
    this.renderer.shadowMap.enabled = this.sunLight.castShadow = profile.shadow > 0;
    if (profile.shadow) this._resizeShadowMap(profile.shadow);
    this.renderer.shadowMap.autoUpdate = !this.mobile && profile.post;
    this.renderer.shadowMap.needsUpdate = true;
    this.nextShadow = 0;
    this.motes.geometry.setDrawRange(0, profile.post ? this.motePhases.length : 96);
    if (!profile.post && this.composer) {
      // Free the full-size HDR buffers and the bloom pyramid when stepping down.
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.dispose();
      this.composer = this.bloomPass = this.godRaysPass = this.renderPass = this.outputPass = null;
    }
    this.resize(width, height);
    if (profile.post && !this.composer) this._setupPostProcessing();
  }

  _resizeShadowMap(size) {
    if (this.sunLight.shadow.mapSize.x === size) return;
    this.sunLight.shadow.mapSize.set(size, size);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  resize(width, height) {
    if (!this.profile || width < 1 || height < 1) return;
    const ratio = pixelRatio(this.profile, width, height, window.devicePixelRatio);
    this.renderer.setDrawingBufferSize(width, height, ratio);
    if (this.composer) {
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(width, height);
    }
  }

  applyTimeOfDay(hour) {
    this.timeOfDay = ((hour % 24) + 24) % 24;

    // Interpolate keyframes
    let k0 = TIME_KEYS[0];
    let k1 = TIME_KEYS[TIME_KEYS.length - 1];
    for (let i = 0; i < TIME_KEYS.length - 1; i++) {
      if (this.timeOfDay >= TIME_KEYS[i].hour && this.timeOfDay <= TIME_KEYS[i + 1].hour) {
        k0 = TIME_KEYS[i];
        k1 = TIME_KEYS[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.hour - k0.hour);
    const t = (this.timeOfDay - k0.hour) / span;
    const lerp = (a, b) => a + (b - a) * t;
    const lerpCol = (cA, cB, out) => {
      this._tmpColorA.set(cA);
      this._tmpColorB.set(cB);
      return out.copy(this._tmpColorA).lerp(this._tmpColorB, t);
    };

    // Sun orbital arc (angled nicely across the 2.5D view so shadows & god rays always look dramatic!)
    const dayProgress = (this.timeOfDay - 6.0) / 12.0; // 0 at 6AM, 0.5 at Noon, 1 at 6PM
    // One shadow caster serves both sun and moon. Ease its direction across
    // twilight so the whole valley doesn't snap to a new shadow at dusk.
    const daylight = THREE.MathUtils.smoothstep(this.timeOfDay, 4.3, 6.1) *
      (1 - THREE.MathUtils.smoothstep(this.timeOfDay, 18.4, 20.5));
    const arc = Math.sin(THREE.MathUtils.clamp(dayProgress, 0.05, 0.95) * Math.PI);
    const sunElev = THREE.MathUtils.lerp(0.42, arc * 0.61 + 0.10, daylight);
    const sunAzim = THREE.MathUtils.lerp(1.98, 0.14 + THREE.MathUtils.clamp(dayProgress, 0, 1) * 2.4, daylight);

    this._sunDir
      .set(Math.cos(sunAzim) * Math.cos(sunElev), Math.sin(sunElev), -Math.sin(sunAzim) * Math.cos(sunElev))
      .normalize();

    // Update Lights
    lerpCol(k0.sunColor, k1.sunColor, this.sunLight.color);
    this.sunLight.intensity = lerp(k0.sunInt, k1.sunInt);

    lerpCol(k0.hemiSky, k1.hemiSky, this.hemiLight.color);
    lerpCol(k0.hemiGround, k1.hemiGround, this.hemiLight.groundColor);
    this.hemiLight.intensity = lerp(k0.hemiInt, k1.hemiInt);

    // Update Sky Dome & Fog
    lerpCol(k0.top, k1.top, this.skyMat.uniforms.uTopColor.value);
    lerpCol(k0.horizon, k1.horizon, this.skyMat.uniforms.uHorizonColor.value);
    lerpCol(k0.fog, k1.fog, this.scene.fog.color);
    this.scene.fog.density = 0.0165 + lerp(k0.stars, k1.stars) * 0.005;
    this.skyMat.uniforms.uGroundColor.value.copy(this.scene.fog.color);
    this.skyMat.uniforms.uSunDir.value.copy(this._sunDir);
    this.skyMat.uniforms.uSunColor.value.copy(this.sunLight.color);
    this.skyMat.uniforms.uStarAlpha.value = lerp(k0.stars, k1.stars);

    // Tint puffy clouds warmly with horizon/sun
    this.cloudMat.color.copy(this.skyMat.uniforms.uHorizonColor.value).lerp(this.sunLight.color, 0.45);
    this.cloudMat.opacity = 0.9 - this.skyMat.uniforms.uStarAlpha.value * 0.78;

    // Volumetric God Rays uniforms
    this._baseRayIntensity = lerp(k0.rayInt, k1.rayInt);
    if (this.godRaysPass) this.godRaysPass.uniforms.uSunColor.value.copy(this.sunLight.color);
    this._lampBoost = lerp(k0.lampBoost, k1.lampBoost);
    this._shaftOpacity = lerp(k0.shaftOpacity, k1.shaftOpacity) * 0.48;
  }

  update(dt, elapsed, focusPoint, lightAnchors, shaftMeshes, shaftWarmMat, shaftCyanMat) {
    if (this.autoCycle) {
      this.applyTimeOfDay(this.timeOfDay + dt * 0.45);
    }

    this.skyMat.uniforms.uTime.value = elapsed;
    this.skyDome.position.copy(this.camera.position);
    this.cloudGroup.position.set(focusPoint.x, 0, focusPoint.z);

    // Gently drift pixel clouds
    for (const c of this.clouds) {
      c.group.position.x = c.baseX + Math.sin(elapsed * 0.04 * c.speed + c.baseZ) * 14;
    }

    // Keep shadow frustum snapped to texels around focusPoint -> zero shadow swimming!
    const texelSize = (this.shadowFrustum * 2) / this.sunLight.shadow.mapSize.x;
    const snapX = Math.round(focusPoint.x / texelSize) * texelSize;
    const snapZ = Math.round(focusPoint.z / texelSize) * texelSize;
    this.sunLight.target.position.set(snapX, 2, snapZ);
    this.sunLight.position
      .copy(this.sunLight.target.position)
      .addScaledVector(this._sunDir, 68);

    // Reuse the previous shadow texture between updates on mobile. Refresh
    // faster when moving through the world or changing the sun direction.
    if (this.sunLight.castShadow && !this.renderer.shadowMap.autoUpdate && elapsed >= this.nextShadow) {
      const moving = snapX !== this.shadowX || snapZ !== this.shadowZ || this.shadowHour !== this.timeOfDay;
      if (moving || elapsed >= this.lastShadow + 1) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowX = snapX;
        this.shadowZ = snapZ;
        this.shadowHour = this.timeOfDay;
        this.lastShadow = elapsed;
      }
      this.nextShadow = elapsed + (this.profile.post ? 0.125 : 0.25);
    }
    if (this.composer) this._updateScreenRays();

    // Retain local lantern shafts and glow sprites without a fullscreen pass.
    const strength = this.godRaysEnabled ? this.godRayStrength : 0;
    if (shaftWarmMat) shaftWarmMat.opacity = this._shaftOpacity * strength;
    if (shaftCyanMat) shaftCyanMat.opacity = (this._shaftOpacity * 0.85 + 0.05) * strength;
    const tiltZ = -this._sunDir.x * 0.42;
    const tiltX = this._sunDir.z * 0.28;
    for (const s of shaftMeshes) {
      s.rotation.z = tiltZ;
      s.rotation.x = tiltX;
    }

    this.moteMat.color.lerp(this.moteTint, Math.min(1, dt * 1.8));
    this.motes.position.set(focusPoint.x, focusPoint.y - 1, focusPoint.z);
    const posAttr = this.motes.geometry.attributes.position;
    for (let i = 0; i < this.motes.geometry.drawRange.count; i++) {
      const ph = this.motePhases[i];
      posAttr.array[i * 3] = this.moteBasePos[i * 3] + Math.sin(elapsed * 0.45 + ph) * 1.4;
      posAttr.array[i * 3 + 1] =
        THREE.MathUtils.euclideanModulo(this.moteBasePos[i * 3 + 1] - this.moteFall * elapsed, 16)
          + Math.sin(elapsed * 0.8 + ph) * 0.85;
      posAttr.array[i * 3 + 2] = this.moteBasePos[i * 3 + 2] + Math.cos(elapsed * 0.4 + ph) * 1.4;
    }
    posAttr.needsUpdate = true;
    this.moteMat.opacity = THREE.MathUtils.clamp(0.45 + this._lampBoost * 0.3, 0.4, 0.92);
    this._updateSpatialLightPool(dt, focusPoint, lightAnchors);
  }

  _updateScreenRays() {
    this.camera.updateMatrixWorld();
    this._sunWorldPos.copy(this.camera.position).addScaledVector(this._sunDir, 220);
    this._sunNdc.copy(this._sunWorldPos).project(this.camera);

    // Smoothly compute sun screen coordinates & fade if behind camera
    const facing = this._sunNdc.z < 1.0 ? 1.0 : 0.0;
    const sx = THREE.MathUtils.clamp(this._sunNdc.x * 0.5 + 0.5, -0.35, 1.35);
    const sy = THREE.MathUtils.clamp(this._sunNdc.y * 0.5 + 0.5, -0.25, 1.35);
    const offscreenFade =
      1.0 - THREE.MathUtils.smoothstep(Math.hypot(sx - 0.5, sy - 0.5), 0.75, 1.45);

    this.godRaysPass.uniforms.uSunScreenPos.value.set(sx, sy);
    this.godRaysPass.uniforms.uIntensity.value = this.godRaysEnabled
      ? this._baseRayIntensity * this.godRayStrength * facing * offscreenFade
      : 0;
    this.bloomPass.enabled = this.bloomEnabled;
  }

  _updateSpatialLightPool(dt, focusPoint, anchors) {
    if (!anchors || anchors.length === 0) {
      for (const slot of this.lightPool) {
        slot.light.intensity = THREE.MathUtils.lerp(slot.light.intensity, 0, Math.min(1, dt * 6));
      }
      return;
    }

    // Keep just the closest lights. Reuse the pool slots instead of
    // allocating and sorting a fresh list every frame.
    for (const slot of this.lightPool) {
      slot.anchor = null;
      slot.distanceSq = 42 * 42;
    }
    for (const a of anchors) {
      let anchor = a;
      let distanceSq = (a.x - focusPoint.x) ** 2 + (a.z - focusPoint.z) ** 2;
      for (const slot of this.lightPool) {
        if (distanceSq >= slot.distanceSq) continue;
        const previous = slot.anchor, previousDistance = slot.distanceSq;
        slot.anchor = anchor;
        slot.distanceSq = distanceSq;
        if (!previous) break;
        anchor = previous;
        distanceSq = previousDistance;
      }
    }

    const smooth = Math.min(1, dt * 6.5);
    for (let i = 0; i < this.lightPool.length; i++) {
      const slot = this.lightPool[i];
      if (slot.anchor) {
        const a = slot.anchor;
        slot.light.position.lerp(slot.targetPos.set(a.x, a.y, a.z), smooth);
        slot.targetColor.setHex(a.color);
        slot.light.color.lerp(slot.targetColor, smooth);
        slot.light.distance = a.distance;
        const desiredInt = a.intensity * this._lampBoost;
        slot.light.intensity = THREE.MathUtils.lerp(slot.light.intensity, desiredInt, smooth);
      } else {
        slot.light.intensity = THREE.MathUtils.lerp(slot.light.intensity, 0, smooth);
      }
    }
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
