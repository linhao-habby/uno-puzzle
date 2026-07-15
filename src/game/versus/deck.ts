/**
 * 对战专用牌组（不改动全局 TUNABLE.includeSkip）
 * 在 createDeck 基础上加入彩色跳过牌，供战技「停手」
 */
import { COLORS } from '../constants';
import { createDeck, makeCard, shuffle } from '../deck';
import type { Card } from '../types';

export function createVersusDeck(): Card[] {
  const deck = createDeck();
  // 每色 2 张跳过（与经典 UNO 量级接近）
  for (const c of COLORS) {
    deck.push(makeCard(c, 'skip'), makeCard(c, 'skip'));
  }
  return deck;
}

export { shuffle };
