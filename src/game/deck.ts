import { COLORS, TUNABLE } from './constants';
import type { Card, Color, Rank } from './types';

let seq = 0;

function make(color: Color | 'black', rank: Rank): Card {
  seq += 1;
  return { id: `${rank}-${color}-${seq}`, color, rank };
}

/** 生成指定牌（新手固定手牌等） */
export function makeCard(color: Color | 'black', rank: Rank): Card {
  return make(color, rank);
}

/**
 * 新手关固定手牌：红 / 黄 / 蓝 三色，易与红锚点 5 连锁
 */
export function createTutorialHand(): Card[] {
  return [
    makeCard('red', '5'),
    makeCard('red', '3'),
    makeCard('yellow', '3'),
    makeCard('yellow', '5'),
    makeCard('blue', '5'),
    makeCard('blue', '8'),
    makeCard('red', '8'),
    makeCard('yellow', '8'),
  ];
}

/** 新手关固定锚点：红 5 */
export function createTutorialAnchor(): Card {
  return makeCard('red', '5');
}

/** 标准 UNO 改：可按 TUNABLE 开关 Skip/转向/万能 等 */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const c of COLORS) {
    deck.push(make(c, '0'));
    for (let n = 1; n <= 9; n++) {
      const r = String(n) as Rank;
      deck.push(make(c, r), make(c, r));
    }
    if (TUNABLE.includeDraw2) {
      deck.push(make(c, 'draw2'), make(c, 'draw2'));
    }
    if (TUNABLE.includeReverse) {
      deck.push(make(c, 'reverse'), make(c, 'reverse'));
    }
    // Skip 默认不进
  }
  if (TUNABLE.includeWild) {
    for (let i = 0; i < 4; i++) deck.push(make('black', 'wild'));
  }
  if (TUNABLE.includeWild4) {
    for (let i = 0; i < 4; i++) deck.push(make('black', 'wild4'));
  }
  return deck;
}

export function shuffle<T>(arr: T[], rng = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function isWild(card: { rank: Rank }): boolean {
  return card.rank === 'wild' || card.rank === 'wild4';
}

export function cardLabel(card: { rank: Rank }): string {
  switch (card.rank) {
    case 'draw2':
      return '+2';
    case 'reverse':
      return '转向';
    case 'skip':
      return '跳过';
    case 'wild':
      return '万能';
    case 'wild4':
      return '+4';
    default:
      return card.rank;
  }
}

export function samePattern(
  a: { rank: Rank },
  b: { rank: Rank },
): boolean {
  return a.rank === b.rank;
}

export function sameColor(
  a: { color: Color | 'black' },
  b: { color: Color | 'black' },
): boolean {
  if (a.color === 'black' || b.color === 'black') return false;
  return a.color === b.color;
}
