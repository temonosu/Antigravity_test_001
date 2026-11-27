import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Clean sunlit coastal urban terrazzo plaza concrete with subtle warm grid & aggregate.
 */
export function createConcreteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#ddd7cc';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle pastel terrazzo stone speckles
  const speckColors = [
    'rgba(255,255,255,0.22)',
    'rgba(70,76,88,0.14)',
    'rgba(255,90,40,0.09)',
    'rgba(0,190,205,0.09)',
  ];
  for (let i = 0; i < 4200; i++) {
    ctx.fillStyle = speckColors[i % speckColors.length];
    const s = i % 9 === 0 ? 2.2 : 1.3;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, s, s);
  }

  // Crisp architectural paving joints
  ctx.strokeStyle = 'rgba(65, 72, 84, 0.25)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Crisp bright skatepark ramp concrete with subtle painted teal/coral architectural stripes.
 */
export function createRampConcreteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#ece6da';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(60,64,74,0.08)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5);
  }

  // Subtle architectural formwork seams
  ctx.strokeStyle = 'rgba(72, 78, 92, 0.18)';
  ctx.lineWidth = 2;
  for (let y = 128; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Glowing electric coral chevron turbo boost pad texture.
 */
export function createBoostPadTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);

  ctx.fillStyle = '#1b1d26';
  ctx.fillRect(0, 0, 256, 512);

  // Side glowing borders
  ctx.fillStyle = '#ff4d24';
  ctx.fillRect(0, 0, 18, 512);
  ctx.fillRect(238, 0, 18, 512);

  // Triple forward-pointing chevrons (pointing toward -V / top of texture)
  const colors = ['#ffbe0b', '#ff6a26', '#ff3b5c'];
  for (let i = 0; i < 3; i++) {
    const yBase = 135 + i * 145;
    ctx.strokeStyle = colors[i];
    ctx.lineWidth = 30;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(46, yBase + 62);
    ctx.lineTo(128, yBase - 18);
    ctx.lineTo(210, yBase + 62);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Vibrant striped shop awning texture for bouncy jump pads.
 */
export function createAwningTexture(stripeColor: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const stripes = 8;
  const w = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeColor : '#fffaf0';
    ctx.fillRect(i * w, 0, w, 256);
  }
  // Bouncy target star badge in center
  ctx.fillStyle = '#14161e';
  ctx.beginPath();
  ctx.arc(128, 128, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffbe0b';
  ctx.font = '700 22px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BOING', 128, 129);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Colorful pop-art storefront & apartment window facade texture.
 */
export function createBuildingFacadeTexture(
  wallHex: string,
  accentHex: string,
  shopName: string
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  // Main painted stucco/tile facade
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural tile lines
  ctx.strokeStyle = 'rgba(20,24,34,0.08)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 512; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Upper floor modern windows with sunny sky reflections
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const wx = 44 + col * 150;
      const wy = 44 + row * 124;
      ctx.fillStyle = '#1b2436';
      ctx.fillRect(wx - 4, wy - 4, 108, 84);
      const grad = ctx.createLinearGradient(wx, wy, wx + 100, wy + 76);
      grad.addColorStop(0, '#72ddf7');
      grad.addColorStop(0.55, '#3b82b8');
      grad.addColorStop(1, '#ffd29d');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, 100, 76);

      // Diagonal glass shine
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.moveTo(wx + 12, wy);
      ctx.lineTo(wx + 42, wy);
      ctx.lineTo(wx + 10, wy + 76);
      ctx.lineTo(wx, wy + 76);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Vibrant shop signboard band
  ctx.fillStyle = '#161923';
  ctx.fillRect(22, 294, 468, 66);
  ctx.fillStyle = accentHex;
  ctx.fillRect(22, 294, 16, 66);
  ctx.fillRect(474, 294, 16, 66);

  ctx.fillStyle = '#fffaf0';
  ctx.font = '700 34px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shopName, 256, 328);

  // Ground-floor glowing storefront glass showcase
  ctx.fillStyle = '#1d2230';
  ctx.fillRect(34, 380, 444, 132);
  const shopGrad = ctx.createLinearGradient(34, 380, 34, 512);
  shopGrad.addColorStop(0, '#ffe8b8');
  shopGrad.addColorStop(1, '#ff9a62');
  ctx.fillStyle = shopGrad;
  ctx.fillRect(46, 392, 290, 120);
  ctx.fillStyle = accentHex;
  ctx.fillRect(356, 392, 110, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Bold pop-art neon city billboard texture.
 */
export function createBillboardTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 256);

  // Graphic pop diagonal accent
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(145, 0);
  ctx.lineTo(90, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();

  // Outer crisp frame
  ctx.strokeStyle = '#fffaf0';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 232);

  ctx.fillStyle = '#fffaf0';
  ctx.font = '700 44px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 292, 108);

  ctx.fillStyle = '#ffbe0b';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, 292, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
  ctx.fillText('SOLAR DISTRICT // 01', 0, 22);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Vibrant pop-art street mural wall texture for city borders.
 */
export function createMuralWallTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 256);

  ctx.fillStyle = '#1d2233';
  ctx.fillRect(0, 0, 1024, 256);

  const ribbons = [
    { color: '#ff4d24', y: 146, h: 46 },
    { color: '#ffbe0b', y: 106, h: 28 },
    { color: '#00c8d7', y: 196, h: 30 },
  ];
  for (const r of ribbons) {
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.moveTo(0, r.y);
    for (let x = 0; x <= 1024; x += 128) {
      const wave = Math.sin((x / 1024) * Math.PI * 4) * 24;
      ctx.lineTo(x, r.y + wave);
    }
    for (let x = 1024; x >= 0; x -= 128) {
      const wave = Math.sin((x / 1024) * Math.PI * 4) * 24;
      ctx.lineTo(x, r.y + wave + r.h);
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#fffaf0';
  ctx.font = '700 44px "Space Grotesk", sans-serif';
  ctx.fillText('SOLAR DISTRICT // 01', 42, 82);
  ctx.fillText('FREE SKATE CITY', 610, 82);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(8, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
