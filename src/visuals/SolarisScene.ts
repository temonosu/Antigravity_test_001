import * as THREE from 'three';
import type { SceneUpdateContext } from '../types';
import type { VisualScene } from './VisualScene';
import {
  SOLARIS_CORE_FRAG,
  SOLARIS_CORE_VERT,
  SOLARIS_PARTICLES_FRAG,
  SOLARIS_PARTICLES_VERT,
  SOLARIS_RING_FRAG,
  SOLARIS_RING_VERT,
} from '../shaders/solarisCore.glsl';

interface CameraPreset {
  radius: number;
  elevation: number;
  speedMult: number;
  fov: number;
}

const CAMERA_PRESETS: CameraPreset[] = [
  { radius: 10.2, elevation: 1.6, speedMult: 1.0, fov: 50 },
  { radius: 7.2, elevation: -1.8, speedMult: 1.45, fov: 56 },
  { radius: 12.6, elevation: 4.5, speedMult: -0.8, fov: 46 },
  { radius: 8.0, elevation: 0.2, speedMult: 1.8, fov: 62 },
];

export class SolarisScene implements VisualScene {
  public readonly id = 'solaris' as const;
  public readonly label = '01 SOLARIS CORE';
  public readonly group = new THREE.Group();

  private coreMat: THREE.ShaderMaterial;
  private coreMesh: THREE.Mesh;
  private cageMesh: THREE.LineSegments;
  private cageMat: THREE.LineBasicMaterial;

  private ringMats: THREE.ShaderMaterial[] = [];
  private ringMeshes: THREE.LineLoop[] = [];

  private particleMat: THREE.ShaderMaterial;
  private particlePoints: THREE.Points;

  private monoliths: THREE.InstancedMesh;
  private monolithMat: THREE.MeshStandardMaterial;
  private readonly monolithCount = 24;
  private readonly dummy = new THREE.Object3D();

  private presetIndex = 0;
  private camAngle = 0;
  private currentRadius = 10.2;
  private currentElevation = 1.6;

  constructor(audioTexture: THREE.DataTexture) {
    // 1. High-subdivision liquid audio-deformed core
    const coreGeo = new THREE.IcosahedronGeometry(1.75, 56);
    this.coreMat = new THREE.ShaderMaterial({
      vertexShader: SOLARIS_CORE_VERT,
      fragmentShader: SOLARIS_CORE_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSub: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uHigh: { value: 0 },
        uBeatPulse: { value: 0 },
        uAudioTexture: { value: audioTexture },
        uColorPrimary: { value: new THREE.Color('#ff8c24') },
        uColorSecondary: { value: new THREE.Color('#d9381e') },
        uColorAccent: { value: new THREE.Color('#fff1d6') },
        uColorBg: { value: new THREE.Color('#050506') },
      },
    });
    this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
    this.group.add(this.coreMesh);

