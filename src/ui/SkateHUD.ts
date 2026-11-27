import type { SkateGame } from '../game/SkateGame';
import type { GameTelemetry } from '../game/types';

export class SkateHUD {
  private readonly game: SkateGame;

  private readonly titleOverlay: HTMLElement;
  private readonly hudEl: HTMLElement;
  private readonly scoreVal: HTMLElement;
  private readonly ringsVal: HTMLElement;
  private readonly bestVal: HTMLElement;
  private readonly speedVal: HTMLElement;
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
    this.hudEl = document.getElementById('hud')!;
    this.scoreVal = document.getElementById('score-val')!;
    this.ringsVal = document.getElementById('rings-val')!;
    this.bestVal = document.getElementById('best-val')!;
    this.speedVal = document.getElementById('speed-val')!;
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
    // 1. Left-Thumb Multi-Touch Analog Virtual Joystick (pointer capture keeps steering rock-solid!)
    const stickZone = document.getElementById('touch-stick-zone');
    const stickBase = document.getElementById('touch-stick-base');
    const stickKnob = document.getElementById('touch-stick-knob');
    const maxRadius = 48;

    const resetStick = () => {
      this.stickPointerId = null;
      this.game.setAnalogStick(0, 0);
      stickBase?.classList.remove('is-active');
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

        const rect = stickBase.getBoundingClientRect();
        this.stickOriginX = rect.left + rect.width * 0.5;
        this.stickOriginY = rect.top + rect.height * 0.5;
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

    // 2. Right-Thumb Primary Ollie / Air-Kick Button (Hold -> Charge -> Release!)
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

    // 3. Right-Thumb Flip / Shuvit / 360 Treflip Tap Pads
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

    // 4. Right-Thumb Hold Button for Indy Grab (air) & Manual (ground/landing)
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

    if (!t.started) return;

    this.scoreVal.textContent = t.score.toLocaleString();
    this.ringsVal.textContent = `${t.ringsCollected} / ${t.totalRings}`;
    this.bestVal.textContent = t.bestCombo.toLocaleString();
    this.speedVal.innerHTML = `${t.speedKmh} <small>KM/H</small>`;
    this.speedVal.classList.toggle('is-boosting', t.boosting);
    this.camLabel.textContent = t.cameraMode.toUpperCase();
    this.btnMute.textContent = t.muted ? 'SFX OFF' : 'SFX ON';

    if (this.touchJumpLabel) {
      this.touchJumpLabel.textContent = t.mode === 'air' ? 'AIR!' : 'OLLIE';
    }

    // Ollie charge bar
    const showCharge = t.ollieCharge > 0.03 && (t.mode === 'ground' || t.mode === 'manual');
    this.chargeWrap.classList.toggle('is-visible', showCharge);
    if (showCharge) {
      this.chargeFill.style.width = `${Math.round(t.ollieCharge * 100)}%`;
    }

    // Grind / Manual balance meter
    this.balanceWrap.classList.toggle('is-visible', t.showBalance);
    if (t.showBalance) {
      const pct = 50 + Math.max(-1, Math.min(1, t.balance)) * 46;
      this.balanceNeedle.style.left = `${pct}%`;
    }

    // Active combo stack
    const hasCombo = t.comboScore > 0 && t.comboMultiplier > 0;
    this.comboBox.classList.toggle('is-visible', hasCombo);
    if (hasCombo) {
      this.comboChain.textContent = t.comboTricks.join(' + ');
      this.comboPoints.textContent = t.comboScore.toLocaleString();
      this.comboMult.textContent = `×${t.comboMultiplier}`;
    }

    // Score bank / Bail / City Clear banner notification
    if (t.lastEvent && t.lastEvent.timestamp !== this.lastEventTimestamp) {
      this.lastEventTimestamp = t.lastEvent.timestamp;
      this.eventBanner.classList.remove('is-bank', 'is-bail');

      if (t.lastEvent.type === 'clear') {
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
        this.eventBanner.classList.remove('is-bank', 'is-bail');
      }, 1900);
    }
  }
}
