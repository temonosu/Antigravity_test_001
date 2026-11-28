import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export interface RoadTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface BuildingFacadeTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

/**
 * High-resolution 1024x1024 PBR city avenue texture set (Albedo + Roughness + Bump):
 * - Sun-warmed urban charcoal asphalt with subtle glossy tire-wear tracks & fine aggregate
 * - Concrete sidewalk pavers with chamfered seams, granite curbs, and gutter grates
 * - Painted turquoise bike lanes with white directional arrows
 * - Crisp marigold yellow dashed center line & subtle inner lane dividers
 */
export function createCityRoadTextures(): RoadTextureSet {
  const S = 1024;
  const [albedoC, ctx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);
  const [bumpC, bCtx] = makeCanvas(S, S);

  // --- Base sidewalks (0..136, 888..1024) ---
  ctx.fillStyle = '#e7dfd0';
  ctx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#dcdcdc'; // matte concrete (~0.86 roughness)
  rCtx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, S, S);

  // Subtle concrete mottling on sidewalks
  for (let i = 0; i < 2400; i++) {
    const isLeft = i % 2 === 0;
    const x = isLeft ? Math.random() * 130 : 894 + Math.random() * 130;
    const y = Math.random() * S;
    const shade = i % 3 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(90,82,70,0.08)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, 4, 4);
  }

  // Sidewalk paver grid & seams
  ctx.strokeStyle = 'rgba(72, 74, 86, 0.24)';
  ctx.lineWidth = 3;
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 4;
  for (let y = 0; y < S; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(132, y);
    ctx.moveTo(892, y);
    ctx.lineTo(S, y);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(132, y);
    bCtx.moveTo(892, y);
    bCtx.lineTo(S, y);
    bCtx.stroke();
  }
  // Longitudinal paver seam
  for (const sx of [66, 958]) {
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, S);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(sx, 0);
    bCtx.lineTo(sx, S);
    bCtx.stroke();
  }

  // Granite curb highlight strips bordering the bike lanes
  ctx.fillStyle = '#d3cbbd';
  ctx.fillRect(126, 0, 14, S);
  ctx.fillRect(884, 0, 14, S);
  bCtx.fillStyle = '#d8d8d8';
  bCtx.fillRect(126, 0, 14, S);
  bCtx.fillRect(884, 0, 14, S);

  // --- Painted turquoise bike lanes (140..216, 808..884) ---
  ctx.fillStyle = '#00afc4';
  ctx.fillRect(140, 0, 76, S);
  ctx.fillRect(808, 0, 76, S);
  rCtx.fillStyle = '#787878'; // painted road surface catches nice coastal specular!
  rCtx.fillRect(140, 0, 76, S);
  rCtx.fillRect(808, 0, 76, S);

  // Subtle painted chevron arrows inside bike lanes
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.42)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const bx of [178, 846]) {
    for (const by of [256, 768]) {
      ctx.beginPath();
      ctx.moveTo(bx - 16, by + 18);
      ctx.lineTo(bx, by - 10);
      ctx.lineTo(bx + 16, by + 18);
      ctx.stroke();
    }
  }

  // Crisp white bike-lane boundary lines
  ctx.fillStyle = '#fff9ee';
  ctx.fillRect(216, 0, 14, S);
  ctx.fillRect(794, 0, 14, S);
  rCtx.fillStyle = '#686868';
  rCtx.fillRect(216, 0, 14, S);
  rCtx.fillRect(794, 0, 14, S);

  // --- Main sunlit urban asphalt (230..794) ---
  ctx.fillStyle = '#2a303d';
  ctx.fillRect(230, 0, 564, S);
  rCtx.fillStyle = '#c8c8c8'; // ~0.78 base asphalt roughness
  rCtx.fillRect(230, 0, 564, S);

  // Subtle smoother tire-wear bands (slightly darker & lower roughness -> realistic sunlit road sheen!)
  const tireCenters = [310, 415, 609, 714];
  for (const tx of tireCenters) {
    const grad = ctx.createLinearGradient(tx - 44, 0, tx + 44, 0);
    grad.addColorStop(0, 'rgba(18, 22, 30, 0)');
    grad.addColorStop(0.5, 'rgba(16, 20, 28, 0.24)');
    grad.addColorStop(1, 'rgba(18, 22, 30, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(tx - 44, 0, 88, S);

    const rGrad = rCtx.createLinearGradient(tx - 44, 0, tx + 44, 0);
    rGrad.addColorStop(0, 'rgba(120, 120, 120, 0)');
    rGrad.addColorStop(0.5, 'rgba(110, 110, 110, 0.65)');
    rGrad.addColorStop(1, 'rgba(120, 120, 120, 0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(tx - 44, 0, 88, S);
  }

  // Fine asphalt mineral aggregate speckles (albedo + bump + micro-roughness)
  for (let i = 0; i < 12000; i++) {
    const x = 230 + Math.random() * 564;
    const y = Math.random() * S;
    const bright = i % 3 === 0;
    ctx.fillStyle = bright ? 'rgba(255,250,242,0.085)' : 'rgba(10,12,18,0.14)';
    ctx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = bright ? '#a8a8a8' : '#585858';
    bCtx.fillRect(x, y, 2, 2);
  }

  // Subtle weathered tar seam lines & storm drain grates along gutter edges
  ctx.fillStyle = '#181c26';
  for (const gy of [180, 692]) {
    ctx.fillRect(232, gy, 24, 44);
    ctx.fillRect(768, gy, 24, 44);
    ctx.fillStyle = '#3a4254';
    for (let s = 4; s < 42; s += 8) {
      ctx.fillRect(235, gy + s, 18, 3);
      ctx.fillRect(771, gy + s, 18, 3);
    }
    ctx.fillStyle = '#181c26';
  }

  // Bold marigold yellow dashed center line
  ctx.fillStyle = '#ffbe0b';
  ctx.fillRect(500, 68, 24, 360);
  ctx.fillRect(500, 580, 24, 360);
  rCtx.fillStyle = '#646464';
  rCtx.fillRect(500, 68, 24, 360);
  rCtx.fillRect(500, 580, 24, 360);

  // Subtle dashed inner lane dividers
  ctx.fillStyle = 'rgba(255, 250, 240, 0.36)';
  for (const lx of [364, 652]) {
    ctx.fillRect(lx, 128, 8, 220);
    ctx.fillRect(lx, 640, 8, 220);
  }

  const configure = (c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };

  return {
    map: configure(albedoC, true),
    roughnessMap: configure(roughC, false),
    bumpMap: configure(bumpC, false),
  };
}

/**
 * Electric Coral / Safety Orange Urban Launch Ramp texture:
 * High-detail diamond-plate steel ramp with hazard stripes & crisp launch chevrons.
 */
export function createUrbanRampTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  // Vivid electric coral-orange steel plate base with subtle vertical metallic gradient
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#e8431b');
  grad.addColorStop(0.5, '#ff5c2b');
  grad.addColorStop(1, '#e8431b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Crisp diamond-plate tread pattern
  ctx.fillStyle = 'rgba(255, 245, 230, 0.16)';
  for (let y = 16; y < 512; y += 28) {
    for (let x = 52; x < 460; x += 28) {
      ctx.save();
      ctx.translate(x + ((y / 28) % 2) * 14, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-5, -2, 10, 4);
      ctx.restore();
    }
  }

  // Bold dark-charcoal & safety-yellow diagonal hazard stripes on edges
  ctx.fillStyle = '#161a24';
  ctx.fillRect(0, 0, 48, 512);
  ctx.fillRect(464, 0, 48, 512);
  ctx.fillStyle = '#ffbe0b';
  for (let y = -64; y < 580; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(48, y + 26);
    ctx.lineTo(48, y + 52);
    ctx.lineTo(0, y + 26);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(464, y);
    ctx.lineTo(512, y + 26);
    ctx.lineTo(512, y + 52);
    ctx.lineTo(464, y + 26);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle brushed steel seam bolts
  ctx.fillStyle = 'rgba(20, 22, 30, 0.32)';
  ctx.fillRect(48, 252, 416, 4);

  // High-visibility layered cream & gold launch chevrons
  for (const cy of [150, 355]) {
    ctx.strokeStyle = 'rgba(255, 190, 11, 0.45)';
    ctx.lineWidth = 42;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(126, cy + 58);
    ctx.lineTo(256, cy - 36);
    ctx.lineTo(386, cy + 58);
    ctx.stroke();

    ctx.strokeStyle = '#fffaf0';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(126, cy + 58);
    ctx.lineTo(256, cy - 36);
    ctx.lineTo(386, cy + 58);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Glowing electric turbo boost pad texture (drives subtle selective bloom!).
 */
export function createBoostPadTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);

  ctx.fillStyle = '#121622';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle speed grid lines
  ctx.fillStyle = 'rgba(0, 229, 255, 0.08)';
  for (let y = 0; y < 512; y += 32) {
    ctx.fillRect(20, y, 216, 2);
  }

  // Glowing side rails
  ctx.fillStyle = '#ff5724';
  ctx.fillRect(0, 0, 18, 512);
  ctx.fillRect(238, 0, 18, 512);
  ctx.fillStyle = '#ffe599';
  ctx.fillRect(6, 0, 5, 512);
  ctx.fillRect(245, 0, 5, 512);

  const colors = ['#ffe14d', '#ff6e26', '#00f2ff'];
  for (let i = 0; i < 3; i++) {
    const yBase = 128 + i * 146;
    ctx.strokeStyle = colors[i];
    ctx.lineWidth = 34;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(44, yBase + 62);
    ctx.lineTo(128, yBase - 20);
    ctx.lineTo(212, yBase + 62);
    ctx.stroke();

    // Inner white-hot core stripe
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(54, yBase + 54);
    ctx.lineTo(128, yBase - 14);
    ctx.lineTo(202, yBase + 54);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Vibrant yellow-and-white striped bouncy awning / taxi bounce pad texture ("BOING!").
 */
export function createAwningTexture(stripeColor: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const stripes = 8;
  const w = 512 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeColor : '#fffaf0';
    ctx.fillRect(i * w, 0, w, 512);
    // Fabric pleat shading
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(i * w, 0, 6, 512);
  }

  // Crisp circular emblem badge
  ctx.fillStyle = '#151822';
  ctx.beginPath();
  ctx.arc(256, 256, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffbe0b';
  ctx.lineWidth = 12;
  ctx.stroke();

  ctx.fillStyle = '#ffbe0b';
  ctx.font = '700 46px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BOING', 256, 258);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Classic yellow cab side body texture with bold black-and-white checker stripe.
 */
export function createTaxiSideTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#ffbe0b';
  ctx.fillRect(0, 0, 512, 128);

  // Subtle lower body shadow line
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, 108, 512, 20);

  // Iconic checkerboard stripe
  const sq = 16;
  for (let row = 0; row < 2; row++) {
    for (let x = 0; x < 512; x += sq) {
      ctx.fillStyle = (x / sq + row) % 2 === 0 ? '#151822' : '#fffaf0';
      ctx.fillRect(x, 46 + row * sq, sq, sq);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Corrugated shipping container / truck box texture with realistic stamped ribs & badge.
 */
export function createContainerTexture(baseHex: string, label: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 256);

  // Corrugated vertical ribs with highlight & shadow bevel
  for (let x = 0; x < 512; x += 22) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(x, 0, 7, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x + 7, 0, 4, 256);
  }

  // Dark steel corner rail trim top & bottom
  ctx.fillStyle = 'rgba(18, 22, 32, 0.55)';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 240, 512, 16);

  // Stenciled cargo banner plate
  ctx.fillStyle = 'rgba(16, 20, 30, 0.72)';
  ctx.fillRect(58, 86, 396, 84);
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(58, 86, 396, 84);

  ctx.fillStyle = '#fffaf0';
  ctx.font = '700 40px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 129);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * High-resolution 1024x1024 PBR storefront & apartment facade texture set:
 * - Albedo: crisp architectural windows with mullions, blinds, sills, stucco texture, & neon sign box
 * - RoughnessMap: mirror-like glossy glass windows (reflecting golden coastal IBL!) vs matte plaster walls
 * - EmissiveMap: warm sunlit shop display interiors & glowing colorful neon shop signage
 */
export function createBuildingFacadeTextures(
  wallHex: string,
  accentHex: string,
  shopName: string
): BuildingFacadeTextureSet {
  const S = 1024;
  const OUT = 512;
  const [albedoC, ctx] = makeCanvas(OUT, OUT);
  const [roughC, rCtx] = makeCanvas(OUT, OUT);
  const [emissC, eCtx] = makeCanvas(OUT, OUT);
  ctx.scale(0.5, 0.5);
  rCtx.scale(0.5, 0.5);
  eCtx.scale(0.5, 0.5);

  // Base wall plaster
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#d8d8d8'; // matte painted plaster (~0.85 roughness)
  rCtx.fillRect(0, 0, S, S);
  eCtx.fillStyle = '#000000'; // non-emissive wall
  eCtx.fillRect(0, 0, S, S);

  // Subtle architectural panel lines & plaster micro-grain
  ctx.strokeStyle = 'rgba(20, 24, 34, 0.09)';
  ctx.lineWidth = 3;
  for (let y = 0; y < S; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(20,24,34,0.05)';
    ctx.fillRect(Math.random() * S, Math.random() * S, 4, 4);
  }

  // Architectural cornice top trim
  ctx.fillStyle = '#fff8ec';
  ctx.fillRect(0, 0, S, 26);
  ctx.fillStyle = 'rgba(18, 22, 32, 0.22)';
  ctx.fillRect(0, 26, S, 10);

  // 2 rows x 3 cols sculpted upper apartment windows with mullions, sills & glossy IBL glass!
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const wx = 86 + col * 304;
      const wy = 78 + row * 244;
      const ww = 216;
      const wh = 166;

      // Recessed dark window frame & shadow
      ctx.fillStyle = '#182132';
      ctx.fillRect(wx - 10, wy - 10, ww + 20, wh + 20);

      // Sky-tinted reflective window pane
      const grad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
      grad.addColorStop(0, '#8ae5ff');
      grad.addColorStop(0.48, '#2d6fa8');
      grad.addColorStop(1, '#ffd09c');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);

      // Glossy glass roughness (~0.08 -> reflects golden coastal PMREM sky!)
      rCtx.fillStyle = '#161616';
      rCtx.fillRect(wx, wy, ww, wh);

      // Warm lit interior accent in select windows
      if ((row + col) % 2 === 0) {
        eCtx.fillStyle = '#3b2c1a';
        eCtx.fillRect(wx + 8, wy + wh * 0.45, ww - 16, wh * 0.48);
      }

      // Stylized diagonal glass glint
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.beginPath();
      ctx.moveTo(wx + 24, wy);
      ctx.lineTo(wx + 78, wy);
      ctx.lineTo(wx + 18, wy + wh);
      ctx.lineTo(wx, wy + wh);
      ctx.closePath();
      ctx.fill();

      // Window mullions (crossbars)
      ctx.fillStyle = '#1d273b';
      ctx.fillRect(wx + ww * 0.5 - 4, wy, 8, wh);
      ctx.fillRect(wx, wy + wh * 0.56, ww, 7);

      // Concrete projecting windowsill below each window
      ctx.fillStyle = '#fff7e8';
      ctx.fillRect(wx - 16, wy + wh + 6, ww + 32, 16);
      ctx.fillStyle = 'rgba(20, 24, 34, 0.22)';
      ctx.fillRect(wx - 16, wy + wh + 22, ww + 32, 8);
    }
  }

  // --- Bold Neon Storefront Signboard (centered with generous margins so text never clips!) ---
  ctx.fillStyle = '#141824';
  ctx.fillRect(48, 578, 928, 134);
  // Colored neon accent frame
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(56, 586, 912, 118);

  // Accent bars
  ctx.fillStyle = accentHex;
  ctx.fillRect(58, 588, 28, 114);
  ctx.fillRect(938, 588, 28, 114);

  // Subtle glowing neon signage on emissiveMap!
  eCtx.strokeStyle = accentHex;
  eCtx.lineWidth = 8;
  eCtx.strokeRect(56, 586, 912, 118);

  ctx.fillStyle = '#fffaf0';
  ctx.font = '700 62px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shopName, 512, 646);

  eCtx.fillStyle = '#d8d4c8';
  eCtx.font = '700 62px "Space Grotesk", sans-serif';
  eCtx.textAlign = 'center';
  eCtx.textBaseline = 'middle';
  eCtx.fillText(shopName, 512, 646);

  // --- Warm Lit Ground-Floor Shopfront Window & Entry Door ---
  ctx.fillStyle = '#1a2030';
  ctx.fillRect(58, 744, 908, 280);

  const shopGrad = ctx.createLinearGradient(58, 760, 58, 1024);
  shopGrad.addColorStop(0, '#fff0c4');
  shopGrad.addColorStop(0.55, '#ffb76b');
  shopGrad.addColorStop(1, '#e86f4c');
  ctx.fillStyle = shopGrad;
  ctx.fillRect(82, 768, 592, 256);

  // Glass reflection on shop window + cozy warm glow!
  rCtx.fillStyle = '#1c1c1c';
  rCtx.fillRect(82, 768, 592, 256);
  eCtx.fillStyle = '#6e4c28';
  eCtx.fillRect(82, 768, 592, 256);

  // Shop window reflection streak & mullions
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.beginPath();
  ctx.moveTo(140, 768);
  ctx.lineTo(230, 768);
  ctx.lineTo(120, 1024);
  ctx.lineTo(82, 1024);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1a2030';
  ctx.fillRect(374, 768, 12, 256);

  // Colored boutique entry door on right
  ctx.fillStyle = accentHex;
  ctx.fillRect(704, 768, 236, 256);
  ctx.fillStyle = '#182030';
  ctx.fillRect(732, 796, 180, 118);
  ctx.fillStyle = '#ffe5a8';
  ctx.fillRect(742, 806, 160, 98);
  eCtx.fillStyle = '#5c4224';
  eCtx.fillRect(742, 806, 160, 98);
  // Chrome door handle
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(720, 932, 14, 42);

  const wrap = (c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };

  return {
    map: wrap(albedoC, true),
    roughnessMap: wrap(roughC, false),
    emissiveMap: wrap(emissC, true),
  };
}

