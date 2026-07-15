import { cardLabel } from '../game/deck';
import type { VersusGame } from '../game/versus/VersusGame';
import type { VersusPublicState } from '../game/versus/types';
import type { Card, Color } from '../game/types';
import { COLOR_HEX } from '../game/constants';
import { applyCardFace, whenCardFacesReady } from './cardFace';
import type { AiDifficulty, VersusOpponent } from '../game/versus/ai/types';

export type VersusHudHandlers = {
  onSelectCard: (id: string | null) => void;
  onSelectSkillCard: (id: string | null) => void;
  onDraw: () => void;
  onColor: (c: Color) => void;
  onCancelColor: () => void;
  onRematch: (sameSeed: boolean) => void;
  onBeginFire: () => void;
  onCancelFire: () => void;
  onBeginRecolor: () => void;
  onCancelRecolor: () => void;
  onEndTurn: () => void;
  onSetOpponent: (o: VersusOpponent) => void;
  onSetDifficulty: (d: AiDifficulty) => void;
};

/**
 * 对战 HUD：开炮 / 改色；跳过战技点手牌
 */
export class VersusHud {
  private root: HTMLElement;
  private handlers: VersusHudHandlers;
  private elTurn: HTMLElement;
  private elGold: HTMLElement;
  private elActions: HTMLElement;
  private elHint: HTMLElement;
  private elStatus: HTMLElement;
  private elHand: HTMLElement;
  private elDraw: HTMLButtonElement;
  private elColor: HTMLElement;
  private elPass: HTMLElement;
  private elLegend: HTMLElement;
  private elModal: HTMLElement;
  private elModalTitle: HTMLElement;
  private elModalBody: HTMLElement;
  private elGoldPop: HTMLElement;
  private elSkillRow: HTMLElement;
  private elBtnFire: HTMLButtonElement;
  private elBtnRecolor: HTMLButtonElement;
  private elBtnEnd: HTMLButtonElement;
  private elBtnCancelFire: HTMLButtonElement;
  private elBtnCancelRecolor: HTMLButtonElement;
  private elAmmo: HTMLElement;
  private elStage: HTMLElement;
  private elModeBar: HTMLElement;
  private elThinking: HTMLElement;
  private humanInput = true;
  private opponent: VersusOpponent = 'ai';
  private difficulty: AiDifficulty = 'normal';
  private lastState: VersusPublicState | null = null;
  private facesReady = false;

