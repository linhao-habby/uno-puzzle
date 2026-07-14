export type ShakeLevel = 'none' | 'small' | 'medium' | 'large';

/** DOM 震屏 + 闪白 + 暗角 */
export class ScreenFX {
  private root: HTMLElement;
  private flashEl: HTMLDivElement;
  private vignette: HTMLDivElement;
  private enabled = true;

  constructor(root: HTMLElement) {
    this.root = root;
    this.flashEl = document.createElement('div');
    this.flashEl.className = 'fx-flash';
    this.vignette = document.createElement('div');
    this.vignette.className = 'fx-vignette';
    root.appendChild(this.flashEl);
    root.appendChild(this.vignette);
  }

  setEnabled(v: boolean) {
    this.enabled = v;
  }

  /** 按贡献估分选震级 */
  shakeForScoreDelta(deltaEstimate: number, hasXMult: boolean) {
    if (hasXMult || deltaEstimate > 400) this.shake('large');
    else if (deltaEstimate > 100) this.shake('medium');
    else if (deltaEstimate >= 30) this.shake('small');
    else this.shake('none');
  }

  shake(level: ShakeLevel) {
    if (!this.enabled || level === 'none') return;
    this.root.classList.remove('shake-small', 'shake-medium', 'shake-large');
    void this.root.offsetWidth;
    this.root.classList.add(`shake-${level}`);
    const ms = level === 'large' ? 500 : level === 'medium' ? 300 : 200;
    window.setTimeout(() => this.root.classList.remove(`shake-${level}`), ms);
  }

  flash(color = 'rgba(255,255,255,0.35)', ms = 120) {
    this.flashEl.style.background = color;
    this.flashEl.classList.add('on');
    window.setTimeout(() => this.flashEl.classList.remove('on'), ms);
  }

  goldFlash() {
    this.flash('rgba(240,192,64,0.4)', 180);
  }

  redFlash() {
    this.flash('rgba(254,95,85,0.35)', 150);
  }

  setVignette(on: boolean) {
    this.vignette.classList.toggle('on', on);
  }
}
