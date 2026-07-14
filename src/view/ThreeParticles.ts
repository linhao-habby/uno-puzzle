/**
 * Three.js 场景内粒子（与棋盘同一世界坐标）
 */
import * as THREE from 'three';

interface Particle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

export class ThreeParticles {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];
  private geom: THREE.BufferGeometry;
  private mat: THREE.PointsMaterial;
  private points: THREE.Points;
  private max = 800;
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;

  constructor() {
    this.positions = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    this.sizes = new Float32Array(this.max);
    this.geom = new THREE.BufferGeometry();
    this.geom.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geom.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geom.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));
    this.mat = new THREE.PointsMaterial({
      size: 0.08,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geom, this.mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  private spawn(
    origin: THREE.Vector3,
    count: number,
    colorHex: number[],
    speed: number,
    life: number,
    upward = 0.4,
  ) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.max) this.particles.shift();
      const hex = colorHex[i % colorHex.length]!;
      const ang = Math.random() * Math.PI * 2;
      const elev = Math.random() * Math.PI * 0.45;
      const sp = speed * (0.5 + Math.random());
      this.particles.push({
        pos: origin.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 0.05, 0.05, (Math.random() - 0.5) * 0.05),
        ),
        vel: new THREE.Vector3(
          Math.cos(ang) * Math.cos(elev) * sp,
          Math.sin(elev) * sp * upward + 0.3,
          Math.sin(ang) * Math.cos(elev) * sp,
        ),
        life,
        maxLife: life,
        size: 0.04 + Math.random() * 0.08,
        color: new THREE.Color(hex),
      });
    }
  }

  /** 占领分蓝白 */
  burstPlace(world: THREE.Vector3, power = 1) {
    const n = Math.min(28, 8 + Math.floor(power));
    this.spawn(world, n, [0x009dff, 0x7bdff2, 0xffffff], 1.4, 0.7, 0.6);
  }

  /** 产粮金：从多点汇向 Score 方向（向上前方） */
  streamIncome(fromCells: THREE.Vector3[], scoreHint: THREE.Vector3) {
    for (const from of fromCells) {
      const n = 4;
      for (let i = 0; i < n; i++) {
        if (this.particles.length >= this.max) this.particles.shift();
        const dir = scoreHint.clone().sub(from).normalize();
        const jitter = new THREE.Vector3(
          (Math.random() - 0.5) * 0.4,
          Math.random() * 0.3,
          (Math.random() - 0.5) * 0.4,
        );
        this.particles.push({
          pos: from.clone().add(new THREE.Vector3(0, 0.08, 0)),
          vel: dir.multiplyScalar(1.2 + Math.random() * 0.6).add(jitter.multiplyScalar(0.3)),
          life: 0.55 + Math.random() * 0.25,
          maxLife: 0.7,
          size: 0.06 + Math.random() * 0.04,
          color: new THREE.Color(0xf0c040),
        });
      }
    }
  }

  /** E1 砸入红尘 */
  threatSlam(world: THREE.Vector3) {
    this.spawn(world, 36, [0xc0392b, 0xe74c3c, 0xf39c12, 0xffffff], 2.2, 0.85, 0.35);
  }

  /** E2 蓝锁碎屑 */
  threatLock(world: THREE.Vector3) {
    this.spawn(world, 22, [0x2980b9, 0x5dade2, 0xffffff], 1.3, 0.75, 0.2);
  }

  /** E3 毒雾紫 */
  threatPoison(world: THREE.Vector3) {
    this.spawn(world, 26, [0x8e44ad, 0xbb8fce, 0x1abc9c], 0.9, 1.1, 0.9);
  }

  /** E4 塌陷灰 */
  threatPit(world: THREE.Vector3) {
    this.spawn(world, 20, [0x5d6d7e, 0x2c3e50, 0x95a5a6], 1.0, 0.8, -0.2);
  }

  uno(world: THREE.Vector3) {
    this.spawn(world, 40, [0xf0c040, 0xffe08a, 0xffffff], 2.5, 0.9, 0.7);
  }

  update(dt: number) {
    const g = 1.8;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= g * dt * 0.35;
      p.pos.addScaledVector(p.vel, dt);
    }
    // 写 buffer
    const n = this.particles.length;
    for (let i = 0; i < this.max; i++) {
      if (i < n) {
        const p = this.particles[i]!;
        const t = p.life / p.maxLife;
        this.positions[i * 3] = p.pos.x;
        this.positions[i * 3 + 1] = p.pos.y;
        this.positions[i * 3 + 2] = p.pos.z;
        this.colors[i * 3] = p.color.r * t;
        this.colors[i * 3 + 1] = p.color.g * t;
        this.colors[i * 3 + 2] = p.color.b * t;
        this.sizes[i] = p.size * (0.5 + t);
      } else {
        this.positions[i * 3 + 1] = -999;
      }
    }
    const posAttr = this.geom.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.geom.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.geom.setDrawRange(0, n);
  }
}
