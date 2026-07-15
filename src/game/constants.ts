import type { Color, GameMode, Rank } from './types';

/**
 * ========== 可调数值（随便改）==========
 * 文档：docs/09-可调数值表.md、docs/04-棋盘算分规则.md
 * 对齐 Notebook「uno棋盘版」现行 Demo + 敌人方案 C
 *
 * 对战 versus：数值见 TUNABLE.versus；入口为 index-versus.html（默认 gameMode 仍为 puzzle）
 */
export const TUNABLE = {
  /**
   * campaign = 边疆/威胁原模式
   * puzzle = 今晚简版：剪影填满通关（默认）
   * versus = 热座对战（请用独立页 index-versus.html，勿改此默认）
   */
  gameMode: 'puzzle' as GameMode,

  // —— 地图模式（campaign 用；puzzle 固定 9×9 剪影）——
  /**
   * arena5：固定 5×5 全格可填
   * frontier：9×9 软上限，开局仅锚点，外推激活新格
   * puzzle：9×9 剪影（由 puzzles 掩码决定）
   */
  mapMode: 'frontier' as 'arena5' | 'frontier' | 'puzzle',
  /** 竞技场尺寸 */
  arenaRows: 5,
  arenaCols: 5,
  /** 边疆外接软上限（锁定 9×9） */
  frontierMaxRows: 9,
  frontierMaxCols: 9,
  /** 兼容旧键：随 mapMode 解析，见 boardSize() */
  boardRows: 9,
  boardCols: 9,

  playerStartHand: 8,
  drawPerTurn: 4,
  /** 打出 +2 牌时自动再抽张数（不额外耗步） */
  draw2AutoDraw: 2,
  /** 打出黑牌 +4 时自动再抽张数（不额外耗步） */
  wild4AutoDraw: 4,
  maxPlayerTurns: 24,
  /**
   * 手牌硬上限：抽牌后（及任何加牌后）保留最新若干张，丢掉最前面的。
   * 始终 ≤ handMax（默认 10）。
   */
  handMax: 10,

  /**
   * 可 combo 发牌：开局/抽牌在库前 look 张里优先选
   * 能接盘面 frontier、能与手牌同色/同点 的牌，减少互卡。
   */
  smartDeal: true,
  /** 抽牌时在库顶前多少张里挑 */
  dealLookAhead: 14,
  /** 手中万能软上限（再抽万能降权） */
  dealWildSoftCap: 1,

  /**
   * campaign 关卡
   * threatsPerEnemyTurn: 0=教学无威胁；1=普通；2=Boss 双威胁
   * mapMode 可覆盖全局（可选）
   */
  stages: [
    { id: 1, name: '热身', target: 100, threatsPerEnemyTurn: 0, mapMode: 'frontier' as const },
    { id: 2, name: '上手', target: 180, threatsPerEnemyTurn: 1, mapMode: 'frontier' as const },
    { id: 3, name: '压轴', target: 280, threatsPerEnemyTurn: 2, mapMode: 'frontier' as const },
  ] as const,

  /**
   * 拼图关：填满灰色剪影即胜
   * 步数上限运行时 = 剪影格数 + 5（见 BoardGame.turnsMax）
   */
  puzzleStages: [
    { id: 1, puzzleId: 'intro' as const, name: '新手' },
    { id: 2, puzzleId: 'cat' as const, name: '猫头' },
    { id: 3, puzzleId: 'lightning' as const, name: '闪电' },
    { id: 4, puzzleId: 'fish' as const, name: '小鱼' },
    { id: 5, puzzleId: 'moon' as const, name: '弯月' },
    { id: 6, puzzleId: 'key' as const, name: '钥匙' },
    { id: 7, puzzleId: 'stairs' as const, name: '阶梯' },
    { id: 8, puzzleId: 'wave' as const, name: '波浪' },
    { id: 9, puzzleId: 'ring' as const, name: '戒指' },
    { id: 10, puzzleId: 'nexus' as const, name: '星核' },
  ] as const,

  /**
   * 对战模式数值（docs/08-对战模式.md）
   * 仅 versus 入口使用；不改变 puzzle/campaign 行为
   */
  versus: {
    goldTarget: 60,
    mainActionsLimit: 30,
    drawPerTurn: 3,
    handMax: 8,
    startHand: 7,
    goldMineFace0: 1,
    goldMineFuncPlace: 3,
    goldMineUpkeep: 1,
    megaPlaceBonus: 20,
    megaUpkeep: 1,
    turretAmmoCap: 3,
    goldsPerSide: 2,
    turretsPerSide: 1,
    spawnP0: { row: 8, col: 4 },
    spawnP1: { row: 0, col: 4 },
    mega: { row: 4, col: 4 },
    boardRows: 9,
    boardCols: 9,
    /**
     * 敌方 AI（docs/design/08-对战模式-敌方AI-方案草案.md v1.0）
     * 默认人机：P0 人类、P1 AI、normal
     */
    ai: {
      /** 对战页默认是否 AI 对手 */
      defaultOpponent: 'ai' as 'human' | 'ai',
      seat: 1 as 0 | 1,
      difficulty: 'normal' as 'easy' | 'normal' | 'hard',
      temperature: { easy: 1.15, normal: 0.7, hard: 0.35 },
      topK: { easy: 2, normal: 4, hard: 6 },
      /** 思考延迟 [min,max] ms */
      thinkingMs: {
        easy: [400, 700] as [number, number],
        normal: [600, 1100] as [number, number],
        hard: [900, 1600] as [number, number],
      },
      skillDelayMs: { easy: 280, normal: 380, hard: 450 },
      /** true 时几乎无延迟（调试） */
      fastMode: false,
    },
  },

  /**
   * 算分 v2
   * 1) 每占领一格：+ 牌面 faceScore
   * 2) 回合结束：+ incomePerCell × 己方格数
   */
  incomePerCell: 5,
  numberFaceIsRank: true,
  faceScore: {
    draw2: 20,
    reverse: 20,
    wild: 30,
    wild4: 40,
  } as Record<string, number>,

  // —— UNO ——
  unoMult: 2,
  requireUnoToWin: true,
  unoOnlyWhenHandLE: 0,

  // —— 连通块（可选；默认关）——
  colorBlockScore: 0,
  rankBlockScore: 0,

  // —— 敌人方案 C：边疆压力（无出牌 AI）——
  enemyMode: 'frontier_pressure' as const,
  /**
   * 威胁池权重（归一化前相对权重）
   * 教学关 threats=0 不抽；普通/Boss 共用此池
   */
  threatWeights: {
    E1: 0.4,
    E2: 0.25,
    E3: 0.2,
    E4: 0.15,
  } as Record<string, number>,
  /** 敌回合结束时是否预告下一威胁 */
  threatPreview: true,
  /** E2 封锁持续玩家回合数 */
  edgeBlockTurns: 1,
  /** E4 封格持续玩家回合数 */
  sealTurns: 1,
  /** 动效降级：仅改分 + console */
  reducedMotion: false,

  /** I09 区域解锁 */
  regionUnlock: {
    territorySc: 4,
    territoryBonus: 25,
    territoryPlaceBonus: 3,
    rankBridgeSp: 3,
    rankBridgeBonus: 15,
    footprintCells: 10,
    footprintBonus: 20,
    fullColorsBonus: 40,
  },

  // —— 牌组 ——
  includeSkip: false,
  includeReverse: true,
  /** 转向：落子后选两格互换（互换后全盘须仍合法） */
  reverseEnabled: true,
  includeWild: true,
  includeWild4: true,
  includeDraw2: true,

  infiniteDeck: true,

  /** 现行 Demo 不启用小丑（Notebook A1 已去掉竖切小丑） */
  verticalSliceJokers: [] as readonly string[],
} as const;

