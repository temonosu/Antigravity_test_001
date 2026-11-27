import type { SceneId } from '../types';
import type { FrameTelemetry, VJEngine } from '../visuals/VJEngine';

const SCENE_LABELS: Record<SceneId, string> = {
  solaris: '01 SOLARIS CORE',
  tunnel: '02 HYPER TUNNEL',
  terrain: '03 SPECTRAL TERRAIN',
  fractal: '04 SINGULARITY',
};

export class HUD {
  private readonly engine: VJEngine;

  private readonly hudEl: HTMLElement;
  private readonly restoreBtn: HTMLButtonElement;
  private readonly launchPrompt: HTMLElement;
  private readonly paramsDrawer: HTMLElement;
  private readonly dropOverlay: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly fileInput: HTMLInputElement;

  private readonly activeSceneReadout: HTMLElement;
  private readonly audioStatusReadout: HTMLElement;
  private readonly fpsReadout: HTMLElement;
  private readonly bpmReadout: HTMLElement;

  private readonly meterSub: HTMLElement;
  private readonly meterBass: HTMLElement;
  private readonly meterMid: HTMLElement;
  private readonly meterHigh: HTMLElement;

  private readonly btnSynth: HTMLButtonElement;
  private readonly btnMic: HTMLButtonElement;
  private readonly btnFile: HTMLButtonElement;
  private readonly btnMute: HTMLButtonElement;
  private readonly btnParams: HTMLButtonElement;

  private readonly paletteCode: HTMLElement;
  private readonly paletteSwatch: HTMLElement;
  private readonly spectrumCanvas: HTMLCanvasElement;
  private readonly spectrumCtx: CanvasRenderingContext2D | null;

  private readonly sceneButtons: HTMLButtonElement[];
  private readonly kaleidoButtons: HTMLButtonElement[];

  private toastTimer: number | null = null;
  private isHudHidden = false;
  private dragDepth = 0;

