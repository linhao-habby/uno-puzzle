import {
  TUNABLE,
  blockBonus,
  faceScoreOf,
  isPuzzleMode,
  boardSizeForMode,
} from './constants';
import {
  activateCell,
  asPlaced,
  canPlace,
  centerOf,
  colorBlockSize,
  createBoard,
  createPuzzleBoard,
  inBounds,
  isFrontierExpandCell,
  legalCells,
  rankBlockSize,
  wouldSwapBeLegal,
} from './board';
import {
  PUZZLES,
  firstTargetCell,
  puzzleTargetCount,
  type PuzzleShapeId,
} from './puzzles';
import {
  cardLabel,
  createDeck,
  createTutorialAnchor,
  createTutorialHand,
  isWild,
  shuffle,
} from './deck';
import {
  dealOpeningHand,
  drawComboCards,
  frontierSeeds,
  seedsFromBoard,
} from './smartDeal';
import { JOKER_DEFS } from './jokers';
import {
  type BoardEdge,
  type EdgeBlock,
  type ThreatPreview,
  type ThreatResult,
  edgeLabel,
  isCellEdgeBlocked,
  pickThreatId,
  previewThreatTarget,
  rankEdges,
  resolveE1,
  resolveE2,
  resolveE3,
  resolveE4,
  threatLabel,
} from './threats';
import {
  checkUnlocks,
  createUnlockState,
  territoryBonusOnPlace,
  type UnlockEvent,
  type UnlockState,
} from './regionUnlock';
import type {
  Card,
  Cell,
  Color,
  GamePhase,
  IncomeDelta,
  MapMode,
  Owner,
  PlaceDelta,
  ScoreState,
  StageResult,
  TurnSide,
} from './types';

export type BoardGameEvent =
  | { type: 'state' }
  | { type: 'place'; delta: PlaceDelta }
  | { type: 'income'; delta: IncomeDelta }
  | { type: 'draw'; cards: Card[]; discarded: Card[]; dropped: number }
  | { type: 'threat'; results: ThreatResult[] }
  | { type: 'unlock'; events: UnlockEvent[] }
  | { type: 'need_color'; reason: 'anchor' | 'place'; cardId?: string; row?: number; col?: number }
  | { type: 'hint'; text: string }
  | { type: 'stage_end'; result: StageResult }
  | { type: 'need_enemy' };

type Listener = (e: BoardGameEvent) => void;

export class BoardGame {
  stageIndex = 0;
  phase: GamePhase = 'player_turn';
  side: TurnSide = 'player';

  board: Cell[][] = createBoard('frontier');
  mapMode: MapMode = TUNABLE.mapMode;
  playerHand: Card[] = [];
  playerDeck: Card[] = [];

  /** 本关总分（占领面值 + 回合产粮） */
  score = 0;
  placeCount = 0;
  playerTurnsUsed = 0;
  enemyTurnsUsed = 0;

  unoArmed = false;
  unoSuccessThisStage = false;

  selectedCardId: string | null = null;
  pendingPlace: { card: Card; row: number; col: number; owner: Owner } | null =
    null;
  /** 转向换位：已点的第一格 */
  swapFirst: { row: number; col: number } | null = null;

  /** 现行 Demo 不启用小丑 */
  jokers: string[] = [...TUNABLE.verticalSliceJokers];

  /** E2 封锁中的边 */
  edgeBlocks: EdgeBlock[] = [];
  /** 下一威胁预告（玩家回合可见，精确 1 格） */
  threatPreview: ThreatPreview | null = null;
  unlockState: UnlockState = createUnlockState();

