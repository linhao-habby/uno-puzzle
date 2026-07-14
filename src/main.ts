import { TUNABLE } from './game/constants';
import { BoardGame } from './game/BoardGame';
import type { Color } from './game/types';
import { AudioBus } from './juice/AudioBus';
import { Particles } from './juice/Particles';
import { PlayResolveDirector } from './juice/PlayResolveDirector';
import { ScreenFX } from './juice/ScreenFX';
import { Hud } from './ui/Hud';
import { TutorialCoach } from './ui/Tutorial';
import { createRenderer } from './view/createRenderer';
import { TableScene } from './view/TableScene';
import { preloadFaceDataUrls } from './view/unoAtlas';

async function main() {
  const app = document.getElementById('app')!;
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

  await preloadFaceDataUrls();

  const { renderer, kind } = await createRenderer(canvas);
  const scene = new TableScene(window.innerWidth / window.innerHeight);
  const game = new BoardGame();
  const audio = new AudioBus();
  const fx = new ScreenFX(app);
  // DOM 粒子保留作 HUD 跳字旁补强；主 VFX 走 Three
  const particles = new Particles(document.getElementById('hud')!);

  let lastWon = false;
  let pendingEnd: Parameters<PlayResolveDirector['runStageEnd']>[0] | null = null;
  let enemyScheduled = false;
  /** 产粮/飞牌上锁期间 need_enemy 被推迟 */
  let pendingEnemy = false;
  let director!: PlayResolveDirector;
  const tutorial = new TutorialCoach();

  const scheduleEnemy = () => {
    if (enemyScheduled) return;
    if (game.phase !== 'enemy_turn') {
      pendingEnemy = false;
      return;
    }
    enemyScheduled = true;
    pendingEnemy = false;
    window.setTimeout(() => {
      enemyScheduled = false;
      if (game.phase !== 'enemy_turn') return;
      const prev = game.threatPreview;
      if (prev?.targetRow != null && prev.targetCol != null) {
        scene.boardView.setThreatPreview(prev.targetRow, prev.targetCol, prev.threatId);
      }
      game.runEnemyTurn();
      scene.boardView.sync(game);
      hud.sync(game);
    }, 420);
  };

  /** 上锁时只记标记，解锁后再进敌人阶段（修抽牌卡死） */
  const requestEnemy = () => {
    if (game.phase !== 'enemy_turn') return;
    if (director.isLocked) {
      pendingEnemy = true;
      return;
    }
    scheduleEnemy();
  };

  const flushPendingEnemy = () => {
    if (pendingEnemy && game.phase === 'enemy_turn' && !director.isLocked) {
      scheduleEnemy();
    }
  };

  const isUiTarget = (t: EventTarget | null) => {
    const el = t as HTMLElement | null;
    if (!el?.closest) return false;
    return !!(
      el.closest('.hand-ui') ||
      el.closest('.actions') ||
      el.closest('.speed-bar') ||
      el.closest('.color-picker') ||
      el.closest('.modal') ||
      el.closest('button')
    );
  };

  const hud = new Hud({
    onSelectCard: (id) => {
      if (director.isLocked) return;
      audio.unlock();
      game.selectCard(id);
    },
    onPlace: (row, col) => {
      if (director.isLocked) return;
      audio.unlock();
      game.tryPlace(row, col);
    },
    onDraw: () => {
      if (director.isLocked) return;
      audio.unlock();
      game.playerDraw();
    },
    onUno: () => {
      if (director.isLocked) return;
      audio.unlock();
      game.pressUno();
      void director.runUnoPress().then(() => hud.sync(game));
    },
    onColor: (c: Color) => {
      if (director.isLocked) return;
      audio.unlock();
      game.chooseColor(c);
    },
    onModal: () => {
      hud.hideModal();
      director.clearUnoVignette();
      game.nextAfterResult(lastWon);
      scene.bindBoard(game);
      scene.boardView.setLegal(game.getLegalCellsForSelected());
      hud.sync(game);
      if (game.isTutorialStage) tutorial.start();
    },
    onIllegal: () => {
      audio.unlock();
      audio.deny();
    },
  });

  director = new PlayResolveDirector(game, hud, audio, fx, particles);
  // 注入 Three 表现钩子
  director.attachScene(scene);

  // —— 射线点选 + 空地拖拽平移棋盘 ——
  const PAN_PX = 8; // 超过此像素视为拖拽，不落子
  let panPointerId: number | null = null;
  let panLastGround: { x: number; z: number } | null = null;
  let panStartClient = { x: 0, y: 0 };
  let didPan = false;
  let panCursorOn = false;

  const setPanCursor = (on: boolean) => {
    if (panCursorOn === on) return;
    panCursorOn = on;
    document.body.style.cursor = on ? 'grabbing' : '';
  };

  const endPan = () => {
    panPointerId = null;
    panLastGround = null;
    didPan = false;
    setPanCursor(false);
  };

  window.addEventListener('pointerdown', (e) => {
    if (director.isLocked) return;
    if (isUiTarget(e.target)) return;
    // 平移在任意阶段可用（含看敌人结果）；落子仅玩家回合
    audio.unlock();
    const g = scene.boardView.screenToGround(e.clientX, e.clientY, scene.camera, canvas);
    if (!g) return;
    panPointerId = e.pointerId;
    panLastGround = { x: g.x, z: g.z };
    panStartClient = { x: e.clientX, y: e.clientY };
    didPan = false;
  });

  window.addEventListener('pointermove', (e) => {
    if (director.isLocked && panPointerId == null) return;
    if (isUiTarget(e.target) && panPointerId == null) return;

    // 拖拽平移
    if (panPointerId != null && e.pointerId === panPointerId && panLastGround) {
      const dist = Math.hypot(e.clientX - panStartClient.x, e.clientY - panStartClient.y);
      if (dist >= PAN_PX) {
        didPan = true;
        setPanCursor(true);
      }
      if (didPan) {
        const g = scene.boardView.screenToGround(e.clientX, e.clientY, scene.camera, canvas);
        if (g) {
          // 手指拖哪，盘面跟哪（内容随拖动）
          scene.boardView.panBy(g.x - panLastGround.x, g.z - panLastGround.z);
          panLastGround = { x: g.x, z: g.z };
          scene.boardView.setHover(null, null);
          hud.setExternalAim(null, null, false);
          scene.boardView.sync(game);
        }
        return;
      }
    }

    // 未进入平移：合法格 / 换位格瞄准
    if (
      game.phase !== 'player_turn' &&
      game.phase !== 'await_color' &&
      game.phase !== 'await_swap'
    ) {
      return;
    }
    if (isUiTarget(e.target)) return;

    const hit = scene.boardView.pick(e.clientX, e.clientY, scene.camera, canvas);
    if (hit) {
      scene.boardView.setHover(hit.row, hit.col);
      if (game.phase === 'await_swap') {
        let ok = game.isSwapSlot(hit.row, hit.col);
        if (ok && game.swapFirst) {
          const targets = game.getLegalSwapTargets(
            game.swapFirst.row,
            game.swapFirst.col,
          );
          ok =
            (game.swapFirst.row === hit.row && game.swapFirst.col === hit.col) ||
            targets.some((p) => p.row === hit.row && p.col === hit.col);
        }
        hud.setExternalAim(hit.row, hit.col, ok);
      } else if (game.selectedCardId) {
        const legal = game.getLegalCellsForSelected();
        const ok = legal.some((p) => p.row === hit.row && p.col === hit.col);
        hud.setExternalAim(hit.row, hit.col, ok);
      }
    } else {
      scene.boardView.setHover(null, null);
      hud.setExternalAim(null, null, false);
    }
    scene.boardView.sync(game);
  });

  window.addEventListener('pointerup', (e) => {
    if (panPointerId != null && e.pointerId === panPointerId) {
      const wasPan = didPan;
      endPan();
      if (wasPan) return; // 拖过盘，不落子
    }

    if (director.isLocked) return;
    if (isUiTarget(e.target)) return;

    // 转向换位
    if (game.phase === 'await_swap') {
      const hit = scene.boardView.pick(e.clientX, e.clientY, scene.camera, canvas);
      if (!hit) {
        // 点空白：跳过换位
        game.skipSwap();
        clearPlacementHints();
        scene.boardView.sync(game);
        hud.sync(game);
        return;
      }
      e.preventDefault();
      const res = game.pickSwapCell(hit.row, hit.col);
      if (res === 'deny') audio.deny();
      if (game.phase === 'await_swap' && game.swapFirst) {
        scene.boardView.setLegal(
          game.getLegalSwapTargets(game.swapFirst.row, game.swapFirst.col),
        );
      } else {
        clearPlacementHints();
      }
      scene.boardView.sync(game);
      hud.sync(game);
      return;
    }

    if (game.phase !== 'player_turn' && game.phase !== 'await_color') return;

    const hit = scene.boardView.pick(e.clientX, e.clientY, scene.camera, canvas);
    if (!hit || !game.selectedCardId) return;
    const legal = game.getLegalCellsForSelected();
    const ok = legal.some((p) => p.row === hit.row && p.col === hit.col);
    if (ok) {
      e.preventDefault();
      clearPlacementHints();
      game.tryPlace(hit.row, hit.col);
    } else {
      audio.deny();
    }
  });

  window.addEventListener('pointercancel', (e) => {
    if (panPointerId != null && e.pointerId === panPointerId) endPan();
  });

  // 双击空地：视角回到初始卡牌（锚点），不是地图几何中心
  window.addEventListener('dblclick', (e) => {
    if (isUiTarget(e.target)) return;
    scene.boardView.focusInitialCard(game);
    scene.boardView.sync(game);
  });

  const speedBar = document.createElement('div');
  speedBar.className = 'speed-bar';
  speedBar.innerHTML = `
    <span>速度</span>
    <button type="button" data-s="1" class="on">1x</button>
    <button type="button" data-s="2">2x</button>
    <button type="button" data-s="4">4x</button>
    <button type="button" id="btn-mute">音</button>
  `;
  document.getElementById('hud')!.appendChild(speedBar);
  speedBar.querySelectorAll<HTMLButtonElement>('button[data-s]').forEach((b) => {
    b.addEventListener('click', () => {
      audio.unlock();
      speedBar.querySelectorAll('button[data-s]').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      director.setSpeed(Number(b.dataset.s));
    });
  });
  let muted = false;
  document.getElementById('btn-mute')!.addEventListener('click', () => {
    muted = !muted;
    audio.setMuted(muted);
    document.getElementById('btn-mute')!.textContent = muted ? '静' : '音';
  });

  /** 落子/取消选中后清掉 3D+DOM 黄色合法/瞄准描边 */
  const clearPlacementHints = () => {
    scene.boardView.setLegal([]);
    scene.boardView.setHover(null, null);
    hud.clearPlacementAim();
  };

  game.on((e) => {
    if (e.type === 'state') {
      if (!director.isLocked) {
        // 无选中牌时强制清空合法高亮（避免上一张的黄边残留）
        let legal =
          game.selectedCardId && game.phase === 'player_turn'
            ? game.getLegalCellsForSelected()
            : [];
        if (game.phase === 'await_swap' && game.swapFirst) {
          legal = game.getLegalSwapTargets(
            game.swapFirst.row,
            game.swapFirst.col,
          );
        } else if (game.phase === 'await_swap') {
          legal = [];
        }
        scene.boardView.setLegal(legal);
        if (!game.selectedCardId) {
          scene.boardView.setHover(null, null);
          hud.setExternalAim(null, null, false);
        }
        // 精确威胁预告 1 格
        const tp = game.threatPreview;
        if (tp?.targetRow != null && tp.targetCol != null) {
          scene.boardView.setThreatPreview(tp.targetRow, tp.targetCol, tp.threatId);
        } else {
          scene.boardView.setThreatPreview(null, null, null);
        }
        scene.boardView.sync(game);
        hud.sync(game);
      } else if (!game.selectedCardId) {
        // 结算动画上锁期间也要清掉黄边，否则会一直闪
        clearPlacementHints();
        scene.boardView.sync(game);
      }
    }
    if (e.type === 'hint') hud.showHint(e.text);
    if (e.type === 'unlock') {
      // 不展示「+分」；只提解锁本身
      for (const u of e.events) {
        hud.showHint(`${u.label}：${u.detail}`);
        hud.floatAt(
          window.innerWidth / 2,
          window.innerHeight * 0.32,
          u.label,
          'gold',
        );
      }
    }
    if (e.type === 'need_color') {
      hud.sync(game);
      hud.showHint(e.reason === 'anchor' ? '为锚点指定颜色' : '为万能牌指定颜色');
    }
    if (e.type === 'need_enemy') {
      requestEnemy();
    }
    if (e.type === 'threat') {
      void (async () => {
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i]!;
          if (!r.missed && r.row != null && r.col != null) {
            scene.boardView.setThreatResolve(r.row, r.col, r.threatId);
            scene.boardView.sync(game);
            const w = scene.boardView.worldPos(r.row, r.col);
            if (r.threatId === 'E1') scene.particles.threatSlam(w);
            if (r.threatId === 'E2') scene.particles.threatLock(w);
            if (r.threatId === 'E3') scene.particles.threatPoison(w);
            if (r.threatId === 'E4') scene.particles.threatPit(w);
            scene.boardView.pulseCell(r.row, r.col);
            fx.shake(r.threatId === 'E1' ? 'medium' : 'small');
          }
          hud.floatAt(
            window.innerWidth / 2,
            window.innerHeight * 0.34 + i * 28,
            r.text,
            r.missed ? 'mult' : 'gold',
          );
          await new Promise((res) => setTimeout(res, 320 / director.speed));
        }
        scene.boardView.setThreatResolve(null, null, null);
        scene.boardView.sync(game);
        hud.sync(game);
      })();
    }
    if (e.type === 'draw') {
      // 关键：game.playerHand 已含新牌，DOM 仍是旧手牌。
      // 禁止在此之前 hud.sync() 全量重绘手牌，否则飞入会全被跳过。
      clearPlacementHints();
      hud.syncTurnsOnly(game);
      void (async () => {
        await director.runDrawFx(e.cards, e.discarded);
        game.completeDrawTurn();
        scene.boardView.setLegal(game.getLegalCellsForSelected());
        scene.boardView.sync(game);
        hud.sync(game);
      })();
    }
    if (e.type === 'income') {
      // 战役收入动画（无「产粮」文案）；拼图无此事件
      void (async () => {
        await director.runIncomeFx(e.delta);
        flushPendingEnemy();
        if (game.phase === 'enemy_turn' && !enemyScheduled) {
          scheduleEnemy();
        }
      })();
    }
    if (e.type === 'place') {
      // 出牌瞬间清掉黄色合法/瞄准提示（selected 已空）
      clearPlacementHints();
      // 回合数立刻刷新（打牌 +1），不等人动画结束
      hud.sync(game);
      void (async () => {
        await director.runPlace(e.delta);
        director.clearUnoVignette();
        // +2 等：落子后自动抽牌（不耗额外步；勿走 completeDrawTurn）
        // 若本步已通关/失败则跳过，避免结算后再塞牌
        if (
          e.delta.autoDraw &&
          e.delta.autoDraw > 0 &&
          e.delta.owner === 'player' &&
          game.phase !== 'stage_end'
        ) {
          const bonus = game.applyAutoDraw(e.delta.autoDraw);
          if (bonus) {
            await director.runDrawFx(bonus.cards, bonus.discarded);
          }
        }
        clearPlacementHints();
        scene.boardView.setLegal(game.getLegalCellsForSelected());
        scene.boardView.sync(game);
        hud.sync(game);
        if (pendingEnd) {
          const r = pendingEnd;
          pendingEnd = null;
          await director.runStageEnd(r);
          return;
        }
        if (e.delta.owner === 'player' && game.phase === 'enemy_turn') {
          scheduleEnemy();
        }
      })();
    }
    if (e.type === 'stage_end') {
      lastWon = e.result.won;
      if (director.isLocked) pendingEnd = e.result;
      else void director.runStageEnd(e.result);
    }
  });

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    scene.setSize(window.innerWidth, window.innerHeight);
  });

  const badge = document.createElement('div');
  badge.className = 'renderer-badge';
  badge.textContent = `renderer: ${kind} · Three棋盘 · ${TUNABLE.mapMode} ${TUNABLE.frontierMaxRows}×${TUNABLE.frontierMaxCols}`;
  document.body.appendChild(badge);

  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

  game.startStage(0);
  scene.bindBoard(game);
  scene.boardView.setLegal(game.getLegalCellsForSelected());
  hud.sync(game);
  if (game.isTutorialStage) {
    // 稍延迟，等首帧渲染
    window.setTimeout(() => tutorial.start(), 400);
  }

  let last = performance.now();
  (renderer as { setAnimationLoop: (fn: ((t: number) => void) | null) => void }).setAnimationLoop(
    (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      scene.update(dt, game);
      renderer.render(scene.scene, scene.camera);
    },
  );
}

main().catch((err) => {
  console.error(err);
  document.body.innerHTML = `<div style="color:#fff;padding:24px;font-family:sans-serif">
    <h1>启动失败</h1><pre>${String(err)}</pre></div>`;
});
