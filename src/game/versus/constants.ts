import { TUNABLE } from '../constants';

/** 对战数值：单一读取入口 */
export function versusConfig() {
  return TUNABLE.versus;
}

export type VersusConfig = ReturnType<typeof versusConfig>;
