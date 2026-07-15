/**
 * AI 决策：枚举 + 启发式 + 温度抽样
 */
import { isWild } from '../../deck';
import type { Color } from '../../types';
import { COLORS } from '../../constants';
import type { VersusGame } from '../VersusGame';
import {
  canPlaceVersus,
  legalCellsVersus,
  legalCellsWildAnyColor,
} from '../rules';
import { canFireThisTurn, fireTargets } from '../skills';
import type { VersusPlayerId } from '../types';
import {
  evaluateState,
  fireTargetScore,
  placeTacticalScore,
  recolorSelfScore,
} from './evaluate';
import type { AiDifficulty, ScoredAction, VersusAiAction } from './types';
import { versusConfig } from '../constants';

function rngRange(a: number, b: number) {
  return a + Math.random() * (b - a);
}

function softmaxSample(items: ScoredAction[], temperature: number): VersusAiAction {
  if (!items.length) return { type: 'end_turn' };
  if (items.length === 1) return items[0]!.action;
  const t = Math.max(0.05, temperature);
  const maxS = Math.max(...items.map((i) => i.score));
  const exps = items.map((i) => Math.exp((i.score - maxS) / t));
  const sum = exps.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum;
  for (let i = 0; i < items.length; i++) {
    r -= exps[i]!;
    if (r <= 0) return items[i]!.action;
  }
  return items[items.length - 1]!.action;
}

function topK(items: ScoredAction[], k: number): ScoredAction[] {
  return [...items].sort((a, b) => b.score - a.score).slice(0, Math.max(1, k));
}

function enumeratePlaces(
  game: VersusGame,
  me: VersusPlayerId,
  difficulty: AiDifficulty,
): ScoredAction[] {
  const hand = game.hands[me];
  const board = game.board;
  const placed = game.hasPlaced[me];
  const k = versusConfig().ai.topK[difficulty];
  const out: ScoredAction[] = [];
  const base = evaluateState(board, game.gold, me, difficulty);

  for (const card of hand) {
    let cells: { row: number; col: number }[] = [];
    if (isWild(card)) {
      cells = legalCellsWildAnyColor(board, card, me, placed);
    } else {
      cells = legalCellsVersus(board, card, me, placed, null);
    }
    // 每张牌只评 Top 格
    const scoredCells: { row: number; col: number; s: number; color?: Color }[] =
      [];
    for (const p of cells) {
      if (isWild(card)) {
        for (const color of COLORS) {
          if (!canPlaceVersus(board, card, p.row, p.col, me, placed, color))
            continue;
          const tac = placeTacticalScore(
            board,
            p.row,
            p.col,
            card,
            me,
            difficulty,
          );
          scoredCells.push({ row: p.row, col: p.col, s: tac, color });
        }
      } else {
        const tac = placeTacticalScore(
          board,
          p.row,
          p.col,
          card,
          me,
          difficulty,
        );
        scoredCells.push({ row: p.row, col: p.col, s: tac });
      }
    }
    scoredCells.sort((a, b) => b.s - a.s);
    for (const c of scoredCells.slice(0, k)) {
      // 局面分近似：base + tactical - 轻微手牌消耗
      const score = base + c.s + (Math.random() - 0.5) * (difficulty === 'easy' ? 12 : 3);
      out.push({
        action: {
          type: 'place',
          cardId: card.id,
          row: c.row,
          col: c.col,
          color: c.color,
        },
        score,
        label: `place ${card.rank}@${c.row},${c.col}`,
      });
    }
  }
  return out;
}

function drawScore(game: VersusGame, me: VersusPlayerId, difficulty: AiDifficulty): number {
  const places = enumeratePlaces(game, me, difficulty);
  const best = places.length ? Math.max(...places.map((p) => p.score)) : -999;
  const hand = game.hands[me];
  const flex = hand.filter((c) => isWild(c) || c.rank === 'skip').length;
  let s = evaluateState(game.board, game.gold, me, difficulty) - 4;
  if (places.length === 0) s += 40;
  else if (best < evaluateState(game.board, game.gold, me, difficulty) + 6) s += 8;
  if (hand.length <= 3) s += 6;
  if (flex === 0 && places.length < 2) s += 10;
  if (difficulty === 'easy') s += rngRange(-5, 15);
  return s;
}