/**
 * Ultra-sharp 1024x256 (4:1 aspect!) race archway / checkpoint / finish billboard texture.
 * Matches wide 12.8 x 2.6 archway boards with zero horizontal stretching!
 */
export function createBillboardTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  checkered = false
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 256);

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 1024, 256);

  // Subtle racing carbon dot pattern
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  for (let y = 16; y < 240; y += 18) {
    for (let x = 16; x < 1008; x += 18) {
      ctx.fillRect(x, y, 4, 4);
    }
  }

  if (checkered) {
    const sq = 32;
    for (let x = 0; x < 1024; x += sq) {
      ctx.fillStyle = (x / sq) % 2 === 0 ? '#fffaf0' : '#141722';
      ctx.fillRect(x, 0, sq, 30);
      ctx.fillStyle = (x / sq) % 2 === 1 ? '#fffaf0' : '#141722';
      ctx.fillRect(x, 226, sq, 30);
    }
  } else {
    // Dynamic racing slash accents on both ends
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(190, 0);
    ctx.lineTo(132, 256);
    ctx.lineTo(0, 256);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 250, 240, 0.16)';
    ctx.beginPath();
    ctx.moveTo(206, 0);
    ctx.lineTo(234, 0);
    ctx.lineTo(176, 256);
    ctx.lineTo(148, 256);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(960, 0);
    ctx.lineTo(1024, 0);
    ctx.lineTo(1024, 256);
    ctx.lineTo(902, 256);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = '#fffaf0';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 1004, 236);

  ctx.fillStyle = '#fffaf0';
  ctx.font = '700 78px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 106);

  ctx.fillStyle = '#ffbe0b';
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, 512, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Soft Gaussian radial contact shadow blob placed directly beneath the skateboard.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10, 12, 20, 0.62)');
  grad.addColorStop(0.5, 'rgba(10, 12, 20, 0.28)');
  grad.addColorStop(1, 'rgba(10, 12, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * Fine matte-black skateboard grip tape with crisp nose indicator stripe.
 */
export function createGripTapeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const v = 22 + Math.floor(Math.random() * 42);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(x, y, 1.4, 1.4);
  }

  ctx.fillStyle = '#ff5a1f';
  ctx.fillRect(0, 126, 256, 12);
  ctx.fillStyle = '#00d2df';
  ctx.fillRect(0, 142, 256, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Custom street-art skateboard deck bottom graphic ("KICKFLOW").
 */
export function createDeckGraphicTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);

  ctx.fillStyle = '#fff7e8';
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = '#151823';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(256, 0);
  ctx.lineTo(256, 175);
  ctx.lineTo(0, 240);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ff4d24';
  ctx.beginPath();
  ctx.arc(128, 245, 76, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#00c8d7';
  ctx.beginPath();
  ctx.moveTo(0, 340);
  ctx.lineTo(256, 285);
  ctx.lineTo(256, 410);
  ctx.lineTo(0, 465);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#151823';
  ctx.fillRect(28, 226, 200, 10);
  ctx.fillRect(28, 244, 200, 6);
  ctx.fillRect(28, 258, 200, 4);

  ctx.save();
  ctx.translate(128, 108);
  ctx.fillStyle = '#fff7e8';
  ctx.font = '700 28px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KICKFLOW', 0, 0);
  ctx.fillStyle = '#ffbe0b';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('SOLAR HILLS // GP', 0, 22);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
