/**
 * UnoCardKit 图集 UV / 格子索引
 * 来源：UnoCardKit README + card-overview.html
 * row0 = PNG 底行（牌背 / 万能）
 *
 * 显示：图集内牌面 dual-oriented 美术在采样后需 **垂直翻转** 才能与桌面视角一致
 * （否则数字/箭头上下颠倒）。DOM 与 3D 统一走 crop → dataURL / CanvasTexture。
 */
import type { Card, Color, Rank } from '../game/types';

/** 相对 base，兼容静态托管与非根路径部署（勿用绝对 /uno-kit） */
export const ATLAS_URL = `${import.meta.env.BASE_URL}uno-kit/UnoAtlas2K.png`;
export const ATLAS_PX = 2048;

export const ATLAS = {
  scaleU: 0.077317,
  scaleV: 0.122233,
  strideU: 0.081806,
  strideV: 0.126227,
  marginU: 0.001552,
  marginV: 0.001350,
  biasU: 0,
  biasV: 0,
} as const;

export type AtlasCell = { row: number; col: number };

const FACE = new Map<string, AtlasCell>();

function put(id: string, row: number, col: number) {
  FACE.set(id, { row, col });
}

// row0 底
put('back', 0, 0);
put('wild', 0, 1);
put('wild_Y', 0, 2);
put('wild_R', 0, 3);
put('wild_B', 0, 4);
put('wild_G', 0, 5);
put('wild4', 0, 6);
put('wild4_Y', 0, 7);
put('wild4_R', 0, 8);
put('wild4_B', 0, 9);
put('wild4_G', 0, 10);

// 黄 r1 / reverse r2c0
for (let n = 1; n <= 9; n++) put(`Y_${n}`, 1, n - 1);
put('Y_0', 1, 9);
put('Y_draw2', 1, 10);
put('Y_skip', 1, 11);
put('Y_reverse', 2, 0);

// 红
for (let n = 1; n <= 9; n++) put(`R_${n}`, 2, n);
put('R_0', 2, 10);
put('R_draw2', 2, 11);
put('R_skip', 3, 0);
put('R_reverse', 3, 1);

// 蓝
for (let n = 1; n <= 9; n++) put(`B_${n}`, 3, n + 1);
put('B_0', 3, 11);
put('B_draw2', 4, 0);
put('B_skip', 4, 1);
put('B_reverse', 4, 2);

// 绿
for (let n = 1; n <= 9; n++) put(`G_${n}`, 4, n + 2);
put('G_0', 5, 0);
put('G_draw2', 5, 1);
put('G_skip', 5, 2);
put('G_reverse', 5, 3);

const COLOR_CODE: Record<Color, string> = {
  red: 'R',
  yellow: 'Y',
  blue: 'B',
  green: 'G',
};

const WILD_VARIANT: Record<Color, string> = {
  yellow: 'wild_Y',
  red: 'wild_R',
  blue: 'wild_B',
  green: 'wild_G',
};

const W4_VARIANT: Record<Color, string> = {
  yellow: 'wild4_Y',
  red: 'wild4_R',
  blue: 'wild4_B',
  green: 'wild4_G',
};

export function faceIdForCard(card: Card, currentColor?: Color | null): string {
  if (card.rank === 'wild') {
    if (currentColor) return WILD_VARIANT[currentColor] ?? 'wild';
    return 'wild';
  }
  if (card.rank === 'wild4') {
    if (currentColor) return W4_VARIANT[currentColor] ?? 'wild4';
    return 'wild4';
  }
  if (card.color === 'black') return 'wild';
  const c = COLOR_CODE[card.color];
  const r = rankToAtlas(card.rank);
  return `${c}_${r}`;
}

function rankToAtlas(rank: Rank): string {
  if (rank === 'draw2') return 'draw2';
  if (rank === 'reverse') return 'reverse';
  if (rank === 'skip') return 'skip';
  return rank;
}

export function cellForCard(card: Card, currentColor?: Color | null): AtlasCell {
  const id = faceIdForCard(card, currentColor);
  return FACE.get(id) ?? FACE.get('back')!;
}

export function cellForBack(): AtlasCell {
  return FACE.get('back')!;
}

export function cellUV(row: number, col: number) {
  const scaleX = ATLAS.scaleU;
  const scaleY = ATLAS.scaleV;
  const offsetU = ATLAS.marginU + col * ATLAS.strideU + ATLAS.biasU;
  const offsetV =
    1 - ATLAS.marginV - ATLAS.scaleV - row * ATLAS.strideV + ATLAS.biasV;
  return { scaleX, scaleY, offsetU, offsetV };
}

/**
 * 格子在 PNG 上的像素矩形（原点左上）。
 * flipY=false：high-V ≈ 图底；row0 在底。
 */
export function cellPixelRect(row: number, col: number) {
  const cellW = ATLAS.scaleU * ATLAS_PX;
  const cellH = ATLAS.scaleV * ATLAS_PX;
  const strideW = ATLAS.strideU * ATLAS_PX;
  const marginW = ATLAS.marginU * ATLAS_PX;
  const x = marginW + col * strideW + ATLAS.biasU * ATLAS_PX;
  const { offsetV } = cellUV(row, col);
  const y = offsetV * ATLAS_PX;
  return { x, y, w: cellW, h: cellH };
}

