import { isWild } from '../deck';
import type { Card, Color } from '../types';
import { versusConfig } from './constants';
import { createVersusDeck, shuffle } from './deck';
import {
  computePlaceCaptureBonus,
  computeUpkeep,
  resolveTimeoutCompare,
  turretAmmoOnPlace,
} from './economy';
import { countTiles, generateVersusMap } from './mapgen';
import {
  canPlaceVersus,
  canPlaceWildAnyColor,
  legalCellsVersus,
  legalCellsWildAnyColor,
  spawnOf,
} from './rules';
import {
  canFireThisTurn,
  consumeOneAmmo,
  destroyCellContent,
  fireTargets,
  isSkillCard,
  totalAmmo,
} from './skills';
import type {
  VersusCell,
  VersusEvent,
  VersusListener,
  VersusMatchEnd,
  VersusPhase,
  VersusPlayerId,
  VersusPublicState,
} from './types';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 对战状态机 M1–M4：放置 + 据点 + 金币 + 炮塔战技
 * 规则：docs/08-对战模式.md
 */
export class VersusGame {
  phase: VersusPhase = 'player_turn';
  current: VersusPlayerId = 0;
  gold: [number, number] = [0, 0];
  mainActionsUsed = 0;
  board: VersusCell[][] = [];
  hands: [Card[], Card[]] = [[], []];
  deck: Card[] = [];
  selectedCardId: string | null = null;
  hasPlaced: [boolean, boolean] = [false, false];
  statusLine = '';
  lastHint = '';
  matchSeed = 0;
  matchResult: VersusMatchEnd | null = null;
  /** 本回合是否已用战技（开炮等） */
  skillUsedThisTurn = false;
  /** 下一次轮到该玩家时整回合跳过（维护仍结算） */
  skipNext: [boolean, boolean] = [false, false];

  pendingPlace: { card: Card; row: number; col: number } | null = null;
  /** 改色战技：手牌 wild + 目标格 */
  pendingRecolor: { card: Card; row?: number; col?: number } | null = null;

  private listeners = new Set<VersusListener>();
  private busy = false;

  on(fn: VersusListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: VersusEvent) {
    for (const fn of this.listeners) fn(e);
  }

  private hint(text: string) {
    this.lastHint = text;
    this.emit({ type: 'hint', text });
  }

  get isMatchOver(): boolean {
    return this.phase === 'match_end' || this.matchResult != null;
  }

  startMatch(seed?: number) {
    const v = versusConfig();
    this.matchSeed =
      seed != null
        ? seed >>> 0
        : Math.floor(Math.random() * 0xffffffff) >>> 0;
    const rng = mulberry32(this.matchSeed);
    const map = generateVersusMap(rng, this.matchSeed);
    this.board = map.board;
    const tiles = countTiles(this.board);
    this.deck = shuffle(createVersusDeck(), rng);
    this.hands = [[], []];
    this.dealTo(0, v.startHand);
    this.dealTo(1, v.startHand);
    this.gold = [0, 0];
    this.mainActionsUsed = 0;
    this.current = 0;
    this.hasPlaced = [false, false];
    this.selectedCardId = null;
    this.pendingPlace = null;
    this.pendingRecolor = null;
    this.busy = false;
    this.matchResult = null;
    this.skillUsedThisTurn = false;
    this.skipNext = [false, false];
    this.phase = 'player_turn';
    this.statusLine = `P0 先手 · seed ${this.matchSeed} · 目标 ${v.goldTarget} 金 / ${v.mainActionsLimit} 动`;
    this.emit({ type: 'state' });
    this.beginTurn(0, true);
    this.hint(
      `占炮可灌弹 · 主行动后可开炮 · 图 金${tiles.gold} 炮${tiles.turret} 大${tiles.mega}`,
    );
  }

  /** 再开一局（同 seed 可复现地图+牌序起点） */
  rematch(sameSeed = false) {
    this.startMatch(sameSeed ? this.matchSeed : undefined);
  }

  private dealTo(player: VersusPlayerId, n: number) {
    for (let i = 0; i < n; i++) {
      const c = this.takeFromDeck();
      if (!c) break;
      this.hands[player].push(c);
    }
    this.trimHand(player);
  }

