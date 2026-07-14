import { TUNABLE, boardSizeForMode } from './constants';
import { samePattern, isWild } from './deck';
import type { Card, Cell, CellCard, Color, MapMode } from './types';

export function createBoard(
  mode: MapMode,
  rows?: number,
  cols?: number,
): Cell[][] {
  const size = boardSizeForMode(mode === 'puzzle' ? 'frontier' : mode);
  const R = rows ?? size.rows;
  const C = cols ?? size.cols;
  const allActive = mode === 'arena5';
  return Array.from({ length: R }, (_, r) =>
    Array.from({ length: C }, (_, c) => ({
      row: r,
      col: c,
      content: null,
      active: allActive,
      sealedTurns: 0,
      puzzleTarget: false,
    })),
  );
}

/** 拼图板：mask 1 = 灰色目标格（active），0 = 虚空 */
export function createPuzzleBoard(mask: number[][]): Cell[][] {
  const R = mask.length;
  const C = mask[0]?.length ?? 9;
  return Array.from({ length: R }, (_, r) =>
    Array.from({ length: C }, (_, c) => {
      const target = !!(mask[r]?.[c]);
      return {
        row: r,
        col: c,
        content: null,
        active: target,
        sealedTurns: 0,
        puzzleTarget: target,
      };
    }),
  );
}

/** @deprecated 用 createBoard */
export function createEmptyBoard(rows?: number, cols?: number): Cell[][] {
  return createBoard(TUNABLE.mapMode, rows, cols);
}

export function inBounds(board: Cell[][], r: number, c: number): boolean {
  return r >= 0 && c >= 0 && r < board.length && c < board[0].length;
}

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

export function neighbors(board: Cell[][], r: number, c: number): Cell[] {
  const out: Cell[] = [];
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(board, nr, nc)) out.push(board[nr][nc]);
  }
  return out;
}

/** 已生成且有牌的邻居（匹配用） */
export function occupiedNeighbors(board: Cell[][], r: number, c: number): Cell[] {
  return neighbors(board, r, c).filter((x) => x.active && x.content);
}

export function asPlaced(card: Card, color: Color, owner: CellCard['owner']): CellCard {
  return {
    cardId: card.id,
    color,
    rank: card.rank,
    owner,
  };
}

export function matchesNeighbor(
  p: { color: Color | 'black'; rank: Card['rank'] },
  n: CellCard,
): boolean {
  const pColor = p.color === 'black' ? null : p.color;
  if (pColor && pColor === n.color) return true;
  if (samePattern(p, n)) return true;
  return false;
}

function resolveColor(
  card: Card,
  previewColor?: Color | null,
): Color | 'black' {
  if (isWild(card)) return previewColor ?? 'black';
  return card.color;
}

function matchesAllOccupied(
  _board: Cell[][],
  card: Card,
  _r: number,
  _c: number,
  occ: Cell[],
  previewColor?: Color | null,
): boolean {
  const color = resolveColor(card, previewColor);
  if (color === 'black') {
    // 万能未选色：仅当图案能全匹配（极少）
    return occ.every((n) => {
      if (n.content!.polluted) return false;
      return samePattern(card, n.content!);
    });
  }
  const logical = { color, rank: card.rank };
  return occ.every((n) => {
    if (n.content!.polluted) return false;
    return matchesNeighbor(logical, n.content!);
  });
}

/**
 * 已在盘上的牌，相对当前邻居是否仍合法
 *（无邻居 = 孤立，视为合法）
 */
export function isOccupiedCellLegal(board: Cell[][], r: number, c: number): boolean {
  if (!inBounds(board, r, c)) return false;
  const cell = board[r][c];
  if (!cell?.content) return true;
  if (cell.content.polluted) return true;
  const occ = occupiedNeighbors(board, r, c);
  if (occ.length === 0) return true;
  const logical = { color: cell.content.color, rank: cell.content.rank };
  return occ.every((n) => {
    if (n.content!.polluted) return false;
    return matchesNeighbor(logical, n.content!);
  });
}

/** 全盘所有有牌格是否都满足邻接匹配 */
export function boardAllOccupiedLegal(board: Cell[][]): boolean {
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[0].length; c++) {
      if (board[r][c].content && !isOccupiedCellLegal(board, r, c)) return false;
    }
  }
  return true;
}

/**
 * 两格 content 互换后是否全盘合法
 * - 至少一格有牌
 * - 互换后所有有牌格邻接匹配仍成立
 */
export function wouldSwapBeLegal(
  board: Cell[][],
  r1: number,
  c1: number,
  r2: number,
  c2: number,
): boolean {
  if (!inBounds(board, r1, c1) || !inBounds(board, r2, c2)) return false;
  if (r1 === r2 && c1 === c2) return false;
  const a = board[r1][c1];
  const b = board[r2][c2];
  if (!a.content && !b.content) return false;
  // 临时互换
  const tmp = a.content;
  a.content = b.content;
  b.content = tmp;
  const ok = boardAllOccupiedLegal(board);
  // 还原
  b.content = a.content;
  a.content = tmp;
  return ok;
}

/**
 * 能否放置
 * - arena / 已激活空格：硬匹配（每一已占邻）
 * - frontier 虚空外推：单邻=软匹配；多邻夹缝=硬匹配
 */
