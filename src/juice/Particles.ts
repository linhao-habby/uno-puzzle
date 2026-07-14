/** DOM 粒子爆发 */
export class Particles {
  private layer: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'particle-layer';
    parent.appendChild(this.layer);
  }

  burst(opts: {
    x: number;
    y: number;
    count: number;
    colors: string[];
    spread?: number;
  }) {
    const spread = opts.spread ?? 80;
    for (let i = 0; i < opts.count; i++) {
      const p = document.createElement('div');
      p.className = 'particle';
      const color = opts.colors[i % opts.colors.length];
      p.style.background = color;
      p.style.left = `${opts.x}px`;
      p.style.top = `${opts.y}px`;
      const ang = (Math.PI * 2 * i) / opts.count + Math.random() * 0.4;
      const dist = spread * (0.4 + Math.random() * 0.8);
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist - 20;
      p.style.setProperty('--dx', `${dx}px`);
      p.style.setProperty('--dy', `${dy}px`);
      p.style.animationDuration = `${0.45 + Math.random() * 0.35}s`;
      this.layer.appendChild(p);
      window.setTimeout(() => p.remove(), 900);
    }
  }

  chips(x: number, y: number, power: number) {
    const n = power > 100 ? 18 : power > 30 ? 12 : 6;
    this.burst({ x, y, count: n, colors: ['#009dff', '#7bdff2', '#ffffff'] });
  }

  mult(x: number, y: number) {
    this.burst({ x, y, count: 10, colors: ['#fe5f55', '#ff9f1c', '#ffb4a8'] });
  }

  uno(x: number, y: number) {
    this.burst({
      x,
      y,
      count: 24,
      colors: ['#f0c040', '#ffe08a', '#ffffff', '#ffd166'],
      spread: 120,
    });
  }

  win(x: number, y: number) {
    this.burst({
      x,
      y,
      count: 36,
      colors: ['#f0c040', '#009dff', '#fe5f55', '#2a9d8f'],
      spread: 160,
    });
  }
}
