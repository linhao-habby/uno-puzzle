/**
 * AI 调度：等动画锁 → 思考延迟 → 调 VersusGame API
 */
import type { VersusGame } from '../VersusGame';
import type { VersusPlayerId } from '../types';
import {
  decideMainAction,
  decideSkillAction,
  pickSkillDelayMs,
  pickThinkingMs,
} from './brain';
import type { AiConfig, AiDifficulty, VersusAiAction, VersusOpponent } from './types';
import { versusConfig } from '../constants';

export type VersusAiControllerHooks = {
  /** Director 是否锁输入 */
  isLocked: () => boolean;
  onThinking?: (on: boolean) => void;
};

export class VersusAiController {
  private game: VersusGame;
  private hooks: VersusAiControllerHooks;
  private cfg: AiConfig;
  private scheduled = false;
  private unsub: (() => void) | null = null;
  private destroyed = false;

  constructor(game: VersusGame, hooks: VersusAiControllerHooks, cfg?: Partial<AiConfig>) {
    const ai = versusConfig().ai;
    this.game = game;
    this.hooks = hooks;
    this.cfg = {
      opponent: cfg?.opponent ?? ai.defaultOpponent,
      seat: (cfg?.seat ?? ai.seat) as VersusPlayerId,
      difficulty: cfg?.difficulty ?? ai.difficulty,
    };
  }

  get config(): AiConfig {
    return { ...this.cfg };
  }

  setOpponent(o: VersusOpponent) {
    this.cfg.opponent = o;
  }

  setDifficulty(d: AiDifficulty) {
    this.cfg.difficulty = d;
  }

  start() {
    if (this.unsub) return;
    this.unsub = this.game.on((e) => {
      if (e.type === 'state' || e.type === 'turn' || e.type === 'hint') {
        this.queueKick();
      }
    });
    this.queueKick();
  }

  stop() {
    this.destroyed = true;
    this.unsub?.();
    this.unsub = null;
    this.hooks.onThinking?.(false);
  }

  private isAiTurn(): boolean {
    if (this.cfg.opponent !== 'ai') return false;
    if (this.game.isMatchOver) return false;
    return this.game.current === this.cfg.seat;
  }

  private queueKick() {
    if (this.destroyed || this.scheduled) return;
    if (!this.isAiTurn()) return;
    const phase = this.game.phase;
    if (
      phase !== 'player_turn' &&
      phase !== 'skill_phase' &&
      phase !== 'await_color' &&
      phase !== 'await_fire_target' &&
      phase !== 'await_recolor_target' &&
      phase !== 'await_recolor_color'
    ) {
      return;
    }
    this.scheduled = true;
    void this.runLoop().finally(() => {
      this.scheduled = false;
      // 可能仍在 AI 回合（例如 await_color）
      if (this.isAiTurn()) this.queueKick();
    });
  }

  private async waitReady() {
    // 等 director 解锁
    for (let i = 0; i < 200; i++) {
      if (this.destroyed) return;
      if (!this.hooks.isLocked()) break;
      await sleep(40);
    }
  }

  private async runLoop() {
    await this.waitReady();
    if (this.destroyed || !this.isAiTurn()) return;

    const phase = this.game.phase;
    this.hooks.onThinking?.(true);

    try {
      if (phase === 'player_turn') {
        await sleep(pickThinkingMs(this.cfg.difficulty));
        if (this.destroyed || !this.isAiTurn()) return;
        await this.waitReady();
        const action = decideMainAction(
          this.game,
          this.cfg.seat,
          this.cfg.difficulty,
        );
        this.execute(action);
        return;
      }

      if (phase === 'skill_phase') {
        await sleep(pickSkillDelayMs(this.cfg.difficulty));
        if (this.destroyed || !this.isAiTurn()) return;
        await this.waitReady();
        const action = decideSkillAction(
          this.game,
          this.cfg.seat,
          this.cfg.difficulty,
        );
        this.execute(action);
        return;
      }

      // 子阶段：由 execute 链式触发；若单独进入则兜底
      if (phase === 'await_color' && this.game.pendingPlace) {
        await sleep(200);
        // 选最高战术色
        const colors: import('../../types').Color[] = [
          'red',
          'yellow',
          'green',
          'blue',
        ];
        for (const c of colors) {
          this.game.chooseColor(c);
          if (this.game.phase !== 'await_color') break;
        }
        return;
      }
    } finally {
      this.hooks.onThinking?.(false);
    }
  }

  private execute(action: VersusAiAction) {
    const g = this.game;
    switch (action.type) {
      case 'draw':
        g.playerDraw();
        break;
      case 'place': {
        g.selectCard(action.cardId);
        g.tryPlace(action.row, action.col);
        if (g.phase === 'await_color' && action.color) {
          g.chooseColor(action.color);
        } else if (g.phase === 'await_color') {
          // 兜底四色
          for (const c of ['red', 'yellow', 'green', 'blue'] as const) {
            g.chooseColor(c);
            if (g.phase !== 'await_color') break;
          }
        }
        break;
      }
      case 'fire':
        g.beginFire();
        if (g.phase === 'await_fire_target') {
          g.confirmFire(action.row, action.col, true);
        }
        break;
      case 'skip':
        g.playSkipSkill();
        break;
      case 'recolor':
        g.beginRecolor(action.cardId);
        if (g.phase === 'await_recolor_target') {
          g.pickRecolorCell(action.row, action.col);
        }
        if (g.phase === 'await_recolor_color') {
          g.chooseColor(action.color);
        }
        break;
      case 'end_turn':
        g.endTurn();
        break;
    }
  }
}

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}
