import * as THREE from 'three';
import WebGL from 'three/addons/capabilities/WebGL.js';

export type RendererKind = 'webgpu' | 'webgl';

export interface CreatedRenderer {
  renderer: THREE.WebGLRenderer; // 公共最小接口够用；WebGPU 也有 render/setSize
  kind: RendererKind;
  domElement: HTMLCanvasElement;
  init: () => Promise<void>;
}

/**
 * 优先 WebGPU，失败则 WebGL（docs 锁定）。
 * three r185: WebGPURenderer 为异步 init。
 */
export async function createRenderer(
  canvas: HTMLCanvasElement,
): Promise<{ renderer: THREE.WebGLRenderer | InstanceType<typeof import('three/webgpu').WebGPURenderer>; kind: RendererKind }> {
  // 动态尝试 WebGPU
  try {
    const nav = navigator as Navigator & { gpu?: unknown };
    if (nav.gpu) {
      const { WebGPURenderer } = await import('three/webgpu');
      const renderer = new WebGPURenderer({
        canvas,
        antialias: true,
        alpha: false,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(window.innerWidth, window.innerHeight);
      await renderer.init();
      console.info('[renderer] WebGPU');
      return { renderer, kind: 'webgpu' };
    }
  } catch (e) {
    console.warn('[renderer] WebGPU failed, fallback WebGL', e);
  }

  if (!WebGL.isWebGL2Available()) {
    throw new Error('No WebGPU or WebGL2 support');
  }

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  console.info('[renderer] WebGL');
  return { renderer, kind: 'webgl' };
}