export type StageDef = (typeof TUNABLE.stages)[number];

/** 当前模式棋盘尺寸 */
export function boardSizeForMode(
  mode: 'arena5' | 'frontier' | 'puzzle' = TUNABLE.mapMode,
): {
  rows: number;
  cols: number;
} {
  if (mode === 'arena5') {
    return { rows: TUNABLE.arenaRows, cols: TUNABLE.arenaCols };
  }
  // frontier / puzzle 均为 9×9
  return { rows: TUNABLE.frontierMaxRows, cols: TUNABLE.frontierMaxCols };
}

export function isPuzzleMode(): boolean {
  return TUNABLE.gameMode === 'puzzle';
}

/** @deprecated 兼容旧引用 */
export const LOCKED = {
  baseDraw: TUNABLE.playerStartHand,
  handMax: TUNABLE.handMax,
  stages: TUNABLE.stages,
  includeSkip: TUNABLE.includeSkip,
  wild: { chips: TUNABLE.faceScore.wild, mult: 0 },
  wild4: { chips: TUNABLE.faceScore.wild4, mult: 0, freeAnyNext: true },
  draw2: { chips: TUNABLE.faceScore.draw2, mult: 0, freeAnyNext: true },
  reverse: { chips: TUNABLE.faceScore.reverse, mult: 0 },
  uno: { allowForcePlay: true, successMult: TUNABLE.unoMult, failDrawBonus: 0 },
  verticalSliceJokers: TUNABLE.verticalSliceJokers,
  platform: 'desktop_chrome_landscape',
  renderer: 'webgpu_with_webgl_fallback',
  enemyMode: TUNABLE.enemyMode,
} as const;

export const COLORS: Color[] = ['red', 'yellow', 'green', 'blue'];

export const COLOR_HEX: Record<Color | 'black', string> = {
  red: '#e63946',
  yellow: '#f4d35e',
  green: '#2a9d8f',
  blue: '#457b9d',
  black: '#1d1e2c',
};

export const COLOR_SHAPE: Record<Color, string> = {
  red: '●',
  yellow: '▲',
  green: '■',
  blue: '◆',
};

export function faceScoreOf(rank: Rank): number {
  if (rank >= '0' && rank <= '9') {
    return Number(rank);
  }
  return TUNABLE.faceScore[rank] ?? 0;
}

/** @deprecated */
export function numberChips(n: number): number {
  return n;
}

export function chainBonus(_L: number): number {
  return 1;
}

export function estimateScore(score: number, _mult = 1, _L = 0): number {
  return Math.floor(score);
}

export function blockBonus(sc: number, sp: number): { chips: number; mult: number } {
  const chips =
    TUNABLE.colorBlockScore * Math.max(0, sc - 1) +
    TUNABLE.rankBlockScore * Math.max(0, sp - 1);
  return { chips, mult: 0 };
}