export function canPlace(
  board: Cell[][],
  card: Card,
  r: number,
  c: number,
  previewColor?: Color | null,
  mode: MapMode = TUNABLE.mapMode,
): boolean {
  if (!inBounds(board, r, c)) return false;
  const cell = board[r][c];
  if (cell.content) return false;
  if ((cell.sealedTurns ?? 0) > 0) return false;

  // 拼图：只能放在目标剪影格上
  if (mode === 'puzzle') {
    if (!cell.puzzleTarget || !cell.active) return false;
    const occ = occupiedNeighbors(board, r, c);
    if (occ.length === 0) return false;
    return matchesAllOccupied(board, card, r, c, occ, previewColor);
  }

  // 虚空格：仅 frontier 可外推激活
  if (!cell.active) {
    if (mode !== 'frontier') return false;
    const occ = occupiedNeighbors(board, r, c);
    if (occ.length === 0) return false;
    // 单邻软 / 多邻硬 — 规则相同：都必须匹配所有已占邻
    // 单邻时「所有」=1，即软匹配；多邻即硬匹配
    return matchesAllOccupied(board, card, r, c, occ, previewColor);
  }

  // 已激活空格：内填，硬匹配
  const occ = occupiedNeighbors(board, r, c);
  if (occ.length === 0) return false;
  return matchesAllOccupied(board, card, r, c, occ, previewColor);
}

export function legalCells(
  board: Cell[][],
  card: Card,
  previewColor?: Color | null,
  mode: MapMode = TUNABLE.mapMode,
): { row: number; col: number }[] {
  const list: { row: number; col: number }[] = [];
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[0].length; c++) {
      if (canPlace(board, card, r, c, previewColor, mode)) {
        list.push({ row: r, col: c });
      }
    }
  }
  return list;
}

export function hasAnyLegalMove(
  board: Cell[][],
  hand: Card[],
  mode: MapMode = TUNABLE.mapMode,
): boolean {
  for (const card of hand) {
    if (isWild(card)) {
      for (const col of ['red', 'yellow', 'green', 'blue'] as Color[]) {
        if (legalCells(board, card, col, mode).length) return true;
      }
    } else if (legalCells(board, card, null, mode).length) {
      return true;
    }
  }
  return false;
}

export function floodSize(
  board: Cell[][],
  r: number,
  c: number,
  pred: (cell: CellCard) => boolean,
): number {
  const start = board[r][c].content;
  if (!start || !pred(start)) return 0;
  const key = (rr: number, cc: number) => `${rr},${cc}`;
  const seen = new Set<string>();
  const stack = [[r, c]];
  seen.add(key(r, c));
  let n = 0;
  while (stack.length) {
    const [cr, cc] = stack.pop()!;
    const content = board[cr][cc].content;
    if (!content || !pred(content)) continue;
    n++;
    for (const nb of neighbors(board, cr, cc)) {
      if (!nb.active) continue;
      const k = key(nb.row, nb.col);
      if (seen.has(k)) continue;
      if (nb.content && pred(nb.content)) {
        seen.add(k);
        stack.push([nb.row, nb.col]);
      }
    }
  }
  return n;
}

export function colorBlockSize(board: Cell[][], r: number, c: number): number {
  const start = board[r][c].content;
  if (!start || start.polluted) return 0;
  const col = start.color;
  return floodSize(board, r, c, (x) => x.color === col && !x.polluted);
}

export function rankBlockSize(board: Cell[][], r: number, c: number): number {
  const start = board[r][c].content;
  if (!start || start.polluted) return 0;
  const rank = start.rank;
  return floodSize(board, r, c, (x) => x.rank === rank && !x.polluted);
}

export function centerOf(board: Cell[][]): { row: number; col: number } {
  return {
    row: Math.floor(board.length / 2),
    col: Math.floor(board[0].length / 2),
  };
}

/** 是否为可外推的边疆虚空（邻接已占） */
export function isFrontierExpandCell(board: Cell[][], r: number, c: number): boolean {
  if (!inBounds(board, r, c)) return false;
  const cell = board[r][c];
  if (cell.active || cell.content) return false;
  return occupiedNeighbors(board, r, c).length > 0;
}

/** 激活格（拓格时调用） */
export function activateCell(board: Cell[][], r: number, c: number) {
  if (inBounds(board, r, c)) {
    board[r][c].active = true;
  }
}

/** 活跃区域外接矩形 */
export function activeBounds(board: Cell[][]): {
  minR: number;
  maxR: number;
  minC: number;
  maxC: number;
  count: number;
} {
  let minR = board.length;
  let maxR = -1;
  let minC = board[0].length;
  let maxC = -1;
  let count = 0;
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[0].length; c++) {
      if (!board[r][c].active && !board[r][c].content) continue;
      if (!board[r][c].active && !board[r][c].content) continue;
      if (board[r][c].active || board[r][c].content) {
        count++;
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, c);
      }
    }
  }
  if (count === 0) {
    const { row, col } = centerOf(board);
    return { minR: row, maxR: row, minC: col, maxC: col, count: 0 };
  }
  return { minR, maxR, minC, maxC, count };
}
