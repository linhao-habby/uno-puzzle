/**
 * Three.js 棋盘：格面 + 高亮环 + 射线拾取
 * 与 DOM 手牌分离；牌面用图集 CanvasTexture
 */
import * as THREE from 'three';
import type { BoardGame } from '../game/BoardGame';
import type { Card, Cell, Color } from '../game/types';
import { cropCardCanvasSync, faceIdForCard } from './unoAtlas';
import {
  cellEmptyTexture,
  highlightRingTexture,
  threatIconTexture,
} from './proceduralTextures';
import type { ThreatId } from '../game/threats';

type CellVisual = {
  root: THREE.Group;
  base: THREE.Mesh;
  card: THREE.Mesh;
  ink: THREE.Mesh;
  shadow: THREE.Mesh;
  ring: THREE.Mesh;
  badge: THREE.Mesh;
  row: number;
  col: number;
};

export class BoardView {
  readonly group = new THREE.Group();
  private cells: CellVisual[][] = [];
  private rows = 0;
  private cols = 0;
  private cellW = 0.55;
  private cellH = 0.78;
  private gap = 0.06;
  /** 棋盘外接（世界单位，含 gap）——相机用 */
  boardSpanX = 5.5;
  boardSpanZ = 5.5;
  /** 空地拖拽平移（世界 XZ）；实际位移由 TableScene.worldRoot 应用 */
  private panX = 0;
  private panZ = 0;
  /** pan 变更时通知桌面一起平移（桌面嵌入地面，不钉在屏幕上） */
  onPanChange: ((x: number, z: number) => void) | null = null;
  private texCache = new Map<string, THREE.CanvasTexture>();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pickables: THREE.Object3D[] = [];
  private hover: { row: number; col: number } | null = null;
  private legal = new Set<string>();
  private threatTarget: { row: number; col: number; id: ThreatId } | null = null;
  private previewTarget: { row: number; col: number; id: ThreatId } | null = null;
  private pulseT = 0;
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private emptyMats = {
    void: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('void'),
      transparent: true,
      opacity: 0.28,
      roughness: 1,
      depthWrite: false,
    }),
    frontier: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('frontier'),
      transparent: true,
      opacity: 0.95,
      roughness: 0.75,
      emissive: new THREE.Color(0x2a6a7a),
      emissiveIntensity: 0.4,
    }),
    empty: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('empty'),
      transparent: true,
      opacity: 0.88,
      roughness: 0.88,
    }),
    /** 拼图目标空格：动漫槽 */
    puzzle: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('puzzle'),
      transparent: true,
      opacity: 1,
      roughness: 0.55,
      metalness: 0.05,
      emissive: new THREE.Color(0x6a5a90),
      emissiveIntensity: 0.22,
    }),
    sealed: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('sealed'),
      transparent: true,
      opacity: 0.95,
      roughness: 0.7,
    }),
  };

  /** 平移上限：约半盘宽，保证总能拖回中心附近 */
  private panLimit(): number {
    return Math.max(this.boardSpanX, this.boardSpanZ) * 0.55;
  }

  getPan(): { x: number; z: number } {
    return { x: this.panX, z: this.panZ };
  }

  setPan(x: number, z: number) {
    const lim = this.panLimit();
    this.panX = Math.max(-lim, Math.min(lim, x));
    this.panZ = Math.max(-lim, Math.min(lim, z));
    // 棋盘局部只抬高；XZ 由父级 worldRoot 统一平移
    this.group.position.set(0, 0.02, 0);
    this.onPanChange?.(this.panX, this.panZ);
  }

  panBy(dx: number, dz: number) {
    this.setPan(this.panX + dx, this.panZ + dz);
  }

  resetPan() {
    this.setPan(0, 0);
  }

  /** 格在棋盘局部坐标（不含 pan） */
  cellLocalXZ(row: number, col: number): { x: number; z: number } {
    const x =
      -this.boardSpanX / 2 + col * (this.cellW + this.gap) + this.cellW / 2;
    const z =
      -this.boardSpanZ / 2 + row * (this.cellH + this.gap) + this.cellH / 2;
    return { x, z };
  }

  /** 把指定格移到世界原点附近，使相机默认对准该格（而非盘心） */
  focusCell(row: number, col: number) {
    if (row < 0 || col < 0 || row >= this.rows || col >= this.cols) {
      this.resetPan();
      return;
    }
    const { x, z } = this.cellLocalXZ(row, col);
    this.setPan(-x, -z);
  }

  /** 把局部 xz 对准世界原点（可亚格子，用于剪影质心） */
  focusLocalXZ(x: number, z: number) {
    this.setPan(-x, -z);
  }

  /**
   * 默认视角：对准「可玩图形」的视觉重心，而不是地图几何中心、也不死钉锚点。
   *
   * 拼图：目标剪影格质心为主（图多的一侧），再略向锚点拉一点，保证起点仍在画面里。
   * 战役：已有牌质心；没有则锚点。
   */
  focusInitialCard(game: BoardGame) {
    const anchor = game.getAnchorCell();
    let ax = 0;
    let az = 0;
    let aOk = false;
    {
      const a = this.cellLocalXZ(anchor.row, anchor.col);
      ax = a.x;
      az = a.z;
      aOk = true;
      for (const row of game.board) {
        for (const cell of row) {
          if (cell.content?.owner === 'anchor') {
            const p = this.cellLocalXZ(cell.row, cell.col);
            ax = p.x;
            az = p.z;
            break;
          }
        }
      }
    }

    let sx = 0;
    let sz = 0;
    let n = 0;
    for (const row of game.board) {
      for (const cell of row) {
        const inShape = game.isPuzzle
          ? !!cell.puzzleTarget
          : !!(cell.active && cell.content);
        if (!inShape) continue;
        const p = this.cellLocalXZ(cell.row, cell.col);
        sx += p.x;
        sz += p.z;
        n++;
      }
    }

    if (n === 0) {
      if (aOk) this.focusLocalXZ(ax, az);
      else this.resetPan();
      return;
    }

    const cx = sx / n;
    const cz = sz / n;

    // 拼图：质心 78% + 锚点 22% → 整体落在图形里，略偏起点（如图2）
    // 战役：已有牌质心即可
    if (game.isPuzzle && aOk) {
      const t = 0.78;
      this.focusLocalXZ(cx * t + ax * (1 - t), cz * t + az * (1 - t));
    } else {
      this.focusLocalXZ(cx, cz);
    }
  }

  /**
   * 屏幕坐标 → 桌面 y=0 交点（世界坐标）
   * 用于空地拖拽算位移
   */
  screenToGround(
    clientX: number,
    clientY: number,
    camera: THREE.Camera,
    canvas: HTMLElement,
  ): THREE.Vector3 | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.groundPlane, hit);
    return ok ? hit : null;
  }

  rebuild(game: BoardGame) {
    // 清空
    while (this.group.children.length) {
      this.group.remove(this.group.children[0]!);
    }
    this.cells = [];
    this.pickables = [];
    this.rows = game.board.length;
    this.cols = game.board[0].length;
    // 保留当前平移（换关可在 bind 时 reset）

    /**
     * 比例：让整盘（最多 9×9）铺满桌面中心可玩区。
     * UNO 牌面宽高比 ≈ 0.71；格按「宽 × 高」布局在 XZ 平面。
     * 目标外接边长 ~5.8（世界单位），与毡桌半径匹配。
     */
    const TARGET_SPAN = this.cols >= 9 ? 5.9 : 4.6;
    // 牌比例 w:h ≈ 63:88
    const aspect = 63 / 88;
    // 以较长边（行方向 = 牌高）吃满 TARGET_SPAN
    const gapRatio = 0.1;
    // totalH = rows * cellH + (rows-1) * gap = cellH * (rows + (rows-1)*gapRatio)
    const cellH = TARGET_SPAN / (this.rows + (this.rows - 1) * gapRatio);
    const cellW = cellH * aspect;
    const gap = cellH * gapRatio;
    this.cellW = cellW;
    this.cellH = cellH;
    this.gap = gap;

    const totalW = this.cols * this.cellW + (this.cols - 1) * this.gap;
    const totalH = this.rows * this.cellH + (this.rows - 1) * this.gap;
    this.boardSpanX = totalW;
    this.boardSpanZ = totalH;

    for (let r = 0; r < this.rows; r++) {
      const row: CellVisual[] = [];
      for (let c = 0; c < this.cols; c++) {
        const root = new THREE.Group();
        const x = -totalW / 2 + c * (this.cellW + this.gap) + this.cellW / 2;
        const z = -totalH / 2 + r * (this.cellH + this.gap) + this.cellH / 2;
        root.position.set(x, 0.02, z);

        const baseGeo = new THREE.PlaneGeometry(this.cellW, this.cellH);
        const base = new THREE.Mesh(baseGeo, this.emptyMats.void);
        base.rotation.x = -Math.PI / 2;
        base.userData = { row: r, col: c, kind: 'base' };
        root.add(base);

        // 动漫墨线底板（比牌略大一圈的深色）
        const ink = new THREE.Mesh(
          new THREE.PlaneGeometry(this.cellW * 1.02, this.cellH * 1.02),
          new THREE.MeshBasicMaterial({
            color: 0x1a1020,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        );
        ink.rotation.x = -Math.PI / 2;
        ink.position.y = 0.022;
        ink.visible = false;
        root.add(ink);

        const card = new THREE.Mesh(
          new THREE.PlaneGeometry(this.cellW * 0.94, this.cellH * 0.94),
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.38,
            metalness: 0.06,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
          }),
        );
        card.rotation.x = -Math.PI / 2;
        card.position.y = 0.03;
        card.visible = false;
        card.userData = { row: r, col: c, kind: 'card' };
        root.add(card);

        const shadow = new THREE.Mesh(
          new THREE.PlaneGeometry(this.cellW * 0.98, this.cellH * 0.98),
          new THREE.MeshBasicMaterial({
            color: 0x1a0a18,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.set(0.02, 0.01, 0.02);
        shadow.visible = false;
        shadow.userData = { row: r, col: c, kind: 'shadow' };
        root.add(shadow);

        const ring = new THREE.Mesh(
          new THREE.PlaneGeometry(this.cellW * 1.12, this.cellH * 1.12),
          new THREE.MeshBasicMaterial({
            map: highlightRingTexture('#6ee7ff'),
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.02;
        ring.visible = false;
        root.add(ring);

        const badge = new THREE.Mesh(
          new THREE.PlaneGeometry(this.cellW * 0.45, this.cellW * 0.45),
          new THREE.MeshBasicMaterial({
            map: threatIconTexture('E1'),
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        );
        badge.rotation.x = -Math.PI / 2;
        badge.position.set(this.cellW * 0.28, 0.025, -this.cellH * 0.28);
        badge.visible = false;
        root.add(badge);

        this.group.add(root);
        this.pickables.push(base, card);
        row.push({ root, base, card, ink, shadow, ring, badge, row: r, col: c });
      }
      this.cells.push(row);
    }

    this.group.position.set(0, 0.02, 0);
    this.onPanChange?.(this.panX, this.panZ);
    this.sync(game);
  }

  worldPos(row: number, col: number): THREE.Vector3 {
    const v = this.cells[row]?.[col];
    if (!v) return new THREE.Vector3();
    const p = new THREE.Vector3();
    v.root.getWorldPosition(p);
    p.y += 0.05;
    return p;
  }

  /** 格中心 → 屏幕像素（client 坐标，与 getBoundingClientRect 一致） */
  worldToScreen(
    row: number,
    col: number,
    camera: THREE.Camera,
    canvas: HTMLElement,
  ): { x: number; y: number } | null {
    if (!this.cells[row]?.[col]) return null;
    const world = this.worldPos(row, col);
    const ndc = world.clone().project(camera);
    // 在视锥外时仍给一个合理中心，避免 (0,0)
    if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y)) return null;
    const rect = canvas.getBoundingClientRect();
    const x = rect.left + ((ndc.x + 1) / 2) * rect.width;
    const y = rect.top + ((1 - ndc.y) / 2) * rect.height;
    return { x, y };
  }

  allIncomeWorldPositions(game: BoardGame): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (const row of game.board) {
      for (const cell of row) {
        if (cell.content?.owner === 'player' && !cell.content.polluted) {
          out.push(this.worldPos(cell.row, cell.col));
        }
      }
    }
    return out;
  }

  setLegal(cells: { row: number; col: number }[]) {
    this.legal = new Set(cells.map((p) => `${p.row},${p.col}`));
  }

  setHover(row: number | null, col: number | null) {
    this.hover = row != null && col != null ? { row, col } : null;
  }

  setThreatPreview(row: number | null, col: number | null, id: ThreatId | null) {
    this.previewTarget =
      row != null && col != null && id ? { row, col, id } : null;
  }

  setThreatResolve(row: number | null, col: number | null, id: ThreatId | null) {
    this.threatTarget =
      row != null && col != null && id ? { row, col, id } : null;
  }

  private cardTexture(card: Card, color: Color): THREE.CanvasTexture | null {
    const key = faceIdForCard(card, color);
    const hit = this.texCache.get(key);
    if (hit) return hit;
    const canvas = cropCardCanvasSync(card, color, true);
    if (!canvas) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.texCache.set(key, tex);
    return tex;
  }

  sync(game: BoardGame) {
    if (
      game.board.length !== this.rows ||
      game.board[0]?.length !== this.cols
    ) {
      this.rebuild(game);
      return;
    }

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cell = game.board[r][c];
        const vis = this.cells[r]![c]!;
        this.applyCellVisual(vis, cell, game);
      }
    }
  }

  private applyCellVisual(vis: CellVisual, cell: Cell, game: BoardGame) {
    const key = `${cell.row},${cell.col}`;
    const isLegal = this.legal.has(key);
    const isHover = this.hover?.row === cell.row && this.hover?.col === cell.col;
    const isPreview =
      this.previewTarget?.row === cell.row && this.previewTarget?.col === cell.col;
    const isThreat =
      this.threatTarget?.row === cell.row && this.threatTarget?.col === cell.col;

    if (cell.content) {
      vis.card.visible = true;
      const fake: Card = {
        id: cell.content.cardId,
        color: cell.content.color,
        rank: cell.content.rank,
      };
      const tex = this.cardTexture(fake, cell.content.color);
      const mat = vis.card.material as THREE.MeshStandardMaterial;
      if (tex) {
        mat.map = tex;
        // 轻自发光：自然光下仍清晰，不过曝
        mat.emissiveMap = tex;
        mat.opacity = 1;
        mat.roughness = 0.4;
        mat.metalness = 0.03;
        mat.needsUpdate = true;
      }
      mat.emissive = new THREE.Color(0xffffff);
      mat.emissiveIntensity = 0.18;
      if (cell.content.owner === 'anchor') {
        mat.emissive = new THREE.Color(0xffe080);
        mat.emissiveIntensity = 0.28;
      }
      if (cell.content.polluted) {
        mat.emissive = new THREE.Color(0xd080ff);
        mat.emissiveIntensity = 0.3;
      }
      if (cell.content.owner === 'enemy') {
        mat.emissive = new THREE.Color(0xff9080);
        mat.emissiveIntensity = 0.22;
      }
      vis.base.visible = false;
      vis.ink.visible = true;
      (vis.ink.material as THREE.MeshBasicMaterial).opacity = 1;
      vis.shadow.visible = true;
      (vis.shadow.material as THREE.MeshBasicMaterial).opacity = 0.28;
      if (isHover || isLegal) {
        mat.emissiveIntensity = Math.min(0.4, mat.emissiveIntensity + 0.12);
      }
    } else {
      vis.card.visible = false;
      vis.ink.visible = false;
      vis.shadow.visible = false;
      vis.base.visible = true;
      let mat = this.emptyMats.void;
      if ((cell.sealedTurns ?? 0) > 0) mat = this.emptyMats.sealed;
      else if (!cell.active) {
        const expand =
          game.mapMode === 'frontier' &&
          game.isExpandTarget(cell.row, cell.col);
        mat = expand ? this.emptyMats.frontier : this.emptyMats.void;
      } else if (cell.puzzleTarget || game.isPuzzle) {
        mat = cell.puzzleTarget ? this.emptyMats.puzzle : this.emptyMats.void;
      } else {
        mat = this.emptyMats.empty;
      }
      vis.base.material = mat;
      // legal / hover：呼吸高亮（纯表现，不改规则）
      if (isLegal || isHover) {
        const m = (mat as THREE.MeshStandardMaterial).clone();
        const pulse = 0.35 + Math.sin(this.pulseT * 3.2) * 0.12;
        m.emissive = new THREE.Color(isHover ? 0x6ee7ff : 0xfcbf49);
        m.emissiveIntensity = isHover ? 0.55 + pulse * 0.25 : 0.32 + pulse;
        vis.base.material = m;
      } else if (cell.puzzleTarget && !cell.content) {
        // 剪影槽：更活泼的呼吸（动漫感）
        const m = (mat as THREE.MeshStandardMaterial).clone();
        m.emissiveIntensity = 0.18 + Math.sin(this.pulseT * 2.4) * 0.12;
        vis.base.material = m;
      }
    }

    // 高亮环
    const ringMat = vis.ring.material as THREE.MeshBasicMaterial;
    if (isPreview) {
      vis.ring.visible = true;
      ringMat.map = highlightRingTexture('#e74c3c');
      ringMat.opacity = 0.85 + Math.sin(this.pulseT * 6) * 0.15;
      // 威胁角标
      vis.badge.visible = true;
      const bmat = vis.badge.material as THREE.MeshBasicMaterial;
      bmat.map = threatIconTexture(this.previewTarget!.id);
      bmat.opacity = 1;
      bmat.needsUpdate = true;
    } else if (isThreat) {
      vis.ring.visible = true;
      ringMat.map = highlightRingTexture('#f0c040');
      ringMat.opacity = 1;
      vis.badge.visible = true;
      const bmat = vis.badge.material as THREE.MeshBasicMaterial;
      bmat.map = threatIconTexture(this.threatTarget!.id);
      bmat.opacity = 1;
    } else if (isHover && isLegal) {
      vis.ring.visible = true;
      ringMat.map = highlightRingTexture('#6ee7ff');
      ringMat.opacity = 0.9;
      vis.badge.visible = false;
    } else if (isLegal) {
      vis.ring.visible = true;
      ringMat.map = highlightRingTexture('#fcbf49');
      ringMat.opacity = 0.45 + Math.sin(this.pulseT * 4) * 0.15;
      vis.badge.visible = false;
    } else {
      vis.ring.visible = false;
      vis.badge.visible = false;
    }
    ringMat.needsUpdate = true;
  }

  update(dt: number, game: BoardGame) {
    this.pulseT += dt;
    // 合法格/剪影空格呼吸：定时轻量同步（纯表现）
    if (
      this.legal.size ||
      this.previewTarget ||
      this.hover ||
      game.isPuzzle
    ) {
      // 降频：约 12fps 足够呼吸感
      if (Math.floor(this.pulseT * 12) !== Math.floor((this.pulseT - dt) * 12)) {
        this.sync(game);
      }
    }
  }

  /** 屏幕坐标 → 格 */
  pick(
    clientX: number,
    clientY: number,
    camera: THREE.Camera,
    dom: HTMLElement,
  ): { row: number; col: number } | null {
    const rect = dom.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    for (const h of hits) {
      const ud = h.object.userData as { row?: number; col?: number };
      if (ud.row != null && ud.col != null) return { row: ud.row, col: ud.col };
    }
    return null;
  }

  /** 落子脉冲 */
  pulseCell(row: number, col: number) {
    const vis = this.cells[row]?.[col];
    if (!vis) return;
    const start = performance.now();
    const baseY = vis.root.position.y;
    const tick = () => {
      const t = (performance.now() - start) / 280;
      if (t >= 1) {
        vis.root.position.y = baseY;
        vis.root.scale.setScalar(1);
        return;
      }
      const s = 1 + Math.sin(t * Math.PI) * 0.12;
      vis.root.scale.setScalar(s);
      vis.root.position.y = baseY + Math.sin(t * Math.PI) * 0.08;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /** 产粮：有效格轻跳 */
  pulseIncome(game: BoardGame) {
    for (const row of game.board) {
      for (const cell of row) {
        if (cell.content?.owner === 'player' && !cell.content.polluted) {
          this.pulseCell(cell.row, cell.col);
        }
      }
    }
  }
}
