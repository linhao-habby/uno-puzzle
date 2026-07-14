/** 轻量 WebAudio 音效（无外部资源） */
export class AudioBus {
  private ctx: AudioContext | null = null;
  private muted = false;
  private unlocked = false;

  setMuted(m: boolean) {
    this.muted = m;
  }

  /** 首次用户手势后解锁 */
  unlock() {
    if (this.unlocked) return;
    this.ctx = new AudioContext();
    this.unlocked = true;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private ac(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) return null;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private beep(
    freq: number,
    dur: number,
    type: OscillatorType = 'square',
    gain = 0.04,
    when = 0,
  ) {
    const ctx = this.ac();
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  playCard() {
    this.beep(220, 0.06, 'triangle', 0.05);
    this.beep(330, 0.05, 'triangle', 0.03, 0.04);
  }

  chips(pitch = 0) {
    this.beep(520 + pitch * 40, 0.07, 'sine', 0.045);
  }

  /** 产粮：轻硬币音，弱于占领/UNO */
  income(cells = 1) {
    const n = Math.min(4, Math.max(1, cells));
    for (let i = 0; i < n; i++) {
      this.beep(480 + i * 35, 0.05, 'sine', 0.028, i * 0.03);
    }
  }

  mult(pitch = 0) {
    this.beep(380 + pitch * 30, 0.09, 'sawtooth', 0.03);
  }

  joker(i: number) {
    this.beep(440 + i * 50, 0.08, 'square', 0.035);
  }

  uno() {
    this.beep(660, 0.1, 'square', 0.06);
    this.beep(880, 0.12, 'square', 0.05, 0.08);
    this.beep(1100, 0.15, 'triangle', 0.04, 0.16);
  }

  streak() {
    this.beep(600, 0.05, 'sine', 0.04);
    this.beep(750, 0.06, 'sine', 0.03, 0.04);
  }

  overTarget() {
    this.beep(523, 0.08, 'sine', 0.04);
    this.beep(659, 0.1, 'sine', 0.04, 0.07);
  }

  win() {
    [523, 659, 784, 1046].forEach((f, i) => this.beep(f, 0.12, 'triangle', 0.05, i * 0.08));
  }

  lose() {
    this.beep(300, 0.15, 'sawtooth', 0.04);
    this.beep(200, 0.2, 'sawtooth', 0.035, 0.12);
  }

  tick() {
    this.beep(900, 0.02, 'square', 0.02);
  }

  finalBoom() {
    this.beep(150, 0.2, 'triangle', 0.06);
    this.beep(400, 0.15, 'sine', 0.04, 0.05);
  }

  deny() {
    this.beep(160, 0.08, 'square', 0.03);
  }
}
