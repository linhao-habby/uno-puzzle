/**
 * DOM 牌面：优先正式 UNO 图集，否则临时占位样式
 * 供 VersusHud 使用（拼图 Hud 可后续迁入）
 */
import type { Card, Color } from '../game/types';
import {
  atlasCssForCard,
  hasAtlasFace,
  loadAtlasImage,
} from '../view/unoAtlas';

export function applyAtlasStyle(
  el: HTMLElement,
  styles: Record<string, string>,
) {
  el.style.backgroundImage = styles.backgroundImage ?? '';
  el.style.backgroundRepeat = styles.backgroundRepeat ?? 'no-repeat';
  el.style.backgroundSize = styles.backgroundSize ?? '100% 100%';
  el.style.backgroundPosition = styles.backgroundPosition ?? 'center';
  if (styles.backgroundColor) {
    el.style.backgroundColor = styles.backgroundColor;
  } else {
    el.style.backgroundColor = '';
  }
}

/**
 * 挂载牌面背景；返回是否使用了正式图集
 */
export function applyCardFace(
  el: HTMLElement,
  card: Card,
  currentColor?: Color | null,
): boolean {
  const ok = hasAtlasFace(card, currentColor);
  const styles = atlasCssForCard(card, currentColor);
  applyAtlasStyle(el, styles);
  el.classList.toggle('has-face', ok);
  el.classList.toggle('temp-face', !ok);
  return ok;
}

/** 图集加载后回调（已加载则立即 resolve） */
export function whenCardFacesReady(): Promise<void> {
  return loadAtlasImage().then(() => undefined);
}
