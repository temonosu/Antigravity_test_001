import * as THREE from 'three';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Warm architectural skatepark concrete with subtle aggregate grain,
 * expansion joint tiles, and realistic skateboard wheel scuff marks.
 */
export function createConcreteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  // Warm sun-baked light concrete base
  ctx.fillStyle = '#c8c3b8';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tonal patches
  for (let i = 0; i < 65; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 24 + Math.random() * 75;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const bright = Math.random() > 0.5;
    g.addColorStop(0, bright ? 'rgba(255,250,242,0.08)' : 'rgba(92,86,78,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine mineral aggregate speckle
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = Math.random() > 0.85 ? 2 : 1;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(60,56,52,0.14)';
    ctx.fillRect(x, y, s, s);
  }

  // Expansion joint grooves (2x2 slab grid)
  ctx.strokeStyle = 'rgba(72, 67, 60, 0.36)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 252, 245, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 258);
  ctx.lineTo(512, 258);
  ctx.moveTo(258, 0);
  ctx.lineTo(258, 512);
  ctx.stroke();

  // Subtle curved wheel skid marks
  ctx.strokeStyle = 'rgba(55, 50, 46, 0.1)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 10; i++) {
    const sx = Math.random() * 440 + 30;
    const sy = Math.random() * 440 + 30;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + 28, sy - 14, sx + 55, sy + 10);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Darker architectural concrete for ramps, funboxes, and hubba ledges.
 */
export function createRampConcreteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#aba59a';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(50,46,42,0.12)';
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // Formwork seams
  ctx.strokeStyle = 'rgba(58, 54, 48, 0.25)';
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
 * Fine matte-black skateboard grip tape with subtle nose indicator stripe.
 */
export function createGripTapeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 256, 512);

  // Silicon-carbide grit sparkle
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const v = 22 + Math.floor(Math.random() * 42);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(x, y, 1.4, 1.4);
  }

  // Crisp nose-side cut-out stripe showing maple/orange accent
  ctx.fillStyle = '#ff5a1f';
  ctx.fillRect(0, 126, 256, 12);
  ctx.fillStyle = '#f5f0e4';
  ctx.fillRect(0, 142, 256, 4);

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

  // Warm cream base
  ctx.fillStyle = '#f4ede0';
  ctx.fillRect(0, 0, 256, 512);

  // Bold diagonal color-block stripes
  ctx.fillStyle = '#16181f';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(256, 0);
  ctx.lineTo(256, 175);
  ctx.lineTo(0, 240);
  ctx.closePath();
  ctx.fill();

  // Rising sunset disc
  ctx.fillStyle = '#ff5a1f';
  ctx.beginPath();
  ctx.arc(128, 245, 76, 0, Math.PI * 2);
  ctx.fill();

  // Offset teal geometric wedge
  ctx.fillStyle = '#1c8c8a';
  ctx.beginPath();
  ctx.moveTo(0, 340);
  ctx.lineTo(256, 285);
  ctx.lineTo(256, 410);
  ctx.lineTo(0, 465);
  ctx.closePath();
  ctx.fill();

  // Horizontal street-zine bars
  ctx.fillStyle = '#16181f';
  ctx.fillRect(28, 226, 200, 10);
  ctx.fillRect(28, 244, 200, 6);
  ctx.fillRect(28, 258, 200, 4);

  // Subtle maple wear scuffs near center & tail
  ctx.fillStyle = 'rgba(218, 184, 134, 0.35)';
  ctx.fillRect(88, 210, 80, 90);

  // Crisp graphic typography
  ctx.save();
  ctx.translate(128, 108);
  ctx.fillStyle = '#f4ede0';
  ctx.font = '700 28px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KICKFLOW', 0, 0);
  ctx.fillStyle = '#ff5a1f';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('7-PLY MAPLE // 8.25"', 0, 22);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Stylized street mural wall texture for the skatepark perimeter backdrop.
 */
export function createMuralWallTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 256);

  ctx.fillStyle = '#262529';
  ctx.fillRect(0, 0, 1024, 256);

  // Concrete wall panel joints
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let x = 0; x < 1024; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  // Bold geometric mural ribbons (warm terracotta, ochre, cream, slate teal)
  const ribbons = [
    { color: '#ff5a1f', y: 150, h: 46 },
    { color: '#f2b84b', y: 112, h: 24 },
    { color: '#1c8c8a', y: 196, h: 26 },
  ];
  for (const r of ribbons) {
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.moveTo(0, r.y);
    for (let x = 0; x <= 1024; x += 128) {
      const wave = Math.sin((x / 1024) * Math.PI * 4) * 28;
      ctx.lineTo(x, r.y + wave);
    }
    for (let x = 1024; x >= 0; x -= 128) {
      const wave = Math.sin((x / 1024) * Math.PI * 4) * 28;
      ctx.lineTo(x, r.y + wave + r.h);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Stencil plaza typography
  ctx.fillStyle = 'rgba(247, 244, 236, 0.88)';
  ctx.font = '700 44px "Space Grotesk", sans-serif';
  ctx.fillText('SOLAR PLAZA // 01', 48, 86);
  ctx.fillText('NO SCOOTERS', 640, 86);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(6, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