  private listeners = new Set<Listener>();
  private busy = false;
  private rng = Math.random.bind(Math);

  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: BoardGameEvent) {
    for (const fn of this.listeners) fn(e);
  }

  get stage() {
    if (isPuzzleMode()) {
      const ps = TUNABLE.puzzleStages[this.stageIndex] ?? TUNABLE.puzzleStages[0];
      return {
        id: ps.id,
        name: ps.name,
        target: this.puzzleTargetTotal(),
        threatsPerEnemyTurn: 0,
        mapMode: 'puzzle' as const,
        puzzleId: ps.puzzleId,
        /** 剪影总格数 + 5 */
        maxTurns: this.puzzleTargetTotal() + 5,
      };
    }
    return TUNABLE.stages[this.stageIndex] ?? TUNABLE.stages[0];
  }

  get isPuzzle(): boolean {
    return isPuzzleMode();
  }

  /** 新手引导关（第 1 关九宫） */
  get isTutorialStage(): boolean {
    return !!this.currentPuzzleDef()?.tutorial;
  }

  /** 本关地图模式（关卡可覆盖全局） */
  resolveMapMode(): MapMode {
    if (isPuzzleMode()) return 'puzzle';
    const st = this.stage as { mapMode?: MapMode };
    return st.mapMode ?? TUNABLE.mapMode;
  }

  private currentPuzzleDef() {
    if (!isPuzzleMode()) return null;
    const ps = TUNABLE.puzzleStages[this.stageIndex] ?? TUNABLE.puzzleStages[0];
    return PUZZLES[ps.puzzleId as PuzzleShapeId];
  }

  puzzleTargetTotal(): number {
    const def = this.currentPuzzleDef();
    return def ? puzzleTargetCount(def.mask) : 0;
  }

  /** 已填满的目标格数（含锚点） */
  puzzleFilledCount(): number {
    let n = 0;
    for (const row of this.board) {
      for (const cell of row) {
        if (cell.puzzleTarget && cell.content) n++;
      }
    }
    return n;
  }

  puzzleComplete(): boolean {
    if (!this.isPuzzle) return false;
    for (const row of this.board) {
      for (const cell of row) {
        if (cell.puzzleTarget && !cell.content) return false;
      }
    }
    return this.puzzleTargetTotal() > 0;
  }

  get scoreState(): ScoreState {
    return {
      score: this.score,
      chips: this.score,
      mult: 1,
      placeCount: this.placeCount,
      chainBonus: 1,
      estimate: this.score,
    };
  }

  /** 全部 player 格（含污染，仅展示用） */
  countPlayerCellsRaw(): number {
    let n = 0;
    for (const row of this.board) {
      for (const cell of row) {
        if (cell.content?.owner === 'player') n++;
      }
    }
    return n;
  }

  /** 产粮有效格：player 且未污染 */
  countIncomeCells(): number {
    let n = 0;
    for (const row of this.board) {
      for (const cell of row) {
        if (cell.content?.owner === 'player' && !cell.content.polluted) n++;
      }
    }
    return n;
  }

  /** @deprecated 用 countIncomeCells；保留别名给 HUD */
  countPlayerCells(): number {
    return this.countIncomeCells();
  }

  incomePreview(): { cells: number; per: number; preview: number } {
    const cells = this.countIncomeCells();
    const per = TUNABLE.incomePerCell;
    return { cells, per, preview: cells * per };
  }

  /** 本关步数上限：拼图 = 需填格数 + 5；战役用 TUNABLE */
  get turnsMax(): number {
    return this.maxTurnsThisStage();
  }

  get turnsLeft(): number {
    return Math.max(0, this.turnsMax - this.playerTurnsUsed);
  }

  private maxTurnsThisStage(): number {
    if (this.isPuzzle) {
      // 剪影总格数（含锚点格）+ 5 步缓冲（抽牌等）
      return this.puzzleTargetTotal() + 5;
    }
    return TUNABLE.maxPlayerTurns;
  }

  /** 当前封锁边（turnsLeft>0） */
  activeBlockedEdges(): BoardEdge[] {
    return this.edgeBlocks.filter((b) => b.turnsLeft > 0).map((b) => b.edge);
  }

  isPlacementBlocked(row: number, col: number): boolean {
    if ((this.board[row]?.[col]?.sealedTurns ?? 0) > 0) return true;
    return isCellEdgeBlocked(
      this.board.length,
      this.board[0].length,
      row,
      col,
      this.edgeBlocks,
    );
  }

  startStage(index = this.stageIndex) {
    const maxIdx = isPuzzleMode()
      ? TUNABLE.puzzleStages.length - 1
      : TUNABLE.stages.length - 1;
    this.stageIndex = Math.max(0, Math.min(index, maxIdx));
    this.resetStage();
    this.emit({ type: 'state' });

    const { row, col } = this.anchorCell();
    const c = this.board[row]?.[col]?.content;
    if (c && (c.rank === 'wild' || c.rank === 'wild4')) {
      this.phase = 'await_anchor_color';
      this.emit({ type: 'need_color', reason: 'anchor' });
    } else {
      this.phase = 'player_turn';
      this.side = 'player';
    }
    // 拼图：无威胁；campaign 教学关无威胁
    if (
      !this.isPuzzle &&
      this.stage.threatsPerEnemyTurn > 0 &&
      TUNABLE.threatPreview
    ) {
      this.rollThreatPreview();
    }
    this.emit({ type: 'state' });
  }

  /** 初始卡牌（锚点）格坐标 — 视角应对准这里 */
  getAnchorCell(): { row: number; col: number } {
    return this.anchorCell();
  }

  private anchorCell(): { row: number; col: number } {
    if (this.isPuzzle) {
      const def = this.currentPuzzleDef();
      if (def?.anchor) return def.anchor;
      if (def) return firstTargetCell(def.mask);
    }
    // campaign：优先找已有 anchor 牌，否则中心
    for (const row of this.board) {
      for (const cell of row) {
        if (cell.content?.owner === 'anchor') {
          return { row: cell.row, col: cell.col };
        }
      }
    }
    return centerOf(this.board);
  }

  private resetStage() {
    this.mapMode = this.resolveMapMode();
    if (this.isPuzzle) {
      const def = this.currentPuzzleDef()!;
      this.board = createPuzzleBoard(def.mask);
    } else {
      const { rows, cols } = boardSizeForMode(this.mapMode);
      this.board = createBoard(this.mapMode, rows, cols);
    }
    this.score = 0;
    this.placeCount = 0;
    this.playerTurnsUsed = 0;
    this.enemyTurnsUsed = 0;
    this.unoArmed = false;
    this.unoSuccessThisStage = false;
    this.selectedCardId = null;
    this.pendingPlace = null;
    this.swapFirst = null;
    this.busy = false;
    this.phase = 'player_turn';
    this.side = 'player';
    this.edgeBlocks = [];
    this.threatPreview = null;
    this.unlockState = createUnlockState();
    this.jokers = [...TUNABLE.verticalSliceJokers];

    this.playerDeck = shuffle(createDeck());

    const tutorial = !!this.currentPuzzleDef()?.tutorial;
    const { row, col } = this.anchorCell();

    // 先放锚点，再发手牌
    if (tutorial) {
      // 新手关：固定红 5 锚点 + 固定三色手牌
      const raw = createTutorialAnchor();
      activateCell(this.board, row, col);
      if (this.board[row]?.[col]) {
        this.board[row][col].content = asPlaced(raw, 'red', 'anchor');
        if (this.isPuzzle) this.board[row][col].puzzleTarget = true;
      }
      this.playerHand = createTutorialHand();
    } else {
      const raw = this.takeNonWildFromDeck();
      if (raw) {
        const color: Color =
          raw.color !== 'black' ? (raw.color as Color) : 'red';
        activateCell(this.board, row, col);
        if (this.board[row]?.[col]) {
          this.board[row][col].content = asPlaced(raw, color, 'anchor');
          if (this.isPuzzle) this.board[row][col].puzzleTarget = true;
        }
      }
      this.playerHand = this.dealHand(TUNABLE.playerStartHand);
    }
    this.trimHandToMax();
  }

  /** 开局 / 通用：偏 combo 发 n 张 */
  private dealHand(n: number): Card[] {
    if (!TUNABLE.smartDeal) return this.drawFromRaw(n);
    const seeds = seedsFromBoard(this.board);
    return dealOpeningHand(this.playerDeck, n, seeds);
  }

  /** 抽牌：贴 frontier + 贴现有手牌，减少抽到互卡废牌 */
  private drawFrom(n: number): Card[] {
    if (!TUNABLE.smartDeal) return this.drawFromRaw(n);
    if (this.playerDeck.length === 0) {
      this.playerDeck = shuffle(createDeck());
    }
    const boardSeeds = frontierSeeds(this.board);
    return drawComboCards(this.playerDeck, n, boardSeeds, this.playerHand, {
      look: TUNABLE.dealLookAhead,
      wildSoftCap: TUNABLE.dealWildSoftCap,
    });
  }

  private drawFromRaw(n: number): Card[] {
    const got: Card[] = [];
    for (let i = 0; i < n; i++) {
      const c = this.takeFromDeck();
      if (!c) break;
      got.push(c);
    }
    return got;
  }

  /**
   * 手牌硬上限：超过 handMax 时丢掉**前面**（较早入手）的牌，保留最新。
   * @returns 被丢掉的牌（队首，从左飞出用）
   */
  private trimHandToMax(): Card[] {
    const max = TUNABLE.handMax;
    if (this.playerHand.length <= max) return [];
    const drop = this.playerHand.length - max;
    const discarded = this.playerHand.splice(0, drop);
    if (
      this.selectedCardId &&
      discarded.some((c) => c.id === this.selectedCardId)
    ) {
      this.selectedCardId = null;
    }
    return discarded;
  }

  private takeFromDeck(): Card | null {
    if (this.playerDeck.length === 0) {
      this.playerDeck = shuffle(createDeck());
    }
    if (this.playerDeck.length === 0) return null;
    return this.playerDeck.shift()!;
  }

  /** 抽一张非万能（彩虹）牌；跳过的万能放回牌库并洗乱 */
  private takeNonWildFromDeck(): Card | null {
    const skipped: Card[] = [];
    const maxTry = 80;
    for (let i = 0; i < maxTry; i++) {
      const c = this.takeFromDeck();
      if (!c) break;
      if (!isWild(c)) {
        if (skipped.length) {
          this.playerDeck.push(...skipped);
          this.playerDeck = shuffle(this.playerDeck);
        }
        return c;
      }
      skipped.push(c);
    }
    if (skipped.length) {
      this.playerDeck.push(...skipped);
      this.playerDeck = shuffle(this.playerDeck);
    }
    return null;
  }

  selectCard(cardId: string | null) {
    if (this.phase !== 'player_turn' || this.busy) return;
    if (cardId && cardId === this.selectedCardId) {
      this.selectedCardId = null;
    } else {
      this.selectedCardId = cardId;
    }
    this.emit({ type: 'state' });
  }

  clearSelection() {
    this.selectedCardId = null;
    this.emit({ type: 'state' });
  }

  getSelectedCard(): Card | null {
    if (!this.selectedCardId) return null;
    return this.playerHand.find((c) => c.id === this.selectedCardId) ?? null;
  }

  private filterUnblocked(cells: { row: number; col: number }[]) {
    return cells.filter((p) => !this.isPlacementBlocked(p.row, p.col));
  }

  getLegalCellsForSelected(): { row: number; col: number }[] {
    const card = this.getSelectedCard();
    if (!card) return [];
    if (isWild(card)) {
      const set = new Map<string, { row: number; col: number }>();
      for (const col of ['red', 'yellow', 'green', 'blue'] as Color[]) {
        for (const p of this.filterUnblocked(
          legalCells(this.board, card, col, this.mapMode),
        )) {
          set.set(`${p.row},${p.col}`, p);
        }
      }
      return [...set.values()];
    }
    return this.filterUnblocked(legalCells(this.board, card, null, this.mapMode));
  }

  pressUno() {
    if (this.phase !== 'player_turn') return;
    if (TUNABLE.unoOnlyWhenHandLE > 0 && this.playerHand.length > TUNABLE.unoOnlyWhenHandLE) {
      this.emit({ type: 'hint', text: `仅剩 ${TUNABLE.unoOnlyWhenHandLE} 张时可 UNO` });
      return;
    }
    this.unoArmed = true;
    this.emit({ type: 'hint', text: 'UNO 已武装' });
    this.emit({ type: 'state' });
  }

  /**
   * 抽牌：先改手牌数据并发 `draw`，**不**立刻结束回合。
   * UI 播完飞入动画后必须调用 `completeDrawTurn()`。
   */
  playerDraw() {
    if (this.phase !== 'player_turn' || this.busy) return;
    const got = this.drawFrom(TUNABLE.drawPerTurn);
    if (got.length === 0) {
      this.emit({ type: 'hint', text: '牌库抽不出牌' });
      return;
    }
    this.playerHand.push(...got);
    const discarded = this.trimHandToMax();
    this.selectedCardId = null;
    this.playerTurnsUsed += 1; // 抽牌计 1 回合（与打牌相同）
    this.busy = true;
    this.phase = 'resolving';
    const hint =
      discarded.length > 0
        ? `抽了 ${got.length} 张，弃旧牌 ${discarded.length} 张（上限 ${TUNABLE.handMax}）`
        : `抽了 ${got.length} 张`;
    this.emit({ type: 'hint', text: hint });
    // 勿 emit state：DOM 保持抽前手牌，飞入时「左飞出 + 右飞入」成对播
    this.emit({
      type: 'draw',
      cards: got,
      discarded,
      dropped: discarded.length,
    });
  }

  /** 抽牌飞入动画结束后调用：产粮 → 敌人阶段 */
  completeDrawTurn() {
    if (!this.busy || this.phase !== 'resolving') {
      // 容错：已推进则忽略
      if (this.phase === 'enemy_turn' || this.phase === 'player_turn') return;
    }
    this.busy = false;
    if (!this.isPuzzle) {
      const income = this.applyTerritoryIncome();
      if (income) this.emit({ type: 'income', delta: income });
      this.expireEdgeBlocksAfterPlayerTurn();
    }
    this.emit({ type: 'state' });
    this.afterPlayerAction(true);
  }

  private applyTerritoryIncome(): IncomeDelta | null {
    const cells = this.countIncomeCells();
    if (cells <= 0) return null;
    const per = TUNABLE.incomePerCell;
    const total = cells * per;
    this.score += total;
    return { cells, perCell: per, total };
  }

  /** 玩家回合结束后：E2/E4 倒计时 -1 */
  private expireEdgeBlocksAfterPlayerTurn() {
    for (const b of this.edgeBlocks) {
      b.turnsLeft -= 1;
    }
    this.edgeBlocks = this.edgeBlocks.filter((b) => b.turnsLeft > 0);
    for (const row of this.board) {
      for (const cell of row) {
        if ((cell.sealedTurns ?? 0) > 0) {
          cell.sealedTurns = (cell.sealedTurns ?? 0) - 1;
        }
      }
    }
  }

  tryPlace(row: number, col: number) {
    if (this.phase !== 'player_turn' || this.busy) return;
    const card = this.getSelectedCard();
    if (!card) {
      this.emit({ type: 'hint', text: '请先选手牌' });
      return;
    }

    if (this.isPlacementBlocked(row, col)) {
      this.emit({ type: 'hint', text: '该边被封锁，本回合不能落在此边' });
      return;
    }

    if (isWild(card)) {
      const any = (['red', 'yellow', 'green', 'blue'] as Color[]).some((c) =>
        canPlace(this.board, card, row, col, c, this.mapMode),
      );
      if (!any) {
        this.emit({ type: 'hint', text: '不能放在这里' });
        return;
      }
      this.pendingPlace = { card, row, col, owner: 'player' };
      this.phase = 'await_color';
      this.emit({ type: 'need_color', reason: 'place', cardId: card.id, row, col });
      this.emit({ type: 'state' });
      return;
    }

    if (!canPlace(this.board, card, row, col, null, this.mapMode)) {
      this.emit({
        type: 'hint',
        text:
          this.mapMode === 'puzzle'
            ? '只能填灰色目标格，且须匹配所有邻居'
            : this.mapMode === 'frontier'
              ? '不能拓到这里（匹配邻居 / 非边疆）'
              : '不能放在这里（需匹配所有邻居）',
      });
      return;
    }

    this.executePlace(card, row, col, card.color as Color, 'player');
  }

  chooseColor(color: Color) {
    if (this.phase === 'await_anchor_color') {
      const { row, col } = this.anchorCell();
      const cell = this.board[row]?.[col]?.content;
      if (cell) cell.color = color;
      this.phase = 'player_turn';
      this.emit({ type: 'state' });
      return;
    }
    if (this.phase === 'await_color' && this.pendingPlace) {
      const { card, row, col, owner } = this.pendingPlace;
      if (this.isPlacementBlocked(row, col)) {
        this.emit({ type: 'hint', text: '该边被封锁' });
        return;
      }
      if (!canPlace(this.board, card, row, col, color, this.mapMode)) {
        this.emit({ type: 'hint', text: '该颜色无法匹配所有邻居' });
        return;
      }
      this.pendingPlace = null;
      this.executePlace(card, row, col, color, owner);
    }
  }

  cancelColorPick() {
    if (this.phase === 'await_color') {
      this.pendingPlace = null;
      this.phase = 'player_turn';
      this.emit({ type: 'state' });
    }
  }

  private executePlace(
    card: Card,
    row: number,
    col: number,
    color: Color,
    owner: Owner,
  ) {
    this.busy = true;
    this.phase = 'resolving';

    if (owner === 'player') {
      this.playerHand = this.playerHand.filter((c) => c.id !== card.id);
      this.selectedCardId = null;
    }

    // 边疆：外推时激活虚空格
    activateCell(this.board, row, col);
    this.board[row][col].content = asPlaced(card, color, owner);

    const sc = colorBlockSize(this.board, row, col);
    const sp = rankBlockSize(this.board, row, col);
    const blocks = blockBonus(sc, sp);

    let face = faceScoreOf(card.rank);
    face += blocks.chips;

    const unoDoubled = owner === 'player' && this.unoArmed;
    if (unoDoubled) {
      face *= TUNABLE.unoMult;
      this.unoSuccessThisStage = true;
      this.unoArmed = false;
    } else if (owner === 'player') {
      this.unoArmed = false;
    }

    const jokerTriggers: { id: string; label: string }[] = [];
    let scoreGain = face;
    let income: IncomeDelta | null = null;

    if (owner === 'player') {
      if (!this.isPuzzle) {
        const terr = territoryBonusOnPlace(this.unlockState, color);
        if (terr > 0) {
          scoreGain += terr;
          // 不加分文案：UI 不再展示「+分」
        }
      }
      this.score += scoreGain;
      this.placeCount += 1;
      this.playerTurnsUsed += 1; // 打牌计 1 回合（与抽牌相同）
      if (!this.isPuzzle) {
        const unlocks = checkUnlocks(this.board, this.unlockState, row, col);
        for (const u of unlocks) {
          this.score += u.scoreBonus;
        }
        if (unlocks.length) this.emit({ type: 'unlock', events: unlocks });
        income = this.applyTerritoryIncome();
        this.expireEdgeBlocksAfterPlayerTurn();
      }
    }

    // +2 / 黑+4：落子后自动抽牌（不额外耗步；动画在 UI 落子后播）
    let autoDraw = 0;
    if (owner === 'player') {
      if (card.rank === 'draw2') autoDraw = TUNABLE.draw2AutoDraw;
      else if (card.rank === 'wild4') autoDraw = TUNABLE.wild4AutoDraw;
    }

    // 转向：落子后选两格互换（须合法）；若已通关则跳过
    const needsSwap =
      owner === 'player' &&
      card.rank === 'reverse' &&
      TUNABLE.reverseEnabled &&
      !this.checkWin();

    const delta: PlaceDelta = {
      cardId: card.id,
      row,
      col,
      scoreGain,
      faceScore: faceScoreOf(card.rank),
      chips: scoreGain,
      mult: 0,
      colorBlock: sc,
      rankBlock: sp,
      unoDoubled,
      jokerTriggers,
      owner,
      income,
      autoDraw: autoDraw > 0 ? autoDraw : undefined,
      needsSwap: needsSwap || undefined,
    };

    this.busy = false;
    this.emit({ type: 'place', delta });
    this.emit({ type: 'state' });

    if (owner === 'player') {
      if (needsSwap) {
        this.phase = 'await_swap';
        this.swapFirst = null;
        this.emit({
          type: 'hint',
          text: '转向：点两格互换（须合法）；再点第一格可取消选择，点空白跳过',
        });
        this.emit({ type: 'state' });
      } else {
        this.afterPlayerAction(false);
      }
    }
  }

  /** 当前是否可参与转向互换（剪影目标 / 已激活格） */
  isSwapSlot(row: number, col: number): boolean {
    if (!inBounds(this.board, row, col)) return false;
    const cell = this.board[row][col];
    if ((cell.sealedTurns ?? 0) > 0) return false;
    if (this.isPuzzle) return !!cell.puzzleTarget && cell.active;
    return cell.active;
  }

  /** 与第一格合法互换的目标格（高亮用） */
  getLegalSwapTargets(row: number, col: number): { row: number; col: number }[] {
    if (!this.isSwapSlot(row, col)) return [];
    const out: { row: number; col: number }[] = [];
    for (let r = 0; r < this.board.length; r++) {
      for (let c = 0; c < this.board[0].length; c++) {
        if (r === row && c === col) continue;
        if (!this.isSwapSlot(r, c)) continue;
        if (wouldSwapBeLegal(this.board, row, col, r, c)) {
          out.push({ row: r, col: c });
        }
      }
    }
    return out;
  }

  /**
   * 转向换位：点格
   * - 第一格：选中
   * - 再点同一格：取消选中
   * - 第二格：尝试互换（仅合法时成功）
   */
  pickSwapCell(row: number, col: number): 'need_second' | 'swapped' | 'deny' | 'clear' {
    if (this.phase !== 'await_swap') return 'deny';
    if (!this.isSwapSlot(row, col)) {
      this.emit({ type: 'hint', text: '只能选剪影内的格子' });
      return 'deny';
    }
    if (!this.swapFirst) {
      this.swapFirst = { row, col };
      this.emit({ type: 'state' });
      this.emit({ type: 'hint', text: '再选另一格互换（须合法）' });
      return 'need_second';
    }
    if (this.swapFirst.row === row && this.swapFirst.col === col) {
      this.swapFirst = null;
      this.emit({ type: 'state' });
      this.emit({ type: 'hint', text: '已取消选择，再点一格' });
      return 'clear';
    }
    const a = this.swapFirst;
    if (!wouldSwapBeLegal(this.board, a.row, a.col, row, col)) {
      this.emit({ type: 'hint', text: '互换后不合法，换一对试试' });
      return 'deny';
    }
    const cellA = this.board[a.row][a.col];
    const cellB = this.board[row][col];
    const tmp = cellA.content;
    cellA.content = cellB.content;
    cellB.content = tmp;
    this.swapFirst = null;
    this.emit({ type: 'hint', text: '转向：已互换' });
    this.emit({ type: 'state' });
    this.afterPlayerAction(false);
    return 'swapped';
  }

  /** 跳过换位，直接结束本步 */
  skipSwap() {
    if (this.phase !== 'await_swap') return;
    this.swapFirst = null;
    this.emit({ type: 'hint', text: '转向：未换位' });
    this.afterPlayerAction(false);
  }

  /**
   * 落子效果触发的自动抽牌（如 +2）。
   * 不增加步数、不改 phase；调用方负责飞入动画。
   */
  applyAutoDraw(n: number): { cards: Card[]; discarded: Card[] } | null {
    if (n <= 0) return null;
    const got = this.drawFrom(n);
    if (got.length === 0) {
      this.emit({ type: 'hint', text: '牌库抽不出牌' });
      return null;
    }
    this.playerHand.push(...got);
    const discarded = this.trimHandToMax();
    const hint =
      discarded.length > 0
        ? `抽了 ${got.length} 张，弃旧牌 ${discarded.length} 张`
        : `抽了 ${got.length} 张`;
    this.emit({ type: 'hint', text: hint });
    return { cards: got, discarded };
  }

  private afterPlayerAction(emitEnemy: boolean) {
    if (this.checkWin()) {
      this.endStage(true, 'win');
      return;
    }
    if (this.playerTurnsUsed >= this.maxTurnsThisStage()) {
      this.endStage(false, 'turns_out');
      return;
    }
    // 拼图：无敌人，直接下一玩家回合
    if (this.isPuzzle) {
      this.phase = 'player_turn';
      this.side = 'player';
      this.emit({ type: 'state' });
      return;
    }
    this.phase = 'enemy_turn';
    this.side = 'enemy';
    this.emit({ type: 'state' });
    if (emitEnemy) this.emit({ type: 'need_enemy' });
  }

  /**
   * 敌人阶段：边疆压力（方案 C）
   * 无手牌、无匹配出牌；解析 threatsPerEnemyTurn 次威胁
   */
  runEnemyTurn() {
    if (this.phase !== 'enemy_turn') return;
    this.enemyTurnsUsed += 1;

    const n = this.stage.threatsPerEnemyTurn;
    const results: ThreatResult[] = [];

    if (n <= 0) {
      this.emit({ type: 'hint', text: '本关无场地威胁' });
    } else {
      for (let i = 0; i < n; i++) {
        results.push(this.resolveOneThreat());
      }
      this.emit({ type: 'threat', results });
      for (const r of results) {
        this.emit({ type: 'hint', text: r.text });
      }
    }

    // 敌回合结束：预告下一威胁
    if (n > 0 && TUNABLE.threatPreview) {
      this.rollThreatPreview();
    } else {
      this.threatPreview = null;
    }

    this.phase = 'player_turn';
    this.side = 'player';
    this.emit({ type: 'state' });

    if (this.playerTurnsUsed >= this.maxTurnsThisStage() && !this.checkWin()) {
      this.endStage(false, 'turns_out');
    }
  }

  private resolveOneThreat(): ThreatResult {
    const id = this.threatPreview?.threatId ?? pickThreatId(this.rng);
    const preferred = this.threatPreview?.preferredEdge ?? null;
    this.threatPreview = null;

    if (id === 'E1') return resolveE1(this.board, preferred, this.rng);
    if (id === 'E2') {
      const { result, block } = resolveE2(this.board, preferred, this.edgeBlocks, this.rng);
      if (block) this.edgeBlocks.push(block);
      return result;
    }
    if (id === 'E3') return resolveE3(this.board, this.rng);
    return resolveE4(this.board, this.rng);
  }

  private rollThreatPreview() {
    const id = pickThreatId(this.rng);
    const edges = rankEdges(this.board, this.rng);
    const preferred = edges[0] ?? null;
    const target = previewThreatTarget(
      this.board,
      id,
      preferred,
      this.edgeBlocks,
      this.rng,
    );
    this.threatPreview = {
      threatId: id,
      label: threatLabel(id),
      preferredEdge: target.edge ?? preferred,
      targetRow: target.row,
      targetCol: target.col,
    };
  }

  threatPreviewHint(): string {
    if (!this.threatPreview) return '下一威胁：—';
    const t = this.threatPreview;
    const cell =
      t.targetRow != null && t.targetCol != null
        ? ` → 格(${t.targetRow},${t.targetCol})`
        : '';
    return `下一威胁：${t.label}${cell}`;
  }

  private checkWin(): boolean {
    if (this.isPuzzle) return this.puzzleComplete();
    if (this.score < this.stage.target) return false;
    if (TUNABLE.requireUnoToWin && !this.unoSuccessThisStage) return false;
    return true;
  }

  private endStage(won: boolean, reason: StageResult['reason']) {
    this.phase = 'stage_end';
    this.emit({
      type: 'stage_end',
      result: {
        won,
        score: this.isPuzzle ? this.puzzleFilledCount() : this.score,
        target: this.isPuzzle ? this.puzzleTargetTotal() : this.stage.target,
        placeCount: this.placeCount,
        unoSuccess: this.unoSuccessThisStage,
        reason,
      },
    });
    this.emit({ type: 'state' });
  }

  nextAfterResult(won: boolean) {
    const maxIdx = isPuzzleMode()
      ? TUNABLE.puzzleStages.length - 1
      : TUNABLE.stages.length - 1;
    if (won) {
      if (this.stageIndex < maxIdx) {
        this.startStage(this.stageIndex + 1);
      } else {
        this.startStage(0);
      }
    } else {
      this.startStage(this.stageIndex);
    }
  }

  cardLabel = cardLabel;
  jokerInfo(id: string) {
    return JOKER_DEFS[id];
  }

  hasPlayerLegalPlace(): boolean {
    for (const card of this.playerHand) {
      if (isWild(card)) {
        for (const col of ['red', 'yellow', 'green', 'blue'] as Color[]) {
          if (
            this.filterUnblocked(legalCells(this.board, card, col, this.mapMode)).length
          )
            return true;
        }
      } else if (
        this.filterUnblocked(legalCells(this.board, card, null, this.mapMode)).length
      ) {
        return true;
      }
    }
    return false;
  }

  isExpandTarget(row: number, col: number): boolean {
    return this.mapMode === 'frontier' && isFrontierExpandCell(this.board, row, col);
  }

  /** HUD：封锁边文案 */
  blockedEdgesHint(): string {
    const edges = this.activeBlockedEdges();
    if (!edges.length) return '';
    return `封锁：${edges.map(edgeLabel).join('、')}`;
  }
}