/** 主行动决策 */
export function decideMainAction(
  game: VersusGame,
  me: VersusPlayerId,
  difficulty: AiDifficulty,
): VersusAiAction {
  const temp = versusConfig().ai.temperature[difficulty];
  const places = enumeratePlaces(game, me, difficulty);
  const candidates: ScoredAction[] = [...places];
  candidates.push({
    action: { type: 'draw' },
    score: drawScore(game, me, difficulty),
    label: 'draw',
  });
  if (!candidates.length) return { type: 'draw' };
  const pool = topK(candidates, difficulty === 'easy' ? 5 : 4);
  return softmaxSample(pool, temp);
}

/** 战技决策 */
export function decideSkillAction(
  game: VersusGame,
  me: VersusPlayerId,
  difficulty: AiDifficulty,
): VersusAiAction {
  const temp = versusConfig().ai.temperature[difficulty];
  const opp: VersusPlayerId = me === 0 ? 1 : 0;
  const v = versusConfig();
  const candidates: ScoredAction[] = [];
  const base = evaluateState(game.board, game.gold, me, difficulty);

  // EndTurn baseline
  candidates.push({
    action: { type: 'end_turn' },
    score: base + (difficulty === 'easy' ? 6 : 2),
    label: 'end',
  });

  // Fire
  if (canFireThisTurn(game.board, me, game.skillUsedThisTurn)) {
    for (const t of fireTargets(game.board)) {
      const fs = fireTargetScore(
        game.board,
        t.row,
        t.col,
        me,
        game.gold[opp],
        difficulty,
      );
      if (fs < 0) continue;
      candidates.push({
        action: { type: 'fire', row: t.row, col: t.col },
        score: base + fs,
        label: `fire ${t.row},${t.col}`,
      });
    }
  }

  // Skip
  if (game.hands[me].some((c) => c.rank === 'skip')) {
    let skipV = 10;
    if (game.gold[opp] >= v.goldTarget * 0.65) skipV += 25;
    if (game.gold[opp] >= v.goldTarget * 0.85) skipV += 20;
    // 对方有矿维护
    skipV += 8;
    if (difficulty === 'easy') skipV *= 0.4;
    if (difficulty === 'hard') skipV *= 1.2;
    candidates.push({
      action: { type: 'skip' },
      score: base + skipV,
      label: 'skip',
    });
  }

  // Recolor self-only (A04)
  const wild = game.hands[me].find((c) => c.rank === 'wild');
  if (wild) {
    for (const row of game.board) {
      for (const cell of row) {
        if (!cell.content || cell.content.owner !== me) continue;
        for (const color of COLORS) {
          const rs = recolorSelfScore(
            game.board,
            cell.row,
            cell.col,
            color,
            game.hands[me],
            me,
          );
          if (rs < 8) continue;
          candidates.push({
            action: {
              type: 'recolor',
              cardId: wild.id,
              row: cell.row,
              col: cell.col,
              color,
            },
            score: base + rs,
            label: `recolor ${cell.row},${cell.col}`,
          });
        }
      }
    }
  }

  // easy: 常常 end_turn
  if (difficulty === 'easy' && Math.random() < 0.45) {
    return { type: 'end_turn' };
  }

  const pool = topK(candidates, difficulty === 'hard' ? 6 : 4);
  return softmaxSample(pool, temp);
}

export function pickThinkingMs(difficulty: AiDifficulty): number {
  const ai = versusConfig().ai;
  if (ai.fastMode) return 50;
  const [a, b] = ai.thinkingMs[difficulty];
  return Math.floor(rngRange(a, b));
}

export function pickSkillDelayMs(difficulty: AiDifficulty): number {
  const ai = versusConfig().ai;
  if (ai.fastMode) return 40;
  return ai.skillDelayMs[difficulty];
}
