/**
 * 拼图关卡：9×9
 *
 * 第 1 关 = 新手九宫（8 格）；其后走廊/主题关；终关星核
 *
 * 形状约束（第 2 关起）：
 * 1) 四连通
 * 2) 横/竖连续：普通关 ≤3，终关 ≤4
 * 3) 紧凑，避免悬空碎块
 */
export type PuzzleShapeId =
  | 'intro'
  | 'cat'
  | 'lightning'
  | 'fish'
  | 'moon'
  | 'key'
  | 'stairs'
  | 'wave'
  | 'ring'
  | 'nexus';

export interface PuzzleDef {
  id: PuzzleShapeId;
  name: string;
  maxTurns: number;
  mask: number[][];
  anchor?: { row: number; col: number };
  hard?: boolean;
  /** 新手引导关 */
  tutorial?: boolean;
}

const Z = 0;
const T = 1;

/**
 * 新手 · 九宫缺一块（8 格）
 * 3×3 缺口在「第二行第三个」位置（块内 row1 col2）
 */
const INTRO: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, Z, T, T, Z, Z, Z, Z], // 第二行第三格为空
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];
const CAT: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, T, T, Z, T, Z, Z],
  [Z, Z, Z, Z, T, T, T, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, Z, T, Z, T, T, Z, Z],
  [Z, Z, Z, T, T, Z, T, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];
const LIGHTNING: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, Z, T, Z, T, T, Z, Z],
  [Z, Z, Z, Z, T, T, T, Z, Z],
  [Z, Z, Z, T, T, Z, T, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];
const FISH: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, T, T, T, Z, T, Z, Z],
  [Z, Z, T, Z, T, T, T, Z, Z],
  [Z, Z, T, T, Z, T, T, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];
const MOON: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, T, T, T, Z, Z],
  [Z, Z, Z, T, T, Z, T, Z, Z],
  [Z, Z, Z, T, Z, T, T, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, Z, Z, T, T, T, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];
const KEY: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, T, Z, T, T, Z, Z, Z],
  [Z, Z, T, T, T, Z, Z, Z, Z],
  [Z, Z, T, T, Z, T, Z, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];
const STAIRS: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, T, T, T, Z, Z, Z, Z],
  [Z, Z, T, T, Z, T, Z, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, T, Z, T, T, Z, Z, Z],
  [Z, Z, T, T, T, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];
const WAVE: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, T, Z, T, T, Z, Z, Z],
  [Z, Z, T, T, Z, T, Z, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, T, T, T, Z, Z, Z, Z],
  [Z, Z, T, Z, T, T, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];
const RING: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, T, T, Z, T, T, Z, Z],
  [Z, Z, T, Z, T, T, T, Z, Z],
  [Z, Z, T, T, T, Z, T, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];
const NEXUS: number[][] = [
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
  [Z, Z, Z, T, T, T, Z, Z, Z],
  [Z, Z, Z, T, T, T, T, Z, Z],
  [Z, Z, Z, Z, Z, Z, T, Z, Z],
  [Z, Z, Z, T, T, T, T, Z, Z],
  [Z, Z, T, T, T, T, Z, Z, Z],
  [Z, Z, T, T, T, T, Z, Z, Z],
  [Z, Z, T, T, T, T, Z, Z, Z],
  [Z, Z, Z, Z, Z, Z, Z, Z, Z],
];

export function puzzleTargetCount(mask: number[][]): number {
  let n = 0;
  for (const row of mask) for (const v of row) if (v) n++;
  return n;
}

export function firstTargetCell(mask: number[][]): { row: number; col: number } {
  for (let r = 0; r < mask.length; r++) {
    for (let c = 0; c < mask[r].length; c++) {
      if (mask[r][c]) return { row: r, col: c };
    }
  }
  return { row: 4, col: 4 };
}

export function countSolidBlocks(mask: number[][], h: number, w: number): number {
  let n = 0;
  const R = mask.length;
  const C = mask[0]?.length ?? 0;
  for (let r = 0; r <= R - h; r++) {
    for (let c = 0; c <= C - w; c++) {
      let full = true;
      for (let dr = 0; dr < h && full; dr++) {
        for (let dc = 0; dc < w; dc++) {
          if (!mask[r + dr][c + dc]) { full = false; break; }
        }
      }
      if (full) n++;
    }
  }
  return n;
}

