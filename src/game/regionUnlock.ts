/**
 * I09 连通区域解锁（边疆扩张涌现）
 */
import type { Cell } from './types';
import type { Color } from './types';
import { colorBlockSize, neighbors, rankBlockSize } from './board';
import { TUNABLE } from './constants';

export type UnlockId =
  | 'color_territory'
  | 'rank_bridge'
  | 'footprint'
  | 'full_colors';

export interface UnlockEvent {
  id: UnlockId;
  label: string;
  detail: string;
  /** 一次性分奖励 */
  scoreBonus: number;
}

export interface UnlockState {
  /** 已成领地的颜色 */
  territoryColors: Set<Color>;
  rankBridgeUsed: boolean;
  /** 下次拓格可任意邻接一次 */
  freePlaceCharges: number;
  footprintUnlocked: boolean;
  fullColorsUnlocked: boolean;
  history: UnlockEvent[];
}

export function createUnlockState(): UnlockState {
  return {
    territoryColors: new Set(),
    rankBridgeUsed: false,
    freePlaceCharges: 0,
    footprintUnlocked: false,
    fullColorsUnlocked: false,
    history: [],
  };
}

/** 统计某色 player 格最大连通（非污染） */
function maxColorSc(board: Cell[][], color: Color): number {
  let best = 0;
  const seen = new Set<string>();
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[0].length; c++) {
      const cell = board[r][c].content;
      if (!cell || cell.owner !== 'player' || cell.polluted) continue;
      if (cell.color !== color) continue;
      const k = `${r},${c}`;
      if (seen.has(k)) continue;
      const sc = colorBlockSize(board, r, c);
      // 标记连通
      const stack = [[r, c]];
      seen.add(k);
      while (stack.length) {
        const [cr, cc] = stack.pop()!;
        for (const nb of neighbors(board, cr, cc)) {
          const kk = `${nb.row},${nb.col}`;
          if (seen.has(kk)) continue;
          if (
            nb.content?.owner === 'player' &&
            !nb.content.polluted &&
            nb.content.color === color
          ) {
            seen.add(kk);
            stack.push([nb.row, nb.col]);
          }
        }
      }
      best = Math.max(best, sc);
    }
  }
  return best;
}

function playerCount(board: Cell[][]): number {
  let n = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell.content?.owner === 'player') n++;
    }
  }
  return n;
}

function colorsWithSc2(board: Cell[][]): number {
  const colors: Color[] = ['red', 'yellow', 'green', 'blue'];
  return colors.filter((c) => maxColorSc(board, c) >= 2).length;
}

/**
 * 落子后检查解锁。返回新触发事件。
 */
export function checkUnlocks(
  board: Cell[][],
  state: UnlockState,
  placedRow: number,
  placedCol: number,
): UnlockEvent[] {
  const events: UnlockEvent[] = [];
  const colors: Color[] = ['red', 'yellow', 'green', 'blue'];
  const thr = TUNABLE.regionUnlock;

  for (const color of colors) {
    if (state.territoryColors.has(color)) continue;
    if (maxColorSc(board, color) >= thr.territorySc) {
      state.territoryColors.add(color);
      const ev: UnlockEvent = {
        id: 'color_territory',
        label: '领地解锁',
        detail: `${color} 色连通 ≥${thr.territorySc}`,
        scoreBonus: thr.territoryBonus,
      };
      events.push(ev);
      state.history.push(ev);
    }
  }

  // 同 rank 桥：本格 Sp 已在外部算；这里简化：若放置后邻接两色不同 player 且同 rank 链≥3
  const placed = board[placedRow][placedCol].content;
  if (placed && !state.rankBridgeUsed) {
    const sp = rankBlockSize(board, placedRow, placedCol);
    if (sp >= thr.rankBridgeSp) {
      state.rankBridgeUsed = true;
      state.freePlaceCharges += 1;
      const ev: UnlockEvent = {
        id: 'rank_bridge',
        label: '图案桥',
        detail: `同图案连通 ≥${thr.rankBridgeSp}，获得 1 次任意邻接拓格`,
        scoreBonus: thr.rankBridgeBonus,
      };
      events.push(ev);
      state.history.push(ev);
    }
  }

  if (!state.footprintUnlocked && playerCount(board) >= thr.footprintCells) {
    state.footprintUnlocked = true;
    const ev: UnlockEvent = {
      id: 'footprint',
      label: '立足点',
      detail: `己方格 ≥${thr.footprintCells}`,
      scoreBonus: thr.footprintBonus,
    };
    events.push(ev);
    state.history.push(ev);
  }

  if (!state.fullColorsUnlocked && colorsWithSc2(board) >= 4) {
    state.fullColorsUnlocked = true;
    const ev: UnlockEvent = {
      id: 'full_colors',
      label: '全色触达',
      detail: '四色均有 Sc≥2',
      scoreBonus: thr.fullColorsBonus,
    };
    events.push(ev);
    state.history.push(ev);
  }

  return events;
}

/** 领地被动：放该色额外加分 */
export function territoryBonusOnPlace(
  state: UnlockState,
  color: Color,
): number {
  if (!state.territoryColors.has(color)) return 0;
  return TUNABLE.regionUnlock.territoryPlaceBonus;
}
