import * as THREE from 'three';
import { BoardView } from './BoardView';
import { ThreeParticles } from './ThreeParticles';
import type { BoardGame } from '../game/BoardGame';

/**
 * 动漫感桌面：高饱和、明快、略卡通的「动画剧场灯」
 * 纯表现，不改玩法
 */
export class TableScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly boardView = new BoardView();
  readonly particles = new ThreeParticles();
  /** 桌面+棋盘世界根：拖拽 pan 时整体平移，不「钉」在屏幕上 */
  private readonly worldRoot = new THREE.Group();
  private felt: THREE.Mesh;
  private wood: THREE.Mesh;
  private cloth: THREE.Mesh;
  private bgMesh: THREE.Mesh;

  constructor(aspect: number) {
    // 透明清，让 CSS 动漫渐变露出来
    this.scene.background = null;
    this.camera = new THREE.PerspectiveCamera(36, aspect, 0.1, 100);

    // 剧场式：亮、干净、有颜色层次
    this.scene.add(new THREE.HemisphereLight(0xfff0d8, 0x5a9a78, 1.2));
    const key = new THREE.DirectionalLight(0xfff6e8, 1.25);
    key.position.set(3, 15, 6);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffcce8, 0.45);
    fill.position.set(-5, 5, 4);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0x9ef0ff, 0.4);
    rim.position.set(-2, 8, -6);
    this.scene.add(rim);
    this.scene.add(new THREE.AmbientLight(0xfff5ee, 0.65));
    const spark = new THREE.PointLight(0xffe08a, 0.55, 16, 2);
    spark.position.set(0, 2.8, 0.8);
    this.scene.add(spark);

    // 远景天空球：相机跟随，始终当「环境」而不是台面
    const bgTex = makeAnimeSkyTexture();
    this.bgMesh = new THREE.Mesh(
      new THREE.SphereGeometry(40, 32, 24),
      new THREE.MeshBasicMaterial({
        map: bgTex,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    this.scene.add(this.bgMesh);

    this.scene.add(this.worldRoot);

    const { colorMap, roughnessMap } = makeAnimeFeltMaps();
    this.felt = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.22, 80),
      new THREE.MeshStandardMaterial({
        map: colorMap,
        roughnessMap,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0,
      }),
    );
    this.felt.position.y = -0.18;
    this.worldRoot.add(this.felt);

    // 绒面铺满桌面半径，避免 0.9 圆边在透视下切出「诡异横线」
    this.cloth = new THREE.Mesh(
      new THREE.CircleGeometry(1, 96),
      new THREE.MeshStandardMaterial({
        map: colorMap,
        color: 0xffffff,
        roughness: 0.95,
        metalness: 0,
        emissive: new THREE.Color(0x1a6048),
        emissiveIntensity: 0.08,
      }),
    );
    this.cloth.rotation.x = -Math.PI / 2;
    this.cloth.position.y = -0.055;
    this.worldRoot.add(this.cloth);

    // 木边：贴桌外缘、低光泽，避免 torus 高光在台面中段扫出横线
    this.wood = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.08, 10, 96),
      new THREE.MeshStandardMaterial({
        color: 0xa86a32,
        roughness: 0.88,
        metalness: 0.02,
        emissive: new THREE.Color(0x2a1408),
        emissiveIntensity: 0.06,
      }),
    );
    this.wood.rotation.x = Math.PI / 2;
    this.wood.position.y = -0.07;
    this.worldRoot.add(this.wood);

    // 棋盘局部 y 抬高；XZ pan 由 worldRoot 承担（桌+牌一体）
    this.boardView.group.position.set(0, 0.02, 0);
    this.worldRoot.add(this.boardView.group);
    // 粒子用世界坐标写入，挂 scene 以免二次叠加 pan
    this.scene.add(this.particles.group);
    this.boardView.onPanChange = (x, z) => {
      this.worldRoot.position.set(x, 0, z);
    };
    this.fitCamera(5.5, 5.5);
  }

  fitCamera(spanX: number, spanZ: number) {
    const half = Math.max(spanX, spanZ) * 0.5;
    const tableR = half * 1.4 + 0.45;
    this.felt.geometry.dispose();
    this.felt.geometry = new THREE.CylinderGeometry(tableR, tableR, 0.22, 80);
    this.wood.geometry.dispose();
    // 木环完全在绒面外，不与台面相交
    this.wood.geometry = new THREE.TorusGeometry(tableR + 0.1, 0.08, 10, 96);
    this.cloth.geometry.dispose();
    this.cloth.geometry = new THREE.CircleGeometry(tableR * 0.995, 96);

    const height = half * 2.12 + 1.25;
    const back = half * 0.52 + 0.45;
    this.camera.position.set(0, height, back);
    this.camera.lookAt(0, 0, -half * 0.06);
    this.camera.updateProjectionMatrix();
  }

  bindBoard(game: BoardGame, resetPan = true) {
    this.boardView.rebuild(game);
    this.fitCamera(this.boardView.boardSpanX, this.boardView.boardSpanZ);
    if (resetPan) this.boardView.focusInitialCard(game);
  }

  setSize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.fov = h > 0 && w / h < 1.2 ? 40 : 34;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, game?: BoardGame) {
    this.particles.update(dt);
    if (game) this.boardView.update(dt, game);
    // 天空极慢转，一点点「活」
    this.bgMesh.rotation.y += dt * 0.012;
  }

  scoreWorldHint(): THREE.Vector3 {
    const s = Math.max(this.boardView.boardSpanX, this.boardView.boardSpanZ);
    const { x, z } = this.boardView.getPan();
    return new THREE.Vector3(x + s * 0.45, 1.0, z - s * 0.35);
  }
}

function makeAnimeSkyTexture(): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, '#7ec8ff');
  g.addColorStop(0.35, '#a8e6cf');
  g.addColorStop(0.55, '#ffeaa7');
  g.addColorStop(0.75, '#55c28a');
  g.addColorStop(1, '#1a6b4a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  // 卡通云团
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 12; i++) {
    const x = (i * 97) % s;
    const y = 40 + (i * 53) % 120;
    blob(ctx, x, y, 40 + (i % 5) * 8);
  }
  // 底部光斑
  ctx.fillStyle = 'rgba(255, 230, 120, 0.15)';
  ctx.beginPath();
  ctx.ellipse(s * 0.5, s * 0.72, s * 0.35, s * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.arc(x + r * 0.7, y + r * 0.1, r * 0.75, 0, Math.PI * 2);
  ctx.arc(x - r * 0.6, y + r * 0.15, r * 0.65, 0, Math.PI * 2);
  ctx.fill();
}

function makeAnimeFeltMaps(): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const s = 512;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(s * 0.5, s * 0.4, 20, s * 0.5, s * 0.5, s * 0.7);
  g.addColorStop(0, '#4ecf8e');
  g.addColorStop(0.5, '#2db87a');
  g.addColorStop(1, '#1f9a64');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  // 仅细点点，不要圆环（平铺后会变成「四个半圆」伪影）
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    ctx.fillStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.06})`;
    ctx.beginPath();
    ctx.arc(x, y, 1 + Math.random() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(1.8, 1.8);
  colorMap.colorSpace = THREE.SRGBColorSpace;

  const rc = document.createElement('canvas');
  rc.width = s;
  rc.height = s;
  const rctx = rc.getContext('2d')!;
  rctx.fillStyle = '#ddd';
  rctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 4000; i++) {
    const v = 160 + Math.floor(Math.random() * 70);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1.8, 1.8);
  return { colorMap, roughnessMap };
}