  constructor(engine: VJEngine) {
    this.engine = engine;

    this.hudEl = document.getElementById('hud')!;
    this.restoreBtn = document.getElementById('btn-restore-hud') as HTMLButtonElement;
    this.launchPrompt = document.getElementById('launch-prompt')!;
    this.paramsDrawer = document.getElementById('params-drawer')!;
    this.dropOverlay = document.getElementById('drop-overlay')!;
    this.toastEl = document.getElementById('toast')!;
    this.fileInput = document.getElementById('audio-file-input') as HTMLInputElement;

    this.activeSceneReadout = document.getElementById('active-scene-readout')!;
    this.audioStatusReadout = document.getElementById('audio-status-readout')!;
    this.fpsReadout = document.getElementById('fps-readout')!;
    this.bpmReadout = document.getElementById('bpm-readout')!;

    this.meterSub = document.getElementById('meter-sub')!;
    this.meterBass = document.getElementById('meter-bass')!;
    this.meterMid = document.getElementById('meter-mid')!;
    this.meterHigh = document.getElementById('meter-high')!;

    this.btnSynth = document.getElementById('btn-src-synth') as HTMLButtonElement;
    this.btnMic = document.getElementById('btn-src-mic') as HTMLButtonElement;
    this.btnFile = document.getElementById('btn-src-file') as HTMLButtonElement;
    this.btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
    this.btnParams = document.getElementById('btn-params') as HTMLButtonElement;

    this.paletteCode = document.getElementById('palette-code')!;
    this.paletteSwatch = document.getElementById('palette-swatch')!;
    this.spectrumCanvas = document.getElementById('spectrum-canvas') as HTMLCanvasElement;
    this.spectrumCtx = this.spectrumCanvas.getContext('2d');

    this.sceneButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.scene-btn'));
    this.kaleidoButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.seg-btn'));

    this.bindAudioControls();
    this.bindSceneControls();
    this.bindFxPads();
    this.bindParamsDrawer();
    this.bindUtilityControls();
    this.bindDragAndDrop();
    this.bindKeyboard();
    this.syncPaletteAccent();
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
    }, 2200);
  }

  private dismissLaunchPrompt(): void {
    this.launchPrompt.classList.add('is-dismissed');
  }

  private updateSourceButtons(): void {
    const mode = this.engine.audio.getMode();
    this.btnSynth.classList.toggle('is-active', mode === 'synth');
    this.btnMic.classList.toggle('is-active', mode === 'mic');
    this.btnFile.classList.toggle('is-active', mode === 'file');

    if (mode === 'synth') {
      this.audioStatusReadout.textContent = `LIVE · INTERNAL SYNTH (${this.engine.params.bpm} BPM)`;
    } else if (mode === 'mic') {
      this.audioStatusReadout.textContent = 'LIVE · MICROPHONE INPUT';
    } else if (mode === 'file') {
      const name = this.engine.audio.getFileName();
      this.audioStatusReadout.textContent = `FILE · ${name.slice(0, 26).toUpperCase()}`;
    } else {
      this.audioStatusReadout.textContent = 'STANDBY · AMBIENT';
    }
  }

  private async toggleSynth(): Promise<void> {
    if (this.engine.audio.getMode() === 'synth') {
      this.engine.audio.stopAllSources();
      this.showToast('SYNTH STOPPED · AMBIENT MODE');
    } else {
      await this.engine.audio.startSynth(this.engine.params.bpm);
      this.dismissLaunchPrompt();
      this.showToast(`INTERNAL SYNTH ACTIVE · ${this.engine.params.bpm} BPM`);
    }
    this.updateSourceButtons();
  }

  private async activateMic(): Promise<void> {
    if (this.engine.audio.getMode() === 'mic') {
      this.engine.audio.stopAllSources();
      this.showToast('MICROPHONE DISCONNECTED');
      this.updateSourceButtons();
      return;
    }
    try {
      await this.engine.audio.startMic();
      this.dismissLaunchPrompt();
      this.showToast('MICROPHONE INPUT ACTIVE');
    } catch {
      this.showToast('MIC PERMISSION DENIED OR UNAVAILABLE');
    }
    this.updateSourceButtons();
  }

  private async ingestAudioFile(file: File): Promise<void> {
    try {
      await this.engine.audio.loadAudioFile(file);
      this.dismissLaunchPrompt();
      this.showToast(`PLAYING · ${file.name.slice(0, 32)}`);
    } catch {
      this.showToast('FAILED TO DECODE AUDIO FILE');
    }
    this.updateSourceButtons();
  }

  private bindAudioControls(): void {
    document.getElementById('btn-quick-synth')?.addEventListener('click', () => {
      void this.toggleSynth();
    });

    this.btnSynth.addEventListener('click', () => {
      void this.toggleSynth();
    });

    this.btnMic.addEventListener('click', () => {
      void this.activateMic();
    });

    this.btnFile.addEventListener('click', () => {
      this.fileInput.click();
    });

    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (file) {
        void this.ingestAudioFile(file);
        this.fileInput.value = '';
      }
    });

    this.btnMute.addEventListener('click', () => {
      const next = !this.engine.audio.isAudioMuted();
      this.engine.audio.setMuted(next);
      this.btnMute.classList.toggle('is-muted', next);
      this.btnMute.textContent = next ? 'MUTE' : 'VOL';
      this.showToast(next ? 'AUDIO OUTPUT MUTED' : 'AUDIO OUTPUT ACTIVE');
    });
  }

  private selectScene(id: SceneId): void {
    this.engine.setScene(id);
    this.activeSceneReadout.textContent = SCENE_LABELS[id];
    for (const btn of this.sceneButtons) {
      btn.classList.toggle('is-active', btn.dataset.scene === id);
    }
  }

  private bindSceneControls(): void {
    for (const btn of this.sceneButtons) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.scene as SceneId | undefined;
        if (id) this.selectScene(id);
      });
    }
  }

  private bindFxPads(): void {
    const bindHoldPad = (elId: string, fx: 'glitch' | 'strobe' | 'zoom') => {
      const btn = document.getElementById(elId) as HTMLButtonElement | null;
      if (!btn) return;
      const start = (e: Event) => {
        e.preventDefault();
        btn.classList.add('is-active');
        this.engine.setFxHold(fx, true);
      };
      const end = () => {
        btn.classList.remove('is-active');
        this.engine.setFxHold(fx, false);
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointerleave', end);
      btn.addEventListener('pointercancel', end);
    };

    bindHoldPad('pad-glitch', 'glitch');
    bindHoldPad('pad-strobe', 'strobe');
    bindHoldPad('pad-zoom', 'zoom');

    document.getElementById('pad-cut')?.addEventListener('click', () => {
      this.engine.triggerCameraCut();
    });
  }

  private syncPaletteAccent(): void {
    const pal = this.engine.getPalette();
    document.documentElement.style.setProperty('--accent', pal.uiAccent);
    this.paletteCode.textContent = pal.code;
    this.paletteSwatch.style.backgroundColor = pal.uiAccent;
  }

  private bindParamsDrawer(): void {
    const toggleDrawer = (force?: boolean) => {
      const open = force ?? !this.paramsDrawer.classList.contains('is-open');
      this.paramsDrawer.classList.toggle('is-open', open);
      this.btnParams.classList.toggle('is-active', open);
    };

    this.btnParams.addEventListener('click', () => toggleDrawer());
    document.getElementById('btn-close-params')?.addEventListener('click', () => toggleDrawer(false));

    const bindSlider = (
      id: string,
      valId: string,
      onChange: (val: number) => void,
      format: (v: number) => string = (v) => v.toFixed(2)
    ) => {
      const input = document.getElementById(id) as HTMLInputElement | null;
      const out = document.getElementById(valId);
      if (!input || !out) return;
      input.addEventListener('input', () => {
        const val = parseFloat(input.value);
        out.textContent = format(val);
        onChange(val);
      });
    };

    bindSlider('slider-gain', 'val-gain', (v) => {
      this.engine.params.gain = v;
    });
    bindSlider('slider-bloom', 'val-bloom', (v) => {
      this.engine.params.bloomStrength = v;
    });
    bindSlider('slider-speed', 'val-speed', (v) => {
      this.engine.params.cameraSpeed = v;
    });
    bindSlider(
      'slider-bpm',
      'val-bpm',
      (v) => {
        this.engine.setBpm(v);
        this.bpmReadout.textContent = String(Math.round(v));
        this.updateSourceButtons();
      },
      (v) => String(Math.round(v))
    );

    for (const btn of this.kaleidoButtons) {
      btn.addEventListener('click', () => {
        const seg = parseInt(btn.dataset.kaleido || '0', 10);
        this.engine.params.kaleidoSegments = seg;
        for (const b of this.kaleidoButtons) {
          b.classList.toggle('is-active', b === btn);
        }
      });
    }

    const autoCutToggle = document.getElementById('toggle-autocut') as HTMLInputElement | null;
    autoCutToggle?.addEventListener('change', () => {
      this.engine.params.autoCameraCut = autoCutToggle.checked;
    });
  }

  private setHudHidden(hidden: boolean): void {
    this.isHudHidden = hidden;
    this.hudEl.classList.toggle('is-hidden', hidden);
    this.restoreBtn.classList.toggle('is-visible', hidden);
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => {
        this.showToast('FULLSCREEN BLOCKED BY BROWSER');
      });
    } else {
      void document.exitFullscreen();
    }
  }

  private bindUtilityControls(): void {
    document.getElementById('btn-palette')?.addEventListener('click', () => {
      const p = this.engine.nextPalette();
      this.syncPaletteAccent();
      this.showToast(`PALETTE · ${p.name}`);
    });

    document.getElementById('btn-hide-hud')?.addEventListener('click', () => {
      this.setHudHidden(true);
    });

    this.restoreBtn.addEventListener('click', () => {
      this.setHudHidden(false);
    });

    document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
      this.toggleFullscreen();
    });
  }

  private bindDragAndDrop(): void {
    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      this.dragDepth++;
      this.dropOverlay.classList.add('is-active');
    });

    window.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    window.addEventListener('dragleave', (e) => {
      e.preventDefault();
      this.dragDepth = Math.max(0, this.dragDepth - 1);
      if (this.dragDepth === 0) {
        this.dropOverlay.classList.remove('is-active');
      }
    });

    window.addEventListener('drop', (e) => {
      e.preventDefault();
      this.dragDepth = 0;
      this.dropOverlay.classList.remove('is-active');
      const file = e.dataTransfer?.files?.[0];
      if (file && file.type.startsWith('audio/')) {
        void this.ingestAudioFile(file);
      } else if (file) {
        this.showToast('PLEASE DROP AN AUDIO FILE (MP3 / WAV / OGG)');
      }
    });
  }

  private bindKeyboard(): void {
    const padGlitch = document.getElementById('pad-glitch');
    const padStrobe = document.getElementById('pad-strobe');
    const padZoom = document.getElementById('pad-zoom');

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return;
      const key = e.key.toLowerCase();

      if (key === '1') this.selectScene('solaris');
      else if (key === '2') this.selectScene('tunnel');
      else if (key === '3') this.selectScene('terrain');
      else if (key === '4') this.selectScene('fractal');
      else if (key === ' ') {
        e.preventDefault();
        if (this.engine.audio.getMode() === 'file') {
          this.engine.audio.toggleFilePlayback();
        } else {
          void this.toggleSynth();
        }
      } else if (key === 'p') {
        const p = this.engine.nextPalette();
        this.syncPaletteAccent();
        this.showToast(`PALETTE · ${p.name}`);
      } else if (key === 'c') {
        this.engine.triggerCameraCut();
      } else if (key === 'h') {
        this.setHudHidden(!this.isHudHidden);
      } else if (key === 'f') {
        this.toggleFullscreen();
      } else if (key === 't') {
        const open = !this.paramsDrawer.classList.contains('is-open');
        this.paramsDrawer.classList.toggle('is-open', open);
        this.btnParams.classList.toggle('is-active', open);
      } else if (key === 'm') {
        this.btnMute.click();
      } else if (key === 'g' && !e.repeat) {
        padGlitch?.classList.add('is-active');
        this.engine.setFxHold('glitch', true);
      } else if (key === 's' && !e.repeat) {
        padStrobe?.classList.add('is-active');
        this.engine.setFxHold('strobe', true);
      } else if (key === 'z' && !e.repeat) {
        padZoom?.classList.add('is-active');
        this.engine.setFxHold('zoom', true);
      }
    });

    window.addEventListener('keyup', (e) => {
      const key = e.key.toLowerCase();
      if (key === 'g') {
        padGlitch?.classList.remove('is-active');
        this.engine.setFxHold('glitch', false);
      } else if (key === 's') {
        padStrobe?.classList.remove('is-active');
        this.engine.setFxHold('strobe', false);
      } else if (key === 'z') {
        padZoom?.classList.remove('is-active');
        this.engine.setFxHold('zoom', false);
      }
    });
  }

  public updateTelemetry(t: FrameTelemetry): void {
    if (this.isHudHidden) return;

    this.fpsReadout.textContent = String(t.fps);

    // 4-band vertical micro meters
    this.meterSub.style.height = `${Math.min(100, Math.max(6, t.audio.sub * 95))}%`;
    this.meterBass.style.height = `${Math.min(100, Math.max(6, t.audio.bass * 95))}%`;
    this.meterMid.style.height = `${Math.min(100, Math.max(6, t.audio.mid * 95))}%`;
    this.meterHigh.style.height = `${Math.min(100, Math.max(6, t.audio.high * 95))}%`;

    // Mini real-time spectrum bars on canvas
    const ctx = this.spectrumCtx;
    if (!ctx) return;

    const w = this.spectrumCanvas.width;
    const h = this.spectrumCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const bars = 40;
    const barW = w / bars;
    const freq = t.audio.frequencyData;
    const accent = t.palette.uiAccent;

    for (let i = 0; i < bars; i++) {
      // Logarithmic-ish frequency sampling for musical distribution
      const bin = Math.min(freq.length - 1, Math.floor(Math.pow(i / bars, 1.45) * 180));
      const mag = freq[bin] / 255;
      const barH = Math.max(2, mag * (h - 4));
      ctx.fillStyle = mag > 0.72 ? '#f3f1ec' : accent;
      ctx.globalAlpha = 0.35 + mag * 0.65;
      ctx.fillRect(i * barW + 1, h - barH, Math.max(1.5, barW - 1.5), barH);
    }
    ctx.globalAlpha = 1;
  }
}