export function maxStraightRun(mask: number[][]): { h: number; v: number } {
  let mh = 0, mv = 0;
  const R = mask.length, C = mask[0]?.length ?? 0;
  for (let r = 0; r < R; r++) {
    let run = 0;
    for (let c = 0; c < C; c++) {
      if (mask[r][c]) { run++; mh = Math.max(mh, run); } else run = 0;
    }
  }
  for (let c = 0; c < C; c++) {
    let run = 0;
    for (let r = 0; r < R; r++) {
      if (mask[r][c]) { run++; mv = Math.max(mv, run); } else run = 0;
    }
  }
  return { h: mh, v: mv };
}

/** 外接矩形密度 = 目标格数 / (宽×高) */
export function maskDensity(mask: number[][]): number {
  let minR = 9, maxR = 0, minC = 9, maxC = 0, n = 0;
  for (let r = 0; r < mask.length; r++) {
    for (let c = 0; c < mask[r].length; c++) {
      if (!mask[r][c]) continue;
      n++;
      minR = Math.min(minR, r); maxR = Math.max(maxR, r);
      minC = Math.min(minC, c); maxC = Math.max(maxC, c);
    }
  }
  if (n === 0) return 0;
  return n / ((maxR - minR + 1) * (maxC - minC + 1));
}

export const PUZZLES: Record<PuzzleShapeId, PuzzleDef> = {
  intro: {
    id: 'intro',
    name: '新手',
    maxTurns: 16,
    mask: INTRO,
    /** 九宫左上 */
    anchor: { row: 3, col: 3 },
    tutorial: true,
  },
  cat: {
    id: 'cat',
    name: '猫头',
    maxTurns: 28,
    mask: CAT,
    anchor: { row: 4, col: 4 },
  },
  lightning: {
    id: 'lightning',
    name: '闪电',
    maxTurns: 28,
    mask: LIGHTNING,
    anchor: { row: 4, col: 4 },
  },
  fish: {
    id: 'fish',
    name: '小鱼',
    maxTurns: 28,
    mask: FISH,
    anchor: { row: 3, col: 4 },
  },
  moon: {
    id: 'moon',
    name: '弯月',
    maxTurns: 28,
    mask: MOON,
    anchor: { row: 4, col: 5 },
  },
  key: {
    id: 'key',
    name: '钥匙',
    maxTurns: 28,
    mask: KEY,
    anchor: { row: 4, col: 4 },
  },
  stairs: {
    id: 'stairs',
    name: '阶梯',
    maxTurns: 28,
    mask: STAIRS,
    anchor: { row: 4, col: 3 },
  },
  wave: {
    id: 'wave',
    name: '波浪',
    maxTurns: 28,
    mask: WAVE,
    anchor: { row: 4, col: 4 },
  },
  ring: {
    id: 'ring',
    name: '戒指',
    maxTurns: 28,
    mask: RING,
    anchor: { row: 5, col: 4 },
  },
  nexus: {
    id: 'nexus',
    name: '星核',
    maxTurns: 40,
    mask: NEXUS,
    anchor: { row: 4, col: 4 },
    hard: true,
  },
};

export const PUZZLE_STAGE_ORDER: PuzzleShapeId[] = [
  'intro',
  'cat',
  'lightning',
  'fish',
  'moon',
  'key',
  'stairs',
  'wave',
  'ring',
  'nexus',
];

function isConnected(mask: number[][]): boolean {
  const cells: [number, number][] = [];
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++)
      if (mask[r][c]) cells.push([r, c]);
  if (!cells.length) return false;
  const set = new Set(cells.map(([r, c]) => `${r},${c}`));
  const seen = new Set<string>();
  const q: [number, number][] = [cells[0]];
  seen.add(`${cells[0][0]},${cells[0][1]}`);
  while (q.length) {
    const [r, c] = q.pop()!;
    for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      const k = `${r + dr},${c + dc}`;
      if (set.has(k) && !seen.has(k)) { seen.add(k); q.push([r + dr, c + dc]); }
    }
  }
  return seen.size === cells.length;
}

if (typeof console !== 'undefined') {
  for (const id of PUZZLE_STAGE_ORDER) {
    const p = PUZZLES[id];
    if (!isConnected(p.mask)) console.warn(`[puzzles] ${id} not connected`);
    const a = p.anchor;
    if (a && !p.mask[a.row]?.[a.col]) console.warn(`[puzzles] ${id} bad anchor`);
    const { h, v } = maxStraightRun(p.mask);
    const lim = p.hard ? 4 : 3;
    if (h > lim || v > lim) console.warn(`[puzzles] ${id} straight run H=${h} V=${v} > ${lim}`);
    const dens = maskDensity(p.mask);
    const minDens = p.hard ? 0.4 : 0.42;
    if (dens < minDens) console.warn(`[puzzles] ${id} density ${dens.toFixed(2)} < ${minDens} (too sparse)`);
  }
}
