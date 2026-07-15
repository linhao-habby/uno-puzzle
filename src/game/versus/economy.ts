/**
 * 对战金币与终局比拼（docs/08-对战模式.md §6 / §8）
 */
import type { Card, Rank } from '../types';
import { versusConfig } from './constants';
import type { VersusCell, VersusMatchEnd, VersusPlayerId } from './types';

function isNumberRank(rank: Rank): boolean {
  return rank >= '0' && rank <= '9';
}

/** 占领金矿瞬间：数字 max(1,点)；功能 +3 */
export function goldMinePlaceBonus(card: Card): number {
  const v = versusConfig();
  if (isNumberRank(card.rank)) {
    const n = Number(card.rank);
    return Math.max(v.goldMineFace0, n);
  }
  return v.goldMineFuncPlace;
}

export function megaPlaceBonus(): number {
  return versusConfig().megaPlaceBonus;
}

/** 炮塔灌弹 */
export function turretAmmoOnPlace(card: Card): number {
  const cap = versusConfig().turretAmmoCap;
  if (isNumberRank(card.rank)) {
    return Math.min(Number(card.rank), cap);
  }
  return 1;
}

export function countControlledMines(
  board: VersusCell[][],
  player: VersusPlayerId,
): { gold: number; mega: number } {
  let gold = 0;
  let mega = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell.content?.owner !== player) continue;
      if (cell.tileKind === 'gold') gold++;
      if (cell.tileKind === 'mega') mega++;
    }
  }
  return { gold, mega };
}

/** 回合开始维护：每金矿 +upkeep，控制 mega +megaUpkeep */
export function computeUpkeep(
  board: VersusCell[][],
  player: VersusPlayerId,
): number {
  const v = versusConfig();
  const { gold, mega } = countControlledMines(board, player);
  return gold * v.goldMineUpkeep + mega * v.megaUpkeep;
}

/** 放置据点瞬间结算金币 */
export function computePlaceCaptureBonus(
  board: VersusCell[][],
  row: number,
  col: number,
  card: Card,
): { amount: number; reason: 'place_mine' | 'place_mega' | null } {
  const cell = board[row]?.[col];
  if (!cell) return { amount: 0, reason: null };
  if (cell.tileKind === 'mega') {
    return { amount: megaPlaceBonus(), reason: 'place_mega' };
  }
  if (cell.tileKind === 'gold') {
    return { amount: goldMinePlaceBonus(card), reason: 'place_mine' };
  }
  return { amount: 0, reason: null };
}

export function countOwnedCells(
  board: VersusCell[][],
  player: VersusPlayerId,
): number {
  let n = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell.content?.owner === player) n++;
    }
  }
  return n;
}

/** 己方牌到中心曼哈顿距离之和（越小越靠中） */
export function sumDistanceToCenter(
  board: VersusCell[][],
  player: VersusPlayerId,
  center = { row: 4, col: 4 },
): number {
  let sum = 0;
  let n = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell.content?.owner !== player) continue;
      sum +=
        Math.abs(cell.row - center.row) + Math.abs(cell.col - center.col);
      n++;
    }
  }
  // 无人占格时给极大值，避免 0 误胜
  return n === 0 ? 9999 : sum;
}

/**
 * 到点比拼
 * 1 金 2 格数 3 靠中（距离和更小）4 平局
 */
export function resolveTimeoutCompare(
  board: VersusCell[][],
  gold: [number, number],
  reason: VersusMatchEnd['reason'] = 'main_actions',
): VersusMatchEnd {
  if (gold[0] > gold[1]) {
    return { winner: 0, reason, gold: [...gold] as [number, number] };
  }
  if (gold[1] > gold[0]) {
    return { winner: 1, reason, gold: [...gold] as [number, number] };
  }
  const c0 = countOwnedCells(board, 0);
  const c1 = countOwnedCells(board, 1);
  if (c0 > c1) {
    return { winner: 0, reason, gold: [...gold] as [number, number] };
  }
  if (c1 > c0) {
    return { winner: 1, reason, gold: [...gold] as [number, number] };
  }
  const d0 = sumDistanceToCenter(board, 0);
  const d1 = sumDistanceToCenter(board, 1);
  if (d0 < d1) {
    return { winner: 0, reason, gold: [...gold] as [number, number] };
  }
  if (d1 < d0) {
    return { winner: 1, reason, gold: [...gold] as [number, number] };
  }
  return { winner: 'draw', reason, gold: [...gold] as [number, number] };
}
