import type { Cell, CellCard, Color, Rank } from './types';
import { COLORS, TUNABLE } from './constants';
import { activateCell, asPlaced, neighbors } from './board';

/** 棋盘四边（固定 5×5 竞技场上的「边疆方向」） */
export type BoardEdge = 'N' | 'S' | 'E' | 'W';

export type ThreatId = 'E1' | 'E2' | 'E3' | 'E4';

export interface EdgeBlock {
  edge: BoardEdge;
  turnsLeft: number;
}

export interface ThreatPreview {
  threatId: ThreatId;
  label: string;
  preferredEdge: BoardEdge | null;
  /** 精确预告目标格（1 格） */
  targetRow: number | null;
  targetCol: number | null;
}

export interface ThreatResult {
  threatId: ThreatId;
  label: string;
  row?: number;
  col?: number;
  color?: Color;
  rank?: Rank;
  edge?: BoardEdge;
  missed: boolean;
  missReason?: string;
  text: string;
}

const EDGE_LABEL: Record<BoardEdge, string> = {
  N: '北边',
  S: '南边',
  E: '东边',
  W: '西边',
};

const THREAT_LABEL: Record<ThreatId, string> = {
  E1: '楔子占边',
  E2: '封边',
  E3: '污染',
  E4: '软塌陷',
};

export function threatLabel(id: ThreatId): string {
  return THREAT_LABEL[id];
}

export function edgeLabel(e: BoardEdge): string {
  return EDGE_LABEL[e];
}

export function isOnEdge(rows: number, cols: number, r: number, c: number, edge: BoardEdge): boolean {
  if (edge === 'N') return r === 0;
  if (edge === 'S') return r === rows - 1;
  if (edge === 'W') return c === 0;
  return c === cols - 1;
}

export function isCellEdgeBlocked(
  rows: number,
  cols: number,
  r: number,
  c: number,
  blocks: EdgeBlock[],
): boolean {
  for (const b of blocks) {
    if (b.turnsLeft <= 0) continue;
    if (isOnEdge(rows, cols, r, c, b.edge)) return true;
  }
  return false;
}

/** 可被威胁占用的空位：已激活空格 或 邻接已占的虚空边疆 */
function isThreatEmptySlot(board: Cell[][], r: number, c: number): boolean {
  const cell = board[r][c];
  if (cell.content) return false;
  if ((cell.sealedTurns ?? 0) > 0) return false;
  const hasOccNb = neighbors(board, r, c).some((n) => n.active && n.content);
  if (!hasOccNb) return false;
  // 虚空也可作楔子落点（外推敌格）
  return true;
}

export function emptyFrontierOnEdge(board: Cell[][], edge: BoardEdge): { row: number; col: number }[] {
  const rows = board.length;
  const cols = board[0].length;
  const out: { row: number; col: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!isOnEdge(rows, cols, r, c, edge)) continue;
      if (!isThreatEmptySlot(board, r, c)) continue;
      out.push({ row: r, col: c });
    }
  }
  return out;
}

export function allEmptyFrontier(board: Cell[][]): { row: number; col: number; edges: BoardEdge[] }[] {
  const rows = board.length;
  const cols = board[0].length;
  const list: { row: number; col: number; edges: BoardEdge[] }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!isThreatEmptySlot(board, r, c)) continue;
      const edges: BoardEdge[] = [];
      if (isOnEdge(rows, cols, r, c, 'N')) edges.push('N');
      if (isOnEdge(rows, cols, r, c, 'S')) edges.push('S');
      if (isOnEdge(rows, cols, r, c, 'E')) edges.push('E');
      if (isOnEdge(rows, cols, r, c, 'W')) edges.push('W');
      list.push({ row: r, col: c, edges });
    }
  }
  return list;
}

export function playerFrontierScore(board: Cell[][], edge: BoardEdge): number {
  const rows = board.length;
  const cols = board[0].length;
  let score = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c].content?.owner !== 'player') continue;
      for (const nb of neighbors(board, r, c)) {
        if (nb.content) continue;
        if (isOnEdge(rows, cols, nb.row, nb.col, edge) || isOnEdge(rows, cols, r, c, edge)) {
          score += 1;
        }
      }
    }
  }
  if (score === 0) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!isOnEdge(rows, cols, r, c, edge)) continue;
        if (board[r][c].content?.owner === 'player') score += 2;
        if (
          !board[r][c].content &&
          neighbors(board, r, c).some((n) => n.content?.owner === 'player')
        ) {
          score += 1;
        }
      }
    }
  }
  return score;
}