let atlasImage: HTMLImageElement | null = null;
let atlasPromise: Promise<HTMLImageElement> | null = null;
const faceDataUrlCache = new Map<string, string>();

export function loadAtlasImage(): Promise<HTMLImageElement> {
  if (atlasImage?.complete) return Promise.resolve(atlasImage);
  if (atlasPromise) return atlasPromise;
  atlasPromise = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      atlasImage = img;
      resolve(img);
    };
    img.onerror = () => reject(new Error('Failed to load UnoAtlas2K.png'));
    img.src = ATLAS_URL;
  });
  return atlasPromise;
}

/**
 * 裁剪一格并 **垂直翻转**（修正桌面视角上下颠倒），返回 canvas。
 */
export async function cropCardCanvas(
  card: Card,
  currentColor?: Color | null,
  flipY = true,
): Promise<HTMLCanvasElement> {
  const img = await loadAtlasImage();
  const cell = cellForCard(card, currentColor);
  const { x, y, w, h } = cellPixelRect(cell.row, cell.col);
  const canvas = document.createElement('canvas');
  const outW = Math.max(1, Math.round(w * 2));
  const outH = Math.max(1, Math.round(h * 2));
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  if (flipY) {
    ctx.translate(0, outH);
    ctx.scale(1, -1);
  }
  ctx.drawImage(img, x, y, w, h, 0, 0, outW, outH);
  return canvas;
}

/** 同步裁剪（图集已加载时）；未加载返回 null */
export function cropCardCanvasSync(
  card: Card,
  currentColor?: Color | null,
  flipY = true,
): HTMLCanvasElement | null {
  if (!atlasImage?.complete) return null;
  const cell = cellForCard(card, currentColor);
  const { x, y, w, h } = cellPixelRect(cell.row, cell.col);
  const canvas = document.createElement('canvas');
  const outW = Math.max(1, Math.round(w * 2));
  const outH = Math.max(1, Math.round(h * 2));
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  if (flipY) {
    ctx.translate(0, outH);
    ctx.scale(1, -1);
  }
  ctx.drawImage(atlasImage, x, y, w, h, 0, 0, outW, outH);
  return canvas;
}

/** 图集是否已加载且该牌有独立 UV（非 silent 回退到 back） */
export function hasAtlasFace(
  card: Card,
  currentColor?: Color | null,
): boolean {
  if (!atlasImage?.complete) return false;
  const id = faceIdForCard(card, currentColor);
  return FACE.has(id);
}

/** DOM 用：已翻转的 dataURL（带缓存）；无正式 UV / 图集未加载 → null */
export function getCardFaceDataUrl(
  card: Card,
  currentColor?: Color | null,
): string | null {
  if (!hasAtlasFace(card, currentColor)) return null;
  const id = faceIdForCard(card, currentColor);
  const cached = faceDataUrlCache.get(id);
  if (cached) return cached;
  const canvas = cropCardCanvasSync(card, currentColor, true);
  if (!canvas) return null;
  const url = canvas.toDataURL('image/png');
  faceDataUrlCache.set(id, url);
  return url;
}

/** 预热常用牌面（加载图集后调用） */
export async function preloadFaceDataUrls(): Promise<void> {
  await loadAtlasImage();
  const ranks = [
    '0',
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    'draw2',
    'reverse',
    'skip',
  ] as const;
  const colors: Color[] = ['red', 'yellow', 'green', 'blue'];
  for (const color of colors) {
    for (const rank of ranks) {
      getCardFaceDataUrl({ id: 'x', color, rank }, null);
    }
  }
  getCardFaceDataUrl({ id: 'w', color: 'black', rank: 'wild' }, null);
  getCardFaceDataUrl({ id: 'w4', color: 'black', rank: 'wild4' }, null);
  for (const c of colors) {
    getCardFaceDataUrl({ id: 'w', color: 'black', rank: 'wild' }, c);
    getCardFaceDataUrl({ id: 'w4', color: 'black', rank: 'wild4' }, c);
  }
}

/** DOM 样式：用翻转后的整卡图，cover 铺满 */
export function atlasCssForCard(
  card: Card,
  currentColor?: Color | null,
  _displayW = 86,
  _displayH = 136,
): Record<string, string> {
  const url = getCardFaceDataUrl(card, currentColor);
  if (url) {
    return {
      backgroundImage: `url(${url})`,
      backgroundRepeat: 'no-repeat',
      backgroundSize: '100% 100%',
      backgroundPosition: 'center',
    };
  }
  // 图集未就绪 / 无此牌 UV：临时占位（调用方可再叠 temp 内容）
  return {
    backgroundImage: 'none',
    backgroundColor: '#333',
    backgroundRepeat: 'no-repeat',
    backgroundSize: '100% 100%',
    backgroundPosition: 'center',
  };
}
