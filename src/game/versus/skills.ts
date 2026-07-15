/**
 * 对战战技辅助（M4 炮塔 · M5 功能）
 */
import type { Card, Rank } from '../types';
import type { VersusCell, VersusPlayerId } from './types';

/** 一期可作战技打出的手牌 */
export function isSkillCard(card: Card): boolean {
  return card.rank === 'skip' || card.rank === 'wild';
}

export function skillCardLabel(rank: Rank): string {
  if (rank === 'skip') return '停手';
  if (rank === 'wild') return '改色';
  return rank;
}

/** 己方控制且有弹药的炮塔 */
export function listArmedTurrets(
  board: VersusCell[][],
  player: VersusPlayerId,
): { row: number; col: number; ammo: number }[] {
  const out: { row: number; col: number; ammo: number }[] = [];
  for (const row of board) {
    for (const cell of row) {
      if (cell.tileKind !== 'turret') continue;
      if (cell.content?.owner !== player) continue;
      if ((cell.ammo ?? 0) <= 0) continue;
      out.push({ row: cell.row, col: cell.col, ammo: cell.ammo });
    }
  }
  return out;
}

export function totalAmmo(
  board: VersusCell[][],
  player: VersusPlayerId,
): number {
  return listArmedTurrets(board, player).reduce((s, t) => s + t.ammo, 0);
}

export function canFireThisTurn(
  board: VersusCell[][],
  player: VersusPlayerId,
  skillUsed: boolean,
): boolean {
  if (skillUsed) return false;
  return totalAmmo(board, player) > 0;
}

/** 可被炮击的目标：任意有牌格 */
export function fireTargets(board: VersusCell[][]): { row: number; col: number }[] {
  const out: { row: number; col: number }[] = [];
  for (const row of board) {
    for (const cell of row) {
      if (cell.content) out.push({ row: cell.row, col: cell.col });
    }
  }
  return out;
}

/**
 * 消耗 1 弹药：优先弹药最多的己方炮，同分偏左上
 */
export function consumeOneAmmo(
  board: VersusCell[][],
  player: VersusPlayerId,
): { row: number; col: number } | null {
  const armed = listArmedTurrets(board, player);
  if (!armed.length) return null;
  armed.sort((a, b) => b.ammo - a.ammo || a.row - b.row || a.col - b.col);
  const t = armed[0]!;
  const cell = board[t.row]![t.col]!;
  cell.ammo = Math.max(0, (cell.ammo ?? 0) - 1);
  return { row: t.row, col: t.col };
}

/** 拆除格上的牌；据点保留；炮塔弹药清零 */
export function destroyCellContent(board: VersusCell[][], row: number, col: number) {
  const cell = board[row]?.[col];
  if (!cell?.content) return null;
  const removed = cell.content;
  cell.content = null;
  if (cell.tileKind === 'turret') {
    cell.ammo = 0;
  }
  return removed;
}
