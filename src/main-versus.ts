/**
 * 对战模式独立入口
 * 热座 / 人机 AI + Juice
 */
import type { Color } from './game/types';
import { versusConfig } from './game/versus/constants';
import { VersusAiController } from './game/versus/ai/controller';
import type { AiDifficulty, VersusOpponent } from './game/versus/ai/types';
import { VersusGame } from './game/versus/VersusGame';
import { AudioBus } from './juice/AudioBus';
import { ScreenFX } from './juice/ScreenFX';
import { VersusDirector } from './juice/VersusDirector';
import { VersusHud } from './ui/VersusHud';
import { createRenderer } from './view/createRenderer';
import { TableScene } from './view/TableScene';
import { VersusBoardView } from './view/versus/VersusBoardView';
import { preloadFaceDataUrls } from './view/unoAtlas';

async function main() {
  const app = document.getElementById('app')!;
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const hudHost = document.getElementById('versus-hud')!;

  await preloadFaceDataUrls();

  const { renderer, kind } = await createRenderer(canvas);
  console.info('[versus] renderer', kind);

  const audio = new AudioBus();
  const fx = new ScreenFX(app);

  const scene = new TableScene(window.innerWidth / window.innerHeight);
  scene.boardView.group.visible = false;
  const boardView = new VersusBoardView();
  const worldParent = scene.boardView.group.parent;
  if (worldParent) {
    worldParent.add(boardView.group);
  } else {
    scene.scene.add(boardView.group);
  }
  boardView.onPanChange = (x, z) => {
    scene.boardView.setPan(x, z);
  };

  const game = new VersusGame();
  let director!: VersusDirector;
  let ai!: VersusAiController;

  const aiDefaults = versusConfig().ai;
  let opponent: VersusOpponent = aiDefaults.defaultOpponent;
  let difficulty: AiDifficulty = aiDefaults.difficulty;

  const isHumanControl = () => {
    if (opponent === 'human') return true;
    return game.current !== aiDefaults.seat;
  };

  const refreshLegal = () => {
    if (!isHumanControl()) {
      boardView.setLegal([]);
      boardView.sync(game);
      return;
    }
    if (
      game.phase === 'await_fire_target' ||
      game.phase === 'await_recolor_target'
    ) {
      boardView.setLegal(game.getFireTargets(), 'fire');
    } else if (game.phase === 'player_turn') {
      boardView.setLegal(game.getLegalCellsForSelected(), 'place');
    } else {
      boardView.setLegal([]);
    }
    boardView.sync(game);
  };

  const focusCurrentSpawn = () => {
    const st = game.getPublicState();
    if (
      st.phase === 'match_end' ||
      st.phase === 'skill_phase' ||
      st.phase === 'await_fire_target' ||
      st.phase === 'await_recolor_target' ||
      st.phase === 'await_recolor_color'
    ) {
      return;
    }
    if (!isHumanControl()) return;
    const sp = st.spawn[st.current];
    if (!st.hasPlaced[st.current]) {
      boardView.focusCell(sp.row, sp.col);
    }
  };

  const afterState = () => {
    hud.setHumanInput(isHumanControl() && !game.isMatchOver);
    hud.setMatchMeta(opponent, difficulty);
    hud.sync(game);
    boardView.sync(game);
    refreshLegal();
  };

  const bootMatch = (seed?: number) => {
    game.startMatch(seed);
    boardView.rebuild(game);
    scene.fitCamera(boardView.boardSpanX, boardView.boardSpanZ);
    boardView.focusCell(4, 4);
    afterState();
  };

  const guard = (fn: () => void) => {
    if (director?.isLocked) return;
    if (!isHumanControl()) return;
    audio.unlock();
    fn();
  };

  const hud = new VersusHud(hudHost, {
    onSelectCard: (id) => {
      guard(() => {
        game.selectCard(id);
        refreshLegal();
      });
    },
    onSelectSkillCard: (id) => {
      guard(() => {
        game.selectSkillCard(id);
        afterState();
        focusCurrentSpawn();
      });
    },
    onDraw: () => {
      guard(() => {
        game.playerDraw();
        afterState();
        focusCurrentSpawn();
      });
    },
    onColor: (c: Color) => {
      guard(() => {
        game.chooseColor(c);
        afterState();
        focusCurrentSpawn();
      });
    },
    onCancelColor: () => {
      guard(() => {
        game.cancelColorPick();
        afterState();
      });
    },
    onRematch: (sameSeed) => {
      // 终局允许重开（即使上一手是 AI）
      if (director?.isLocked) return;
      audio.unlock();
      bootMatch(sameSeed ? game.matchSeed : undefined);
    },
    onSetOpponent: (o) => {
      opponent = o;
      ai.setOpponent(o);
      hud.setMatchMeta(opponent, difficulty);
      afterState();
      // 若切到人机且当前是 AI 座，踢一脚
    },
    onSetDifficulty: (d) => {
      difficulty = d;
      ai.setDifficulty(d);
      hud.setMatchMeta(opponent, difficulty);
    },
    onBeginFire: () => {
      guard(() => {
        game.beginFire();
        afterState();
      });
    },
    onCancelFire: () => {
      guard(() => {
        game.cancelFire();
        afterState();
      });
    },
    onBeginRecolor: () => {
      guard(() => {
        game.beginRecolor();
        afterState();
      });
    },
    onCancelRecolor: () => {
      guard(() => {
        game.cancelRecolor();
        afterState();
      });
    },
    onEndTurn: () => {
      guard(() => {
        game.endTurn();
        afterState();
        focusCurrentSpawn();
      });
    },
  });

  director = new VersusDirector(game, hud, boardView, audio, fx, app);
  director.attach();

  ai = new VersusAiController(
    game,
    {
      isLocked: () => director.isLocked,
      onThinking: (on) => hud.setThinking(on),
    },
    { opponent, difficulty, seat: aiDefaults.seat as 0 | 1 },
  );
  ai.start();

  // 逻辑 state 同步 HUD（表现由 Director 串行）
  game.on((e) => {
    if (
      e.type === 'state' ||
      e.type === 'turn' ||
      e.type === 'place' ||
      e.type === 'draw' ||
      e.type === 'match_end' ||
      e.type === 'fire' ||
      e.type === 'skip' ||
      e.type === 'recolor' ||
      e.type === 'gold' ||
      e.type === 'need_color'
    ) {
      afterState();
    }
    if (e.type === 'hint') hud.setHint(e.text);
    if (e.type === 'turn') focusCurrentSpawn();
  });

  const seedParam = new URLSearchParams(location.search).get('seed');
  const seed =
    seedParam != null && seedParam !== '' ? Number(seedParam) : undefined;
  bootMatch(Number.isFinite(seed) ? seed : undefined);
  hud.setMatchMeta(opponent, difficulty);
  hud.setHint(
    opponent === 'ai'
      ? '你是 P0（南）· P1 为 AI · 可切换热座/难度'
      : '热座双人 · 可切换为人机',
  );

  const PAN_PX = 8;
  let panPointerId: number | null = null;
  let panLast: { x: number; z: number } | null = null;
  let panStart = { x: 0, y: 0 };
  let didPan = false;

  const isUi = (t: EventTarget | null) => {
    const el = t as HTMLElement | null;
    return !!(
      el?.closest?.('.versus-hud') ||
      el?.closest?.('button') ||
      el?.closest?.('a')
    );
  };

  window.addEventListener('pointerdown', (e) => {
    if (director.isLocked) return;
    if (isUi(e.target)) return;
    const g = boardView.screenToGround(
      e.clientX,
      e.clientY,
      scene.camera,
      canvas,
    );
    if (!g) return;
    panPointerId = e.pointerId;
    panLast = { x: g.x, z: g.z };
    panStart = { x: e.clientX, y: e.clientY };
    didPan = false;
  });

  window.addEventListener('pointermove', (e) => {
    if (panPointerId != null && e.pointerId === panPointerId && panLast) {
      const dist = Math.hypot(e.clientX - panStart.x, e.clientY - panStart.y);
      if (dist >= PAN_PX) didPan = true;
      if (didPan) {
        const g = boardView.screenToGround(
          e.clientX,
          e.clientY,
          scene.camera,
          canvas,
        );
        if (g) {
          boardView.panBy(g.x - panLast.x, g.z - panLast.z);
          panLast = { x: g.x, z: g.z };
          boardView.setHover(null, null);
        }
        return;
      }
    }
    if (isUi(e.target)) return;
    if (
      game.phase !== 'player_turn' &&
      game.phase !== 'await_color' &&
      game.phase !== 'await_fire_target' &&
      game.phase !== 'await_recolor_target'
    ) {
      return;
    }
    const cell = boardView.pickCell(
      e.clientX,
      e.clientY,
      scene.camera,
      canvas,
    );
    if (cell) boardView.setHover(cell.row, cell.col);
    else boardView.setHover(null, null);
  });

  window.addEventListener('pointerup', (e) => {
    if (panPointerId !== e.pointerId) return;
    const wasPan = didPan;
    panPointerId = null;
    panLast = null;
    didPan = false;
    if (wasPan || isUi(e.target)) return;
    if (director.isLocked) return;
    if (!isHumanControl()) return;
    audio.unlock();

    const cell = boardView.pickCell(
      e.clientX,
      e.clientY,
      scene.camera,
      canvas,
    );
    if (!cell) return;

    if (game.phase === 'await_fire_target') {
      const content = game.board[cell.row]?.[cell.col]?.content;
      if (!content) return;
      let confirmedOwn = false;
      if (content.owner === game.current) {
        confirmedOwn = window.confirm(
          `炮击己方牌 (${cell.row},${cell.col})？此操作不可撤销。`,
        );
        if (!confirmedOwn) return;
      }
      game.confirmFire(
        cell.row,
        cell.col,
        confirmedOwn || content.owner !== game.current,
      );
      afterState();
      focusCurrentSpawn();
      return;
    }

    if (game.phase === 'await_recolor_target') {
      game.pickRecolorCell(cell.row, cell.col);
      afterState();
      return;
    }

    if (game.phase !== 'player_turn' || game.isMatchOver) return;
    game.tryPlace(cell.row, cell.col);
    afterState();
    focusCurrentSpawn();
  });

  window.addEventListener('pointercancel', () => {
    panPointerId = null;
    panLast = null;
    didPan = false;
  });

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h);
    scene.setSize(w, h);
  };
  window.addEventListener('resize', onResize);
  onResize();

  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    scene.update(dt);
    boardView.update(dt, game);
    renderer.render(scene.scene, scene.camera);
  });
}

main().catch((err) => {
  console.error('[versus] boot failed', err);
  const host = document.getElementById('versus-hud');
  if (host) {
    host.innerHTML = `<div class="versus-center"><p class="versus-status">对战启动失败：${String(err)}</p></div>`;
  }
});
