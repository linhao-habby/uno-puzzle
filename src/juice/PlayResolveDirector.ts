import type { BoardGame } from '../game/BoardGame';
import type { PlaceDelta, StageResult } from '../game/types';
import { TUNABLE } from '../game/constants';
import type { Hud } from '../ui/Hud';
import type { AudioBus } from './AudioBus';
import type { Particles } from './Particles';
import type { ScreenFX } from './ScreenFX';
import type { TableScene } from '../view/TableScene';
import { wait } from './Tween';

export class PlayResolveDirector {
  speed = 1;
  private locked = false;
  private scene: TableScene | null = null;

  constructor(
    private game: BoardGame,
    private hud: Hud,
    private audio: AudioBus,
    private fx: ScreenFX,
    private particles: Particles,
  ) {}

  attachScene(scene: TableScene) {
    this.scene = scene;
  }

  get isLocked() {
    return this.locked;
  }

  setSpeed(s: number) {
    this.speed = s;
  }

  async runPlace(delta: PlaceDelta): Promise<void> {
    this.locked = true;
    this.hud.setInputLocked(true);
    this.hud.hideDragLine();
    const sp = this.speed;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.42;

    // 飞牌（用 delta 里的信息重建 Card 外观）
    const card = {
      id: delta.cardId,
      color: (this.game.board[delta.row][delta.col].content?.color ??
        'red') as import('../game/types').Color | 'black',
      rank: this.game.board[delta.row][delta.col].content!.rank,
    };

    this.audio.playCard();
    if (delta.owner === 'player') {
      // 飞牌：Three 格投影到屏幕 → DOM 飞入；落点 3D 脉冲 + 粒子
      const canvas = document.getElementById('game-canvas') as HTMLElement | null;
      let screenTarget: { x: number; y: number } | null = null;
      if (this.scene && canvas) {
        screenTarget = this.scene.boardView.worldToScreen(
          delta.row,
          delta.col,
          this.scene.camera,
          canvas,
        );
      }
      await this.hud.flyToCell(
        card,
        card.color === 'black' ? null : card.color,
        delta.row,
        delta.col,
        300 / sp,
        screenTarget,
      );
      this.scene?.boardView.pulseCell(delta.row, delta.col);
      const w = this.scene?.boardView.worldPos(delta.row, delta.col);
      if (w) this.scene?.particles.burstPlace(w, Math.max(1, delta.scoreGain / 5));
    } else {
      await wait(180, sp);
    }

    this.hud.sync(this.game, { skipScores: true });
    this.scene?.boardView.sync(this.game);

    if (delta.owner === 'player') {
      // 通关与分数无关：不飘「占领 +分 / 分够了」等文案
      this.audio.playCard();
      await wait(80, sp);

      if (!this.game.isPuzzle) {
        if (delta.colorBlock >= 2) {
          this.audio.streak();
          this.hud.showStreakBadge(`同色连通 ×${delta.colorBlock}`);
          await wait(120, sp);
        }
        if (delta.rankBlock >= 2) {
          this.audio.streak();
          this.hud.showStreakBadge(`同图案连通 ×${delta.rankBlock}`);
          await wait(120, sp);
        }
        if (delta.unoDoubled) {
          this.audio.uno();
          this.fx.goldFlash();
          this.fx.shake('large');
          this.particles.uno(cx, cy);
          this.hud.showUnoSmash();
          await wait(200, sp);
        }
        // 回合收入静默（无产粮/得分飘字）
        await this.runIncomeFx(delta.income, sp, false);
      }
      this.hud.setMultFlame(false);
    }

    await wait(40, sp);
    this.hud.sync(this.game, { skipScores: true });
    this.hud.setInputLocked(false);
    this.locked = false;
  }

  async runStageEnd(result: StageResult): Promise<void> {
    this.locked = true;
    this.hud.setInputLocked(true);
    const sp = this.speed;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.42;

    this.hud.showChainReveal(result.won);
    this.audio.tick();
    await wait(350, sp);

    if (result.won) {
      this.audio.win();
      this.audio.finalBoom();
      this.fx.goldFlash();
      this.fx.shake('medium');
      this.particles.win(cx, cy);
      this.hud.flashTargetPass();
    } else {
      this.audio.lose();
      this.fx.redFlash();
      this.hud.flashTargetFail();
    }

    await wait(280, sp);
    this.hud.hideChainReveal();
    this.hud.hideFormulaBurst();
    const maxIdx =
      TUNABLE.gameMode === 'puzzle'
        ? TUNABLE.puzzleStages.length - 1
        : TUNABLE.stages.length - 1;
    this.hud.showResult({
      won: result.won,
      score: result.score,
      target: result.target,
      placeCount: result.placeCount,
      uno: result.unoSuccess,
      lastStage: result.won && this.game.stageIndex >= maxIdx,
      reason: result.reason,
      puzzle: TUNABLE.gameMode === 'puzzle',
    });
    this.hud.setInputLocked(false);
    this.locked = false;
  }

  async runUnoPress(): Promise<void> {
    this.audio.uno();
    this.fx.goldFlash();
    this.fx.setVignette(true);
    this.hud.showUnoSmash();
    this.particles.uno(window.innerWidth / 2, window.innerHeight * 0.55);
    await wait(200, this.speed);
  }

  clearUnoVignette() {
    this.fx.setVignette(false);
  }

  /** 抽牌：左飞出旧牌 + 牌堆飞入新牌（成对流畅） */
  async runDrawFx(
    cards: import('../game/types').Card[],
    discarded: import('../game/types').Card[] = [],
  ): Promise<void> {
    this.locked = true;
    this.hud.setInputLocked(true);
    try {
      const sp = this.speed;
      const per = 260 / sp;
      this.audio.playCard();
      await this.hud.animateDrawCards(this.game, cards, discarded, per);
      this.audio.chips(0);
    } finally {
      this.hud.setInputLocked(false);
      this.locked = false;
    }
  }

  /**
   * 回合收入表现（静默：无「产粮」文案；拼图模式直接跳过）
   * @param manageLock 抽牌路径 true；落子路径已由 runPlace 上锁时 false
   */
  async runIncomeFx(
    income: { cells: number; perCell: number; total: number } | null | undefined,
    speed = this.speed,
    manageLock = true,
  ): Promise<void> {
    // 拼图无收入；无有效数值则跳过（均不展示任何产粮文案）
    if (this.game.isPuzzle || !income || income.total <= 0) return;
    const sp = speed;

    if (manageLock) {
      this.locked = true;
      this.hud.setInputLocked(true);
    }

    try {
      if (TUNABLE.reducedMotion) {
        await this.hud.rollChips(this.game.score, 120 / sp);
        return;
      }

      this.hud.pulseIncomeCells(this.game);
      this.scene?.boardView.pulseIncome(this.game);
      const from = this.scene?.boardView.allIncomeWorldPositions(this.game) ?? [];
      if (from.length && this.scene) {
        this.scene.particles.streamIncome(from, this.scene.scoreWorldHint());
      }
      await wait(50, sp);
      this.audio.income(income.cells);
      await wait(160, sp);
      await this.hud.rollChips(this.game.score, 200 / sp);
      await this.hud.rollEstimate(this.game.score, 80 / sp);
      this.hud.sync(this.game, { skipScores: true });
    } finally {
      // 必须解锁，否则抽牌后 need_enemy 永久跳过
      if (manageLock) {
        this.hud.setInputLocked(false);
        this.locked = false;
      }
    }
  }
}
