export interface JokerDef {
  id: string;
  name: string;
  desc: string;
}

export const JOKER_DEFS: Record<string, JokerDef> = {
  J01: { id: 'J01', name: '配色师', desc: '同色连通≥2 时 +15 分' },
  J02: { id: 'J02', name: '回声号角', desc: '同图案连通≥2 时 +10 分' },
  J03: { id: 'J03', name: '终章鼓手', desc: 'UNO 成功放置时 +80 分' },
  J04: { id: 'J04', name: '链长', desc: '（未启用）' },
  J05: { id: 'J05', name: '暖色票', desc: '（未启用）红/黄 +10' },
  J06: { id: 'J06', name: '冷色票', desc: '（未启用）蓝/绿 +10' },
  J07: { id: 'J07', name: '万能宠儿', desc: '（未启用）万能类' },
  J08: { id: 'J08', name: '稳桌', desc: '（未启用）' },
};
