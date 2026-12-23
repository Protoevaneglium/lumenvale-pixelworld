import './style.css';
import * as THREE from 'three';
import { createPixelTextures } from './engine/PixelTextures.js';
import { LightingSystem } from './engine/LightingSystem.js';
import { FramePacer, PowerBudget } from './engine/PowerBudget.js';
import { CameraRig } from './engine/CameraRig.js';
import { GamepadManager, XBOX } from './engine/GamepadManager.js';
import { TouchControls, isTouchDevice } from './engine/TouchControls.js';
import { SoundSystem } from './engine/SoundSystem.js';
import { WorldStore } from './world/WorldStore.js';
import { ChunkGenerator } from './world/ChunkGenerator.js';
import { ChunkBuilder } from './world/ChunkBuilder.js';
import { WorldStreamer } from './world/WorldStreamer.js';
import { WorldHUD } from './ui/WorldHUD.js';

async function bootstrap() {
  const canvas = document.getElementById('world-canvas');
  const hudRoot = document.getElementById('hud-root');

  const native = window.LumenvaleNative;
  const isMobile = !!native || /android|iphone|ipad|mobile/i.test(navigator.userAgent) || isTouchDevice();
  const preferenceKey = isMobile ? 'lumenvale.mobile.graphics' : 'lumenvale.desktop.graphics';
  let preference;
  try { preference = localStorage.getItem(preferenceKey); } catch { /* Private browsing */ }
  const power = new PowerBudget(isMobile, preference, native?.getDeviceTier?.());
  const readPower = () => power.sample(native?.getThermalStatus?.() ?? 0,
    native?.isPowerSaveMode?.() ?? false, performance.now());
  readPower();

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    powerPreference: isMobile ? 'low-power' : 'high-performance',
  });
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // 2. Scene & Eye-Level First-Person POV Camera
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    64,
    window.innerWidth / window.innerHeight,
    0.15,
    400
  );

  // 3. Procedural Crisp Pixel-Art Texture Atlas
  const textures = createPixelTextures();

  // 4. Permanent World Memory (In-Memory Map + IndexedDB)
  const store = new WorldStore();
  await store.init();

  // 5. Procedural Generator, 2.5D Chunk Builder & World Streamer
  const generator = new ChunkGenerator(store.worldSeed);
  const builder = new ChunkBuilder(textures, isMobile);
  const streamer = new WorldStreamer(scene, store, generator, builder);

  const lighting = new LightingSystem(renderer, scene, camera, textures, isMobile);
  const appEl = document.getElementById('app');
  let profile;
  function applyBudget() {
    profile = power.profile;
    lighting.setQuality(profile, appEl.clientWidth, appEl.clientHeight);
    // The existing glow sprites carry the lanterns when bloom is off.
    builder.glowWarmMat.opacity = profile.post ? 0.38 : 0.72;
    builder.glowCyanMat.opacity = profile.post ? 0.45 : 0.76;
    streamer.setViewRadius(profile.radius);
    document.body.classList.toggle('low-power', !profile.post);
  }
  applyBudget();

  // 7. Eye-Level FPS Camera Rig, Procedural World Audio, Xbox Gamepad & Android Touch
  const cameraRig = new CameraRig(camera, canvas);
  const gamepad = new GamepadManager();
  const sound = new SoundSystem(isMobile);
  let currentBiomeId = 'ABBEY_MEADOW';

  // Unlock Web Audio cleanly on the first user gesture (mouse, keyboard, or touch)
  const unlockAudioOnce = () => sound.unlock();
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });
  window.addEventListener('touchstart', unlockAudioOnce, { passive: true });

  // Compose a fresh melodic piano note + surface-specific footstep SFX (grass / dirt / water) on EVERY step!
  cameraRig.onFootstep = () => {
    const info = streamer.sampleSurfaceAt(cameraRig.position.x, cameraRig.position.z);
    sound.onStep(info.surface, info.biomeId || currentBiomeId, cameraRig.walkSpeedNorm);
  };

  const syncViewportSize = () => {
    const w = appEl.clientWidth || window.innerWidth;
    const h = appEl.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    lighting.resize(w, h);
  };

  // 8. Cozy HUD, Unified Options Menu & Interactive World Memory Atlas
  const hud = new WorldHUD(hudRoot, {
    lighting,
    store,
    streamer,
    cameraRig,
    sound,
    power,
    onQualityChange: (choice, tier) => {
      if (tier) power.selectTier(tier);
      else power.selectMode(choice);
      try { localStorage.setItem(preferenceKey, power.serialize()); } catch { /* Storage unavailable */ }
      applyBudget();
      hud.updateBudget();
      wake();
    },
    onViewportResize: syncViewportSize,
    onResetWorld: async () => {
      streamer.clearAllMeshes();
      await store.resetWorld();
      generator.setSeed(store.worldSeed);
      cameraRig.glideTo(18, 28.5);
      streamer.update(cameraRig.focus.x, cameraRig.focus.z, 0, isMobile ? 1 : 9);
    },
  });

  const touchControls = new TouchControls(hudRoot, canvas);

  sound.onStateChange = (s) => {
    hud.updateSoundStatus(s.muted);
  };
  hud.updateSoundStatus(false);

  gamepad.onConnectionChange = (connected, label) => {
    hud.setGamepadStatus(connected, label);
    touchControls.setHiddenForGamepad(connected);
    if (connected) {
      sound.unlock();
      gamepad.rumble(70, 0.25, 0.1);
    }
  };

  streamer.onLocationChange = (chunkData, freshlyFormed) => {
    if (chunkData && chunkData.biomeId) {
      currentBiomeId = chunkData.biomeId;
      lighting.setBiome(currentBiomeId);
      sound.setBiome(chunkData.biomeId);
    }
    hud.updateLocation(chunkData, freshlyFormed);
    if (freshlyFormed && gamepad.connected) {
      gamepad.rumble(65, 0.22, 0.08);
    }
  };

  // Start with the current terrain. Stream neighbours incrementally on phones.
  if (!power.paused) streamer.update(cameraRig.focus.x, cameraRig.focus.z, 0, isMobile ? 1 : 9);

  // Resize handler (handles browser resizes + Landscape/Portrait orientation switches!)
  window.addEventListener('resize', syncViewportSize);
  window.addEventListener('orientationchange', () => setTimeout(syncViewportSize, 120));

  window.__LUMENVALE__ = { scene, camera, renderer, store, streamer, lighting, cameraRig, gamepad, sound, power };

  const pacer = new FramePacer();
  let elapsed = 0, fpsFrames = 0, hudTimer = 0;
  let raf = null, idleTimer = null, powerTimer = null;
  let background = native?.isPaused?.() ?? false;
  let lastInput = performance.now();
  let running = null;

  function queueFrame() {
    idleTimer = null;
    if (running && raf === null) raf = requestAnimationFrame(animate);
  }

  function wake() {
    lastInput = performance.now();
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      queueFrame();
    }
  }
  for (const event of ['pointerdown', 'touchstart', 'keydown', 'input', 'gamepadconnected']) {
    window.addEventListener(event, wake, { capture: true, passive: true });
  }

  function syncRunning() {
    const next = !document.hidden && !background && !power.paused;
    if (next === running) return;
    running = next;
    sound.setPaused(!running);
    pacer.reset();
    power.resetWindow();
    fpsFrames = hudTimer = 0;
    if (running) {
      lastInput = performance.now();
      renderer.shadowMap.needsUpdate = true;
      queueFrame();
    } else {
      cancelAnimationFrame(raf);
      clearTimeout(idleTimer);
      raf = idleTimer = null;
      cameraRig.clearInput();
      touchControls.reset();
    }
  }

  function checkPower() {
    if (!readPower()) return;
    if (!power.paused) applyBudget();
    hud.updateBudget();
    syncRunning();
  }

  function syncVisibility() {
    clearInterval(powerTimer);
    if (!document.hidden && !background && native?.getThermalStatus) {
      checkPower();
      // Keep a slow recovery check even while critical heat has stopped drawing.
      powerTimer = setInterval(checkPower, 2000);
    }
    syncRunning();
  }
  document.addEventListener('visibilitychange', syncVisibility);
  window.addEventListener('lumenvale-pause', () => { background = true; syncVisibility(); });
  window.addEventListener('lumenvale-resume', () => { background = false; syncVisibility(); });

  function animate(now) {
    raf = null;
    if (!running) return;
    const idle = profile.idle < profile.fps && now - lastInput >= 2500 &&
      !cameraRig.isWalking && !streamer.pendingQueue.length;
    const fps = idle ? profile.idle : profile.fps;
    const rawDt = pacer.tick(now, fps);
    if (rawDt === null) {
      queueFrame();
      return;
    }
    if (power.observeFrame(rawDt)) {
      applyBudget();
      hud.updateBudget();
    }

    // Cap a long stall without slowing wind, daylight or walking at low FPS.
    const dt = Math.min(rawDt, idle ? 0.2 : Math.max(0.0667, 1 / fps));
    elapsed += dt;

    // Only sample controls on frames that will actually be drawn.
    if (gamepad.poll()) {
      if (Math.abs(gamepad.leftStick.x) > 0.1 || Math.abs(gamepad.leftStick.y) > 0.1) {
        sound.unlock();
      }
      cameraRig.applyGamepad(gamepad, dt, XBOX);

      if (gamepad.justPressed(XBOX.A)) sound.toggleMute();
      if (gamepad.justPressed(XBOX.VIEW)) hud.toggleAtlas();
      if (gamepad.justPressed(XBOX.MENU)) hud.toggleStudio();
      if (gamepad.justPressed(XBOX.RB)) {
        hud.cycleTimePreset();
        gamepad.rumble(35, 0.14, 0.04);
      }
      if (gamepad.justPressed(XBOX.X)) hud.toggleAutoCycle();
      if (gamepad.justPressed(XBOX.Y)) {
        cameraRig.glideTo(18, 28.5);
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

    // Apply Android / Mobile Touch thumbstick & non-inverted FPS look drag
    cameraRig.applyTouch(touchControls, dt);

    const oldYaw = cameraRig.yaw, oldPitch = cameraRig.pitch;
    cameraRig.update(dt, (x, z) => streamer.sampleElevationAt(x, z));

    if (cameraRig.isWalking || Math.abs(oldYaw - cameraRig.yaw) + Math.abs(oldPitch - cameraRig.pitch) > 0.0001) {
      lastInput = now;
    }

    // Update living world wind & cathedral wind-chimes
    sound.update(dt, {
      altitude: cameraRig.focus.y,
      walkSpeedNorm: cameraRig.walkSpeedNorm,
      timeOfDay: lighting.timeOfDay,
    });

    // Gently shimmer Octopath HD-2D crystal water
    builder.updateAnimatedTextures(dt);

    // Bound the cost of generating new terrain while walking.
    builder.population?.updateLighting(lighting);
    streamer.update(cameraRig.focus.x, cameraRig.focus.z, elapsed, isMobile ? 1 : 2, cameraRig.yaw);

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

    renderer.info.reset();
    lighting.render();

    if (rawDt > 0) fpsFrames++;
    hudTimer += rawDt;
    if (hudTimer >= 0.75) {
      hud.updateTelemetry(fpsFrames / hudTimer, renderer.info.render.calls);
      fpsFrames = hudTimer = 0;
    }
    if (idle && profile.idle < profile.fps && now - lastInput >= 2500) {
      // Sleep through most of the idle interval. Touch wakes the next refresh.
      idleTimer = setTimeout(queueFrame, Math.max(0, pacer.next - performance.now() - 18));
    } else {
      queueFrame();
    }
  }

  syncVisibility();
}

bootstrap();