export function maxPlayerColorBlob(board: Cell[][]): number {
  const seen = new Set<string>();
  let best = 0;
  const rows = board.length;
  const cols = board[0].length;
  const key = (r: number, c: number) => `${r},${c}`;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = board[r][c].content;
      if (!cell || cell.owner !== 'player' || cell.polluted) continue;
      const k0 = key(r, c);
      if (seen.has(k0)) continue;
      const color = cell.color;
      let n = 0;
      const stack = [[r, c]];
      seen.add(k0);
      while (stack.length) {
        const [cr, cc] = stack.pop()!;
        n++;
        for (const nb of neighbors(board, cr, cc)) {
          const kk = key(nb.row, nb.col);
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
      best = Math.max(best, n);
    }
  }
  return best;
}

export function rankEdges(board: Cell[][], rng: () => number): BoardEdge[] {
  const edges: BoardEdge[] = ['N', 'S', 'E', 'W'];
  const colorBoost = maxPlayerColorBlob(board);
  return edges
    .map((edge) => ({
      edge,
      score: playerFrontierScore(board, edge) * 10 + colorBoost * 0.01 + rng(),
    }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.edge);
}

/** 预告：算出威胁将落的精确格，不改盘面 */
export function previewThreatTarget(
  board: Cell[][],
  id: ThreatId,
  preferred: BoardEdge | null,
  existingBlocks: EdgeBlock[],
  rng: () => number,
): { row: number | null; col: number | null; edge: BoardEdge | null } {
  if (id === 'E1') {
    const order = preferred
      ? [preferred, ...rankEdges(board, rng).filter((e) => e !== preferred)]
      : rankEdges(board, rng);
    for (const edge of order) {
      const cands = emptyFrontierOnEdge(board, edge);
      if (cands.length) {
        cands.sort((a, b) => {
          const sa = neighbors(board, a.row, a.col).filter((n) => n.content?.owner === 'player')
            .length;
          const sb = neighbors(board, b.row, b.col).filter((n) => n.content?.owner === 'player')
            .length;
          return sb - sa;
        });
        return { row: cands[0]!.row, col: cands[0]!.col, edge };
      }
    }
    const any = allEmptyFrontier(board);
    if (any.length) return { row: any[0]!.row, col: any[0]!.col, edge: preferred };
    return { row: null, col: null, edge: preferred };
  }
  if (id === 'E2') {
    const order = preferred
      ? [preferred, ...rankEdges(board, rng).filter((e) => e !== preferred)]
      : rankEdges(board, rng);
    for (const edge of order) {
      if (existingBlocks.some((b) => b.edge === edge && b.turnsLeft > 0)) continue;
      const cands = emptyFrontierOnEdge(board, edge);
      if (cands.length) {
        return { row: cands[0]!.row, col: cands[0]!.col, edge };
      }
      // 边上任意空
      const rows = board.length;
      const cols = board[0].length;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (isOnEdge(rows, cols, r, c, edge) && !board[r][c].content) {
            return { row: r, col: c, edge };
          }
        }
      }
    }
    return { row: null, col: null, edge: preferred };
  }
  if (id === 'E3') {
    // 复制 E3 选点逻辑只读
    const cands: { row: number; col: number; score: number }[] = [];
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[0].length; c++) {
        const cell = board[r][c].content;
        if (!cell || cell.owner !== 'player' || cell.polluted) continue;
        const adj = neighbors(board, r, c).filter(
          (n) => n.content?.owner === 'player' && n.content.color === cell.color,
        ).length;
        cands.push({ row: r, col: c, score: adj });
      }
    }
    cands.sort((a, b) => b.score - a.score);
    if (cands[0]) return { row: cands[0].row, col: cands[0].col, edge: null };
    return { row: null, col: null, edge: null };
  }
  // E4
  const cands = allEmptyFrontier(board);
  if (cands[0]) return { row: cands[0].row, col: cands[0].col, edge: null };
  return { row: null, col: null, edge: null };
}