    // 2. Sculptural geodesic outer wireframe cage
    const cageGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(3.35, 1));
    this.cageMat = new THREE.LineBasicMaterial({
      color: '#ff8c24',
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
    });
    this.cageMesh = new THREE.LineSegments(cageGeo, this.cageMat);
    this.group.add(this.cageMesh);

    // 3. Concentric audio-waveform orbital rings
    const ringConfigs = [
      { radius: 4.1, tiltX: Math.PI * 0.44, tiltY: 0.25 },
      { radius: 5.0, tiltX: -Math.PI * 0.38, tiltY: -0.55 },
      { radius: 6.0, tiltX: Math.PI * 0.18, tiltY: 0.85 },
    ];
    ringConfigs.forEach((cfg, idx) => {
      const segs = 256;
      const pts: number[] = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(Math.cos(a) * cfg.radius, Math.sin(a) * cfg.radius, 0);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));

      const mat = new THREE.ShaderMaterial({
        vertexShader: SOLARIS_RING_VERT,
        fragmentShader: SOLARIS_RING_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uRingIndex: { value: idx },
          uBass: { value: 0 },
          uMid: { value: 0 },
          uBeatPulse: { value: 0 },
          uAudioTexture: { value: audioTexture },
          uColorPrimary: { value: new THREE.Color('#ff8c24') },
          uColorSecondary: { value: new THREE.Color('#d9381e') },
          uColorAccent: { value: new THREE.Color('#fff1d6') },
        },
      });
      const loop = new THREE.LineLoop(geo, mat);
      loop.rotation.set(cfg.tiltX, cfg.tiltY, 0);
      this.ringMats.push(mat);
      this.ringMeshes.push(loop);
      this.group.add(loop);
    });

    // 4. 20,000 GPU-driven vortex particles
    const count = 20000;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const radii = new Float32Array(count);
    const angles = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const r = 3.2 + Math.pow(Math.random(), 1.4) * 11.5;
      const theta = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * 9.5 * (0.4 + (r / 15) * 0.8);
      positions[i * 3] = Math.cos(theta) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(theta) * r;

      seeds[i] = Math.random();
      radii[i] = r;
      angles[i] = theta;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    particleGeo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
    particleGeo.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));

    this.particleMat = new THREE.ShaderMaterial({
      vertexShader: SOLARIS_PARTICLES_VERT,
      fragmentShader: SOLARIS_PARTICLES_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uHigh: { value: 0 },
        uBeatPulse: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uAudioTexture: { value: audioTexture },
        uColorPrimary: { value: new THREE.Color('#ff8c24') },
        uColorSecondary: { value: new THREE.Color('#d9381e') },
        uColorAccent: { value: new THREE.Color('#fff1d6') },
      },
    });
    this.particlePoints = new THREE.Points(particleGeo, this.particleMat);
    this.group.add(this.particlePoints);

    // 5. Instanced orbiting obsidian prism monoliths
    const monoGeo = new THREE.OctahedronGeometry(0.28, 0);
    monoGeo.scale(0.55, 2.4, 0.55);
    this.monolithMat = new THREE.MeshStandardMaterial({
      color: '#111114',
      emissive: '#ff8c24',
      emissiveIntensity: 0.75,
      metalness: 0.85,
      roughness: 0.2,
    });
    this.monoliths = new THREE.InstancedMesh(monoGeo, this.monolithMat, this.monolithCount);
    this.group.add(this.monoliths);

    // Subtle scene lights for metallic monolith glints
    const pointLight = new THREE.PointLight('#ffffff', 22, 30);
    pointLight.position.set(0, 0, 0);
    this.group.add(pointLight);
  }

  public triggerCameraCut(): void {
    this.presetIndex = (this.presetIndex + 1) % CAMERA_PRESETS.length;
    this.camAngle += 1.05;
  }

  public resize(_width: number, _height: number, pixelRatio: number): void {
    this.particleMat.uniforms.uPixelRatio.value = pixelRatio;
  }

  public update(ctx: SceneUpdateContext, camera: THREE.PerspectiveCamera): void {
    const { time, delta, audio, palette, params, pointer } = ctx;

    // Update core uniforms
    const cu = this.coreMat.uniforms;
    cu.uTime.value = time;
    cu.uSub.value = audio.sub;
    cu.uBass.value = audio.bass;
    cu.uMid.value = audio.mid;
    cu.uHigh.value = audio.high;
    cu.uBeatPulse.value = audio.beatPulse;
    cu.uColorPrimary.value.copy(palette.primary);
    cu.uColorSecondary.value.copy(palette.secondary);
    cu.uColorAccent.value.copy(palette.accent);
    cu.uColorBg.value.copy(palette.bg);

    this.coreMesh.rotation.y += delta * (0.18 + audio.mid * 0.45);
    this.coreMesh.rotation.x = Math.sin(time * 0.25) * 0.25;

    // Geodesic outer cage
    this.cageMat.color.copy(palette.primary);
    this.cageMat.opacity = 0.16 + audio.beatPulse * 0.34 + audio.high * 0.22;
    const cageScale = 1.0 + audio.bass * 0.22 + audio.beatPulse * 0.14;
    this.cageMesh.scale.setScalar(cageScale);
    this.cageMesh.rotation.y -= delta * (0.24 + audio.high * 0.5);
    this.cageMesh.rotation.z += delta * 0.14;

    // Harmonic rings
    this.ringMats.forEach((mat, i) => {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uBass.value = audio.bass;
      mat.uniforms.uMid.value = audio.mid;
      mat.uniforms.uBeatPulse.value = audio.beatPulse;
      mat.uniforms.uColorPrimary.value.copy(palette.primary);
      mat.uniforms.uColorSecondary.value.copy(palette.secondary);
      mat.uniforms.uColorAccent.value.copy(palette.accent);

      const mesh = this.ringMeshes[i];
      mesh.rotation.z += delta * (0.18 + i * 0.09) * (i % 2 === 0 ? 1 : -1);
      mesh.rotation.x += delta * 0.06 * (audio.mid + 0.3);
    });

    // GPU particle field
    const pu = this.particleMat.uniforms;
    pu.uTime.value = time;
    pu.uBass.value = audio.bass;
    pu.uMid.value = audio.mid;
    pu.uHigh.value = audio.high;
    pu.uBeatPulse.value = audio.beatPulse;
    pu.uColorPrimary.value.copy(palette.primary);
    pu.uColorSecondary.value.copy(palette.secondary);
    pu.uColorAccent.value.copy(palette.accent);

    // Orbiting obsidian monoliths
    this.monolithMat.emissive.copy(palette.primary);
    this.monolithMat.emissiveIntensity = 0.45 + audio.beatPulse * 1.4;
    for (let i = 0; i < this.monolithCount; i++) {
      const a = (i / this.monolithCount) * Math.PI * 2 + time * 0.16 * (i % 2 === 0 ? 1 : -0.7);
      const r = 6.8 + (i % 3) * 1.65 + audio.bass * 0.9;
      const y = Math.sin(time * 0.7 + i * 1.3) * 2.6;

      this.dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      this.dummy.lookAt(0, 0, 0);
      this.dummy.rotateZ(time * 0.4 + i);
      const s = 0.75 + audio.beatPulse * 0.5 + (i % 4) * 0.18;
      this.dummy.scale.set(s, s * (1.0 + audio.mid * 0.9), s);
      this.dummy.updateMatrix();
      this.monoliths.setMatrixAt(i, this.dummy.matrix);
    }
    this.monoliths.instanceMatrix.needsUpdate = true;

    // Smooth camera choreography
    const preset = CAMERA_PRESETS[this.presetIndex];
    this.camAngle += delta * 0.24 * params.cameraSpeed * preset.speedMult;
    this.currentRadius += (preset.radius - audio.beatPulse * 0.55 - this.currentRadius) * Math.min(1, delta * 3.5);
    this.currentElevation += (preset.elevation + pointer.y * 2.4 - this.currentElevation) * Math.min(1, delta * 3.2);

    const camX = Math.cos(this.camAngle + pointer.x * 0.8) * this.currentRadius;
    const camZ = Math.sin(this.camAngle + pointer.x * 0.8) * this.currentRadius;
    camera.position.set(camX, this.currentElevation, camZ);
    camera.lookAt(0, 0, 0);

    const targetFov = preset.fov + audio.beatPulse * 3.2;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, delta * 6);
      camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    this.coreMesh.geometry.dispose();
    this.coreMat.dispose();
    this.cageMesh.geometry.dispose();
    this.cageMat.dispose();
    this.ringMeshes.forEach((m) => m.geometry.dispose());
    this.ringMats.forEach((m) => m.dispose());
    this.particlePoints.geometry.dispose();
    this.particleMat.dispose();
    this.monoliths.geometry.dispose();
    this.monolithMat.dispose();
  }
}
