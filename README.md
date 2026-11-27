# AETHER // VJ

Audio-reactive Three.js + custom GLSL VJ visual synthesizer built with Vite and TypeScript, ready for static deployment on Cloudflare Pages / Cloudflare Workers Assets.

## Features

- **Real-time Audio Analysis (`Web Audio API`)**
  - **Built-in Procedural Synth (`SYNTH`)**: Instant 128 BPM electronic groove (kick, clap, hi-hats, resonant acid bass, delayed arpeggio, evolving pad) — zero external audio files required.
  - **Microphone / Line-In (`MIC`)**: Live audio input with feedback-safe monitoring.
  - **Audio File Playback (`FILE` / Drag & Drop)**: Drop any `.mp3`, `.wav`, `.ogg`, or `.flac` directly onto the viewport.
  - **GPU Spectral Texture & Beat Detection**: 256-bin FFT spectrum + waveform streamed every frame to a `THREE.DataTexture`, paired with adaptive onset/beat detection.
- **4 Custom GLSL + Three.js Scenes (`1`–`4`)**
  1. **01 SOLARIS CORE**: Simplex/FBM audio-deformed liquid metal sphere, 20,000 GPU vortex particles, waveform orbital rings, and instanced obsidian monoliths.
  2. **02 HYPER TUNNEL**: Raymarched SDF architectural warp corridor layered with 3D instanced kinetic frames and high-speed light streaks.
  3. **03 SPECTRAL TERRAIN**: 3D rolling spectrogram waterfall canyon with topographic contour shaders, wireframe overlay, and horizon eclipse orb.
  4. **04 SINGULARITY**: Fullscreen 3D raymarched folded fractal cathedral with orbit-trap coloring and volumetric glow.
- **Master Post-Processing & Live Performance FX**
  - `UnrealBloomPass` + custom master VJ shader pass (beat-reactive chromatic aberration, polar kaleidoscope mirror override, glitch slices, zoom blur, strobe, film grain, vignette).
  - 4 curated palettes (`P` to cycle) with smooth real-time color interpolation.
  - Projection mode (`H` to hide HUD, `F` for fullscreen).

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `1` – `4` | Switch VJ scene |
| `Space` | Toggle internal synth / audio file playback |
| `G` / `S` / `Z` | Hold for Glitch / Strobe / Zoom FX |
| `C` | Trigger camera cut |
| `P` | Cycle color palette |
| `T` | Toggle Engine Parameters drawer |
| `M` | Mute / Unmute audio output |
| `H` | Hide / Show HUD (Projection mode) |
| `F` | Toggle Fullscreen |

## Development & Cloudflare Deployment

```bash
npm install
npm run dev
```

### Cloudflare Workers (Workers Builds + Static Assets)

- Config: `wrangler.jsonc` (`name: "antigravity-test-001"`, `assets.directory: "./dist"`, `build.command: "npm run build"`)
- **Build command**: `npm run build` (or empty, since `wrangler.jsonc` also runs it)
- **Deploy command**: `npx wrangler deploy`

