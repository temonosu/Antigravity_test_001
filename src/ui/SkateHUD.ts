import type { SkateGame } from '../game/SkateGame';
import type { GameTelemetry } from '../game/types';

export class SkateHUD {
  private readonly game: SkateGame;

  private readonly titleOverlay: HTMLElement;
  private readonly finishOverlay: HTMLElement;
  private readonly finishRank: HTMLElement;
  private readonly finishTime: HTMLElement;
  private readonly finishScore: HTMLElement;
  private readonly finishRings: HTMLElement;

  private readonly hudEl: HTMLElement;
  private readonly speedLines: HTMLElement;
  private readonly scoreVal: HTMLElement;
  private readonly ringsVal: HTMLElement;
  private readonly timeVal: HTMLElement;
  private readonly speedVal: HTMLElement;
  private readonly sectorLabel: HTMLElement;
  private readonly raceFill: HTMLElement;
  private readonly raceMarker: HTMLElement;
  private readonly racePct: HTMLElement;

  private readonly camLabel: HTMLElement;
  private readonly btnMute: HTMLButtonElement;
  private readonly btnHelp: HTMLButtonElement;
  private readonly guideCard: HTMLElement;

  private readonly balanceWrap: HTMLElement;
  private readonly balanceNeedle: HTMLElement;
  private readonly chargeWrap: HTMLElement;
  private readonly chargeFill: HTMLElement;
  private readonly comboBox: HTMLElement;
  private readonly comboChain: HTMLElement;
  private readonly comboPoints: HTMLElement;
  private readonly comboMult: HTMLElement;
  private readonly eventBanner: HTMLElement;

  private readonly touchJumpLabel: HTMLElement | null;
  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;

  private lastEventTimestamp = 0;
  private eventHideTimer: number | null = null;
  private guideVisible = true;

  constructor(game: SkateGame) {
    this.game = game;

    this.titleOverlay = document.getElementById('title-overlay')!;
    this.finishOverlay = document.getElementById('finish-overlay')!;
    this.finishRank = document.getElementById('finish-rank')!;
    this.finishTime = document.getElementById('finish-time')!;
    this.finishScore = document.getElementById('finish-score')!;
    this.finishRings = document.getElementById('finish-rings')!;

    this.hudEl = document.getElementById('hud')!;
    this.speedLines = document.getElementById('speed-lines')!;
    this.scoreVal = document.getElementById('score-val')!;
    this.ringsVal = document.getElementById('rings-val')!;
    this.timeVal = document.getElementById('time-val')!;
    this.speedVal = document.getElementById('speed-val')!;
    this.sectorLabel = document.getElementById('sector-label')!;
    this.raceFill = document.getElementById('race-fill')!;
    this.raceMarker = document.getElementById('race-marker')!;
    this.racePct = document.getElementById('race-pct')!;

    this.camLabel = document.getElementById('cam-label')!;
    this.btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
    this.btnHelp = document.getElementById('btn-help') as HTMLButtonElement;
    this.guideCard = document.getElementById('guide-card')!;

    this.balanceWrap = document.getElementById('balance-wrap')!;
    this.balanceNeedle = document.getElementById('balance-needle')!;
    this.chargeWrap = document.getElementById('charge-wrap')!;
    this.chargeFill = document.getElementById('charge-fill')!;
    this.comboBox = document.getElementById('combo-box')!;
    this.comboChain = document.getElementById('combo-chain')!;
    this.comboPoints = document.getElementById('combo-points')!;
    this.comboMult = document.getElementById('combo-mult')!;
    this.eventBanner = document.getElementById('event-banner')!;
    this.touchJumpLabel = document.getElementById('touch-jump-label');

    this.detectTouchDevice();
    this.bindControls();
    this.bindTouchControls();
  }

  private formatTime(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    const whole = Math.floor(rem);
    const tenths = Math.floor((rem - whole) * 10);
    return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
  }

  private detectTouchDevice(): void {
    const isTouch =
      window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    if (isTouch) {
      document.body.classList.add('is-touch-device');
    }
    window.addEventListener(
      'touchstart',
      () => {
        document.body.classList.add('is-touch-device');
      },
      { once: true, passive: true }
    );
  }