  private takeFromDeck(): Card | null {
    if (this.deck.length === 0) {
      this.deck = shuffle(createVersusDeck());
    }
    if (this.deck.length === 0) return null;
    return this.deck.shift()!;
  }

  private handHasRank(player: VersusPlayerId, rank: Card['rank']): boolean {
    return this.hands[player].some((c) => c.rank === rank);
  }

  private removeCardFromHand(player: VersusPlayerId, cardId: string): Card | null {
    const hand = this.hands[player];
    const i = hand.findIndex((c) => c.id === cardId);
    if (i < 0) return null;
    const [c] = hand.splice(i, 1);
    if (this.selectedCardId === cardId) this.selectedCardId = null;
    return c ?? null;
  }

  private trimHand(player: VersusPlayerId): Card[] {
    const max = versusConfig().handMax;
    const hand = this.hands[player];
    if (hand.length <= max) return [];
    const drop = hand.length - max;
    const discarded = hand.splice(0, drop);
    if (
      this.selectedCardId &&
      discarded.some((c) => c.id === this.selectedCardId)
    ) {
      this.selectedCardId = null;
    }
    return discarded;
  }

  getSelectedCard(): Card | null {
    if (!this.selectedCardId) return null;
    return (
      this.hands[this.current].find((c) => c.id === this.selectedCardId) ?? null
    );
  }

  selectCard(cardId: string | null) {
    if (this.phase !== 'player_turn' || this.busy || this.isMatchOver) return;
    if (cardId && cardId === this.selectedCardId) {
      this.selectedCardId = null;
    } else {
      this.selectedCardId = cardId;
    }
    this.emit({ type: 'state' });
  }

  getLegalCellsForSelected(): { row: number; col: number }[] {
    const card = this.getSelectedCard();
    if (!card || this.phase !== 'player_turn' || this.isMatchOver) return [];
    const placed = this.hasPlaced[this.current];
    if (isWild(card)) {
      return legalCellsWildAnyColor(this.board, card, this.current, placed);
    }
    return legalCellsVersus(this.board, card, this.current, placed, null);
  }

  /** 战技阶段可点选手牌（仅 skill 牌） */
  selectSkillCard(cardId: string | null) {
    if (this.phase !== 'skill_phase' || this.busy || this.isMatchOver) return;
    if (!cardId) {
      this.selectedCardId = null;
      this.emit({ type: 'state' });
      return;
    }
    const card = this.hands[this.current].find((c) => c.id === cardId);
    if (!card || !isSkillCard(card)) {
      this.hint('战技阶段只能使用「跳过」或「万能」');
      return;
    }
    if (card.rank === 'skip') {
      this.playSkipSkill(card.id);
      return;
    }
    if (card.rank === 'wild') {
      this.beginRecolor(card.id);
    }
  }

  tryPlace(row: number, col: number) {
    if (this.phase !== 'player_turn' || this.busy || this.isMatchOver) return;
    const card = this.getSelectedCard();
    if (!card) {
      this.hint('请先选手牌');
      return;
    }
    const placed = this.hasPlaced[this.current];

    if (isWild(card)) {
      if (
        !canPlaceWildAnyColor(this.board, card, row, col, this.current, placed)
      ) {
        this.hint(
          placed
            ? '不能放这里（须贴己方且匹配所有邻居）'
            : '第一张必须放在己方出生点',
        );
        return;
      }
      this.pendingPlace = { card, row, col };
      this.phase = 'await_color';
      this.emit({ type: 'need_color', reason: 'place' });
      this.emit({ type: 'state' });
      this.hint('选择万能牌颜色');
      return;
    }

    if (
      !canPlaceVersus(this.board, card, row, col, this.current, placed, null)
    ) {
      this.hint(
        placed
          ? '不能放这里（须贴己方且匹配所有邻居）'
          : '第一张必须放在己方出生点',
      );
      return;
    }

    this.executePlace(card, row, col, card.color as Color);
  }

