/**
 * 对战放置规则（docs/08-对战模式.md §5）
 * 硬约束：不修改 board.ts 语义，逻辑自包含
 */
import { isWild, samePattern } from '../deck';
import type { Card, Color } from '../types';
import { versusConfig } from './constants';
import type { VersusCell, VersusPlayerId } from './types';

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

export function inBounds(board: VersusCell[][], r: number, c: number): boolean {
  return r >= 0 && c >= 0 && r < board.length && c < (board[0]?.length ?? 0);
}

export function spawnOf(player: VersusPlayerId): { row: number; col: number } {
  const v = versusConfig();
  return player === 0 ? { ...v.spawnP0 } : { ...v.spawnP1 };
}

export function createEmptyBoard(rows: number, cols: number): VersusCell[][] {
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      row: r,
      col: c,
      tileKind: 'none' as const,
      content: null,
      ammo: 0,
    })),
  );
}

function occupiedNeighbors(board: VersusCell[][], r: number, c: number): VersusCell[] {
  const out: VersusCell[] = [];
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(board, nr, nc)) continue;
    const cell = board[nr][nc]!;
    if (cell.content) out.push(cell);
  }
  return out;
}

function matchesNeighbor(
  p: { color: Color; rank: Card['rank'] },
  n: { color: Color; rank: Card['rank'] },
): boolean {
  if (p.color === n.color) return true;
  if (samePattern(p, n)) return true;
  return false;
}

function resolvePlaceColor(card: Card, previewColor?: Color | null): Color | 'black' {
  if (isWild(card)) return previewColor ?? 'black';
  return card.color === 'black' ? 'black' : card.color;
}

/**
 * @param hasPlaced 该玩家本局是否已成功放过至少 1 张
 */
export function canPlaceVersus(
  board: VersusCell[][],
  card: Card,
  row: number,
  col: number,
  player: VersusPlayerId,
  hasPlaced: boolean,
  previewColor?: Color | null,
): boolean {
  if (!inBounds(board, row, col)) return false;
  const cell = board[row][col]!;
  if (cell.content) return false;

  if (!hasPlaced) {
    const sp = spawnOf(player);
    return row === sp.row && col === sp.col;
  }

  const occ = occupiedNeighbors(board, row, col);
  const ownAdj = occ.some((n) => n.content!.owner === player);
  if (!ownAdj) return false;

  const color = resolvePlaceColor(card, previewColor);
  if (color === 'black') {
    // 万能未选色：仅当 rank  alone 能匹配所有邻居（极少）
    return occ.every((n) => samePattern(card, n.content!));
  }
  const logical = { color, rank: card.rank };
  return occ.every((n) => matchesNeighbor(logical, n.content!));
}

export function legalCellsVersus(
  board: VersusCell[][],
  card: Card,
  player: VersusPlayerId,
  hasPlaced: boolean,
  previewColor?: Color | null,
): { row: number; col: number }[] {
  const out: { row: number; col: number }[] = [];
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[0]!.length; c++) {
      if (canPlaceVersus(board, card, r, c, player, hasPlaced, previewColor)) {
        out.push({ row: r, col: c });
      }
    }
  }
  return out;
}

/** 万能：是否存在某一色可放在该格 */
export function canPlaceWildAnyColor(
  board: VersusCell[][],
  card: Card,
  row: number,
  col: number,
  player: VersusPlayerId,
  hasPlaced: boolean,
): boolean {
  const colors: Color[] = ['red', 'yellow', 'green', 'blue'];
  return colors.some((c) =>
    canPlaceVersus(board, card, row, col, player, hasPlaced, c),
  );
}

export function legalCellsWildAnyColor(
  board: VersusCell[][],
  card: Card,
  player: VersusPlayerId,
  hasPlaced: boolean,
): { row: number; col: number }[] {
  const set = new Map<string, { row: number; col: number }>();
  for (const col of ['red', 'yellow', 'green', 'blue'] as Color[]) {
    for (const p of legalCellsVersus(board, card, player, hasPlaced, col)) {
      set.set(`${p.row},${p.col}`, p);
    }
  }
  return [...set.values()];
}