  private bindControls(): void {
    document.getElementById('btn-drop-in')?.addEventListener('click', () => {
      this.game.dropIn();
    });

    document.getElementById('btn-race-again')?.addEventListener('click', () => {
      this.game.resetPosition();
    });

    document.getElementById('btn-cam')?.addEventListener('click', () => {
      const m = this.game.cycleCamera();
      this.camLabel.textContent = m.toUpperCase();
    });

    document.getElementById('btn-reset')?.addEventListener('click', () => {
      this.game.resetPosition();
    });

    this.btnMute.addEventListener('click', () => {
      const muted = this.game.toggleMute();
      this.btnMute.textContent = muted ? 'SFX OFF' : 'SFX ON';
    });

    const toggleGuide = () => {
      this.guideVisible = !this.guideVisible;
      this.guideCard.classList.toggle('is-hidden', !this.guideVisible);
      this.btnHelp.classList.toggle('is-active', this.guideVisible);
    };

    this.btnHelp.addEventListener('click', toggleGuide);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyH') {
        toggleGuide();
      }
    });
  }

  private bindTouchControls(): void {
    const stickZone = document.getElementById('touch-stick-zone');
    const stickBase = document.getElementById('touch-stick-base');
    const stickKnob = document.getElementById('touch-stick-knob');
    const maxRadius = 48;

    const resetStick = () => {
      this.stickPointerId = null;
      this.game.setAnalogStick(0, 0);
      stickBase?.classList.remove('is-active');
      if (stickBase) {
        stickBase.style.transform = 'translate3d(0px, 0px, 0px)';
      }
      if (stickKnob) {
        stickKnob.style.transform = 'translate3d(0px, 0px, 0px)';
      }
    };

    if (stickZone && stickBase && stickKnob) {
      stickZone.addEventListener('pointerdown', (e) => {
        if (this.stickPointerId !== null) return;
        e.preventDefault();
        this.stickPointerId = e.pointerId;
        stickZone.setPointerCapture(e.pointerId);

        // True floating thumb anchor: wherever your left thumb lands becomes neutral center!
        const baseRect = stickBase.getBoundingClientRect();
        const neutralCx = baseRect.left + baseRect.width * 0.5;
        const neutralCy = baseRect.top + baseRect.height * 0.5;
        const shiftX = Math.max(-36, Math.min(44, e.clientX - neutralCx));
        const shiftY = Math.max(-44, Math.min(28, e.clientY - neutralCy));
        stickBase.style.transform = `translate3d(${shiftX}px, ${shiftY}px, 0px)`;
        this.stickOriginX = neutralCx + shiftX;
        this.stickOriginY = neutralCy + shiftY;
        stickBase.classList.add('is-active');

        const dx = e.clientX - this.stickOriginX;
        const dy = e.clientY - this.stickOriginY;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(maxRadius, dist);
        const angle = Math.atan2(dy, dx);
        const kx = dist > 1 ? Math.cos(angle) * clamped : 0;
        const ky = dist > 1 ? Math.sin(angle) * clamped : 0;
        stickKnob.style.transform = `translate3d(${kx}px, ${ky}px, 0px)`;
        this.game.setAnalogStick(kx / maxRadius, ky / maxRadius);
      });

      stickZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.stickPointerId) return;
        e.preventDefault();
        const dx = e.clientX - this.stickOriginX;
        const dy = e.clientY - this.stickOriginY;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(maxRadius, dist);
        const angle = Math.atan2(dy, dx);
        const kx = dist > 1 ? Math.cos(angle) * clamped : 0;
        const ky = dist > 1 ? Math.sin(angle) * clamped : 0;
        stickKnob.style.transform = `translate3d(${kx}px, ${ky}px, 0px)`;
        this.game.setAnalogStick(kx / maxRadius, ky / maxRadius);
      });

      stickZone.addEventListener('pointerup', (e) => {
        if (e.pointerId === this.stickPointerId) resetStick();
      });
      stickZone.addEventListener('pointercancel', (e) => {
        if (e.pointerId === this.stickPointerId) resetStick();
      });
    }

    const jumpBtn = document.getElementById('touch-jump');
    if (jumpBtn) {
      let jumpPtr: number | null = null;
      jumpBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        jumpPtr = e.pointerId;
        jumpBtn.setPointerCapture(e.pointerId);
        jumpBtn.classList.add('is-pressed');
        this.game.triggerTouchAction('jumpStart');
      });
      const releaseJump = (e: PointerEvent) => {
        if (e.pointerId !== jumpPtr) return;
        jumpPtr = null;
        jumpBtn.classList.remove('is-pressed');
        this.game.triggerTouchAction('jumpEnd');
      };
      jumpBtn.addEventListener('pointerup', releaseJump);
      jumpBtn.addEventListener('pointercancel', releaseJump);
    }

    const bindTrickTap = (id: string, action: 'kickflip' | 'shuvit' | 'treflip') => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        this.game.triggerTouchAction(action);
        window.setTimeout(() => btn.classList.remove('is-pressed'), 130);
      });
    };

    bindTrickTap('touch-flip', 'kickflip');
    bindTrickTap('touch-shuv', 'shuvit');
    bindTrickTap('touch-tre', 'treflip');

    const grabBtn = document.getElementById('touch-grab');
    if (grabBtn) {
      let grabPtr: number | null = null;
      grabBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        grabPtr = e.pointerId;
        grabBtn.setPointerCapture(e.pointerId);
        grabBtn.classList.add('is-pressed');
        this.game.setTouchGrab(true);
      });
      const releaseGrab = (e: PointerEvent) => {
        if (e.pointerId !== grabPtr) return;
        grabPtr = null;
        grabBtn.classList.remove('is-pressed');
        this.game.setTouchGrab(false);
      };
      grabBtn.addEventListener('pointerup', releaseGrab);
      grabBtn.addEventListener('pointercancel', releaseGrab);
    }
  }

  public update(t: GameTelemetry): void {
    this.titleOverlay.classList.toggle('is-hidden', t.started);
    this.hudEl.classList.toggle('is-standby', !t.started);
    this.finishOverlay.classList.toggle('is-visible', t.started && t.finished);

    if (!t.started) return;

    this.scoreVal.textContent = t.score.toLocaleString();
    this.ringsVal.textContent = `${t.ringsCollected} / ${t.totalRings}`;
    this.timeVal.textContent = this.formatTime(t.raceTime);
    this.speedVal.innerHTML = `${t.speedKmh} <small>KM/H</small>`;
    this.speedVal.classList.toggle('is-boosting', t.boosting);
    this.speedLines.classList.toggle('is-boosting', t.boosting);
    this.speedLines.classList.toggle('is-fast', !t.boosting && t.speedKmh >= 58);
    this.camLabel.textContent = t.cameraMode.toUpperCase();
    this.btnMute.textContent = t.muted ? 'SFX OFF' : 'SFX ON';

    // Downhill Race Progress Bar
    const pct = Math.round(t.courseProgress * 100);
    this.sectorLabel.textContent = `SEC ${t.sector}/4`;
    this.raceFill.style.width = `${pct}%`;
    this.raceMarker.style.left = `${pct}%`;
    this.racePct.textContent = `${pct}%`;

    // Finish Results Card
    if (t.finished) {
      this.finishRank.textContent = t.finishRank;
      this.finishTime.textContent = this.formatTime(t.raceTime);
      this.finishScore.textContent = t.score.toLocaleString();
      this.finishRings.textContent = `${t.ringsCollected} / ${t.totalRings}`;
    }

    if (this.touchJumpLabel) {
      this.touchJumpLabel.textContent = t.mode === 'air' ? 'AIR!' : 'OLLIE';
    }

    const showCharge = t.ollieCharge > 0.03 && (t.mode === 'ground' || t.mode === 'manual');
    this.chargeWrap.classList.toggle('is-visible', showCharge);
    if (showCharge) {
      this.chargeFill.style.width = `${Math.round(t.ollieCharge * 100)}%`;
    }

    this.balanceWrap.classList.toggle('is-visible', t.showBalance);
    if (t.showBalance) {
      const bpct = 50 + Math.max(-1, Math.min(1, t.balance)) * 46;
      this.balanceNeedle.style.left = `${bpct}%`;
    }

    const hasCombo = t.comboScore > 0 && t.comboMultiplier > 0;
    this.comboBox.classList.toggle('is-visible', hasCombo);
    if (hasCombo) {
      this.comboChain.textContent = t.comboTricks.join(' + ');
      this.comboPoints.textContent = t.comboScore.toLocaleString();
      this.comboMult.textContent = `×${t.comboMultiplier}`;
    }

    if (t.lastEvent && t.lastEvent.timestamp !== this.lastEventTimestamp) {
      this.lastEventTimestamp = t.lastEvent.timestamp;
      this.eventBanner.classList.remove('is-bank', 'is-bail', 'is-checkpoint');

      if (t.lastEvent.type === 'checkpoint') {
        this.eventBanner.textContent = `${t.lastEvent.summary} · +500`;
        this.eventBanner.classList.add('is-checkpoint');
      } else if (t.lastEvent.type === 'clear') {
        this.eventBanner.textContent = t.lastEvent.summary;
        this.eventBanner.classList.add('is-bank');
      } else if (t.lastEvent.type === 'bank') {
        this.eventBanner.textContent = `+${t.lastEvent.score.toLocaleString()} · ${t.lastEvent.summary}`;
        this.eventBanner.classList.add('is-bank');
      } else {
        this.eventBanner.textContent = `BAILED · -${t.lastEvent.score.toLocaleString()}`;
        this.eventBanner.classList.add('is-bail');
      }

      if (this.eventHideTimer !== null) clearTimeout(this.eventHideTimer);
      this.eventHideTimer = window.setTimeout(() => {
        this.eventBanner.classList.remove('is-bank', 'is-bail', 'is-checkpoint');
      }, 1900);
    }
  }
}
