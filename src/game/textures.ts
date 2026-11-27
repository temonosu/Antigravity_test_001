import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Downhill city avenue asphalt with turquoise bike lanes, crisp white curbs,
 * and bold marigold dashed center lines (tiles continuously along the winding road!).
 */
export function createCityRoadTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  // Sidewalks on outer edges (left 0..70, right 442..512)
  ctx.fillStyle = '#e8e2d5';
  ctx.fillRect(0, 0, 512, 512);

  // Sidewalk tile seams
  ctx.strokeStyle = 'rgba(70, 76, 90, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 512; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(72, y);
    ctx.moveTo(440, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Painted turquoise bike lane stripes bordering the street
  ctx.fillStyle = '#00b4c8';
  ctx.fillRect(68, 0, 38, 512);
  ctx.fillRect(406, 0, 38, 512);

  // Crisp white curb/lane edge lines
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(106, 0, 8, 512);
  ctx.fillRect(398, 0, 8, 512);

  // Clean sunlit urban charcoal asphalt
  ctx.fillStyle = '#2d3340';
  ctx.fillRect(114, 0, 284, 512);

  // Subtle asphalt aggregate texture
  for (let i = 0; i < 3000; i++) {
    const x = 114 + Math.random() * 284;
    const y = Math.random() * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(10,12,18,0.12)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Bold marigold yellow dashed center line
  ctx.fillStyle = '#ffbe0b';
  ctx.fillRect(250, 36, 12, 180);
  ctx.fillRect(250, 292, 12, 180);

  // Subtle dashed inner lane dividers
  ctx.fillStyle = 'rgba(255, 250, 240, 0.35)';
  for (const lx of [182, 326]) {
    ctx.fillRect(lx, 64, 4, 110);
    ctx.fillRect(lx, 320, 4, 110);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Electric Coral / Safety Orange Urban Launch Ramp texture:
 * Looks like a construction steel plate / roadwork ramp / truck tailgate
 * with unmistakable upward-pointing hazard chevrons ("JUMP HERE!").
 */
export function createUrbanRampTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);

  // Bright electric coral steel plate base
  ctx.fillStyle = '#ff5226';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle diamond-plate metal grip dots
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  for (let y = 16; y < 512; y += 24) {
    for (let x = 16; x < 256; x += 24) {
      ctx.fillRect(x, y, 4, 4);
    }
  }

  // Bold dark-charcoal & yellow hazard stripes on left/right edges
  ctx.fillStyle = '#181b24';
  ctx.fillRect(0, 0, 26, 512);
  ctx.fillRect(230, 0, 26, 512);
  ctx.fillStyle = '#ffbe0b';
  for (let y = -32; y < 540; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(26, y + 18);
    ctx.lineTo(26, y + 36);
    ctx.lineTo(0, y + 18);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(230, y);
    ctx.lineTo(256, y + 18);
    ctx.lineTo(256, y + 36);
    ctx.lineTo(230, y + 18);
    ctx.closePath();
    ctx.fill();
  }

  // Crisp upward cream launch arrows
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.92)';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const cy of [150, 350]) {
    ctx.beginPath();
    ctx.moveTo(64, cy + 44);
    ctx.lineTo(128, cy - 22);
    ctx.lineTo(192, cy + 44);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Glowing electric coral chevron turbo boost pad texture.
 */
export function createBoostPadTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);

  ctx.fillStyle = '#181b26';
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = '#ff4d24';
  ctx.fillRect(0, 0, 18, 512);
  ctx.fillRect(238, 0, 18, 512);

  const colors = ['#ffbe0b', '#ff6a26', '#00e5ff'];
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
  const [canvas, ctx] = makeCanvas(256, 256);
  const stripes = 8;
  const w = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeColor : '#fffaf0';
    ctx.fillRect(i * w, 0, w, 256);
  }
  ctx.fillStyle = '#151822';
  ctx.beginPath();
  ctx.arc(128, 128, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffbe0b';
  ctx.lineWidth = 6;
  ctx.stroke();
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
 * Corrugated shipping container / overpass wall texture.
 */
export function createContainerTexture(baseHex: string, label: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 256);

  // Corrugated vertical ribs
  for (let x = 0; x < 512; x += 24) {
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, 0, 8, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x + 8, 0, 4, 256);
  }

  ctx.fillStyle = 'rgba(255, 250, 240, 0.9)';
  ctx.font = '700 42px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 128);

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

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(20,24,34,0.08)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 512; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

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

  ctx.fillStyle = '#161923';
  ctx.fillRect(22, 294, 468, 66);
  ctx.fillStyle = accentHex;
  ctx.fillRect(22, 294, 16, 66);
  ctx.fillRect(474, 294, 16, 66);

  ctx.fillStyle = '#fffaf0';
  ctx.font = '700 32px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shopName, 256, 328);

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
 * Bold neon city archway / checkpoint / finish billboard texture.
 */
export function createBillboardTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  checkered = false
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 256);

  if (checkered) {
    const sq = 32;
    for (let y = 0; y < 44; y += sq) {
      for (let x = 0; x < 512; x += sq) {
        ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#fffaf0' : '#141722';
        ctx.fillRect(x, 0, sq, 28);
        ctx.fillRect(x, 228, sq, 28);
      }
    }
  } else {
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(135, 0);
    ctx.lineTo(82, 256);
    ctx.lineTo(0, 256);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = '#fffaf0';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = '#fffaf0';
  ctx.font = '700 44px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, checkered ? 256 : 292, 108);

  ctx.fillStyle = '#ffbe0b';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, checkered ? 256 : 292, 174);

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
  ctx.fillText('SOLAR HILLS // GP', 0, 22);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
