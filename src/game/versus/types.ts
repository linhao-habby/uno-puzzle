import type { Card, Color, Rank } from '../types';
// Color used in VersusEvent

/** 对战双方 */
export type VersusPlayerId = 0 | 1;

export type VersusTileKind = 'none' | 'gold' | 'turret' | 'mega';

export type VersusPhase =
  | 'boot'
  | 'player_turn' // 待主行动
  | 'await_color'
  | 'skill_phase' // 主行动已完成，可选战技
  | 'await_fire_target' // 开炮选目标
  | 'await_recolor_target' // 改色选格
  | 'await_recolor_color' // 改色选颜色
  | 'resolving'
  | 'match_end';

export interface VersusCellCard {
  cardId: string;
  color: Color;
  rank: Rank;
  owner: VersusPlayerId;
}

export interface VersusCell {
  row: number;
  col: number;
  /** 据点种类（与是否有牌分离） */
  tileKind: VersusTileKind;
  content: VersusCellCard | null;
  /** 炮塔弹药；仅 turret 且有控制者时有意义 */
  ammo: number;
}

export interface VersusMatchEnd {
  winner: VersusPlayerId | 'draw';
  reason: 'gold_target' | 'main_actions' | 'manual';
  gold: [number, number];
}

export type VersusEvent =
  | { type: 'state' }
  | { type: 'hint'; text: string }
  | { type: 'place'; player: VersusPlayerId; cardId: string; row: number; col: number; color: Color }
  | { type: 'draw'; player: VersusPlayerId; cards: Card[]; discarded: Card[] }
  | {
      type: 'gold';
      player: VersusPlayerId;
      amount: number;
      reason: 'place_mine' | 'place_mega' | 'upkeep';
    }
  | { type: 'need_color'; reason: 'place' }
  | { type: 'turn'; player: VersusPlayerId }
  | {
      type: 'fire';
      player: VersusPlayerId;
      fromRow: number;
      fromCol: number;
      row: number;
      col: number;
      hitOwn: boolean;
    }
  | { type: 'skip'; player: VersusPlayerId; target: VersusPlayerId }
  | {
      type: 'recolor';
      player: VersusPlayerId;
      row: number;
      col: number;
      color: Color;
    }
  | { type: 'match_end'; result: VersusMatchEnd };

export type VersusListener = (e: VersusEvent) => void;

/** 对外可读快照 */
export interface VersusPublicState {
  phase: VersusPhase;
  current: VersusPlayerId;
  gold: [number, number];
  mainActionsUsed: number;
  mainActionsLimit: number;
  goldTarget: number;
  hands: [Card[], Card[]];
  boardRows: number;
  boardCols: number;
  shellReady: boolean;
  statusLine: string;
  selectedCardId: string | null;
  hasPlaced: [boolean, boolean];
  drawPerTurn: number;
  handMax: number;
  spawn: [{ row: number; col: number }, { row: number; col: number }];
  matchSeed: number;
  tileCounts: { gold: number; turret: number; mega: number };
  matchResult: VersusMatchEnd | null;
  /** 本回合是否已用战技 */
  skillUsedThisTurn: boolean;
  /** 当前玩家可用炮弹药总和 */
  totalAmmo: number;
  canFire: boolean;
  /** 手中是否有可战技的跳过 / 万能 */
  canSkipSkill: boolean;
  canRecolorSkill: boolean;
  /** 对方是否将被停手 */
  skipPendingOnOpponent: boolean;
}
