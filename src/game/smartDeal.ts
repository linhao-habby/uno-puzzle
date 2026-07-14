/**
 * 可 combo 发牌 / 抽牌
 * 目标：手牌内部能互相衔接（同色/同 rank），且尽量接得住盘面 frontier，减少「全手卡住」。
 */
import type { Card, Cell, Color, Rank } from './types';
import { COLORS } from './constants';
import { isWild, samePattern } from './deck';
import { neighbors } from './board';

export interface DealSeeds {
  /** 盘面上已有牌的色（锚点、已放） */
  colors: Color[];
  /** 盘面上已有牌的 rank */
  ranks: Rank[];
}

/** 从棋盘收集「可接边界」的色/点：已占格的色 rank（frontier 邻居来源） */
export function seedsFromBoard(board: Cell[][]): DealSeeds {
  const colors = new Set<Color>();
  const ranks = new Set<Rank>();
  for (const row of board) {
    for (const cell of row) {
      const c = cell.content;
      if (!c) continue;
      colors.add(c.color);
      if (!isWild({ rank: c.rank })) ranks.add(c.rank);
    }
  }
  return { colors: [...colors], ranks: [...ranks] };
}

/** 手牌作为种子：已有色/点，方便抽到能接上手的 */
export function seedsFromHand(hand: Card[]): DealSeeds {
  const colors = new Set<Color>();
  const ranks = new Set<Rank>();
  for (const c of hand) {
    if (!isWild(c) && c.color !== 'black') colors.add(c.color as Color);
    if (!isWild(c)) ranks.add(c.rank);
  }
  return { colors: [...colors], ranks: [...ranks] };
}

function mergeSeeds(...parts: DealSeeds[]): DealSeeds {
  const colors = new Set<Color>();
  const ranks = new Set<Rank>();
  for (const p of parts) {
    p.colors.forEach((c) => colors.add(c));
    p.ranks.forEach((r) => ranks.add(r));
  }
  return { colors: [...colors], ranks: [...ranks] };
}

/** 两张牌是否可能组成 combo 链（同色或同图案；万能万能） */
export function cardsCanCombo(a: Card, b: Card): boolean {
  if (isWild(a) || isWild(b)) return true;
  if (a.color !== 'black' && a.color === b.color) return true;
  if (samePattern(a, b)) return true;
  return false;
}

/** 牌是否接得住 seeds（同色或同 rank 或万能） */
export function cardMatchesSeeds(card: Card, seeds: DealSeeds): boolean {
  if (isWild(card)) return true;
  if (card.color !== 'black' && seeds.colors.includes(card.color)) return true;
  if (seeds.ranks.includes(card.rank)) return true;
  return false;
}

/**
 * 给一张候选牌打分（越高越容易 combo）
 * - 接盘面 / 接现有手牌
 * - 与手牌共享色、rank
 * - 万能适中加分（别刷爆）
 */
export function scoreCardForCombo(
  card: Card,
  boardSeeds: DealSeeds,
  hand: Card[],
  opts?: { preferWild?: boolean; wildPenalty?: number },
): number {
  const handSeeds = seedsFromHand(hand);
  let s = 0;

  if (isWild(card)) {
    s += opts?.preferWild ? 12 : 6;
    s -= opts?.wildPenalty ?? 0;
    // 手里已有万能则降权
    if (hand.some(isWild)) s -= 8;
    return s;
  }

  if (cardMatchesSeeds(card, boardSeeds)) s += 20;
  if (cardMatchesSeeds(card, handSeeds)) s += 14;

  // 与手牌具体 combo 数
  let links = 0;
  for (const h of hand) {
    if (cardsCanCombo(card, h)) links += 1;
  }
  s += links * 6;

  // 手牌缺色时补色
  if (card.color !== 'black' && !handSeeds.colors.includes(card.color)) {
    if (handSeeds.colors.length > 0 && handSeeds.colors.length < 3) s += 4;
  }

  // 重复 rank 利于夹缝
  if (handSeeds.ranks.includes(card.rank)) s += 5;

  // 轻微随机抖动，避免永远同一张
  s += Math.random() * 3;
  return s;
}

/**
 * 从牌库加权抽 n 张（不放回），偏 combo。
 * 对每张：在库顶前 look 张里选分最高的，再轻微随机。
 */
export function drawComboCards(
  deck: Card[],
  n: number,
  boardSeeds: DealSeeds,
  hand: Card[],
  opts?: { look?: number; wildSoftCap?: number },
): Card[] {
  const look = opts?.look ?? 12;
  const wildSoftCap = opts?.wildSoftCap ?? 1;
  const got: Card[] = [];
  const workingHand = [...hand];

  for (let i = 0; i < n; i++) {
    if (deck.length === 0) break;
    const window = Math.min(look, deck.length);
    let bestIdx = 0;
    let bestScore = -Infinity;
    const wildsInHand =
      workingHand.filter(isWild).length + got.filter(isWild).length;

    for (let j = 0; j < window; j++) {
      const c = deck[j]!;
      const wildPen =
        isWild(c) && wildsInHand >= wildSoftCap ? 15 : 0;
      const sc = scoreCardForCombo(c, boardSeeds, [...workingHand, ...got], {
        wildPenalty: wildPen,
      });
      if (sc > bestScore) {
        bestScore = sc;
        bestIdx = j;
      }
    }
    const [picked] = deck.splice(bestIdx, 1);
    if (!picked) break;
    got.push(picked);
    workingHand.push(picked);
  }
  return got;
}

