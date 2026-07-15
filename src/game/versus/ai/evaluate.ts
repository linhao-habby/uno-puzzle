/**
 * 局面启发式（完全信息 · A01）
 */
import type { Card, Color, Rank } from '../../types';
import { versusConfig } from '../constants';
import type { VersusCell, VersusPlayerId } from '../types';
import { totalAmmo } from '../skills';
import { isWild } from '../../deck';
import type { AiDifficulty } from './types';

function isNum(r: Rank): boolean {
  return r >= '0' && r <= '9';
}

function faceVal(card: Card): number {
  if (isNum(card.rank)) return Math.max(1, Number(card.rank));
  return 3;
}

export function countMines(board: VersusCell[][], p: VersusPlayerId) {
  let gold = 0;
  let mega = 0;
  let cells = 0;
  let minDist = 99;
  const megaPos = versusConfig().mega;
  for (const row of board) {
    for (const cell of row) {
      if (cell.content?.owner !== p) continue;
      cells++;
      if (cell.tileKind === 'gold') gold++;
      if (cell.tileKind === 'mega') mega++;
      const d =
        Math.abs(cell.row - megaPos.row) + Math.abs(cell.col - megaPos.col);
      if (d < minDist) minDist = d;
    }
  }
  return { gold, mega, cells, minDist: minDist === 99 ? 12 : minDist };
}

/** 静态局面分（AI 视角 me） */
export function evaluateState(
  board: VersusCell[][],
  gold: [number, number],
  me: VersusPlayerId,
  difficulty: AiDifficulty,
): number {
  const opp: VersusPlayerId = me === 0 ? 1 : 0;
  const v = versusConfig();
  const my = countMines(board, me);
  const op = countMines(board, opp);
  const myAmmo = totalAmmo(board, me);
  const opAmmo = totalAmmo(board, opp);

  let wGold = 12;
  let wUpkeep = 18;
  let wMega = 35;
  let wCenter = 8;
  let wCells = 2;
  let wAmmo = 6;
  let wThreat = 20;
  if (difficulty === 'easy') {
    wGold = 8;
    wUpkeep = 10;
    wMega = 15;
    wCenter = 3;
    wThreat = 8;
  } else if (difficulty === 'hard') {
    wGold = 14;
    wUpkeep = 22;
    wMega = 45;
    wCenter = 12;
    wThreat = 35;
    wAmmo = 9;
  }

  const goldLead = gold[me] - gold[opp];
  const upkeep =
    my.gold * v.goldMineUpkeep +
    my.mega * v.megaUpkeep -
    (op.gold * v.goldMineUpkeep + op.mega * v.megaUpkeep);
  const center = (12 - my.minDist) - (12 - op.minDist) * 0.6;
  const threat =
    gold[opp] >= v.goldTarget * 0.75
      ? (gold[opp] / v.goldTarget) * wThreat
      : (gold[opp] / v.goldTarget) * wThreat * 0.35;

  return (
    goldLead * wGold +
    upkeep * wUpkeep +
    (my.mega - op.mega) * wMega +
    center * wCenter +
    (my.cells - op.cells) * wCells +
    (myAmmo - opAmmo) * wAmmo -
    threat
  );
}

/** 放置即时战术分 */
export function placeTacticalScore(
  board: VersusCell[][],
  row: number,
  col: number,
  card: Card,
  me: VersusPlayerId,
  difficulty: AiDifficulty,
): number {
  const cell = board[row]?.[col];
  if (!cell) return -999;
  const v = versusConfig();
  let s = 0;
  if (cell.tileKind === 'mega') {
    s += 55 + (difficulty === 'hard' ? 15 : 0);
  } else if (cell.tileKind === 'gold') {
    s += 12 + faceVal(card) * 2.2;
  } else if (cell.tileKind === 'turret') {
    const ammo = isNum(card.rank)
      ? Math.min(Number(card.rank), v.turretAmmoCap)
      : 1;
    const need = totalAmmo(board, me) === 0 ? 18 : 6;
    s += need + ammo * 3;
  } else {
    s += 1;
  }
  // 靠中心
  const m = v.mega;
  const dist = Math.abs(row - m.row) + Math.abs(col - m.col);
  s += (8 - dist) * (difficulty === 'easy' ? 0.4 : 1.2);
  // 保留万能（主行动少用）
  if (isWild(card) && cell.tileKind === 'none') {
    s -= difficulty === 'hard' ? 14 : 8;
  }
  if (card.rank === 'skip' && cell.tileKind === 'none') {
    s -= 6; // 跳过更适合战技
  }
  return s;
}

export function fireTargetScore(
  board: VersusCell[][],
  row: number,
  col: number,
  me: VersusPlayerId,
  oppGold: number,
  difficulty: AiDifficulty,
): number {
  const cell = board[row]?.[col];
  if (!cell?.content) return -999;
  if (cell.content.owner === me) {
    return difficulty === 'easy' ? -999 : -40; // 基本不打自己
  }
  let s = 8;
  if (cell.tileKind === 'mega') s += 50;
  else if (cell.tileKind === 'gold') s += 28;
  else if (cell.tileKind === 'turret') s += 14;
  const v = versusConfig();
  if (oppGold >= v.goldTarget * 0.7) s += 18;
  if (difficulty === 'easy') s *= 0.55;
  if (difficulty === 'hard') s *= 1.15;
  return s;
}

/** 改色：仅利己 — 改己方格是否让手牌多一张能接邻边空位（粗估） */
export function recolorSelfScore(
  board: VersusCell[][],
  row: number,
  col: number,
  newColor: Color,
  hand: Card[],
  me: VersusPlayerId,
): number {
  const cell = board[row]?.[col];
  if (!cell?.content || cell.content.owner !== me) return -5;
  if (cell.content.color === newColor) return -2;
  // 邻接空位数量 * 手牌同色数
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  let emptyN = 0;
  for (const [dr, dc] of dirs) {
    const n = board[row + dr]?.[col + dc];
    if (n && !n.content) emptyN++;
  }
  const colorHits = hand.filter(
    (c) => c.color === newColor || isWild(c),
  ).length;
  return emptyN * 3 + colorHits * 4;
}