export function pickThreatId(rng: () => number): ThreatId {
  const w = TUNABLE.threatWeights;
  const entries: { id: ThreatId; w: number }[] = [
    { id: 'E1', w: w.E1 ?? 0.4 },
    { id: 'E2', w: w.E2 ?? 0.25 },
    { id: 'E3', w: w.E3 ?? 0.2 },
    { id: 'E4', w: w.E4 ?? 0.15 },
  ];
  const sum = entries.reduce((a, b) => a + b.w, 0) || 1;
  let r = rng() * sum;
  for (const e of entries) {
    r -= e.w;
    if (r <= 0) return e.id;
  }
  return 'E1';
}

export function pickWedgeColor(board: Cell[][], r: number, c: number, rng: () => number): Color {
  const adj = new Set<Color>();
  for (const n of neighbors(board, r, c)) {
    if (n.content?.owner === 'player' || n.content?.owner === 'anchor') {
      adj.add(n.content.color);
    }
  }
  const ok = COLORS.filter((col) => !adj.has(col));
  const pool = ok.length ? ok : [...COLORS];
  return pool[Math.floor(rng() * pool.length)]!;
}

export function pickWedgeRank(rng: () => number): Rank {
  const ranks: Rank[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return ranks[Math.floor(rng() * ranks.length)]!;
}

let wedgeSeq = 0;

export function makeEnemyWedgeCard(color: Color, rank: Rank): CellCard {
  wedgeSeq += 1;
  return asPlaced(
    { id: `wedge-${wedgeSeq}-${Date.now()}`, color, rank },
    color,
    'enemy',
  );
}

export function resolveE1(
  board: Cell[][],
  preferred: BoardEdge | null,
  rng: () => number,
): ThreatResult {
  const order = preferred
    ? [preferred, ...rankEdges(board, rng).filter((e) => e !== preferred)]
    : rankEdges(board, rng);

  for (const edge of order) {
    let cands = emptyFrontierOnEdge(board, edge);
    if (!cands.length) {
      cands = allEmptyFrontier(board)
        .filter((x) => x.edges.includes(edge) || x.edges.length === 0)
        .map((x) => ({ row: x.row, col: x.col }));
    }
    if (!cands.length) continue;
    cands.sort((a, b) => {
      const sa = neighbors(board, a.row, a.col).filter((n) => n.content?.owner === 'player').length;
      const sb = neighbors(board, b.row, b.col).filter((n) => n.content?.owner === 'player').length;
      return sb - sa;
    });
    const pick = cands[0]!;
    const color = pickWedgeColor(board, pick.row, pick.col, rng);
    const rank = pickWedgeRank(rng);
    activateCell(board, pick.row, pick.col);
    board[pick.row][pick.col].content = makeEnemyWedgeCard(color, rank);
    board[pick.row][pick.col].sealedTurns = 0;
    return {
      threatId: 'E1',
      label: threatLabel('E1'),
      row: pick.row,
      col: pick.col,
      color,
      rank,
      edge,
      missed: false,
      text: `威胁·楔子：在${edgeLabel(edge)}落下敌格`,
    };
  }

  const any = allEmptyFrontier(board);
  if (any.length) {
    const pick = any[Math.floor(rng() * any.length)]!;
    const color = pickWedgeColor(board, pick.row, pick.col, rng);
    const rank = pickWedgeRank(rng);
    activateCell(board, pick.row, pick.col);
    board[pick.row][pick.col].content = makeEnemyWedgeCard(color, rank);
    return {
      threatId: 'E1',
      label: threatLabel('E1'),
      row: pick.row,
      col: pick.col,
      color,
      rank,
      missed: false,
      text: `威胁·楔子：落下敌格 (${pick.row},${pick.col})`,
    };
  }

  return {
    threatId: 'E1',
    label: threatLabel('E1'),
    missed: true,
    missReason: '无落点',
    text: '威胁·楔子：无落点，落空',
  };
}

export function resolveE2(
  board: Cell[][],
  preferred: BoardEdge | null,
  existing: EdgeBlock[],
  rng: () => number,
): { result: ThreatResult; block: EdgeBlock | null } {
  const order = preferred
    ? [preferred, ...rankEdges(board, rng).filter((e) => e !== preferred)]
    : rankEdges(board, rng);

  for (const edge of order) {
    if (existing.some((b) => b.edge === edge && b.turnsLeft > 0)) continue;
    const rows = board.length;
    const cols = board[0].length;
    let hasEmpty = false;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (isOnEdge(rows, cols, r, c, edge) && !board[r][c].content) {
          hasEmpty = true;
          break;
        }
      }
      if (hasEmpty) break;
    }
    if (!hasEmpty) continue;
    const block: EdgeBlock = { edge, turnsLeft: TUNABLE.edgeBlockTurns };
    return {
      block,
      result: {
        threatId: 'E2',
        label: threatLabel('E2'),
        edge,
        missed: false,
        text: `威胁·封边：${edgeLabel(edge)}封锁 ${TUNABLE.edgeBlockTurns} 回合`,
      },
    };
  }

  return {
    block: null,
    result: {
      threatId: 'E2',
      label: threatLabel('E2'),
      missed: true,
      missReason: '无可封边',
      text: '威胁·封边：无可封边，落空',
    },
  };
}

