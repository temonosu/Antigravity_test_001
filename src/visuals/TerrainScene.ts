import * as THREE from 'three';
import type { SceneUpdateContext } from '../types';
import type { VisualScene } from './VisualScene';
import {
  HORIZON_SUN_FRAG,
  HORIZON_SUN_VERT,
  TERRAIN_FRAG,
  TERRAIN_VERT,
} from '../shaders/cyberTerrain.glsl';

const HIST_WIDTH = 128;
const HIST_ROWS = 88;

export class TerrainScene implements VisualScene {
  public readonly id = 'terrain' as const;
  public readonly label = '03 SPECTRAL TERRAIN';
  public readonly group = new THREE.Group();

  private readonly historyData = new Uint8Array(HIST_WIDTH * HIST_ROWS * 4);
  private readonly historyTexture: THREE.DataTexture;

  private solidMat: THREE.ShaderMaterial;
  private wireMat: THREE.ShaderMaterial;
  private solidMesh: THREE.Mesh;
  private wireMesh: THREE.Mesh;

  private sunMat: THREE.ShaderMaterial;
  private sunMesh: THREE.Mesh;

  private emberGeo: THREE.BufferGeometry;
  private emberMat: THREE.PointsMaterial;
  private embers: THREE.Points;
  private readonly emberCount = 1200;

  private camMode = 0;
  private shiftAccum = 0;