  cancelColorPick() {
    if (this.phase === 'await_recolor_color') {
      // 回到选格
      if (this.pendingRecolor) {
        this.pendingRecolor = { card: this.pendingRecolor.card };
      }
      this.phase = 'await_recolor_target';
      this.emit({ type: 'state' });
      this.hint('重新选择改色目标格');
      return;
    }
    if (this.phase !== 'await_color') return;
    this.pendingPlace = null;
    this.phase = 'player_turn';
    this.emit({ type: 'state' });
    this.hint('已取消选色');
  }

  private executePlace(card: Card, row: number, col: number, color: Color) {
    this.busy = true;
    this.phase = 'resolving';
    const pid = this.current;
    this.hands[pid] = this.hands[pid].filter((c) => c.id !== card.id);
    this.selectedCardId = null;

    const cell = this.board[row]![col]!;
    cell.content = {
      cardId: card.id,
      color,
      rank: card.rank,
      owner: pid,
    };

    // 炮塔灌弹（M4 用；M3 先写入数据）
    if (cell.tileKind === 'turret') {
      cell.ammo = turretAmmoOnPlace(card);
    }

    this.hasPlaced[pid] = true;
    this.mainActionsUsed += 1;

    const cap = computePlaceCaptureBonus(this.board, row, col, card);
    if (cap.amount > 0 && cap.reason) {
      this.gold[pid] += cap.amount;
      this.emit({
        type: 'gold',
        player: pid,
        amount: cap.amount,
        reason: cap.reason,
      });
      this.hint(
        cap.reason === 'place_mega'
          ? `占领大金矿 +${cap.amount} 金！`
          : `占领金矿 +${cap.amount} 金`,
      );
    }

    this.emit({
      type: 'place',
      player: pid,
      cardId: card.id,
      row,
      col,
      color,
    });
    this.busy = false;

    if (this.checkGoldWin(pid)) return;
    this.enterSkillPhase();
  }

  playerDraw() {
    if (this.phase !== 'player_turn' || this.busy || this.isMatchOver) return;
    const v = versusConfig();
    const pid = this.current;
    const got: Card[] = [];
    for (let i = 0; i < v.drawPerTurn; i++) {
      const c = this.takeFromDeck();
      if (!c) break;
      got.push(c);
    }
    if (got.length === 0) {
      this.hint('牌库抽不出牌');
      return;
    }
    this.hands[pid].push(...got);
    const discarded = this.trimHand(pid);
    this.selectedCardId = null;
    this.mainActionsUsed += 1;
    this.emit({
      type: 'draw',
      player: pid,
      cards: got,
      discarded,
    });
    this.hint(
      discarded.length
        ? `抽 ${got.length} 张，弃旧 ${discarded.length} 张`
        : `抽了 ${got.length} 张`,
    );
    this.enterSkillPhase();
  }

  // —— M4/M5 战技 ——

  private enterSkillPhase() {
    if (this.isMatchOver) return;
    this.selectedCardId = null;
    this.pendingRecolor = null;
    this.phase = 'skill_phase';
    const ammo = totalAmmo(this.board, this.current);
    const canFire = canFireThisTurn(
      this.board,
      this.current,
      this.skillUsedThisTurn,
    );
    const canSkip = this.handHasRank(this.current, 'skip');
    const canRecolor = this.handHasRank(this.current, 'wild');
    const opts: string[] = [];
    if (canFire) opts.push('开炮');
    if (canRecolor) opts.push('改色');
    if (canSkip) opts.push('点跳过牌');
    opts.push('结束回合');
    this.statusLine = `P${this.current} 战技 · 弹药 ${ammo} · ${opts.join(' / ')}`;
    this.emit({ type: 'state' });
    this.hint(
      opts.length
        ? `可选：${opts.join('、')}`
        : '无战技可用 · 点「结束回合」',
    );
  }

  beginFire() {
    if (this.phase !== 'skill_phase' || this.busy || this.isMatchOver) return;
    if (this.skillUsedThisTurn) {
      this.hint('本回合战技已用');
      return;
    }
    if (
      !canFireThisTurn(this.board, this.current, this.skillUsedThisTurn)
    ) {
      this.hint('本回合不能开炮（无弹药或已用战技）');
      return;
    }
    this.pendingRecolor = null;
    this.phase = 'await_fire_target';
    this.emit({ type: 'state' });
    this.hint('点击场上任意有牌格开火（打己方需确认）');
  }

