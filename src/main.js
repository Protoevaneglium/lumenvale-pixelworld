import './style.css';
import * as THREE from 'three';
import { createPixelTextures } from './engine/PixelTextures.js';
import { LightingSystem } from './engine/LightingSystem.js';
import { CameraRig } from './engine/CameraRig.js';
import { GamepadManager, XBOX } from './engine/GamepadManager.js';
import { TouchControls, isTouchDevice } from './engine/TouchControls.js';
import { WorldStore } from './world/WorldStore.js';
import { ChunkGenerator } from './world/ChunkGenerator.js';
import { ChunkBuilder } from './world/ChunkBuilder.js';
import { WorldStreamer } from './world/WorldStreamer.js';
import { WorldHUD } from './ui/WorldHUD.js';

async function bootstrap() {
  const canvas = document.getElementById('world-canvas');
  const hudRoot = document.getElementById('hud-root');

  // 1. High-Performance WebGL2 Renderer tuned for 60–120 FPS & ACES Radiant Lighting
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // 2. Scene & 2.5D Diorama Perspective Camera (narrower FOV gives authentic HD-2D miniature charm!)
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    38,
    window.innerWidth / window.innerHeight,
    0.5,
    400
  );

  // 3. Procedural Crisp Pixel-Art Texture Atlas
  const textures = createPixelTextures();

  // 4. Permanent World Memory (In-Memory Map + IndexedDB)
  const store = new WorldStore();
  await store.init();

  // 5. Procedural Generator, 2.5D Chunk Builder & World Streamer
  const generator = new ChunkGenerator(store.worldSeed);
  const builder = new ChunkBuilder(textures);
  const streamer = new WorldStreamer(scene, store, generator, builder);

  // 6. Cutting-Edge Radiant Lighting System (Sun Shadows, Volumetric God Rays, Bloom, Spatial Light Pool)
  const lighting = new LightingSystem(renderer, scene, camera, textures);

  // Auto-select silky mobile-friendly 60/120Hz profile on Android/touch GPUs (still toggleable in Studio!)
  const isMobile = /android|iphone|ipad|mobile/i.test(navigator.userAgent) || isTouchDevice();
  if (isMobile) {
    lighting.setQuality('balanced');
  }

  // 7. Smooth 2.5D Explorer Camera Rig, Xbox Gamepad & Android Touch Controls
  const cameraRig = new CameraRig(camera, canvas);
  const gamepad = new GamepadManager();

  // 8. Cozy HUD & Interactive World Memory Atlas
  const hud = new WorldHUD(hudRoot, {
    lighting,
    store,
    streamer,
    cameraRig,
    onResetWorld: async () => {
      streamer.clearAllMeshes();
      await store.resetWorld();
      generator.setSeed(store.worldSeed);
      cameraRig.glideTo(18, 20.5);
      // Pre-build starting ring right away
      streamer.update(cameraRig.focus.x, cameraRig.focus.z, 0, 9);
    },
  });

  const touchControls = new TouchControls(hudRoot, canvas, {
    onToggleView: () => cameraRig.toggleBirdEye(),
    onCycleSky: () => hud.cycleTimePreset(),
    onGoHome: () => cameraRig.glideTo(18, 20.5),
  });

  if (isMobile) {
    // Sync quality chip highlight in Studio to Balanced 120Hz on mobile
    const chips = hudRoot.querySelectorAll('#quality-chips .chip');
    chips.forEach((c) => c.classList.toggle('selected', c.dataset.quality === 'balanced'));
  }

  gamepad.onConnectionChange = (connected, label) => {
    hud.setGamepadStatus(connected, label);
    touchControls.setHiddenForGamepad(connected);
    if (connected) {
      gamepad.rumble(70, 0.25, 0.1);
    }
  };

  streamer.onLocationChange = (chunkData, freshlyFormed) => {
    hud.updateLocation(chunkData, freshlyFormed);
    if (freshlyFormed && gamepad.connected) {
      gamepad.rumble(65, 0.22, 0.08);
    }
  };

  // Pre-stream the initial 3x3 origin sanctuary synchronously so frame 1 is instantly lush & radiant!
  streamer.update(cameraRig.focus.x, cameraRig.focus.z, 0, 9);

  // Resize handler
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    lighting.resize(w, h);
  });

  // Expose debug handle for inspection
  window.__LUMENVALE__ = { scene, camera, renderer, store, streamer, lighting, cameraRig, gamepad };

  // 9. Silky 60–120 FPS Main Loop
  const clock = new THREE.Clock();
  let fpsAccum = 0;
  let fpsFrames = 0;
  let hudTimer = 0;

  function animate() {
    requestAnimationFrame(animate);

    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    const elapsed = clock.elapsedTime;

    // Poll Xbox / Standard Gamepad input (zero overhead if none connected)
    if (gamepad.poll()) {
      cameraRig.applyGamepad(gamepad, dt, XBOX);

      if (gamepad.justPressed(XBOX.VIEW)) hud.toggleAtlas();
      if (gamepad.justPressed(XBOX.MENU)) hud.toggleStudio();
      if (gamepad.justPressed(XBOX.RB)) {
        hud.cycleTimePreset();
        gamepad.rumble(35, 0.14, 0.04);
      }
      if (gamepad.justPressed(XBOX.X)) hud.toggleAutoCycle();
      if (gamepad.justPressed(XBOX.Y)) {
        cameraRig.glideTo(18, 20.5);
        gamepad.rumble(55, 0.2, 0.08);
      }
      if (gamepad.justPressed(XBOX.B)) {
        if (!hud.closeOverlays()) {
          cameraRig.resetView();
        }
      }

      // D-Pad Left/Right smoothly scrubs Time of Day; Up/Down adjusts God Ray intensity
      if (gamepad.isHeld(XBOX.DPAD_RIGHT)) hud.nudgeTime(dt * 3.8);
      if (gamepad.isHeld(XBOX.DPAD_LEFT)) hud.nudgeTime(-dt * 3.8);
      if (gamepad.isHeld(XBOX.DPAD_UP)) hud.nudgeGodRays(dt * 0.85);
      if (gamepad.isHeld(XBOX.DPAD_DOWN)) hud.nudgeGodRays(-dt * 0.85);
    }

    // Apply Android / Mobile Touch thumbstick, orbit drag, and pinch zoom
    cameraRig.applyTouch(touchControls, dt);

    cameraRig.update(dt, (x, z) => streamer.sampleElevationAt(x, z));

    // Gently shimmer Octopath HD-2D crystal water
    builder.updateAnimatedTextures(dt);

    // Stream chunks around focus point (max 2 builds per frame -> no frame spikes!)
    streamer.update(cameraRig.focus.x, cameraRig.focus.z, elapsed, 2);

    // Update radiant sun shadows, screen-space god rays, 3D shafts & spatial point light pool
    lighting.update(
      dt,
      elapsed,
      cameraRig.focus,
      streamer.getAllActiveLightAnchors(),
      streamer.getAllActiveShafts(),
      builder.mats.lightShaftWarm,
      builder.mats.lightShaftCyan
    );

    lighting.render();

    // Update FPS & telemetry every 0.3s
    if (rawDt > 0) {
      fpsAccum += 1 / rawDt;
      fpsFrames++;
    }
    hudTimer += rawDt;
    if (hudTimer >= 0.3) {
      const avgFps = fpsFrames > 0 ? fpsAccum / fpsFrames : 60;
      hud.updateTelemetry(avgFps, renderer.info.render.calls);
      fpsAccum = 0;
      fpsFrames = 0;
      hudTimer = 0;
    }
  }

  animate();
}

bootstrap();