/** E3：污染 1 个 player 格（优先大色块） */
export function resolveE3(board: Cell[][], rng: () => number): ThreatResult {
  const cands: { row: number; col: number; score: number }[] = [];
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[0].length; c++) {
      const cell = board[r][c].content;
      if (!cell || cell.owner !== 'player') continue;
      if (cell.polluted) continue;
      const adj = neighbors(board, r, c).filter(
        (n) => n.content?.owner === 'player' && n.content.color === cell.color,
      ).length;
      cands.push({ row: r, col: c, score: adj + rng() });
    }
  }
  if (!cands.length) {
    return {
      threatId: 'E3',
      label: threatLabel('E3'),
      missed: true,
      missReason: '无可污染',
      text: '威胁·污染：无可污染格，落空',
    };
  }
  cands.sort((a, b) => b.score - a.score);
  const pick = cands[0]!;
  const content = board[pick.row][pick.col].content!;
  content.polluted = true;
  return {
    threatId: 'E3',
    label: threatLabel('E3'),
    row: pick.row,
    col: pick.col,
    color: content.color,
    missed: false,
    text: `威胁·污染：己方格 (${pick.row},${pick.col})`,
  };
}

/** E4：封 1 空格 n 回合 */
export function resolveE4(board: Cell[][], rng: () => number): ThreatResult {
  const cands = allEmptyFrontier(board);
  if (!cands.length) {
    // 任意空格
    const any: { row: number; col: number }[] = [];
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[0].length; c++) {
        if (!board[r][c].content && (board[r][c].sealedTurns ?? 0) <= 0) {
          any.push({ row: r, col: c });
        }
      }
    }
    if (!any.length) {
      return {
        threatId: 'E4',
        label: threatLabel('E4'),
        missed: true,
        missReason: '无空格',
        text: '威胁·软塌陷：无空格，落空',
      };
    }
    const pick = any[Math.floor(rng() * any.length)]!;
    board[pick.row][pick.col].sealedTurns = TUNABLE.sealTurns;
    return {
      threatId: 'E4',
      label: threatLabel('E4'),
      row: pick.row,
      col: pick.col,
      missed: false,
      text: `威胁·软塌陷：格 (${pick.row},${pick.col}) 封锁 ${TUNABLE.sealTurns} 回合`,
    };
  }
  // 优先邻接 player 多
  cands.sort((a, b) => {
    const sa = neighbors(board, a.row, a.col).filter((n) => n.content?.owner === 'player').length;
    const sb = neighbors(board, b.row, b.col).filter((n) => n.content?.owner === 'player').length;
    return sb - sa + (rng() - 0.5);
  });
  const pick = cands[0]!;
  board[pick.row][pick.col].sealedTurns = TUNABLE.sealTurns;
  return {
    threatId: 'E4',
    label: threatLabel('E4'),
    row: pick.row,
    col: pick.col,
    missed: false,
    text: `威胁·软塌陷：格 (${pick.row},${pick.col}) 封锁 ${TUNABLE.sealTurns} 回合`,
  };
}
