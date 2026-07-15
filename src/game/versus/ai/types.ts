import type { Color } from '../../types';
import type { VersusPlayerId } from '../types';

export type AiDifficulty = 'easy' | 'normal' | 'hard';

export type VersusOpponent = 'human' | 'ai';

export type VersusAiAction =
  | {
      type: 'place';
      cardId: string;
      row: number;
      col: number;
      /** 万能放置时必填 */
      color?: Color;
    }
  | { type: 'draw' }
  | { type: 'fire'; row: number; col: number }
  | { type: 'skip' }
  | {
      type: 'recolor';
      cardId: string;
      row: number;
      col: number;
      color: Color;
    }
  | { type: 'end_turn' };

export interface ScoredAction {
  action: VersusAiAction;
  score: number;
  label?: string;
}

export interface AiConfig {
  opponent: VersusOpponent;
  seat: VersusPlayerId;
  difficulty: AiDifficulty;
}