  cancelFire() {
    if (this.phase !== 'await_fire_target') return;
    this.phase = 'skill_phase';
    this.emit({ type: 'state' });
    this.hint('已取消开炮');
  }

  getFireTargets(): { row: number; col: number }[] {
    if (
      this.phase !== 'await_fire_target' &&
      this.phase !== 'await_recolor_target'
    ) {
      return [];
    }
    return fireTargets(this.board);
  }

  confirmFire(row: number, col: number, confirmedOwn = false): boolean {
    if (this.phase !== 'await_fire_target' || this.busy || this.isMatchOver) {
      return false;
    }
    const cell = this.board[row]?.[col];
    if (!cell?.content) {
      this.hint('目标格没有牌');
      return false;
    }
    const hitOwn = cell.content.owner === this.current;
    if (hitOwn && !confirmedOwn) {
      this.hint('目标是己方牌，请在 UI 再次确认');
      this.emit({ type: 'state' });
      return false;
    }

    const from = consumeOneAmmo(this.board, this.current);
    if (!from) {
      this.hint('没有可用弹药');
      this.phase = 'skill_phase';
      this.emit({ type: 'state' });
      return false;
    }

    destroyCellContent(this.board, row, col);
    this.skillUsedThisTurn = true;

    this.emit({
      type: 'fire',
      player: this.current,
      fromRow: from.row,
      fromCol: from.col,
      row,
      col,
      hitOwn,
    });
    this.hint(
      hitOwn
        ? `炮击拆掉己方牌 (${row},${col})`
        : `炮击命中 (${row},${col})`,
    );

    this.finishTurnAfterSkill();
    return true;
  }

  /** 战技：停手（打出跳过牌，不落地） */
  playSkipSkill(cardId?: string) {
    if (this.phase !== 'skill_phase' || this.busy || this.isMatchOver) return;
    if (this.skillUsedThisTurn) {
      this.hint('本回合战技已用');
      return;
    }
    const hand = this.hands[this.current];
    const card = cardId
      ? hand.find((c) => c.id === cardId)
      : hand.find((c) => c.rank === 'skip');
    if (!card || card.rank !== 'skip') {
      this.hint('手中没有跳过牌');
      return;
    }
    this.removeCardFromHand(this.current, card.id);
    const opp: VersusPlayerId = this.current === 0 ? 1 : 0;
    // 不可叠加：已停手再被停仍只停 1 回合
    this.skipNext[opp] = true;
    this.skillUsedThisTurn = true;
    this.emit({ type: 'skip', player: this.current, target: opp });
    this.hint(`停手！P${opp} 下一回合整回合跳过（仍产维护金）`);
    this.finishTurnAfterSkill();
  }

  /** 战技：改色 — 选中万能后点「改色」或点手牌万能 */
  beginRecolor(cardId?: string) {
    if (this.phase !== 'skill_phase' || this.busy || this.isMatchOver) return;
    if (this.skillUsedThisTurn) {
      this.hint('本回合战技已用');
      return;
    }
    const hand = this.hands[this.current];
    const card = cardId
      ? hand.find((c) => c.id === cardId)
      : hand.find((c) => c.rank === 'wild');
    if (!card || card.rank !== 'wild') {
      this.hint('手中没有万能牌（改色）');
      return;
    }
    this.pendingRecolor = { card };
    this.selectedCardId = card.id;
    this.phase = 'await_recolor_target';
    this.emit({ type: 'state' });
    this.hint('点击场上任意有牌格，再选新颜色');
  }

  cancelRecolor() {
    if (
      this.phase !== 'await_recolor_target' &&
      this.phase !== 'await_recolor_color'
    ) {
      return;
    }
    this.pendingRecolor = null;
    this.selectedCardId = null;
    this.phase = 'skill_phase';
    this.emit({ type: 'state' });
    this.hint('已取消改色');
  }

