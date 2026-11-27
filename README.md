# KICKFLOW // 01 — 3D Skateboard Free Skate

Tactile 3D skateboarding game built with Vite, TypeScript, and Three.js, deployed on Cloudflare Workers Static Assets (`antigravity-test-001`).

## Features

- **Custom 3D Models & Procedural PBR Textures**
  - Curved 7-ply maple popsicle skateboard deck with nose/tail kick, concave, silicon-carbide grip tape, custom `KICKFLOW` deck graphic, carving aluminum trucks, and spinning urethane wheels.
  - Stylized articulated streetwear skater rig with procedural pushing, carving, ollie crouch/pop, air tuck, flip flick, Indy grab, rail grind balance, manual balance, and landing compression.
  - Golden-hour concrete skate plaza with matched geometry & analytical physics: curved North/South quarter-pipes with steel coping, center funbox pyramid + hubba rails, street flatbars, kicker ramps, manual pad, stair set with Hollywood down-rails, mural walls, palm trees, and sunset sky dome.
- **Tactile Game Feel & Procedural Skate Audio**
  - Ollie charge & release with coyote time + jump input buffering.
  - Kickflip (`J`/`Z`), Pop Shuvit (`K`/`X`), 360 Treflip (`L`/`C`), Indy Grab & Manual (`Shift`/`I`), 180/360/540 air spins (`A`/`D`), magnetic rail grinds (50-50 & Boardslide) with balance gauge & spark particles.
  - Synthesized Web Audio rolling urethane hum, wooden tail pop, rail clank/grind hiss, landing thud, powerslide screech, and combo chimes.
  - 3 camera angles (`V`): Classic Follow, Low-Angle Filmer Cam, Wide Plaza.

## Development & Cloudflare Workers Deploy

```bash
npm install
npm run dev
npm run build
npx wrangler deploy
```
