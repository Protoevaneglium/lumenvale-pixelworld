# Lumenvale — 2.5D Fantasy PixelWorld (Phase 1: World Building)

[![Download Android APK](https://img.shields.io/badge/Android-Download_APK_(v0.1.0)-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/Protoevaneglium/lumenvale-pixelworld/releases/latest/download/lumenvale-debug.apk)

**One-click Android APK Download:** 👉 **[Download lumenvale-debug.apk](https://github.com/Protoevaneglium/lumenvale-pixelworld/releases/latest/download/lumenvale-debug.apk)** (no cloning or building needed—tap on Android and install!)

A browser-based & Android-ready **2.5D HD-2D Fantasy PixelWorld** built with **Three.js + Vite**.

Blends a **Christendom sanctuary focus**, **C.S. Lewis's Narnia**, **Zelda**, **bright positive solarpunk/cyberpunk**, and **Octopath Traveler × Super Mario** storybook charm—with procedural world generation, permanent chunk memory (`IndexedDB`), volumetric god rays, soft shadows, Xbox gamepad controls, and Android touch/APK support.

## Highlights
- **Octopath Traveler × Super Mario Visuals**: 64×64 painterly pixel-art textures with auto-generated bump maps, smooth sculpted rolling hills & winding rivers (no blocky voxel grid), HD-2D painterly pixel trees with leafy shadows, tilt-shift diorama depth-of-field, and shimmering crystal water.
- **Procedural World + Permanent Memory**: Four harmonized biomes (*Abbey Meadow*, *Lantern Woods*, *Neon Sanctum*, *Crystal Springs*). Once any chunk is formed, it persists permanently in memory + `IndexedDB` and streams in/out cleanly as you explore.
- **Radiant Lighting & 60–120 FPS**: Texel-snapped PCF soft shadows, screen-space volumetric crepuscular god rays + 3D spatial light shafts, selective bloom, procedural sky dome + painterly clouds, and a budgeted 8-light Spatial Point Light Pool.
- **Controls**:
  - **Desktop**: `WASD` / Drag to explore, `Shift` fast glide, `Q`/`E` or Right-Drag to orbit, Scroll zoom, `Space` Bird's-Eye, `M` World Atlas.
  - **Xbox Controller (PC & Android Bluetooth/USB)**: `LS` Move, `RS` Orbit/Tilt, `LT`/`RT` Zoom, `LB`/`L3` Boost, `A` Bird's-Eye, `B` Close/Reset, `X` Sun Cycle, `Y` Origin, `RB` / `D-Pad` Sky & God Rays, `View` Atlas, `Menu` Studio.
  - **Android Touch**: Floating left virtual thumbstick, right-side drag orbit/tilt, two-finger pinch zoom, and quick-action buttons (`🌅` Sky, `👁️` View, `⛪` Origin).

## Local Development (PC)
```bash
npm install
npm run dev
```
Open `http://127.0.0.1:5173`.

## Pull & Test on Android via Termux (One Command)
First-time pull + copy APK to Android Downloads:
```bash
curl -fsSL https://raw.githubusercontent.com/Protoevaneglium/lumenvale-pixelworld/main/scripts/termux-pull.sh | bash
```
Pull AND immediately start a local Vite test server on Android (`http://127.0.0.1:5173`):
```bash
curl -fsSL https://raw.githubusercontent.com/Protoevaneglium/lumenvale-pixelworld/main/scripts/termux-pull.sh | bash -s -- --run
```
Pull AND open the pre-built APK installer directly from Termux:
```bash
curl -fsSL https://raw.githubusercontent.com/Protoevaneglium/lumenvale-pixelworld/main/scripts/termux-pull.sh | bash -s -- --apk
```

## Build the Android APK Yourself (Windows)
Requires Android SDK + JDK (auto-detects Android Studio JBR & local SDK):
```bash
npm run build:apk
```
Outputs signed, verified APK to `releases/lumenvale-debug.apk`.