  pickRecolorCell(row: number, col: number) {
    if (this.phase !== 'await_recolor_target' || !this.pendingRecolor) return;
    const cell = this.board[row]?.[col];
    if (!cell?.content) {
      this.hint('请选择有牌的格子');
      return;
    }
    this.pendingRecolor = {
      card: this.pendingRecolor.card,
      row,
      col,
    };
    this.phase = 'await_recolor_color';
    this.emit({ type: 'need_color', reason: 'place' });
    this.emit({ type: 'state' });
    this.hint('选择要改成的颜色');
  }

  /** 战技改色确认色 / 或主行动万能落子选色 */
  chooseColor(color: Color) {
    if (this.phase === 'await_recolor_color' && this.pendingRecolor) {
      const { card, row, col } = this.pendingRecolor;
      if (row == null || col == null) {
        this.hint('未选择目标格');
        return;
      }
      const cell = this.board[row]?.[col];
      if (!cell?.content) {
        this.hint('目标已无牌');
        this.pendingRecolor = null;
        this.phase = 'skill_phase';
        this.emit({ type: 'state' });
        return;
      }
      // 确认手牌仍在
      if (!this.hands[this.current].some((c) => c.id === card.id)) {
        this.hint('万能牌已不在手中');
        this.pendingRecolor = null;
        this.phase = 'skill_phase';
        this.emit({ type: 'state' });
        return;
      }
      this.removeCardFromHand(this.current, card.id);
      cell.content.color = color;
      this.pendingRecolor = null;
      this.skillUsedThisTurn = true;
      this.emit({
        type: 'recolor',
        player: this.current,
        row,
        col,
        color,
      });
      this.hint(`改色 (${row},${col}) → ${color}`);
      this.finishTurnAfterSkill();
      return;
    }

    if (this.phase !== 'await_color' || !this.pendingPlace || this.isMatchOver)
      return;
    const { card, row, col } = this.pendingPlace;
    const placed = this.hasPlaced[this.current];
    if (
      !canPlaceVersus(this.board, card, row, col, this.current, placed, color)
    ) {
      this.hint('该颜色无法匹配所有邻居');
      return;
    }
    this.pendingPlace = null;
    this.executePlace(card, row, col, color);
  }

  endTurn() {
    if (
      this.phase !== 'skill_phase' &&
      this.phase !== 'await_fire_target' &&
      this.phase !== 'await_recolor_target' &&
      this.phase !== 'await_recolor_color'
    ) {
      return;
    }
    this.pendingRecolor = null;
    if (this.phase !== 'skill_phase') {
      this.phase = 'skill_phase';
    }
    this.finishTurnAfterSkill();
  }

  private finishTurnAfterSkill() {
    if (this.isMatchOver) return;
    this.pendingRecolor = null;

    const limit = versusConfig().mainActionsLimit;
    if (this.mainActionsUsed >= limit) {
      this.finishMatch(
        resolveTimeoutCompare(this.board, this.gold, 'main_actions'),
      );
      return;
    }

    const next: VersusPlayerId = this.current === 0 ? 1 : 0;
    this.beginTurn(next);
    if (!this.isMatchOver) {
      this.hint(this.statusLine);
    }
  }

