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

    this.bindControls();
    this.bindTouchControls();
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
    const bindHoldKey = (id: string, code: string) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.game.setVirtualKey(code, true);
      });
      const release = () => this.game.setVirtualKey(code, false);
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('pointerleave', release);
    };

    bindHoldKey('touch-left', 'KeyA');
    bindHoldKey('touch-up', 'KeyW');
    bindHoldKey('touch-right', 'KeyD');

    const jumpBtn = document.getElementById('touch-jump');
    jumpBtn?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.game.triggerTouchAction('jumpStart');
    });
    const endJump = () => this.game.triggerTouchAction('jumpEnd');
    jumpBtn?.addEventListener('pointerup', endJump);
    jumpBtn?.addEventListener('pointercancel', endJump);

    document.getElementById('touch-flip')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.game.triggerTouchAction('kickflip');
    });
    document.getElementById('touch-tre')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.game.triggerTouchAction('treflip');
    });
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