  constructor(audioTexture: THREE.DataTexture) {
    // 1. Rolling FFT waterfall history texture
    this.historyTexture = new THREE.DataTexture(
      this.historyData,
      HIST_WIDTH,
      HIST_ROWS,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.historyTexture.minFilter = THREE.LinearFilter;
    this.historyTexture.magFilter = THREE.LinearFilter;
    this.historyTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.historyTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.historyTexture.needsUpdate = true;

    // 2. Dual-pass topographic canyon geometry
    const geo = new THREE.PlaneGeometry(46, 56, 128, 88);
    geo.rotateX(-Math.PI / 2);

    const makeUniforms = (wire: number) => ({
      uTime: { value: 0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uHigh: { value: 0 },
      uBeatPulse: { value: 0 },
      uHistoryTexture: { value: this.historyTexture },
      uColorBg: { value: new THREE.Color('#050506') },
      uColorPrimary: { value: new THREE.Color('#ff8c24') },
      uColorSecondary: { value: new THREE.Color('#d9381e') },
      uColorAccent: { value: new THREE.Color('#fff1d6') },
      uWireOverlay: { value: wire },
    });

    this.solidMat = new THREE.ShaderMaterial({
      vertexShader: TERRAIN_VERT,
      fragmentShader: TERRAIN_FRAG,
      uniforms: makeUniforms(0.0),
    });
    this.solidMesh = new THREE.Mesh(geo, this.solidMat);
    this.solidMesh.position.set(0, -3.2, -12);
    this.group.add(this.solidMesh);

    this.wireMat = new THREE.ShaderMaterial({
      vertexShader: TERRAIN_VERT,
      fragmentShader: TERRAIN_FRAG,
      wireframe: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: makeUniforms(1.0),
    });
    this.wireMesh = new THREE.Mesh(geo, this.wireMat);
    this.wireMesh.position.set(0, -3.14, -12);
    this.group.add(this.wireMesh);

    // 3. Horizon eclipse orb
    const sunGeo = new THREE.PlaneGeometry(24, 24);
    this.sunMat = new THREE.ShaderMaterial({
      vertexShader: HORIZON_SUN_VERT,
      fragmentShader: HORIZON_SUN_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uBeatPulse: { value: 0 },
        uColorPrimary: { value: new THREE.Color('#ff8c24') },
        uColorSecondary: { value: new THREE.Color('#d9381e') },
        uColorAccent: { value: new THREE.Color('#fff1d6') },
        uAudioTexture: { value: audioTexture },
      },
    });
    this.sunMesh = new THREE.Mesh(sunGeo, this.sunMat);
    this.sunMesh.position.set(0, 6.2, -41);
    this.group.add(this.sunMesh);

    // 4. Floating atmospheric embers
    const emberPos = new Float32Array(this.emberCount * 3);
    for (let i = 0; i < this.emberCount; i++) {
      emberPos[i * 3] = (Math.random() - 0.5) * 44;
      emberPos[i * 3 + 1] = -2 + Math.random() * 14;
      emberPos[i * 3 + 2] = -42 + Math.random() * 44;
    }
    this.emberGeo = new THREE.BufferGeometry();
    this.emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    this.emberMat = new THREE.PointsMaterial({
      color: '#ff8c24',
      size: 0.065,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.embers = new THREE.Points(this.emberGeo, this.emberMat);
    this.group.add(this.embers);
  }

  public triggerCameraCut(): void {
    this.camMode = (this.camMode + 1) % 3;
  }

  public resize(_width: number, _height: number, _pixelRatio: number): void {
    // Resolution-independent 3D meshes
  }

  private pushAudioRow(frequencyData: Uint8Array, gain: number): void {
    const rowBytes = HIST_WIDTH * 4;
    // Shift waterfall rows toward camera (row 0 = far horizon, last row = near)
    this.historyData.copyWithin(rowBytes, 0, this.historyData.length - rowBytes);

    // Write latest FFT spectrum into row 0 (far horizon)
    for (let x = 0; x < HIST_WIDTH; x++) {
      const srcIdx = Math.min(frequencyData.length - 1, Math.floor((x / HIST_WIDTH) * 180));
      const v = Math.min(255, Math.floor(frequencyData[srcIdx] * Math.min(1.6, gain)));
      const idx = x * 4;
      this.historyData[idx] = v;
      this.historyData[idx + 1] = v;
      this.historyData[idx + 2] = v;
      this.historyData[idx + 3] = 255;
    }
    this.historyTexture.needsUpdate = true;
  }

  public update(ctx: SceneUpdateContext, camera: THREE.PerspectiveCamera): void {
    const { time, delta, audio, palette, params, pointer } = ctx;

    // Push audio spectrum row at ~60Hz scaled by cameraSpeed
    this.shiftAccum += delta * (45 + params.cameraSpeed * 22);
    if (this.shiftAccum >= 1) {
      this.shiftAccum %= 1;
      this.pushAudioRow(audio.frequencyData, params.gain);
    }

    for (const mat of [this.solidMat, this.wireMat]) {
      const u = mat.uniforms;
      u.uTime.value = time;
      u.uBass.value = audio.bass;
      u.uMid.value = audio.mid;
      u.uHigh.value = audio.high;
      u.uBeatPulse.value = audio.beatPulse;
      u.uColorBg.value.copy(palette.bg);
      u.uColorPrimary.value.copy(palette.primary);
      u.uColorSecondary.value.copy(palette.secondary);
      u.uColorAccent.value.copy(palette.accent);
    }

    const su = this.sunMat.uniforms;
    su.uTime.value = time;
    su.uBass.value = audio.bass;
    su.uMid.value = audio.mid;
    su.uBeatPulse.value = audio.beatPulse;
    su.uColorPrimary.value.copy(palette.primary);
    su.uColorSecondary.value.copy(palette.secondary);
    su.uColorAccent.value.copy(palette.accent);
    this.sunMesh.scale.setScalar(1.0 + audio.beatPulse * 0.08);

    // Drift embers upward and toward camera
    const posAttr = this.emberGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < this.emberCount; i++) {
      arr[i * 3 + 1] += delta * (0.4 + audio.mid * 1.4);
      arr[i * 3 + 2] += delta * (4.5 + audio.bass * 6.0);
      if (arr[i * 3 + 1] > 13) arr[i * 3 + 1] = -2;
      if (arr[i * 3 + 2] > 4) arr[i * 3 + 2] = -42;
    }
    posAttr.needsUpdate = true;
    this.emberMat.color.copy(palette.primary).lerp(palette.accent, audio.high * 0.6);

    // Camera choreography over the spectral canyon
    let targetPos: THREE.Vector3;
    let lookTarget: THREE.Vector3;

    if (this.camMode === 0) {
      targetPos = new THREE.Vector3(
        Math.sin(time * 0.3) * 3.8 + pointer.x * 3.0,
        2.3 + Math.sin(time * 0.45) * 0.6 + pointer.y * 1.5,
        14.5
      );
      lookTarget = new THREE.Vector3(pointer.x * 1.5, 2.0, -28);
    } else if (this.camMode === 1) {
      // High sweeping aerial crane shot
      targetPos = new THREE.Vector3(
        Math.sin(time * 0.25) * 11.0 + pointer.x * 3.0,
        9.2 + pointer.y * 2.0,
        11.0
      );
      lookTarget = new THREE.Vector3(0, 0.2, -16);
    } else {
      // Low canyon skim flight
      targetPos = new THREE.Vector3(
        Math.sin(time * 0.6) * 2.1 + pointer.x * 2.0,
        0.55 + audio.beatPulse * 0.4,
        15.8
      );
      lookTarget = new THREE.Vector3(0, 3.8, -36);
    }

    camera.position.lerp(targetPos, Math.min(1, delta * 3.2));
    camera.lookAt(lookTarget);

    const targetFov = 58 + audio.beatPulse * 4.5;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, delta * 6);
      camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    this.historyTexture.dispose();
    this.solidMesh.geometry.dispose();
    this.solidMat.dispose();
    this.wireMat.dispose();
    this.sunMesh.geometry.dispose();
    this.sunMat.dispose();
    this.emberGeo.dispose();
    this.emberMat.dispose();
  }
}
