export type Color = 'red' | 'yellow' | 'green' | 'blue';
export type Rank =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'draw2'
  | 'reverse'
  | 'skip'
  | 'wild'
  | 'wild4';

export type Owner = 'player' | 'enemy' | 'anchor';

export interface Card {
  id: string;
  /** 显示/匹配用颜色；万能可为 black 直至指定 */
  color: Color | 'black';
  rank: Rank;
}

/** 棋盘格上的牌（颜色已写死） */
export interface CellCard {
  cardId: string;
  color: Color;
  rank: Rank;
  owner: Owner;
  /** E3 污染：无连通加成、不产粮；仍可当邻居（匹配规则见 board） */
  polluted?: boolean;
}

export type MapMode = 'arena5' | 'frontier' | 'puzzle';

/** campaign = 原边疆/威胁；puzzle = 今晚拼图限时填满；versus = 热座对战（独立入口） */
export type GameMode = 'campaign' | 'puzzle' | 'versus';

export interface Cell {
  row: number;
  col: number;
  content: CellCard | null;
  /**
   * 是否已生成（边疆模式）
   * arena5：全部 true
   * frontier：开局仅锚点 true；外推落子时激活
   * puzzle：目标剪影格 true（灰色地格），外虚空 false
   */
  active: boolean;
  /** E4 软塌陷：空格 n 回合不可放置 */
  sealedTurns?: number;
  /** 拼图：是否为目标剪影格（需被卡牌填满） */
  puzzleTarget?: boolean;
}

export type TurnSide = 'player' | 'enemy';

export type GamePhase =
  | 'player_turn'
  | 'await_color' // 放置万能后选色
  | 'await_anchor_color'
  | 'await_swap' // 转向：选两格互换（须合法）
  | 'enemy_turn'
  | 'resolving'
  | 'stage_end';

export interface PlaceDelta {
  cardId: string;
  row: number;
  col: number;
  /** 本张占领得到的分（含 UNO×、连通可选、小丑） */
  scoreGain: number;
  faceScore: number;
  colorBlock: number;
  rankBlock: number;
  unoDoubled: boolean;
  jokerTriggers: { id: string; label: string }[];
  owner: Owner;
  /** 本回合结束产粮（仅玩家落子回合） */
  income: IncomeDelta | null;
  /** 兼容旧 UI：chips = scoreGain */
  chips: number;
  mult: number;
  /**
   * 落子后自动抽牌张数（如 +2 → 2）。
   * 不计入额外步数；由 UI 在落子动画后执行 `applyAutoDraw`。
   */
  autoDraw?: number;
  /** 转向：落子后进入换位选择 */
  needsSwap?: boolean;
}

export interface IncomeDelta {
  cells: number;
  perCell: number;
  total: number;
}

export interface ScoreState {
  /** 本关总分 */
  score: number;
  placeCount: number;
  estimate: number;
  /** 兼容：chips 显示总分，mult 固定 1 */
  chips: number;
  mult: number;
  chainBonus: number;
}

export interface StageResult {
  won: boolean;
  score: number;
  target: number;
  placeCount: number;
  unoSuccess: boolean;
  reason: 'win' | 'turns_out' | 'manual';
}
