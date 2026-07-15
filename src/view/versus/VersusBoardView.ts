/**
 * 对战专用棋盘视图（硬约束 H4）
 * M2：据点底色 + 角标
 */
import * as THREE from 'three';
import type { VersusGame } from '../../game/versus/VersusGame';
import type {
  VersusCell,
  VersusPlayerId,
  VersusTileKind,
} from '../../game/versus/types';
import type { Card, Color } from '../../game/types';
import { cropCardCanvasSync, faceIdForCard } from '../unoAtlas';
import { cellEmptyTexture, highlightRingTexture } from '../proceduralTextures';

type CellVisual = {
  root: THREE.Group;
  base: THREE.Mesh;
  tileIcon: THREE.Mesh;
  card: THREE.Mesh;
  ring: THREE.Mesh;
  ownerRing: THREE.Mesh;
  row: number;
  col: number;
};

const OWNER_HEX: Record<VersusPlayerId, number> = {
  0: 0x4db8ff,
  1: 0xff4d6d,
};

const tileIconCache = new Map<string, THREE.CanvasTexture>();

function tileIconTexture(kind: VersusTileKind): THREE.CanvasTexture | null {
  if (kind === 'none') return null;
  const hit = tileIconCache.get(kind);
  if (hit) return hit;
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, s, s);

  if (kind === 'gold') {
    ctx.fillStyle = 'rgba(255, 200, 40, 0.95)';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1a1228';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#1a1228';
    ctx.font = `bold ${s * 0.42}px system-ui,sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('金', s / 2, s / 2 + 2);
  } else if (kind === 'turret') {
    ctx.fillStyle = 'rgba(90, 100, 120, 0.95)';
    roundRect(ctx, s * 0.12, s * 0.12, s * 0.76, s * 0.76, 16);
    ctx.fill();
    ctx.strokeStyle = '#1a1228';
    ctx.lineWidth = 6;
    roundRect(ctx, s * 0.12, s * 0.12, s * 0.76, s * 0.76, 16);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${s * 0.36}px system-ui,sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('炮', s / 2, s / 2 + 2);
  } else if (kind === 'mega') {
    const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s * 0.45);
    g.addColorStop(0, '#fff3a0');
    g.addColorStop(0.5, '#ffc107');
    g.addColorStop(1, '#e68900');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
      const r = s * 0.42;
      const x = s / 2 + Math.cos(a) * r;
      const y = s / 2 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1a1228';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#1a1228';
    ctx.font = `bold ${s * 0.28}px system-ui,sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('大', s / 2, s / 2 + 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tileIconCache.set(kind, tex);
  return tex;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class VersusBoardView {
  readonly group = new THREE.Group();
  private cells: CellVisual[][] = [];
  private rows = 0;
  private cols = 0;
  private cellW = 0.55;
  private cellH = 0.78;
  private gap = 0.06;
  boardSpanX = 5.5;
  boardSpanZ = 5.5;
  private panX = 0;
  private panZ = 0;
  onPanChange: ((x: number, z: number) => void) | null = null;
  private texCache = new Map<string, THREE.CanvasTexture>();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pickables: THREE.Object3D[] = [];
  private hover: { row: number; col: number } | null = null;
  private legal = new Set<string>();
  /** place = 青高亮；fire = 红高亮 */
  private legalMode: 'place' | 'fire' = 'place';
  private pulseT = 0;
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private spawnMarks = new Set<string>();
  /** 落子/命中缩放脉冲：key → 剩余强度 0–1 */
  private pulseMap = new Map<string, number>();
  /** 焦痕：key → 消失时间 performance.now */
  private scorchUntil = new Map<string, number>();
  /** 改色闪：key → { color, until } */
  private recolorFlash = new Map<
    string,
    { color: Color; until: number }
  >();

  private mats = {
    empty: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('empty'),
      transparent: true,
      opacity: 0.88,
      roughness: 0.88,
    }),
    spawn: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('frontier'),
      transparent: true,
      opacity: 0.95,
      roughness: 0.75,
      emissive: new THREE.Color(0x3a7a4a),
      emissiveIntensity: 0.35,
    }),
    gold: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('empty'),
      color: 0xffe08a,
      transparent: true,
      opacity: 0.95,
      roughness: 0.55,
      emissive: new THREE.Color(0xffaa00),
      emissiveIntensity: 0.28,
    }),
    turret: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('sealed'),
      color: 0xb0b8c8,
      transparent: true,
      opacity: 0.95,
      roughness: 0.65,
      emissive: new THREE.Color(0x445566),
      emissiveIntensity: 0.2,
    }),
    mega: new THREE.MeshStandardMaterial({
      map: cellEmptyTexture('empty'),
      color: 0xffd54a,
      transparent: true,
      opacity: 1,
      roughness: 0.4,
      metalness: 0.15,
      emissive: new THREE.Color(0xffc107),
      emissiveIntensity: 0.45,
    }),
  };

  private panLimit(): number {
    return Math.max(this.boardSpanX, this.boardSpanZ) * 0.55;
  }

  setPan(x: number, z: number) {
    const lim = this.panLimit();
    this.panX = Math.max(-lim, Math.min(lim, x));
    this.panZ = Math.max(-lim, Math.min(lim, z));
    this.group.position.set(0, 0.02, 0);
    this.onPanChange?.(this.panX, this.panZ);
  }

  panBy(dx: number, dz: number) {
    this.setPan(this.panX + dx, this.panZ + dz);
  }

  getPan() {
    return { x: this.panX, z: this.panZ };
  }

  cellLocalXZ(row: number, col: number) {
    const x =
      -this.boardSpanX / 2 + col * (this.cellW + this.gap) + this.cellW / 2;
    const z =
      -this.boardSpanZ / 2 + row * (this.cellH + this.gap) + this.cellH / 2;
    return { x, z };
  }

  focusCell(row: number, col: number) {
    if (row < 0 || col < 0 || row >= this.rows || col >= this.cols) {
      this.setPan(0, 0);
      return;
    }
    const { x, z } = this.cellLocalXZ(row, col);
    this.setPan(-x, -z);
  }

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

  pickCell(
    clientX: number,
    clientY: number,
    camera: THREE.Camera,
    canvas: HTMLElement,
  ): { row: number; col: number } | null {
    const rect = canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    const h = hits[0];
    if (!h) return null;
    const ud = h.object.userData as { row?: number; col?: number };
    if (ud.row == null || ud.col == null) return null;
    return { row: ud.row, col: ud.col };
  }

  setLegal(
    cells: { row: number; col: number }[],
    mode: 'place' | 'fire' = 'place',
  ) {
    this.legal = new Set(cells.map((p) => `${p.row},${p.col}`));
    this.legalMode = mode;
  }

  setHover(row: number | null, col: number | null) {
    this.hover = row != null && col != null ? { row, col } : null;
  }

  pulseCell(row: number, col: number, strength = 0.25) {
    this.pulseMap.set(`${row},${col}`, Math.max(strength, 0.12));
  }

  markScorch(row: number, col: number, durationMs = 800) {
    this.scorchUntil.set(`${row},${col}`, performance.now() + durationMs);
  }

  flashRecolor(row: number, col: number, color: Color, durationMs = 450) {
    this.recolorFlash.set(`${row},${col}`, {
      color,
      until: performance.now() + durationMs,
    });
  }

  /** DOM 碎裂粒子（相对棋盘格中心屏幕位置由 main 可扩展；此处用世界组本地粒子） */
  spawnShatterBurst(row: number, col: number) {
    const vis = this.cells[row]?.[col];
    if (!vis) return;
    const colors = [0xff6b4a, 0xffd24a, 0xffffff, 0xff4d6d];
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(this.cellW * 0.08, this.cellH * 0.1),
        new THREE.MeshBasicMaterial({
          color: colors[i % colors.length],
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(
        (Math.random() - 0.5) * this.cellW * 0.3,
        0.06,
        (Math.random() - 0.5) * this.cellH * 0.3,
      );
      vis.root.add(mesh);
      const vx = (Math.random() - 0.5) * 1.2;
      const vz = (Math.random() - 0.5) * 1.2;
      const t0 = performance.now();
      const life = 350 + Math.random() * 200;
      const tick = () => {
        const u = (performance.now() - t0) / life;
        if (u >= 1) {
          vis.root.remove(mesh);
          (mesh.material as THREE.Material).dispose();
          mesh.geometry.dispose();
          return;
        }
        mesh.position.x += vx * 0.016;
        mesh.position.z += vz * 0.016;
        mesh.position.y += 0.012 * (1 - u);
        (mesh.material as THREE.MeshBasicMaterial).opacity = 1 - u;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }

  private baseMatFor(
    r: number,
    c: number,
    kind: VersusTileKind,
  ): THREE.MeshStandardMaterial {
    if (this.spawnMarks.has(`${r},${c}`)) return this.mats.spawn;
    if (kind === 'gold') return this.mats.gold;
    if (kind === 'turret') return this.mats.turret;
    if (kind === 'mega') return this.mats.mega;
    return this.mats.empty;
  }

  rebuild(game: VersusGame) {
    while (this.group.children.length) {
      this.group.remove(this.group.children[0]!);
    }
    this.cells = [];
    this.pickables = [];
    this.rows = game.board.length;
    this.cols = game.board[0]?.length ?? 0;

    const sp = game.getPublicState().spawn;
    this.spawnMarks = new Set([
      `${sp[0].row},${sp[0].col}`,
      `${sp[1].row},${sp[1].col}`,
    ]);

    const TARGET_SPAN = this.cols >= 9 ? 5.9 : 4.6;
    const aspect = 63 / 88;
    const gapRatio = 0.1;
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

        const kind = game.board[r]![c]!.tileKind;
        const base = new THREE.Mesh(
          new THREE.PlaneGeometry(this.cellW, this.cellH),
          this.baseMatFor(r, c, kind),
        );
        base.rotation.x = -Math.PI / 2;
        base.userData = { row: r, col: c };
        root.add(base);

        const tileIcon = new THREE.Mesh(
          new THREE.PlaneGeometry(this.cellW * 0.42, this.cellW * 0.42),
          new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        );
        tileIcon.rotation.x = -Math.PI / 2;
        tileIcon.position.set(
          -this.cellW * 0.28,
          0.028,
          -this.cellH * 0.3,
        );
        tileIcon.visible = false;
        root.add(tileIcon);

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
        card.userData = { row: r, col: c };
        root.add(card);

        const ring = new THREE.Mesh(
          new THREE.PlaneGeometry(this.cellW * 1.12, this.cellH * 1.12),
          new THREE.MeshBasicMaterial({
            map: highlightRingTexture('#6ee7ff'),
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        );
        ring.userData.ringKind = 'legal';
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.025;
        ring.visible = false;
        root.add(ring);

        const ownerRing = new THREE.Mesh(
          new THREE.PlaneGeometry(this.cellW * 1.06, this.cellH * 1.06),
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
        );
        ownerRing.rotation.x = -Math.PI / 2;
        ownerRing.position.y = 0.022;
        ownerRing.visible = false;
        root.add(ownerRing);

        this.group.add(root);
        this.pickables.push(base, card);
        row.push({
          root,
          base,
          tileIcon,
          card,
          ring,
          ownerRing,
          row: r,
          col: c,
        });
      }
      this.cells.push(row);
    }

    this.group.position.set(0, 0.02, 0);
    this.onPanChange?.(this.panX, this.panZ);
    this.sync(game);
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

  sync(game: VersusGame) {
    if (
      game.board.length !== this.rows ||
      game.board[0]?.length !== this.cols
    ) {
      this.rebuild(game);
      return;
    }

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        this.applyCell(this.cells[r]![c]!, game.board[r]![c]!);
      }
    }
  }

  private applyCell(vis: CellVisual, cell: VersusCell) {
    const key = `${vis.row},${vis.col}`;
    const isLegal = this.legal.has(key);
    const isHover =
      this.hover?.row === vis.row && this.hover?.col === vis.col;

    // 底材质随据点
    vis.base.material = this.baseMatFor(vis.row, vis.col, cell.tileKind);

    // 据点角标（有牌时仍显示，略透明）；炮塔显示弹药
    const iconTex = tileIconTexture(cell.tileKind);
    const im = vis.tileIcon.material as THREE.MeshBasicMaterial;
    if (iconTex) {
      im.map = iconTex;
      im.opacity = cell.content ? 0.55 : 0.95;
      im.needsUpdate = true;
      vis.tileIcon.visible = true;
    } else {
      vis.tileIcon.visible = false;
      im.opacity = 0;
    }


    const now = performance.now();
    const pulse = this.pulseMap.get(key) ?? 0;
    const scorch = this.scorchUntil.get(key);
    const recolor = this.recolorFlash.get(key);

    if (cell.content) {
      const cc = cell.content;
      const pseudo: Card = {
        id: cc.cardId,
        color: cc.color,
        rank: cc.rank,
      };
      const tex = this.cardTexture(pseudo, cc.color);
      const mat = vis.card.material as THREE.MeshStandardMaterial;
      if (tex) {
        mat.map = tex;
        mat.opacity = 1;
        mat.needsUpdate = true;
      }
      vis.card.visible = true;
      vis.ownerRing.visible = true;
      const om = vis.ownerRing.material as THREE.MeshBasicMaterial;
      if (recolor && recolor.until > now) {
        const hex =
          recolor.color === 'red'
            ? 0xff4d6d
            : recolor.color === 'yellow'
              ? 0xffd24a
              : recolor.color === 'green'
                ? 0x3dd68c
                : 0x4db8ff;
        om.color.setHex(hex);
        om.opacity = 0.75;
      } else {
        om.color.setHex(OWNER_HEX[cc.owner]);
        om.opacity = 0.35;
      }
    } else {
      vis.card.visible = false;
      (vis.card.material as THREE.MeshStandardMaterial).opacity = 0;
      vis.ownerRing.visible = false;
    }

    // 脉冲缩放
    const s = 1 + pulse * 0.12;
    vis.root.scale.set(s, 1, s);

    // 焦痕：用高亮环橙色叠加（不改共享 material）
    const scorchActive = !!(scorch && scorch > now && !cell.content);

    const ring = vis.ring;
    const rm = ring.material as THREE.MeshBasicMaterial;
    if (isLegal) {
      ring.visible = true;
      const color = this.legalMode === 'fire' ? '#ff4d6d' : '#6ee7ff';
      if (!rm.map || rm.userData?.mode !== this.legalMode) {
        rm.map = highlightRingTexture(color);
        rm.userData = { mode: this.legalMode };
        rm.needsUpdate = true;
      }
      rm.opacity = isHover ? 0.98 : 0.55 + Math.sin(this.pulseT * 4) * 0.15;
    } else if (scorchActive) {
      ring.visible = true;
      if (rm.userData?.mode !== 'scorch') {
        rm.map = highlightRingTexture('#ff8800');
        rm.userData = { mode: 'scorch' };
        rm.needsUpdate = true;
      }
      const left = scorch! - now;
      rm.opacity = Math.max(0.15, 0.7 * (left / 800));
    } else if (
      isHover &&
      (this.legalMode === 'fire' ? !!cell.content : !cell.content)
    ) {
      ring.visible = true;
      rm.opacity = 0.25;
    } else {
      ring.visible = false;
      rm.opacity = 0;
    }
  }

  update(dt: number, game: VersusGame) {
    this.pulseT += dt;
    // 衰减脉冲
    for (const [k, v] of [...this.pulseMap.entries()]) {
      const nv = v - dt * 2.8;
      if (nv <= 0.02) this.pulseMap.delete(k);
      else this.pulseMap.set(k, nv);
    }
    const now = performance.now();
    for (const [k, t] of [...this.scorchUntil.entries()]) {
      if (t <= now) this.scorchUntil.delete(k);
    }
    for (const [k, f] of [...this.recolorFlash.entries()]) {
      if (f.until <= now) this.recolorFlash.delete(k);
    }
    this.sync(game);
  }
}