  private beginTurn(player: VersusPlayerId, isMatchStart = false) {
    this.current = player;
    this.selectedCardId = null;
    this.pendingPlace = null;
    this.pendingRecolor = null;
    this.skillUsedThisTurn = false;

    // 维护始终发放
    const up = computeUpkeep(this.board, player);
    if (up > 0) {
      this.gold[player] += up;
      this.emit({
        type: 'gold',
        player,
        amount: up,
        reason: 'upkeep',
      });
    }

    if (this.checkGoldWin(player)) return;

    // 停手：整回合跳过（主行动+战技），不可叠加
    if (this.skipNext[player]) {
      this.skipNext[player] = false;
      this.phase = 'resolving';
      this.statusLine = `P${player} 被停手 · 跳过本回合${up > 0 ? ` · 维护 +${up}` : ''}`;
      this.emit({ type: 'turn', player });
      this.emit({ type: 'state' });
      this.hint(this.statusLine);
      // 不停主行动计数，直接给下家
      const next: VersusPlayerId = player === 0 ? 1 : 0;
      // 若主行动已满则结算
      const limit = versusConfig().mainActionsLimit;
      if (this.mainActionsUsed >= limit) {
        this.finishMatch(
          resolveTimeoutCompare(this.board, this.gold, 'main_actions'),
        );
        return;
      }
      this.beginTurn(next);
      return;
    }

    this.phase = 'player_turn';

    const sp = spawnOf(player);
    const needSpawn = !this.hasPlaced[player];
    const left = versusConfig().mainActionsLimit - this.mainActionsUsed;
    const ammo = totalAmmo(this.board, player);
    this.statusLine = needSpawn
      ? `P${player} · 首张 (${sp.row},${sp.col}) · 余动 ${left}`
      : `P${player} 主行动 · 余动 ${left} · 弹药 ${ammo}${up > 0 ? ` · 维护 +${up}` : ''}`;

    if (!isMatchStart) {
      this.emit({ type: 'turn', player });
    }
    this.emit({ type: 'state' });
    if (up > 0) {
      this.hint(`P${player} 金矿维护 +${up}`);
    }
  }

  private checkGoldWin(player: VersusPlayerId): boolean {
    const target = versusConfig().goldTarget;
    if (this.gold[player] >= target) {
      this.finishMatch({
        winner: player,
        reason: 'gold_target',
        gold: [...this.gold] as [number, number],
      });
      return true;
    }
    return false;
  }

  private finishMatch(result: VersusMatchEnd) {
    this.matchResult = result;
    this.phase = 'match_end';
    this.busy = false;
    this.selectedCardId = null;
    this.pendingPlace = null;
    this.pendingRecolor = null;
    this.skillUsedThisTurn = false;
    if (result.winner === 'draw') {
      this.statusLine = `平局 · P0 ${result.gold[0]} / P1 ${result.gold[1]}`;
    } else {
      const why =
        result.reason === 'gold_target'
          ? `先到 ${versusConfig().goldTarget} 金`
          : '主行动用尽比拼';
      this.statusLine = `P${result.winner} 获胜 · ${why} · ${result.gold[0]}:${result.gold[1]}`;
    }
    this.emit({ type: 'match_end', result });
    this.emit({ type: 'state' });
    this.hint(this.statusLine);
  }

  getPublicState(): VersusPublicState {
    const v = versusConfig();
    const tc = this.board.length
      ? countTiles(this.board)
      : { gold: 0, turret: 0, mega: 0, none: 0 };
    return {
      phase: this.phase,
      current: this.current,
      gold: [...this.gold] as [number, number],
      mainActionsUsed: this.mainActionsUsed,
      mainActionsLimit: v.mainActionsLimit,
      goldTarget: v.goldTarget,
      hands: [
        this.hands[0].map((c) => ({ ...c })),
        this.hands[1].map((c) => ({ ...c })),
      ],
      boardRows: v.boardRows,
      boardCols: v.boardCols,
      shellReady: true,
      statusLine: this.statusLine,
      selectedCardId: this.selectedCardId,
      hasPlaced: [...this.hasPlaced] as [boolean, boolean],
      drawPerTurn: v.drawPerTurn,
      handMax: v.handMax,
      spawn: [spawnOf(0), spawnOf(1)],
      matchSeed: this.matchSeed,
      tileCounts: {
        gold: tc.gold,
        turret: tc.turret,
        mega: tc.mega,
      },
      matchResult: this.matchResult,
      skillUsedThisTurn: this.skillUsedThisTurn,
      totalAmmo: totalAmmo(this.board, this.current),
      canFire: canFireThisTurn(
        this.board,
        this.current,
        this.skillUsedThisTurn,
      ),
      canSkipSkill:
        !this.skillUsedThisTurn && this.handHasRank(this.current, 'skip'),
      canRecolorSkill:
        !this.skillUsedThisTurn && this.handHasRank(this.current, 'wild'),
      skipPendingOnOpponent:
        this.skipNext[this.current === 0 ? 1 : 0] === true,
    };
  }
}
