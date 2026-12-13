# Lumenvale — 2.5D Fantasy PixelWorld (Phase 1: World Building)

[![Download Android APK](https://img.shields.io/badge/Android-Download_APK_(v0.4.0)-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://raw.githubusercontent.com/Protoevaneglium/lumenvale-pixelworld/7efe03eb9c8e0f562631b86062806275c3765597/releases/lumenvale-debug.apk)

**[Download Lumenvale Skyrail for Android](https://raw.githubusercontent.com/Protoevaneglium/lumenvale-pixelworld/7efe03eb9c8e0f562631b86062806275c3765597/releases/lumenvale-debug.apk)** · [Release notes](https://github.com/Protoevaneglium/lumenvale-pixelworld/releases/tag/v0.4.0)

The v0.4.0 APK updates the signed **Lumenvale Preview** app. If you have v0.3.0 installed, keep it to retain your saves. **Lumenvale Skyrail** installs alongside it and uses separate storage. Saves stay with the app that created them.

A browser-based & Android-ready **2.5D HD-2D Fantasy PixelWorld** built with **Three.js + Vite**.

Blends a **Christendom sanctuary focus**, **C.S. Lewis's Narnia**, **Zelda**, **bright positive solarpunk/cyberpunk**, and **Octopath Traveler × Super Mario** storybook charm—with procedural world generation, permanent chunk memory (`IndexedDB`), volumetric god rays, soft shadows, Xbox gamepad controls, and Android touch/APK support.

## Skyrail · v0.4.0

Two trains circle the glass gardens above Abbey Commons. The windmill has solar sails and the abbey has a stained glass dial. Follow the light along the cobbles after sunset to see the aurora behind the mountains.

- Use `npm ci` and `npm run dev` to explore. Under **Options**, switch between morning, sunset and night to compare the lighting.
- Run `node tests/world.test.js` for the seeded placement and save compatibility checks. Run `npm run build` for the production web bundle.
- Within the same app or browser origin, existing v3 saves keep their terrain and building positions. New decorations appear when a place loads. Newly explored places use the revised settlement rules. No reset is required.
- `src/world/SitePlan.js` contains terrain queries, building footprints, path connections and first-pass prop placement. `Landscape.js` adds vegetation and decoration at render time.
- Look for map kiosks facing the road. Each one draws its local chunk with north up. The pink diamond marks the kiosk, blue marks water, gold marks buildings and cyan marks paths. Solar trees grow in clearings with space for their rotating panels.
- `src/world/SkyDistrict.js` plans the skyrail above the Commons and selected settlements and Neon Sanctum districts. Tower height, placement and lighting vary by seed. Terrain samples under the loop keep transit clear of neighbouring peaks.
- Skyrail focuses on the scenery. The `INHABITANTS_ENABLED` switch in `src/world/Inhabitants.js` disables residents, wildlife, drones and bird calls.

## Highlights
- **Octopath Traveler × Super Mario Visuals**: 64×64 painterly pixel-art textures with auto-generated bump maps, smooth sculpted rolling hills & winding rivers (no blocky voxel grid), HD-2D painterly pixel trees with leafy shadows, tilt-shift diorama depth-of-field, and shimmering crystal water.
- **Procedural World + Permanent Memory** includes Abbey Meadow, Blossom Orchard, Lantern Woods, Highland Peaks, Neon Sanctum and Crystal Springs. Explored places are saved to `IndexedDB` and streamed back in as you return.
- **Radiant Lighting** uses texel-snapped PCF soft shadows, screen-space volumetric crepuscular god rays + 3D spatial light shafts, selective bloom, procedural sky dome + painterly clouds, and a budgeted 8-light Spatial Point Light Pool.
- **Controls**:
  - On desktop, walk with `WASD`, jog with `Shift`, drag to look around and press `M` for the atlas or `O` for options.
  - With an Xbox controller, use the left stick to walk, the right stick to look, LB to jog, View for the atlas and Menu for options.
  - On Android, move with the left thumbstick and drag on the right to look around. The options menu includes orientation, audio and lighting.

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
The default build uses the original app ID, `com.lumenvale.pixelworld`. To build for the separate Skyrail app ID, `com.lumenvale.pixelworld.preview`, run `npm run build:apk -- -Skyrail`. Both commands write a signed APK to `releases/lumenvale-debug.apk`.

Android requires the same app ID and signing certificate for an in-place update. The build script uses the local Android debug keystore unless you supply a path with `-DebugKeystore`. Keep signing files outside the repository.
