import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { MASTER_POST_SHADER } from '../shaders/masterPost.glsl';
import type { AudioMetrics, VJParams, VJTransientFX } from '../types';

export class PostPipeline {
  public readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly masterPass: ShaderPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number
  ) {
    this.composer = new EffectComposer(renderer);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.62,
      0.42,
      0.56
    );
    this.composer.addPass(this.bloomPass);

    this.masterPass = new ShaderPass(MASTER_POST_SHADER);
    this.masterPass.uniforms.uResolution.value = new THREE.Vector2(width, height);
    this.composer.addPass(this.masterPass);
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
    (this.masterPass.uniforms.uResolution.value as THREE.Vector2).set(
      width * pixelRatio,
      height * pixelRatio
    );
  }

  public render(time: number, audio: AudioMetrics, params: VJParams, fx: VJTransientFX): void {
    this.bloomPass.strength = params.bloomStrength + audio.beatPulse * 0.28;

    const u = this.masterPass.uniforms;
    u.uTime.value = time;
    u.uBeatPulse.value = audio.beatPulse;
    u.uBass.value = audio.bass;
    u.uGlitch.value = fx.glitch;
    u.uStrobe.value = fx.strobe;
    u.uZoom.value = fx.zoom;
    u.uKaleidoSegments.value = params.kaleidoSegments;

    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
