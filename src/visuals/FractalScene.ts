import * as THREE from 'three';
import type { SceneUpdateContext } from '../types';
import type { VisualScene } from './VisualScene';
import { FRACTAL_FRAG, FRACTAL_VERT } from '../shaders/kaleidoFractal.glsl';

export class FractalScene implements VisualScene {
  public readonly id = 'fractal' as const;
  public readonly label = '04 SINGULARITY';
  public readonly group = new THREE.Group();

  private mat: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  private timeJump = 0;

  constructor(audioTexture: THREE.DataTexture) {
    const geo = new THREE.PlaneGeometry(2, 2);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: FRACTAL_VERT,
      fragmentShader: FRACTAL_FRAG,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
        uSub: { value: 0 },
        uBass: { value: 0 },
        uMid: { value: 0 },
        uHigh: { value: 0 },
        uBeatPulse: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uColorBg: { value: new THREE.Color('#050506') },
        uColorPrimary: { value: new THREE.Color('#ff8c24') },
        uColorSecondary: { value: new THREE.Color('#d9381e') },
        uColorAccent: { value: new THREE.Color('#fff1d6') },
        uAudioTexture: { value: audioTexture },
      },
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  public triggerCameraCut(): void {
    this.timeJump += 3.7;
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    this.mat.uniforms.uResolution.value.set(width * pixelRatio, height * pixelRatio);
  }

  public update(ctx: SceneUpdateContext, _camera: THREE.PerspectiveCamera): void {
    const { time, audio, palette, params, pointer } = ctx;
    const u = this.mat.uniforms;
    u.uTime.value = time * (0.55 + params.cameraSpeed * 0.45) + this.timeJump;
    u.uSub.value = audio.sub;
    u.uBass.value = audio.bass;
    u.uMid.value = audio.mid;
    u.uHigh.value = audio.high;
    u.uBeatPulse.value = audio.beatPulse;
    u.uPointer.value.copy(pointer);
    u.uColorBg.value.copy(palette.bg);
    u.uColorPrimary.value.copy(palette.primary);
    u.uColorSecondary.value.copy(palette.secondary);
    u.uColorAccent.value.copy(palette.accent);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
