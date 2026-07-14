/**
 * 程序化威胁图标 / 格状态贴图（占位 PNG 源，后续可替换为 public/art/vfx/*.png）
 */
import * as THREE from 'three';
import type { ThreatId } from '../game/threats';

const cache = new Map<string, THREE.CanvasTexture>();

function texFromCanvas(key: string, draw: (ctx: CanvasRenderingContext2D, s: number) => void, size = 256): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

const THREAT_STYLE: Record<
  ThreatId,
  { bg: string; fg: string; symbol: string; label: string }
> = {
  E1: { bg: '#c0392b', fg: '#fff', symbol: '▲', label: '楔' },
  E2: { bg: '#2980b9', fg: '#fff', symbol: '🔒', label: '锁' },
  E3: { bg: '#8e44ad', fg: '#fff', symbol: '☠', label: '污' },
  E4: { bg: '#5d6d7e', fg: '#fff', symbol: '▼', label: '坑' },
};

export function threatIconTexture(id: ThreatId): THREE.CanvasTexture {
  const st = THREAT_STYLE[id];
  return texFromCanvas(`threat-${id}`, (ctx, s) => {
    // 圆角底板
    const r = s * 0.18;
    ctx.fillStyle = st.bg;
    roundRect(ctx, s * 0.06, s * 0.06, s * 0.88, s * 0.88, r);
    ctx.fill();
    // 内圈
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = s * 0.04;
    roundRect(ctx, s * 0.14, s * 0.14, s * 0.72, s * 0.72, r * 0.7);
    ctx.stroke();
    // 符号
    ctx.fillStyle = st.fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${s * 0.42}px system-ui,sans-serif`;
    ctx.fillText(st.symbol, s / 2, s * 0.42);
    ctx.font = `bold ${s * 0.16}px system-ui,sans-serif`;
    ctx.fillText(st.label, s / 2, s * 0.72);
  });
}

export function cellEmptyTexture(
  kind: 'void' | 'frontier' | 'empty' | 'sealed' | 'puzzle',
): THREE.CanvasTexture {
  // v4：动漫感剪影 / 虚空
  return texFromCanvas(`cell-${kind}-v4`, (ctx, s) => {
    if (kind === 'void') {
      // 虚空：透一点桌面绿，不是死黑
      ctx.fillStyle = 'rgba(20, 70, 50, 0.35)';
      roundRect(ctx, 10, 10, s - 20, s - 20, 14);
      ctx.fill();
      return;
    }
    if (kind === 'puzzle') {
      // 动漫「待填槽」：紫灰+粗描边+内高光
      const g = ctx.createLinearGradient(0, 0, s, s);
      g.addColorStop(0, '#c5c0d8');
      g.addColorStop(0.45, '#9a93b0');
      g.addColorStop(1, '#6e6788');
      ctx.fillStyle = g;
      roundRect(ctx, 4, 4, s - 8, s - 8, 22);
      ctx.fill();
      // 外粗黑描边（动漫线）
      ctx.strokeStyle = '#1a1228';
      ctx.lineWidth = 10;
      roundRect(ctx, 8, 8, s - 16, s - 16, 18);
      ctx.stroke();
      // 内白边
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 5;
      roundRect(ctx, 18, 18, s - 36, s - 36, 14);
      ctx.stroke();
      // 高光角
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.ellipse(s * 0.32, s * 0.28, s * 0.14, s * 0.08, -0.5, 0, Math.PI * 2);
      ctx.fill();
      // 小十字引导
      ctx.strokeStyle = 'rgba(40,30,60,0.2)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s * 0.35, s * 0.5);
      ctx.lineTo(s * 0.65, s * 0.5);
      ctx.moveTo(s * 0.5, s * 0.35);
      ctx.lineTo(s * 0.5, s * 0.65);
      ctx.stroke();
      return;
    }
    if (kind === 'frontier') {
      const g = ctx.createLinearGradient(0, 0, s, s);
      g.addColorStop(0, 'rgba(110,231,255,0.35)');
      g.addColorStop(1, 'rgba(110,231,255,0.12)');
      ctx.fillStyle = g;
      roundRect(ctx, 4, 4, s - 8, s - 8, 16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,231,255,0.75)';
      ctx.lineWidth = 6;
      ctx.setLineDash([12, 10]);
      roundRect(ctx, 10, 10, s - 20, s - 20, 14);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    if (kind === 'sealed') {
      ctx.fillStyle = 'rgba(40,45,55,0.85)';
      roundRect(ctx, 4, 4, s - 8, s - 8, 16);
      ctx.fill();
      ctx.strokeStyle = '#5d6d7e';
      ctx.lineWidth = 8;
      roundRect(ctx, 12, 12, s - 24, s - 24, 12);
      ctx.stroke();
      // 裂纹
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s * 0.2, s * 0.3);
      ctx.lineTo(s * 0.5, s * 0.55);
      ctx.lineTo(s * 0.75, s * 0.4);
      ctx.stroke();
      return;
    }
    // empty active
    ctx.fillStyle = 'rgba(10,40,30,0.55)';
    roundRect(ctx, 4, 4, s - 8, s - 8, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 8]);
    roundRect(ctx, 12, 12, s - 24, s - 24, 12);
    ctx.stroke();
  });
}

export function highlightRingTexture(color: string): THREE.CanvasTexture {
  return texFromCanvas(`ring-${color}`, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.strokeStyle = color;
    ctx.lineWidth = s * 0.08;
    ctx.shadowColor = color;
    ctx.shadowBlur = s * 0.12;
    roundRect(ctx, s * 0.1, s * 0.1, s * 0.8, s * 0.8, s * 0.12);
    ctx.stroke();
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function disposeProceduralTextures() {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}
