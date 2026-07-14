import type { BoardGame } from '../game/BoardGame';
import type { Card, Color } from '../game/types';
import { cardLabel } from '../game/deck';
import { animateNumber } from '../juice/Tween';
import { atlasCssForCard } from '../view/unoAtlas';
import { TUNABLE } from '../game/constants';

function waitMs(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

function applyAtlasStyle(el: HTMLElement, styles: Record<string, string>) {
  el.style.backgroundImage = styles.backgroundImage ?? '';
  el.style.backgroundRepeat = styles.backgroundRepeat ?? 'no-repeat';
  el.style.backgroundSize = styles.backgroundSize ?? '100% 100%';
  el.style.backgroundPosition = styles.backgroundPosition ?? 'center';
  if (styles.backgroundColor) el.style.backgroundColor = styles.backgroundColor;
}

export class Hud {
  private el = {
    stageName: document.getElementById('stage-name')!,
    target: document.getElementById('target-score')!,
    targetBox: document.querySelector('.target-box') as HTMLElement,
    chips: document.getElementById('chips')!,
    mult: document.getElementById('mult')!,
    estimate: document.getElementById('estimate')!,
    chain: document.getElementById('chain-info')!,
    turns: document.getElementById('turns-left')!,
    jokers: document.getElementById('jokers')!,
    board: document.getElementById('board')!,
    hand: document.getElementById('hand-ui')!,
    uno: document.getElementById('btn-uno') as HTMLButtonElement,
    draw: document.getElementById('btn-draw') as HTMLButtonElement,
    hint: document.getElementById('center-hint')!,
    colorPicker: document.getElementById('color-picker')!,
    modal: document.getElementById('modal')!,
    modalTitle: document.getElementById('modal-title')!,
    modalBody: document.getElementById('modal-body')!,
    modalBtn: document.getElementById('modal-btn') as HTMLButtonElement,
    scoreBox: document.querySelector('.score-box') as HTMLElement,
    turnBanner: document.getElementById('turn-banner')!,
    threatPreview: document.getElementById('threat-preview')!,
    edgeBlocks: document.getElementById('edge-blocks')!,
  };

  private popupLayer: HTMLDivElement;
  private streakEl: HTMLDivElement;
  private unoSmash: HTMLDivElement;
  private chainReveal: HTMLDivElement;
  private formulaBurst: HTMLDivElement;
  private dragLine: SVGSVGElement;
  private lineEl: SVGLineElement;
  private arrowHead: SVGPolygonElement;
  private aimRing: HTMLDivElement;
  private inputLocked = false;
  private displayedEstimate = 0;
  private lastTarget = 100;
  private displayedMult = 1;
  private dragging = false;
  /** 最近一次 sync 的 game，供 pointer 全局事件用 */
  private gameRef: BoardGame | null = null;
  private hoverRow: number | null = null;
  private hoverCol: number | null = null;
  private hoverLegal = false;
  private lastPointer = { x: 0, y: 0 };

  private onSelectCard: (id: string | null) => void;
  private onPlace: (row: number, col: number) => void;
  private onDraw: () => void;
  private onUno: () => void;
  private onColor: (c: Color) => void;
  private onModal: () => void;
  private onIllegal?: () => void;
  constructor(handlers: {
    onSelectCard: (id: string | null) => void;
    onPlace: (row: number, col: number) => void;
    onDraw: () => void;
    onUno: () => void;
    onColor: (c: Color) => void;
    onModal: () => void;
    onIllegal?: () => void;
  }) {
    this.onSelectCard = handlers.onSelectCard;
    this.onPlace = handlers.onPlace;
    this.onDraw = handlers.onDraw;
    this.onUno = handlers.onUno;
    this.onColor = handlers.onColor;
    this.onModal = handlers.onModal;
    this.onIllegal = handlers.onIllegal;

    const hud = document.getElementById('hud')!;
    this.popupLayer = document.createElement('div');
    this.popupLayer.className = 'popup-layer';
    hud.appendChild(this.popupLayer);

    this.streakEl = document.createElement('div');
    this.streakEl.className = 'streak-badge hidden';
    hud.appendChild(this.streakEl);

    this.unoSmash = document.createElement('div');
    this.unoSmash.className = 'uno-smash hidden';
    this.unoSmash.textContent = 'UNO!';
    hud.appendChild(this.unoSmash);

    this.chainReveal = document.createElement('div');
    this.chainReveal.className = 'chain-reveal hidden';
    hud.appendChild(this.chainReveal);

    this.formulaBurst = document.createElement('div');
    this.formulaBurst.className = 'formula-burst hidden';
    hud.appendChild(this.formulaBurst);

    // 目标格外围瞄准环
    this.aimRing = document.createElement('div');
    this.aimRing.className = 'cell-aim-ring hidden';
    hud.appendChild(this.aimRing);

    // SVG 拖线 + 箭头
    this.dragLine = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.dragLine.classList.add('drag-line-svg');
    this.dragLine.setAttribute('width', '100%');
    this.dragLine.setAttribute('height', '100%');
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
    marker.setAttribute('id', 'drag-arrow-ok');
    marker.setAttribute('viewBox', '0 0 12 12');
    marker.setAttribute('refX', '10');
    marker.setAttribute('refY', '6');
    marker.setAttribute('markerWidth', '9');
    marker.setAttribute('markerHeight', '9');
    marker.setAttribute('orient', 'auto');
    const tipOk = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tipOk.setAttribute('d', 'M0,0 L12,6 L0,12 L3,6 Z');
    tipOk.setAttribute('class', 'drag-arrow-fill ok');
    marker.appendChild(tipOk);
    const markerBad = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
    markerBad.setAttribute('id', 'drag-arrow-bad');
    markerBad.setAttribute('viewBox', '0 0 12 12');
    markerBad.setAttribute('refX', '10');
    markerBad.setAttribute('refY', '6');
    markerBad.setAttribute('markerWidth', '9');
    markerBad.setAttribute('markerHeight', '9');
    markerBad.setAttribute('orient', 'auto');
    const tipBad = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tipBad.setAttribute('d', 'M0,0 L12,6 L0,12 L3,6 Z');
    tipBad.setAttribute('class', 'drag-arrow-fill bad');
    markerBad.appendChild(tipBad);
    defs.appendChild(marker);
    defs.appendChild(markerBad);
    this.dragLine.appendChild(defs);
    this.lineEl = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    this.lineEl.setAttribute('class', 'drag-line');
    this.lineEl.style.display = 'none';
    this.dragLine.appendChild(this.lineEl);
    // 备用多边形箭头（线终点旁，方向随指针）
    this.arrowHead = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    this.arrowHead.setAttribute('class', 'drag-arrow-poly');
    this.arrowHead.style.display = 'none';
    this.dragLine.appendChild(this.arrowHead);
    hud.appendChild(this.dragLine);

    this.el.uno.addEventListener('click', () => {
      if (this.inputLocked) return;
      this.onUno();
    });
    this.el.draw.addEventListener('click', () => {
      if (this.inputLocked) return;
      this.onDraw();
    });
    this.el.modalBtn.addEventListener('click', () => this.onModal());
    this.el.colorPicker.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.inputLocked) return;
        this.onColor(btn.dataset.color as Color);
      });
    });

    document.getElementById('hud-spacer')?.addEventListener('click', () => {
      if (!this.inputLocked) {
        this.onSelectCard(null);
        this.clearAim();
        this.hideDragLine();
      }
    });
    this.el.board.parentElement?.addEventListener('click', (e) => {
      if (e.target === this.el.board.parentElement) {
        this.onSelectCard(null);
        this.clearAim();
        this.hideDragLine();
      }
    });

    // 全局指针：拖动时更新目标格高亮 + 箭头
    window.addEventListener('pointermove', (e) => this.onGlobalPointerMove(e));
    window.addEventListener('pointerup', (e) => this.onGlobalPointerUp(e));
  }

  setInputLocked(v: boolean) {
    this.inputLocked = v;
    document.getElementById('hud')!.classList.toggle('input-locked', v);
    if (v) {
      this.el.draw.disabled = true;
      this.el.uno.disabled = true;
    } else if (this.gameRef) {
      this.renderActions(this.gameRef);
    }
  }

  getDisplayedEstimate() {
    return this.displayedEstimate;
  }

  /** 右上角步数：已用 / 上限 */
  private formatSteps(game: BoardGame): string {
    return `${game.playerTurnsUsed}/${game.turnsMax}`;
  }

  private syncStepsDisplay(game: BoardGame) {
    const left = game.turnsLeft;
    const steps = this.formatSteps(game);
    // 步数只显示在右上角，中间 turn-box 不再重复
    this.el.chips.textContent = steps;
    this.el.chips.title = '打牌或抽牌各计 1 步';
    this.el.chips.classList.toggle('turns-warn', left <= 5 && left > 0);
    this.el.chips.classList.toggle('turns-out', left <= 0);
    if (this.el.turns) {
      this.el.turns.textContent = '';
      this.el.turns.classList.add('hidden');
    }
  }

  /** 只刷新步数，不重绘手牌（抽牌飞入前用） */
  syncTurnsOnly(game: BoardGame) {
    this.gameRef = game;
    this.syncStepsDisplay(game);
    this.el.turnBanner.textContent = game.isPuzzle
      ? '拼图：填满灰色格'
      : '你的回合：打牌或抽牌';
    this.setInputLocked(true);
  }

  sync(game: BoardGame, opts?: { skipScores?: boolean }) {
    this.gameRef = game;
    const st = game.stage;
    const modeTag =
      game.mapMode === 'puzzle'
        ? '拼图'
        : game.mapMode === 'frontier'
          ? '边疆9×9'
          : '竞技场5×5';
    this.el.stageName.textContent = `第 ${st.id} 关 · ${st.name} · ${modeTag}`;
    this.syncStepsDisplay(game);
    this.el.turnBanner.textContent =
      game.side === 'player'
        ? game.phase === 'await_color' || game.phase === 'await_anchor_color'
          ? '选择颜色'
          : game.phase === 'await_swap'
            ? '转向：选两格互换'
            : game.isTutorialStage
              ? '新手：填满灰色九宫'
              : game.isPuzzle
                ? '拼图：填满灰色格'
                : '你的回合：打牌或抽牌'
        : '场地威胁…';
    if (this.el.threatPreview) {
      if (game.phase === 'await_swap') {
        this.el.threatPreview.textContent =
          '互换后须仍合法；点空白跳过换位';
      } else if (game.isTutorialStage) {
        this.el.threatPreview.textContent =
          '点选手牌 → 点黄色格；同色或同点数可接';
      } else if (game.isPuzzle) {
        this.el.threatPreview.textContent = '通关：剪影格全被卡牌填满';
      } else {
        this.el.threatPreview.textContent = game.threatPreviewHint();
      }
    }
    if (this.el.edgeBlocks) {
      const bh = game.isPuzzle ? '' : game.blockedEdgesHint();
      this.el.edgeBlocks.textContent = bh;
      this.el.edgeBlocks.classList.toggle('hidden', !bh);
    }

    const filled = game.isPuzzle ? game.puzzleFilledCount() : 0;
    const need = game.isPuzzle ? game.puzzleTargetTotal() : 0;
    // 拼图：已填格数（非分数目标）；战役：隐藏目标分
    if (this.el.targetBox) {
      if (game.isPuzzle) {
        this.el.targetBox.classList.remove('hidden');
        this.el.target.textContent = `${filled}/${need}`;
        const targetLabel = this.el.targetBox.querySelector('.label');
        if (targetLabel) targetLabel.textContent = '已填';
      } else {
        this.el.targetBox.classList.add('hidden');
      }
    }
    const chipsLabel = document.getElementById('steps-label')
      ?? document.querySelector('.chips-label');
    if (chipsLabel) {
      chipsLabel.textContent = '步数';
    }

    // 右上角只保留「步数 used/max」；不展示得分 / 产粮
    this.el.chain.textContent = '';
    this.el.chain.classList.add('hidden');
    this.el.chain.classList.remove('income-preview');
    this.lastTarget = need;
    if (!opts?.skipScores) {
      this.displayedMult = 1;
      this.displayedEstimate = filled;
      this.el.chips.textContent = this.formatSteps(game);
      this.el.estimate.textContent = game.isPuzzle ? `${filled}/${need}` : '';
      this.setMultFlame(false);
    }

    this.ensureJokers(game);
    this.renderBoard(game);
    this.renderHand(game);
    this.renderActions(game);

    const needColor =
      game.phase === 'await_color' || game.phase === 'await_anchor_color';
    this.el.colorPicker.classList.toggle('hidden', !needColor);

    document.getElementById('hud')!.classList.toggle('uno-armed', game.unoArmed);
  }

  private ensureJokers(game: BoardGame) {
    // 拼图不按分过关，隐藏小丑分加成条
    if (game.isPuzzle) {
      this.el.jokers.innerHTML = '';
      this.el.jokers.classList.add('hidden');
      this.el.jokers.dataset.ids = '';
      return;
    }
    const ids = game.jokers.join(',');
    if (this.el.jokers.dataset.ids === ids) return;
    this.el.jokers.dataset.ids = ids;
    this.el.jokers.innerHTML = '';
    this.el.jokers.classList.toggle('hidden', game.jokers.length === 0);
    for (const id of game.jokers) {
      const info = game.jokerInfo(id);
      const div = document.createElement('div');
      div.className = 'joker-chip';
      div.dataset.jid = id;
      div.innerHTML = `<strong>${info?.name ?? id}</strong>${info?.desc ?? ''}`;
      this.el.jokers.appendChild(div);
    }
  }

  private renderBoard(game: BoardGame) {
    const legal = new Set(
      game.getLegalCellsForSelected().map((p) => `${p.row},${p.col}`),
    );
    const rows = game.board.length;
    const cols = game.board[0].length;
    // 9×9 缩小格；5×5 用默认
    const cellPx = cols >= 9 ? 'min(48px, 7.2vw)' : 'min(72px, 12vw)';
    this.el.board.style.setProperty('--cell-size', cellPx);
    this.el.board.style.gridTemplateColumns = `repeat(${cols}, var(--cell-size))`;
    this.el.board.dataset.mapMode = game.mapMode;
    this.el.board.innerHTML = '';

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = game.board[r][c];
        const div = document.createElement('div');
        div.className = 'board-cell';
        div.dataset.row = String(r);
        div.dataset.col = String(c);

        if (cell.puzzleTarget && !cell.content) {
          div.classList.add('puzzle-target');
        }
        if (cell.puzzleTarget && cell.content) {
          div.classList.add('puzzle-filled');
        }
        if (!cell.active && game.mapMode === 'puzzle') {
          div.classList.add('puzzle-void');
        }

        if (cell.content) {
          div.classList.add('filled', cell.content.owner);
          if (cell.content.polluted) div.classList.add('polluted');
          const face = document.createElement('div');
          face.className = 'cell-face uno-face';
          const fake: Card = {
            id: cell.content.cardId,
            color: cell.content.color,
            rank: cell.content.rank,
          };
          applyAtlasStyle(
            face,
            atlasCssForCard(fake, cell.content.color, 64, 100),
          );
          div.appendChild(face);
          if (cell.content.owner === 'enemy') {
            const tag = document.createElement('span');
            tag.className = 'owner-tag enemy';
            tag.textContent = '敌';
            div.appendChild(tag);
          }
          if (cell.content.owner === 'anchor') {
            const tag = document.createElement('span');
            tag.className = 'owner-tag anchor';
            tag.textContent = '锚';
            div.appendChild(tag);
          }
          if (cell.content.polluted) {
            const tag = document.createElement('span');
            tag.className = 'owner-tag polluted';
            tag.textContent = '污';
            tag.title = '污染';
            div.appendChild(tag);
          }
        } else if (!cell.active) {
          // 虚空：可拓边疆高亮，其余极淡
          div.classList.add('void');
          if (game.isExpandTarget(r, c)) {
            div.classList.add('frontier-expand');
            if ((cell.sealedTurns ?? 0) > 0) {
              div.classList.add('sealed');
            }
            if (game.isPlacementBlocked(r, c)) {
              div.classList.add('edge-blocked');
            }
            if (legal.has(`${r},${c}`)) {
              div.classList.add('legal');
            }
          }
        } else {
          div.classList.add('empty', 'active-empty');
          if ((cell.sealedTurns ?? 0) > 0) {
            div.classList.add('sealed');
            const tag = document.createElement('span');
            tag.className = 'owner-tag sealed';
            tag.textContent = String(cell.sealedTurns);
            div.appendChild(tag);
          }
          if (game.isPlacementBlocked(r, c)) {
            div.classList.add('edge-blocked');
          }
          if (legal.has(`${r},${c}`)) {
            div.classList.add('legal');
          }
        }

        div.addEventListener('pointerdown', (e) => {
          if (this.inputLocked || game.phase !== 'player_turn') return;
          if (!game.selectedCardId) return;
          if (div.classList.contains('legal')) {
            e.preventDefault();
            e.stopPropagation();
            this.onPlace(r, c);
            this.clearAim();
            this.hideDragLine();
          } else if (div.classList.contains('empty')) {
            this.onIllegal?.();
          }
        });

        this.el.board.appendChild(div);
      }
    }

    // 重绘后若仍选中，恢复瞄准状态
    if (game.selectedCardId && (this.dragging || this.hoverRow != null)) {
      this.refreshAimFromPointer(this.lastPointer.x, this.lastPointer.y);
    } else if (!game.selectedCardId) {
      this.clearAim();
      this.hideDragLine();
    }
  }

  private renderHand(game: BoardGame) {
    this.el.hand.innerHTML = '';
    for (const card of game.playerHand) {
      this.el.hand.appendChild(this.createHandCardButton(game, card));
    }
  }

  private createHandCardButton(game: BoardGame, card: Card): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card-btn uno-face';
    btn.dataset.cardId = card.id;
    if (game.selectedCardId === card.id) btn.classList.add('selected');
    const canAct = game.phase === 'player_turn' && !this.inputLocked;
    if (!canAct) btn.classList.add('disabled');
    applyAtlasStyle(btn, atlasCssForCard(card, null, 86, 136));
    btn.title = `${card.color} ${cardLabel(card)}`;
    if (card.rank === 'reverse' && TUNABLE.reverseEnabled) {
      btn.title += ' · 落子后可互换两格（须合法）';
    } else if (card.rank === 'reverse' && !TUNABLE.reverseEnabled) {
      btn.title += '（效果未开放）';
      btn.classList.add('effect-hidden');
    }

    btn.addEventListener('pointerdown', (e) => {
      if (this.inputLocked || game.phase !== 'player_turn') return;
      e.stopPropagation();
      e.preventDefault();
      if (game.selectedCardId === card.id && !this.dragging) {
        this.onSelectCard(null);
        this.clearAim();
        this.hideDragLine();
        return;
      }
      this.onSelectCard(card.id);
      this.dragging = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      this.refreshAimFromPointer(e.clientX, e.clientY);
    });
    return btn;
  }

  private captureHandRects(): Map<string, DOMRect> {
    const map = new Map<string, DOMRect>();
    this.el.hand.querySelectorAll<HTMLElement>('.card-btn[data-card-id]').forEach((el) => {
      const id = el.dataset.cardId;
      if (id) map.set(id, el.getBoundingClientRect());
    });
    return map;
  }

  getDrawButtonRect(): DOMRect {
    return this.el.draw.getBoundingClientRect();
  }

  /**
   * 抽牌动画：每步「左侧旧牌飞出 + 新牌从牌堆飞入」同时进行，中间牌挤开。
   * 调用时：game.playerHand 已是最终手牌，DOM 仍是抽牌前。
   */
  async animateDrawCards(
    game: BoardGame,
    drawn: Card[],
    discarded: Card[] = [],
    durationPerCard = 280,
  ): Promise<void> {
    const finalIds = new Set(game.playerHand.map((c) => c.id));
    // 最终仍留下的抽入牌（按抽入顺序）
    const toAdd = drawn.filter((c) => finalIds.has(c.id));
    // 要飞走的旧牌（队首），按丢弃顺序（先丢的先飞）
    const toDrop = discarded.filter((c) =>
      !!this.el.hand.querySelector(`[data-card-id="${c.id}"]`),
    );

    const steps = Math.max(toAdd.length, toDrop.length);
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';

    for (let i = 0; i < steps; i++) {
      const dropCard = toDrop[i];
      const addCard = toAdd[i];
      const first = this.captureHandRects();

      const deck = this.getDrawButtonRect();
      const deckCx = deck.left + deck.width / 2;
      const deckCy = deck.top + deck.height / 2;

      // —— 左侧飞出 ——
      let outEl: HTMLElement | null = null;
      let outClone: HTMLElement | null = null;
      if (dropCard) {
        outEl = this.el.hand.querySelector(
          `[data-card-id="${dropCard.id}"]`,
        ) as HTMLElement | null;
        if (outEl) {
          const r = outEl.getBoundingClientRect();
          outClone = outEl.cloneNode(true) as HTMLElement;
          outClone.classList.add('hand-flying-out');
          outClone.style.cssText = `
            position: fixed; left: ${r.left}px; top: ${r.top}px;
            width: ${r.width}px; height: ${r.height}px;
            margin: 0; z-index: 50; pointer-events: none;
            transition: transform ${durationPerCard}ms ${ease}, opacity ${durationPerCard}ms ease;
          `;
          document.body.appendChild(outClone);
          // 先从 flex 流中拿掉，腾位置给飞入
          outEl.remove();
        }
      }

      // —— 新牌占位 + 从牌堆飞入 ——
      let inBtn: HTMLButtonElement | null = null;
      if (addCard && !this.el.hand.querySelector(`[data-card-id="${addCard.id}"]`)) {
        inBtn = this.createHandCardButton(game, addCard);
        inBtn.classList.add('disabled', 'hand-entering');
        this.el.hand.appendChild(inBtn);
      }

      void this.el.hand.offsetWidth;

      // 中间牌挤开（不含刚飞出的、含新占位）
      this.flipExisting(first, durationPerCard, outEl?.dataset.cardId);

      if (outClone) {
        // 向左飞出并淡出
        void outClone.offsetWidth;
        outClone.style.transform = 'translate(-140px, -24px) scale(0.75) rotate(-18deg)';
        outClone.style.opacity = '0';
      }

      if (inBtn) {
        const last = inBtn.getBoundingClientRect();
        const dx = deckCx - (last.left + last.width / 2);
        const dy = deckCy - (last.top + last.height / 2);
        inBtn.style.transition = 'none';
        inBtn.style.transform = `translate(${dx}px, ${dy}px) scale(0.72) rotate(-12deg)`;
        inBtn.style.opacity = '1';
        inBtn.style.zIndex = '45';
        void inBtn.offsetWidth;
        inBtn.style.transition = `transform ${durationPerCard}ms ${ease}`;
        inBtn.style.transform = 'translate(0,0) scale(1) rotate(0deg)';
      }

      await waitMs(durationPerCard + 40);

      if (outClone) outClone.remove();
      if (inBtn) {
        inBtn.style.transition = '';
        inBtn.style.transform = '';
        inBtn.style.zIndex = '';
        inBtn.classList.remove('hand-entering');
      }
    }

    // 兜底：DOM 与最终手牌不一致时清掉多余 / 补缺
    const present = new Set<string>();
    this.el.hand.querySelectorAll<HTMLElement>('.card-btn[data-card-id]').forEach((el) => {
      const id = el.dataset.cardId!;
      if (!finalIds.has(id)) el.remove();
      else present.add(id);
    });
    for (const card of game.playerHand) {
      if (!present.has(card.id)) {
        this.el.hand.appendChild(this.createHandCardButton(game, card));
      }
    }
  }

  /** FLIP：让已有手牌从旧位置平滑挪到新位置 */
  private flipExisting(
    firstRects: Map<string, DOMRect>,
    durationMs: number,
    skipId?: string,
  ) {
    this.el.hand.querySelectorAll<HTMLElement>('.card-btn[data-card-id]').forEach((el) => {
      const id = el.dataset.cardId!;
      if (skipId && id === skipId) return;
      const first = firstRects.get(id);
      if (!first) return;
      const last = el.getBoundingClientRect();
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      el.style.transition = 'none';
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      void el.offsetWidth;
      el.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      el.style.transform = 'translate(0,0)';
      window.setTimeout(() => {
        el.style.transition = '';
        el.style.transform = '';
      }, durationMs + 20);
    });
  }

  private onGlobalPointerMove(e: PointerEvent) {
    this.lastPointer = { x: e.clientX, y: e.clientY };
    const game = this.gameRef;
    if (!game?.selectedCardId || this.inputLocked) return;
    if (game.phase !== 'player_turn' && game.phase !== 'await_color') return;
    // 选中牌后移动即更新瞄准（不必一直按住）
    this.refreshAimFromPointer(e.clientX, e.clientY);
  }

  private onGlobalPointerUp(e: PointerEvent) {
    const game = this.gameRef;
    const wasDragging = this.dragging;
    this.dragging = false;
    if (!wasDragging || !game?.selectedCardId || this.inputLocked) return;
    if (game.phase !== 'player_turn') return;

    this.refreshAimFromPointer(e.clientX, e.clientY);
    if (this.hoverRow != null && this.hoverCol != null && this.hoverLegal) {
      this.onPlace(this.hoverRow, this.hoverCol);
      this.clearAim();
      this.hideDragLine();
      return;
    }
    // 松在非法格上：保留选中，箭头可继续
    if (this.hoverRow != null && !this.hoverLegal) {
      this.onIllegal?.();
    }
  }

  /** 根据指针位置更新目标格高亮 + 箭头线 */
  private refreshAimFromPointer(clientX: number, clientY: number) {
    const game = this.gameRef;
    if (!game?.selectedCardId) {
      this.clearAim();
      this.hideDragLine();
      return;
    }

    const hit = this.cellUnderPoint(clientX, clientY);
    if (hit) {
      this.setHoverCell(hit.row, hit.col, hit.legal);
      const center = this.cellCenter(hit.row, hit.col);
      if (center) {
        this.drawDragArrow(center.x, center.y, hit.legal ? 'ok' : 'bad', true);
        this.placeAimRing(hit.row, hit.col, hit.legal);
      }
    } else {
      this.setHoverCell(null, null, false);
      this.hideAimRing();
      this.drawDragArrow(clientX, clientY, 'idle', false);
    }
  }

  private cellUnderPoint(
    x: number,
    y: number,
  ): { row: number; col: number; legal: boolean } | null {
    // 临时关掉瞄准环/拖线命中，避免挡住格子
    const prevRing = this.aimRing.style.pointerEvents;
    this.aimRing.style.pointerEvents = 'none';
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    this.aimRing.style.pointerEvents = prevRing;

    const cell = el?.closest?.('.board-cell') as HTMLElement | null;
    if (!cell || !this.el.board.contains(cell)) return null;
    const row = Number(cell.dataset.row);
    const col = Number(cell.dataset.col);
    if (Number.isNaN(row) || Number.isNaN(col)) return null;
    const legal = cell.classList.contains('legal');
    return { row, col, legal };
  }

  private cellCenter(row: number, col: number): { x: number; y: number } | null {
    const cell = this.el.board.querySelector(
      `.board-cell[data-row="${row}"][data-col="${col}"]`,
    ) as HTMLElement | null;
    if (!cell) return null;
    const r = cell.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  private setHoverCell(row: number | null, col: number | null, legal: boolean) {
    this.el.board.querySelectorAll('.board-cell.aim').forEach((n) => {
      n.classList.remove('aim', 'aim-ok', 'aim-bad');
    });
    this.hoverRow = row;
    this.hoverCol = col;
    this.hoverLegal = legal;
    if (row == null || col == null) return;
    const cell = this.el.board.querySelector(
      `.board-cell[data-row="${row}"][data-col="${col}"]`,
    );
    if (!cell) return;
    cell.classList.add('aim');
    cell.classList.add(legal ? 'aim-ok' : 'aim-bad');
  }

  /**
   * 外部（Three 射线）同步瞄准格高亮
   */
  setExternalAim(row: number | null, col: number | null, legal: boolean) {
    this.setHoverCell(row, col, legal);
    if (row == null || col == null) {
      this.hideAimRing();
      this.hideDragLine();
    }
  }

  /** 供外部在落子后强制清瞄准（黄边/环/箭头） */
  clearPlacementAim() {
    this.clearAim();
    this.hideDragLine();
    this.dragging = false;
  }

  /** 有效己方格 pulse（跳过污染/敌/锚） */
  pulseIncomeCells(game: BoardGame) {
    for (const row of game.board) {
      for (const cell of row) {
        if (cell.content?.owner !== 'player' || cell.content.polluted) continue;
        const el = this.el.board.querySelector(
          `.board-cell[data-row="${cell.row}"][data-col="${cell.col}"]`,
        ) as HTMLElement | null;
        if (!el) continue;
        el.classList.remove('income-pulse');
        void el.offsetWidth;
        el.classList.add('income-pulse');
        window.setTimeout(() => el.classList.remove('income-pulse'), 400);
      }
    }
  }

  private clearAim() {
    this.setHoverCell(null, null, false);
    this.hideAimRing();
  }

  private placeAimRing(row: number, col: number, legal: boolean) {
    const cell = this.el.board.querySelector(
      `.board-cell[data-row="${row}"][data-col="${col}"]`,
    ) as HTMLElement | null;
    if (!cell) {
      this.hideAimRing();
      return;
    }
    const r = cell.getBoundingClientRect();
    const hud = document.getElementById('hud')!.getBoundingClientRect();
    this.aimRing.classList.remove('hidden', 'ok', 'bad');
    this.aimRing.classList.add(legal ? 'ok' : 'bad');
    this.aimRing.style.left = `${r.left - hud.left + r.width / 2}px`;
    this.aimRing.style.top = `${r.top - hud.top + r.height / 2}px`;
    this.aimRing.style.width = `${r.width + 16}px`;
    this.aimRing.style.height = `${r.height + 16}px`;
  }

  private hideAimRing() {
    this.aimRing.classList.add('hidden');
  }

  private drawDragArrow(
    endClientX: number,
    endClientY: number,
    mode: 'ok' | 'bad' | 'idle',
    snapToCell: boolean,
  ) {
    const sel = this.el.hand.querySelector('.card-btn.selected') as HTMLElement | null;
    if (!sel) {
      this.hideDragLine();
      return;
    }
    const origin = this.dragLine.getBoundingClientRect();
    const a = sel.getBoundingClientRect();
    const x1 = a.left + a.width / 2 - origin.left;
    const y1 = a.top + 8 - origin.top;
    const endX = endClientX - origin.left;
    const endY = endClientY - origin.top;

    // 终点略收回，给箭头尖端留空
    const dx = endX - x1;
    const dy = endY - y1;
    const len = Math.hypot(dx, dy) || 1;
    const pull = snapToCell ? 18 : 4;
    const x2 = endX - (dx / len) * pull;
    const y2 = endY - (dy / len) * pull;

    this.lineEl.style.display = 'block';
    this.lineEl.setAttribute('x1', String(x1));
    this.lineEl.setAttribute('y1', String(y1));
    this.lineEl.setAttribute('x2', String(x2));
    this.lineEl.setAttribute('y2', String(y2));
    this.lineEl.classList.remove('ok', 'bad', 'idle');
    this.lineEl.classList.add(mode);
    if (mode === 'ok') {
      this.lineEl.setAttribute('marker-end', 'url(#drag-arrow-ok)');
    } else if (mode === 'bad') {
      this.lineEl.setAttribute('marker-end', 'url(#drag-arrow-bad)');
    } else {
      this.lineEl.setAttribute('marker-end', 'url(#drag-arrow-ok)');
    }

    // 额外三角箭头（更醒目）
    const angle = Math.atan2(dy, dx);
    const size = 14;
    const tipX = endX - (dx / len) * (snapToCell ? 6 : 0);
    const tipY = endY - (dy / len) * (snapToCell ? 6 : 0);
    const b1x = tipX - Math.cos(angle) * size + Math.cos(angle + Math.PI / 2) * (size * 0.55);
    const b1y = tipY - Math.sin(angle) * size + Math.sin(angle + Math.PI / 2) * (size * 0.55);
    const b2x = tipX - Math.cos(angle) * size + Math.cos(angle - Math.PI / 2) * (size * 0.55);
    const b2y = tipY - Math.sin(angle) * size + Math.sin(angle - Math.PI / 2) * (size * 0.55);
    this.arrowHead.style.display = 'block';
    this.arrowHead.setAttribute(
      'points',
      `${tipX},${tipY} ${b1x},${b1y} ${b2x},${b2y}`,
    );
    this.arrowHead.classList.remove('ok', 'bad', 'idle');
    this.arrowHead.classList.add(mode);
  }

  private renderActions(game: BoardGame) {
    const playerTurn = game.phase === 'player_turn' && !this.inputLocked;
    this.el.draw.disabled = !playerTurn;
    this.el.draw.textContent = `抽牌 ${TUNABLE.drawPerTurn}`;

    // 无任何合法出牌：提示抽牌并高亮按钮
    const needDraw =
      playerTurn &&
      game.playerHand.length > 0 &&
      !game.hasPlayerLegalPlace();
    this.el.draw.classList.toggle('draw-suggest', needDraw);
    if (needDraw) {
      this.el.draw.title = '当前没有可出的牌，点击抽牌';
      // 不覆盖转向/选色等更优先提示
      const cur = this.el.hint.textContent ?? '';
      if (!cur || cur.includes('抽牌') || cur.includes('没有可出')) {
        this.el.hint.textContent = '没有可出的牌，请点击下方「抽牌」';
      }
    } else {
      this.el.draw.title = '';
      const cur = this.el.hint.textContent ?? '';
      if (cur.includes('没有可出的牌') || cur.includes('请点击下方')) {
        this.el.hint.textContent = '';
      }
      this.el.draw.classList.remove('draw-suggest');
    }

    if (game.isPuzzle) {
      this.el.uno.classList.add('hidden');
      this.el.uno.disabled = true;
      return;
    }

    const canUno =
      playerTurn &&
      (TUNABLE.unoOnlyWhenHandLE <= 0 ||
        game.playerHand.length <= TUNABLE.unoOnlyWhenHandLE);
    this.el.uno.classList.toggle('hidden', !canUno && !game.unoArmed);
    this.el.uno.disabled = !canUno && !game.unoArmed;
    this.el.uno.textContent = game.unoArmed ? 'UNO ✓' : 'UNO!';
    this.el.uno.classList.toggle('armed', game.unoArmed);
  }

  hideDragLine() {
    this.lineEl.style.display = 'none';
    this.arrowHead.style.display = 'none';
    this.dragging = false;
  }

  showHint(text: string) {
    this.el.hint.textContent = text;
    window.setTimeout(() => {
      if (this.el.hint.textContent === text) this.el.hint.textContent = '';
    }, 2000);
  }

  flashJokers(ids: string[]) {
    for (const id of ids) {
      const el = this.el.jokers.querySelector(`[data-jid="${id}"]`);
      if (!el) continue;
      el.classList.remove('flash');
      void (el as HTMLElement).offsetWidth;
      el.classList.add('flash');
    }
  }

  floatAt(x: number, y: number, text: string, cls: string) {
    const el = document.createElement('div');
    el.className = `float-num ${cls}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.popupLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 800);
  }

  showStreakBadge(text: string) {
    this.streakEl.textContent = text;
    this.streakEl.classList.remove('hidden', 'pop');
    void this.streakEl.offsetWidth;
    this.streakEl.classList.add('pop');
    window.setTimeout(() => this.streakEl.classList.add('hidden'), 900);
  }

  showUnoSmash() {
    this.unoSmash.classList.remove('hidden', 'pop');
    void this.unoSmash.offsetWidth;
    this.unoSmash.classList.add('pop');
    window.setTimeout(() => this.unoSmash.classList.add('hidden'), 700);
  }

  /** 历史接口：右上角现为步数，不再把分数滚进 chips */
  async rollChips(_to: number, _durationMs: number) {
    if (this.gameRef) this.syncStepsDisplay(this.gameRef);
  }

  async rollMult(to: number, durationMs: number) {
    const from = this.displayedMult;
    await animateNumber(from, to, durationMs, (v) => {
      this.displayedMult = v;
      this.el.mult.textContent = `×${v.toFixed(2)}`;
    });
  }

  async rollEstimate(to: number, durationMs: number) {
    const from = this.displayedEstimate;
    await animateNumber(from, to, durationMs, (v) => {
      this.displayedEstimate = v;
      this.el.estimate.textContent = `${Math.floor(v)} / ${this.lastTarget}`;
    });
  }

  setMultFlame(on: boolean) {
    this.el.scoreBox.classList.toggle('mult-flame', on);
  }

  flashTargetPass() {
    this.el.targetBox.classList.remove('flash-pass', 'flash-fail');
    void this.el.targetBox.offsetWidth;
    this.el.targetBox.classList.add('flash-pass');
  }

  flashTargetFail() {
    this.el.targetBox.classList.remove('flash-pass', 'flash-fail');
    void this.el.targetBox.offsetWidth;
    this.el.targetBox.classList.add('flash-fail');
  }

  /** 关末短提示：只表胜负，不写分数/放置/产粮 */
  showChainReveal(won: boolean) {
    this.chainReveal.innerHTML = won
      ? `<div class="cr-title">胜利</div>`
      : `<div class="cr-title">失败</div>`;
    this.chainReveal.classList.remove('hidden');
    this.chainReveal.classList.add('pop');
  }

  hideChainReveal() {
    this.chainReveal.classList.add('hidden');
  }

  showFormulaBurst(_score?: number, _mult = 1, _chainB = 1, _score2?: number) {
    // 不再展示总分公式；保留接口以免导演报错
    this.formulaBurst.innerHTML = '';
    this.formulaBurst.classList.add('hidden');
  }

  hideFormulaBurst() {
    this.formulaBurst.classList.add('hidden');
  }

  showResult(opts: {
    won: boolean;
    score: number;
    target: number;
    placeCount: number;
    uno: boolean;
    lastStage: boolean;
    reason: string;
    puzzle?: boolean;
  }) {
    this.el.modal.classList.remove('hidden');
    this.el.modalTitle.textContent = opts.won ? '胜利了！' : '失败';
    if (opts.won) {
      this.el.modalBody.innerHTML = opts.lastStage
        ? `<span class="muted-line">全部完成，回第 1 关</span>`
        : `<span class="muted-line">进入下一关</span>`;
      this.el.modalBtn.textContent = opts.lastStage ? '再来一轮' : '下一关';
      return;
    }
    const why =
      opts.reason === 'turns_out'
        ? '步数用尽'
        : opts.puzzle
          ? '剪影未填满'
          : '未通关';
    this.el.modalBody.innerHTML = `<span class="muted-line">${why}</span>`;
    this.el.modalBtn.textContent = '重试';
  }

  hideModal() {
    this.el.modal.classList.add('hidden');
  }

  /**
   * DOM 飞牌到目标。
   * screenTarget：优先用 Three 投影坐标；否则回退 DOM 格 / 画面中心。
   */
  flyToCell(
    card: Card,
    color: Color | null,
    row: number,
    col: number,
    durationMs = 280,
    screenTarget?: { x: number; y: number } | null,
  ): Promise<void> {
    return new Promise((resolve) => {
      let toX: number;
      let toY: number;
      if (screenTarget && Number.isFinite(screenTarget.x) && Number.isFinite(screenTarget.y)) {
        toX = screenTarget.x;
        toY = screenTarget.y;
      } else {
        const cellEl = this.el.board.querySelector(
          `[data-row="${row}"][data-col="${col}"]`,
        ) as HTMLElement | null;
        const target = cellEl?.getBoundingClientRect();
        // DOM 板已隐藏时 getBoundingClientRect 常为 0,0 → 会飞左上角；强制中心回退
        if (target && target.width > 2 && target.height > 2) {
          toX = target.left + target.width / 2;
          toY = target.top + target.height / 2;
        } else {
          toX = window.innerWidth / 2;
          toY = window.innerHeight * 0.42;
        }
      }

      // 从选中手牌飞出；没有则用手牌区中心
      const sel = this.el.hand.querySelector('.card-btn.selected') as HTMLElement | null;
      const handEl = sel ?? this.el.hand;
      const hand = handEl.getBoundingClientRect();
      const fromX = hand.left + hand.width / 2;
      const fromY = hand.top + hand.height / 2;

      const fly = document.createElement('div');
      fly.className = 'card-btn uno-face fly-card';
      applyAtlasStyle(fly, atlasCssForCard(card, color, 86, 136));
      fly.style.left = `${fromX}px`;
      fly.style.top = `${fromY}px`;
      fly.style.width = '86px';
      fly.style.height = '136px';
      fly.style.zIndex = '80';
      this.popupLayer.appendChild(fly);

      const t0 = performance.now();
      const step = (now: number) => {
        const u = Math.min(1, (now - t0) / durationMs);
        const e = 1 - (1 - u) ** 3;
        const x = fromX + (toX - fromX) * e;
        const y = fromY + (toY - fromY) * e - Math.sin(u * Math.PI) * 40;
        const s = 1 - 0.35 * e;
        fly.style.left = `${x}px`;
        fly.style.top = `${y}px`;
        fly.style.transform = `translate(-50%, -50%) scale(${s}) rotate(${(1 - u) * -12}deg)`;
        if (u < 1) requestAnimationFrame(step);
        else {
          fly.remove();
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }
}