  constructor(host: HTMLElement, handlers: VersusHudHandlers) {
    this.root = host;
    this.handlers = handlers;
    void whenCardFacesReady().then(() => {
      this.facesReady = true;
      if (this.lastState) this.renderHand(this.lastState, this.lastState.phase === 'match_end');
    });
    this.root.innerHTML = `
      <header class="versus-hud-top">
        <div class="versus-stage" id="versus-stage">对战 · 人机</div>
        <div class="versus-mode-bar" id="versus-mode-bar">
          <button type="button" class="versus-mode-btn" data-opp="ai">人机</button>
          <button type="button" class="versus-mode-btn" data-opp="human">热座</button>
          <select id="versus-diff" class="versus-diff" title="AI 难度">
            <option value="easy">简单</option>
            <option value="normal" selected>普通</option>
            <option value="hard">困难</option>
          </select>
        </div>
        <div class="versus-turn" id="versus-turn">P0 回合</div>
        <div class="versus-gold" id="versus-gold">
          <span class="versus-p0">P0: 0</span>
          <span class="versus-sep">/</span>
          <span class="versus-p1">P1: 0</span>
          <span class="versus-target" id="versus-target">目标 60</span>
        </div>
        <div class="versus-actions" id="versus-actions">主行动 0/30</div>
        <div class="versus-ammo" id="versus-ammo">弹药 0</div>
        <div class="versus-legend" id="versus-legend">金×0 炮×0 大×0</div>
      </header>
      <div class="versus-center">
        <p class="versus-status" id="versus-status"></p>
        <p class="versus-hint" id="versus-hint"></p>
        <p class="versus-thinking hidden" id="versus-thinking">AI 思考中…</p>
        <p class="versus-gold-pop hidden" id="versus-gold-pop"></p>
      </div>
      <div class="versus-color-picker hidden" id="versus-color-picker">
        <p id="versus-color-title">指定颜色</p>
        <div class="versus-swatches">
          <button type="button" data-color="red" class="versus-sw versus-sw-red">红</button>
          <button type="button" data-color="yellow" class="versus-sw versus-sw-yellow">黄</button>
          <button type="button" data-color="green" class="versus-sw versus-sw-green">绿</button>
          <button type="button" data-color="blue" class="versus-sw versus-sw-blue">蓝</button>
        </div>
        <button type="button" class="versus-btn-cancel" id="versus-color-cancel">取消</button>
      </div>
      <div class="versus-modal hidden" id="versus-modal">
        <div class="versus-modal-card">
          <h2 id="versus-modal-title">结算</h2>
          <p id="versus-modal-body"></p>
          <div class="versus-modal-actions">
            <button type="button" class="versus-btn-primary" id="versus-rematch">再来一局</button>
            <button type="button" class="versus-btn-secondary" id="versus-rematch-seed">同 seed 再战</button>
          </div>
        </div>
      </div>
      <div class="versus-bottom">
        <div class="versus-pass" id="versus-pass"></div>
        <div class="versus-skill-row hidden" id="versus-skill-row">
          <button type="button" class="versus-btn-fire" id="versus-btn-fire">开炮</button>
          <button type="button" class="versus-btn-recolor" id="versus-btn-recolor">改色</button>
          <button type="button" class="versus-btn-cancel-fire hidden" id="versus-btn-cancel-fire">取消开炮</button>
          <button type="button" class="versus-btn-cancel-fire hidden" id="versus-btn-cancel-recolor">取消改色</button>
          <button type="button" class="versus-btn-end" id="versus-btn-end">结束回合</button>
        </div>
        <div class="versus-hand" id="versus-hand"></div>
        <div class="versus-action-row">
          <button type="button" class="versus-btn-draw" id="versus-btn-draw">抽牌 3</button>
          <a class="versus-link" href="./index.html">← 拼图</a>
        </div>
      </div>
    `;
    this.elStage = this.root.querySelector('#versus-stage')!;
    this.elModeBar = this.root.querySelector('#versus-mode-bar')!;
    this.elThinking = this.root.querySelector('#versus-thinking')!;
    this.elTurn = this.root.querySelector('#versus-turn')!;
    this.elGold = this.root.querySelector('#versus-gold')!;
    this.elActions = this.root.querySelector('#versus-actions')!;
    this.elHint = this.root.querySelector('#versus-hint')!;
    this.elStatus = this.root.querySelector('#versus-status')!;
    this.elHand = this.root.querySelector('#versus-hand')!;
    this.elDraw = this.root.querySelector('#versus-btn-draw')!;
    this.elColor = this.root.querySelector('#versus-color-picker')!;
    this.elPass = this.root.querySelector('#versus-pass')!;
    this.elLegend = this.root.querySelector('#versus-legend')!;
    this.elModal = this.root.querySelector('#versus-modal')!;
    this.elModalTitle = this.root.querySelector('#versus-modal-title')!;
    this.elModalBody = this.root.querySelector('#versus-modal-body')!;
    this.elGoldPop = this.root.querySelector('#versus-gold-pop')!;
    this.elSkillRow = this.root.querySelector('#versus-skill-row')!;
    this.elBtnFire = this.root.querySelector('#versus-btn-fire')!;
    this.elBtnRecolor = this.root.querySelector('#versus-btn-recolor')!;
    this.elBtnEnd = this.root.querySelector('#versus-btn-end')!;
    this.elBtnCancelFire = this.root.querySelector('#versus-btn-cancel-fire')!;
    this.elBtnCancelRecolor = this.root.querySelector(
      '#versus-btn-cancel-recolor',
    )!;
    this.elAmmo = this.root.querySelector('#versus-ammo')!;

    this.elModeBar.querySelectorAll('[data-opp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const o = (btn as HTMLElement).dataset.opp as VersusOpponent;
        this.handlers.onSetOpponent(o);
      });
    });
    const diff = this.root.querySelector('#versus-diff') as HTMLSelectElement;
    diff.addEventListener('change', () => {
      this.handlers.onSetDifficulty(diff.value as AiDifficulty);
    });

    this.elDraw.addEventListener('click', () => {
      if (!this.humanInput) return;
      this.handlers.onDraw();
    });
    this.elBtnFire.addEventListener('click', () => {
      if (!this.humanInput) return;
      this.handlers.onBeginFire();
    });
    this.elBtnRecolor.addEventListener('click', () => {
      if (!this.humanInput) return;
      this.handlers.onBeginRecolor();
    });
    this.elBtnEnd.addEventListener('click', () => {
      if (!this.humanInput) return;
      this.handlers.onEndTurn();
    });
    this.elBtnCancelFire.addEventListener('click', () => {
      if (!this.humanInput) return;
      this.handlers.onCancelFire();
    });
    this.elBtnCancelRecolor.addEventListener('click', () => {
      if (!this.humanInput) return;
      this.handlers.onCancelRecolor();
    });
    this.elColor.querySelectorAll('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.humanInput) return;
        const c = (btn as HTMLElement).dataset.color as Color;
        this.handlers.onColor(c);
      });
    });
    this.root
      .querySelector('#versus-color-cancel')!
      .addEventListener('click', () => {
        if (!this.humanInput) return;
        this.handlers.onCancelColor();
      });
    this.root
      .querySelector('#versus-rematch')!
      .addEventListener('click', () => this.handlers.onRematch(false));
    this.root
      .querySelector('#versus-rematch-seed')!
      .addEventListener('click', () => this.handlers.onRematch(true));
  }

  setMatchMeta(opponent: VersusOpponent, difficulty: AiDifficulty) {
    this.opponent = opponent;
    this.difficulty = difficulty;
    this.elStage.textContent =
      opponent === 'ai' ? `对战 · 人机（${difficulty}）` : '对战 · 热座';
    this.elModeBar.querySelectorAll('[data-opp]').forEach((btn) => {
      const o = (btn as HTMLElement).dataset.opp;
      btn.classList.toggle('active', o === opponent);
    });
    const diff = this.root.querySelector('#versus-diff') as HTMLSelectElement;
    diff.value = difficulty;
    diff.disabled = opponent === 'human';
  }

  setHumanInput(allowed: boolean) {
    this.humanInput = allowed;
    this.root.classList.toggle('versus-ai-turn', !allowed);
  }

  setThinking(on: boolean) {
    this.elThinking.classList.toggle('hidden', !on);
  }

  sync(game: VersusGame) {
    this.apply(game.getPublicState());
  }

  apply(s: VersusPublicState) {
    this.lastState = s;
    this.setMatchMeta(this.opponent, this.difficulty);
    const over = s.phase === 'match_end';
    const skillPhase =
      s.phase === 'skill_phase' ||
      s.phase === 'await_fire_target' ||
      s.phase === 'await_recolor_target' ||
      s.phase === 'await_recolor_color';
    const fireAim = s.phase === 'await_fire_target';
    const recolorAim =
      s.phase === 'await_recolor_target' || s.phase === 'await_recolor_color';

    this.elTurn.textContent = over
      ? '终局'
      : skillPhase
        ? `P${s.current} 战技`
        : `P${s.current} 回合`;
    this.elTurn.classList.toggle('versus-turn-p1', !over && s.current === 1);
    this.elGold.querySelector('.versus-p0')!.textContent = `P0: ${s.gold[0]}`;
    this.elGold.querySelector('.versus-p1')!.textContent = `P1: ${s.gold[1]}`;
    this.elGold.querySelector('#versus-target')!.textContent =
      `目标 ${s.goldTarget}`;
    const left = Math.max(0, s.mainActionsLimit - s.mainActionsUsed);
    this.elActions.textContent = `主行动 ${s.mainActionsUsed}/${s.mainActionsLimit}（余 ${left}）`;
    this.elAmmo.textContent = `弹药 ${s.totalAmmo}`;
    this.elStatus.textContent = s.statusLine;
    this.elDraw.textContent = `抽牌 ${s.drawPerTurn}`;
    this.elDraw.disabled = s.phase !== 'player_turn' || !this.humanInput;
    this.elDraw.classList.toggle('hidden', skillPhase || over);

    this.elSkillRow.classList.toggle('hidden', !skillPhase || over);
    const aiming = fireAim || recolorAim;
    this.elBtnFire.disabled = !s.canFire || aiming;
    this.elBtnFire.classList.toggle('hidden', aiming);
    this.elBtnRecolor.disabled = !s.canRecolorSkill || aiming;
    this.elBtnRecolor.classList.toggle('hidden', aiming);
    this.elBtnCancelFire.classList.toggle('hidden', !fireAim);
    this.elBtnCancelRecolor.classList.toggle('hidden', !recolorAim);
    this.elBtnEnd.classList.toggle('hidden', aiming && fireAim);

    const aiSeatLabel =
      this.opponent === 'ai' && s.current === 1 ? '（AI）' : '';
    this.elPass.textContent = over
      ? '本局结束'
      : !this.humanInput
        ? `P${s.current} AI 行动中…`
        : fireAim
          ? '选择炮击目标（红圈）'
          : s.phase === 'await_recolor_target'
            ? '选择改色目标（紫/红圈）'
            : s.phase === 'await_recolor_color'
              ? '选择新颜色'
              : skillPhase
                ? '战技：开炮 / 改色 / 结束 · 跳过请点手牌'
                : s.current === 0
                  ? '当前：P0（南 · 你）'
                  : `当前：P1（北）${aiSeatLabel}`;
    this.elLegend.textContent = `金×${s.tileCounts.gold} 炮×${s.tileCounts.turret} 大×${s.tileCounts.mega} · seed ${s.matchSeed}`;

    const showColor =
      s.phase === 'await_color' || s.phase === 'await_recolor_color';
    this.elColor.classList.toggle('hidden', !showColor);
    const colorTitle = this.root.querySelector('#versus-color-title');
    if (colorTitle) {
      colorTitle.textContent =
        s.phase === 'await_recolor_color' ? '改成什么颜色？' : '指定颜色';
    }

    this.elModal.classList.toggle('hidden', !over);
    if (over && s.matchResult) {
      const r = s.matchResult;
      if (r.winner === 'draw') {
        this.elModalTitle.textContent = '平局';
        this.elModalBody.textContent = `金币 P0 ${r.gold[0]} · P1 ${r.gold[1]}`;
      } else {
        this.elModalTitle.textContent = `P${r.winner} 获胜`;
        const why =
          r.reason === 'gold_target'
            ? `先达到 ${s.goldTarget} 金`
            : '主行动用尽后比拼';
        this.elModalBody.textContent = `${why}\n最终金币 P0 ${r.gold[0]} · P1 ${r.gold[1]}`;
      }
    }

    this.renderHand(s, over);
  }

  private renderHand(s: VersusPublicState, over: boolean) {
    this.elHand.innerHTML = '';
    if (over) return;

    const skillPhase =
      s.phase === 'skill_phase' ||
      s.phase === 'await_fire_target' ||
      s.phase === 'await_recolor_target' ||
      s.phase === 'await_recolor_color';

    let hand = s.hands[s.current];
    if (skillPhase) {
      hand = hand.filter((c) => c.rank === 'skip' || c.rank === 'wild');
    }

    for (const card of hand) {
      this.elHand.appendChild(this.createHandCard(s, card, skillPhase));
    }

    if (skillPhase && hand.length === 0 && s.phase === 'skill_phase') {
      const tip = document.createElement('span');
      tip.className = 'versus-hand-tip';
      tip.textContent = '无战技手牌 · 可开炮或结束回合';
      this.elHand.appendChild(tip);
    }

    // 图集若稍后就绪，补刷一次
    if (!this.facesReady) {
      void whenCardFacesReady().then(() => {
        this.facesReady = true;
        if (this.lastState === s) this.renderHand(s, over);
      });
    }
  }

  private createHandCard(
    s: VersusPublicState,
    card: Card,
    skillPhase: boolean,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'versus-card uno-face';
    btn.dataset.cardId = card.id;
    if (card.id === s.selectedCardId) btn.classList.add('selected');
    if (card.rank === 'skip') btn.classList.add('versus-card-skill-skip');
    if (card.rank === 'wild') btn.classList.add('versus-card-skill-wild');

    const col =
      card.color === 'black' ? '#1d1e2c' : COLOR_HEX[card.color as Color];
    btn.style.setProperty('--card-c', col);

    const official = applyCardFace(btn, card, null);
    const skillTag =
      skillPhase && card.rank === 'skip'
        ? '停手'
        : skillPhase && card.rank === 'wild'
          ? '改色'
          : '';

    // 临时牌：色块 + 文字；正式面：仅背景图（可选战技角标）
    if (!official) {
      const label = skillTag || cardLabel(card);
      btn.innerHTML = `
        <span class="versus-card-temp">
          <span class="versus-card-label">${label}</span>
          ${
            card.color !== 'black'
              ? '<span class="versus-card-dot"></span>'
              : '<span class="versus-card-wild">W</span>'
          }
        </span>`;
    } else if (skillTag) {
      btn.innerHTML = `<span class="versus-card-skill-badge">${skillTag}</span>`;
    }

    btn.title = `${card.color} ${cardLabel(card)}${skillTag ? ` · ${skillTag}` : ''}`;

    btn.addEventListener('click', () => {
      if (!this.humanInput) return;
      if (s.phase === 'player_turn') {
        this.handlers.onSelectCard(
          card.id === s.selectedCardId ? null : card.id,
        );
      } else if (s.phase === 'skill_phase') {
        this.handlers.onSelectSkillCard(card.id);
      }
    });
    return btn;
  }

  setHint(text: string) {
    this.elHint.textContent = text;
  }

  showGoldPop(player: number, amount: number, reason: string) {
    const label =
      reason === 'upkeep'
        ? `P${player} 维护 +${amount}`
        : reason === 'place_mega'
          ? `P${player} 大金矿 +${amount}`
          : `P${player} 金矿 +${amount}`;
    this.pop(label);
  }

  showFirePop(row: number, col: number) {
    this.pop(`💥 炮击 (${row},${col})`);
  }

  showSkipPop(target: number) {
    this.pop(`⏸ 停手 → P${target}`);
  }

  showRecolorPop(row: number, col: number, color: string) {
    this.pop(`🎨 改色 (${row},${col}) ${color}`);
  }

  private pop(label: string) {
    this.elGoldPop.textContent = label;
    this.elGoldPop.classList.remove('hidden');
    this.elGoldPop.classList.remove('versus-gold-pop-anim');
    void this.elGoldPop.offsetWidth;
    this.elGoldPop.classList.add('versus-gold-pop-anim');
    window.setTimeout(() => {
      this.elGoldPop.classList.add('hidden');
    }, 900);
  }

  /** 回合切换横幅 */
  announceTurn(player: number) {
    let banner = this.root.querySelector('.versus-turn-banner') as HTMLElement | null;
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'versus-turn-banner';
      this.root.appendChild(banner);
    }
    banner.textContent = `P${player} 的回合`;
    banner.classList.toggle('p1', player === 1);
    banner.classList.remove('show');
    void banner.offsetWidth;
    banner.classList.add('show');
    window.setTimeout(() => banner?.classList.remove('show'), 700);
  }

  /** 停手锁定闪烁 */
  flashTurnLock(target: number) {
    this.elTurn.classList.add('versus-turn-locked');
    this.elTurn.textContent = `P${target} 将被停手`;
    window.setTimeout(() => {
      this.elTurn.classList.remove('versus-turn-locked');
    }, 600);
  }
}