/**
 * 开局手牌：保证可接锚点 + 内部可 combo。
 */
export function dealOpeningHand(
  deck: Card[],
  n: number,
  boardSeeds: DealSeeds,
): Card[] {
  if (n <= 0) return [];
  const hand: Card[] = [];

  // 1) 至少 2 张接锚（若 seeds 有）
  const needMatch = Math.min(3, Math.max(2, Math.floor(n * 0.4)));
  if (boardSeeds.colors.length || boardSeeds.ranks.length) {
    for (let k = 0; k < needMatch && hand.length < n; k++) {
      const c = takeBestMatching(deck, boardSeeds, hand, 16);
      if (c) hand.push(c);
      else break;
    }
  }

  // 2) 补一张与已有手牌同色或同 rank 的「续链」
  if (hand.length < n && hand.length > 0) {
    const c = takeBestMatching(deck, seedsFromHand(hand), hand, 14);
    if (c) hand.push(c);
  }

  // 3) 其余用 combo 加权抽
  const rest = n - hand.length;
  if (rest > 0) {
    hand.push(
      ...drawComboCards(deck, rest, boardSeeds, hand, {
        look: 14,
        wildSoftCap: 1,
      }),
    );
  }

  // 4) 若几乎无内部连接，尝试用库内牌替换最孤立的一张
  repairHandConnectivity(deck, hand, boardSeeds);
  return hand;
}

function takeBestMatching(
  deck: Card[],
  seeds: DealSeeds,
  hand: Card[],
  look: number,
): Card | null {
  if (deck.length === 0) return null;
  const window = Math.min(look, deck.length);
  let bestIdx = -1;
  let bestScore = -Infinity;
  for (let j = 0; j < window; j++) {
    const c = deck[j]!;
    if (!cardMatchesSeeds(c, seeds) && !isWild(c)) continue;
    const sc = scoreCardForCombo(c, seeds, hand);
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = j;
    }
  }
  // 找不到匹配则放宽：窗口内最高分
  if (bestIdx < 0) {
    for (let j = 0; j < window; j++) {
      const sc = scoreCardForCombo(deck[j]!, seeds, hand);
      if (sc > bestScore) {
        bestScore = sc;
        bestIdx = j;
      }
    }
  }
  if (bestIdx < 0) bestIdx = 0;
  const [picked] = deck.splice(bestIdx, 1);
  return picked ?? null;
}

/** 若手牌内部链接过少，换掉最孤立的非万能 */
function repairHandConnectivity(deck: Card[], hand: Card[], boardSeeds: DealSeeds) {
  if (hand.length < 3 || deck.length === 0) return;
  const linkCount = (c: Card) =>
    hand.reduce((n, o) => n + (o !== c && cardsCanCombo(c, o) ? 1 : 0), 0);

  let isolated = hand[0]!;
  let minL = Infinity;
  for (const c of hand) {
    if (isWild(c)) continue;
    const l = linkCount(c);
    if (l < minL) {
      minL = l;
      isolated = c;
    }
  }
  // 平均每张至少约 1 条链；若最差为 0 则替换
  if (minL > 0) return;

  const idx = hand.indexOf(isolated);
  if (idx < 0) return;
  const replacement = takeBestMatching(deck, mergeSeeds(boardSeeds, seedsFromHand(hand)), hand, 18);
  if (!replacement) return;
  // 放回孤立牌
  deck.push(isolated);
  hand[idx] = replacement;
}

/** 当前 frontier：空目标/空格旁已有牌的色 rank（抽牌更贴盘） */
export function frontierSeeds(board: Cell[][]): DealSeeds {
  const colors = new Set<Color>();
  const ranks = new Set<Rank>();
  for (const row of board) {
    for (const cell of row) {
      if (cell.content) continue;
      if (!cell.active && !cell.puzzleTarget) continue;
      for (const nb of neighbors(board, cell.row, cell.col)) {
        const c = nb.content;
        if (!c) continue;
        colors.add(c.color);
        if (!isWild({ rank: c.rank })) ranks.add(c.rank);
      }
    }
  }
  // 若 frontier 空（只有锚点也被围住等），退回全盘
  if (colors.size === 0 && ranks.size === 0) return seedsFromBoard(board);
  return { colors: [...colors], ranks: [...ranks] };
}

/** 调试用：手牌内部平均连接数 */
export function handComboDensity(hand: Card[]): number {
  if (hand.length < 2) return 0;
  let edges = 0;
  for (let i = 0; i < hand.length; i++) {
    for (let j = i + 1; j < hand.length; j++) {
      if (cardsCanCombo(hand[i]!, hand[j]!)) edges += 1;
    }
  }
  return edges / hand.length;
}

export function ensureColorCoverageHint(_hand: Card[]): Color[] {
  return [...COLORS];
}
