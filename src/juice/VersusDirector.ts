/**
 * 对战表现导演（M6）
 * 硬约束：独立文件，不改 PlayResolveDirector / Hud
 */
import type { VersusEvent } from '../game/versus/types';
import type { VersusGame } from '../game/versus/VersusGame';
import type { VersusHud } from '../ui/VersusHud';
import type { VersusBoardView } from '../view/versus/VersusBoardView';
import { AudioBus } from './AudioBus';
import { ScreenFX } from './ScreenFX';
import { wait } from './Tween';

export class VersusDirector {
  private locked = false;
  private queue: Promise<void> = Promise.resolve();
  speed = 1;

  constructor(
    private game: VersusGame,
    private hud: VersusHud,
    private boardView: VersusBoardView,
    private audio: AudioBus,
    private fx: ScreenFX,
    private appEl: HTMLElement,
  ) {}

  get isLocked() {
    return this.locked;
  }

  /** 订阅游戏事件并串行播放反馈 */
  attach() {
    return this.game.on((e) => {
      void this.enqueue(() => this.handle(e));
    });
  }

  private enqueue(fn: () => Promise<void>) {
    this.queue = this.queue.then(fn).catch((err) => {
      console.warn('[VersusDirector]', err);
      this.locked = false;
    });
    return this.queue;
  }

  private async handle(e: VersusEvent) {
    switch (e.type) {
      case 'place':
        await this.onPlace(e);
        break;
      case 'gold':
        await this.onGold(e);
        break;
      case 'fire':
        await this.onFire(e);
        break;
      case 'skip':
        await this.onSkip(e);
        break;
      case 'recolor':
        await this.onRecolor(e);
        break;
      case 'draw':
        this.audio.unlock();
        this.audio.tick();
        break;
      case 'turn':
        await this.onTurn(e.player);
        break;
      case 'match_end':
        await this.onMatchEnd(e);
        break;
      default:
        break;
    }
  }

  private async onPlace(e: Extract<VersusEvent, { type: 'place' }>) {
    this.audio.unlock();
    this.audio.playCard();
    this.boardView.pulseCell(e.row, e.col, 0.22);
    await wait(90, this.speed);
  }

  private async onGold(e: Extract<VersusEvent, { type: 'gold' }>) {
    this.audio.unlock();
    if (e.reason === 'upkeep') {
      this.audio.income(1);
    } else if (e.reason === 'place_mega') {
      this.audio.chips(2);
      this.fx.goldFlash();
      this.fx.shake('small');
    } else {
      this.audio.chips(0);
      this.fx.goldFlash();
    }
    this.hud.showGoldPop(e.player, e.amount, e.reason);
    await wait(120, this.speed);
  }

  private async onFire(e: Extract<VersusEvent, { type: 'fire' }>) {
    this.locked = true;
    this.appEl.classList.add('versus-input-locked');
    try {
      this.audio.unlock();
      this.audio.finalBoom();
      this.fx.redFlash();
      this.fx.shake('medium');
      this.boardView.pulseCell(e.fromRow, e.fromCol, 0.18);
      await wait(80, this.speed);
      // 弹道感：目标脉冲 + 焦痕
      this.boardView.pulseCell(e.row, e.col, 0.35);
      this.boardView.spawnShatterBurst(e.row, e.col);
      this.boardView.markScorch(e.row, e.col, 800);
      this.hud.showFirePop(e.row, e.col);
      await wait(280, this.speed);
    } finally {
      this.locked = false;
      this.appEl.classList.remove('versus-input-locked');
    }
  }

  private async onSkip(e: Extract<VersusEvent, { type: 'skip' }>) {
    this.audio.unlock();
    this.audio.deny();
    this.fx.flash('rgba(120, 80, 200, 0.35)', 160);
    this.fx.shake('small');
    this.hud.showSkipPop(e.target);
    this.hud.flashTurnLock(e.target);
    await wait(200, this.speed);
  }

  private async onRecolor(e: Extract<VersusEvent, { type: 'recolor' }>) {
    this.audio.unlock();
    this.audio.mult(1);
    this.fx.flash('rgba(240, 120, 200, 0.3)', 140);
    this.boardView.flashRecolor(e.row, e.col, e.color);
    this.hud.showRecolorPop(e.row, e.col, e.color);
    await wait(200, this.speed);
  }

  private async onTurn(player: number) {
    this.audio.unlock();
    this.audio.tick();
    this.hud.announceTurn(player);
    await wait(60, this.speed);
  }

  private async onMatchEnd(e: Extract<VersusEvent, { type: 'match_end' }>) {
    this.audio.unlock();
    if (e.result.winner === 'draw') {
      this.audio.lose();
    } else {
      this.audio.win();
      this.fx.goldFlash();
      this.fx.shake('small');
    }
    await wait(100, this.speed);
  }
}
