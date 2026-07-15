/**
 * 对战地图生成（docs/08-对战模式.md §3）
 * 南侧随机据点 → 对中心 180° 镜像
 */
import { versusConfig } from './constants';
import { createEmptyBoard, spawnOf } from './rules';
import type { VersusCell, VersusTileKind } from './types';

export type MapGenResult = {
  board: VersusCell[][];
  seed: number;
  southPlaced: { row: number; col: number; kind: VersusTileKind }[];
};

function mirror180(row: number, col: number, rows: number, cols: number) {
  return { row: rows - 1 - row, col: cols - 1 - col };
}

function manhattan(
  a: { row: number; col: number },
  b: { row: number; col: number },
) {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
}

function key(r: number, c: number) {
  return `${r},${c}`;
}

/** 出生点曼哈顿 ≤1 + 大金矿 不可作随机据点 */
function buildForbidden(rows: number, cols: number): Set<string> {
  const v = versusConfig();
  const forbidden = new Set<string>();
  for (const p of [0, 1] as const) {
    const sp = spawnOf(p);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (manhattan({ row: r, col: c }, sp) <= 1) {
          forbidden.add(key(r, c));
        }
      }
    }
  }
  forbidden.add(key(v.mega.row, v.mega.col));
  return forbidden;
}

function southCandidates(rows: number, cols: number, forbidden: Set<string>) {
  const r0 = Math.ceil(rows / 2); // 9 → 5
  const out: { row: number; col: number }[] = [];
  for (let r = r0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (forbidden.has(key(r, c))) continue;
      const m = mirror180(r, c, rows, cols);
      // 北镜像也必须可放
      if (forbidden.has(key(m.row, m.col))) continue;
      out.push({ row: r, col: c });
    }
  }
  return out;
}

function shufflePick<T>(arr: T[], n: number, rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a.slice(0, Math.min(n, a.length));
}

function placeKind(
  board: VersusCell[][],
  row: number,
  col: number,
  kind: VersusTileKind,
) {
  board[row]![col]!.tileKind = kind;
  board[row]![col]!.ammo = 0;
}

function placeWithMirror(
  board: VersusCell[][],
  row: number,
  col: number,
  kind: VersusTileKind,
  rows: number,
  cols: number,
  used: Set<string>,
): boolean {
  const m = mirror180(row, col, rows, cols);
  const k1 = key(row, col);
  const k2 = key(m.row, m.col);
  if (used.has(k1) || used.has(k2)) return false;
  if (board[row]![col]!.tileKind !== 'none') return false;
  if (board[m.row]![m.col]!.tileKind !== 'none') return false;
  placeKind(board, row, col, kind);
  placeKind(board, m.row, m.col, kind);
  used.add(k1);
  used.add(k2);
  return true;
}

/**
 * 生成一局据点：中心 mega + 每侧 goldsPerSide 金 + turretsPerSide 炮（镜像）
 */
export function generateVersusMap(rng: () => number, seed: number): MapGenResult {
  const v = versusConfig();
  const rows = v.boardRows;
  const cols = v.boardCols;
  const needGold = v.goldsPerSide;
  const needTurret = v.turretsPerSide;
  const need = needGold + needTurret;
  const maxTry = 48;

  for (let attempt = 0; attempt < maxTry; attempt++) {
    const board = createEmptyBoard(rows, cols);
    const forbidden = buildForbidden(rows, cols);
    placeKind(board, v.mega.row, v.mega.col, 'mega');

    const candidates = southCandidates(rows, cols, forbidden);
    if (candidates.length < need) continue;

    const picked = shufflePick(candidates, need, rng);
    if (picked.length < need) continue;

    const used = new Set<string>([key(v.mega.row, v.mega.col)]);
    const southPlaced: { row: number; col: number; kind: VersusTileKind }[] =
      [];
    let ok = true;

    for (let i = 0; i < picked.length; i++) {
      const p = picked[i]!;
      const kind: VersusTileKind = i < needGold ? 'gold' : 'turret';
      if (!placeWithMirror(board, p.row, p.col, kind, rows, cols, used)) {
        ok = false;
        break;
      }
      southPlaced.push({ row: p.row, col: p.col, kind });
    }
    if (!ok || southPlaced.length !== need) continue;

    const counts = countTiles(board);
    if (counts.mega !== 1) continue;
    if (counts.gold !== needGold * 2) continue;
    if (counts.turret !== needTurret * 2) continue;

    // 出生圈无据点
    let spawnOk = true;
    for (const p of [0, 1] as const) {
      const sp = spawnOf(p);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (manhattan({ row: r, col: c }, sp) <= 1) {
            if (board[r]![c]!.tileKind !== 'none') spawnOk = false;
          }
        }
      }
    }
    if (!spawnOk) continue;

    return { board, seed, southPlaced };
  }

  return generateFallbackMap(seed);
}

function generateFallbackMap(seed: number): MapGenResult {
  const v = versusConfig();
  const rows = v.boardRows;
  const cols = v.boardCols;
  const board = createEmptyBoard(rows, cols);
  placeKind(board, v.mega.row, v.mega.col, 'mega');

  const south: { row: number; col: number; kind: VersusTileKind }[] = [
    { row: 6, col: 1, kind: 'gold' },
    { row: 6, col: 7, kind: 'gold' },
    { row: 7, col: 2, kind: 'turret' },
  ];
  const used = new Set<string>([key(v.mega.row, v.mega.col)]);
  for (const p of south) {
    placeWithMirror(board, p.row, p.col, p.kind, rows, cols, used);
  }
  return { board, seed, southPlaced: south };
}

export function countTiles(board: VersusCell[][]) {
  const c = { none: 0, gold: 0, turret: 0, mega: 0 };
  for (const row of board) {
    for (const cell of row) c[cell.tileKind]++;
  }
  return c;
}
