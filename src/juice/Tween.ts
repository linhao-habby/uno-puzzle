export function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

export function wait(ms: number, speed = 1): Promise<void> {
  return new Promise((r) => setTimeout(r, ms / speed));
}

/** 数字滚动到目标 */
export function animateNumber(
  from: number,
  to: number,
  durationMs: number,
  onUpdate: (v: number) => void,
  speed = 1,
): Promise<void> {
  const dur = durationMs / speed;
  const t0 = performance.now();
  return new Promise((resolve) => {
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / dur);
      const e = easeOutCubic(u);
      onUpdate(from + (to - from) * e);
      if (u < 1) requestAnimationFrame(step);
      else {
        onUpdate(to);
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
}
