# UNO 拼图

UNO 棋盘填格 · 拼图 / 战役双模式

## 双模式（本项目固定两种）

| 模式 | 说明 | 规则文档 |
|------|------|----------|
| **`puzzle` 拼图** | 9×9 灰色剪影，限回合填满通关 | [`docs/08-拼图模式-今晚简版.md`](./docs/08-拼图模式-今晚简版.md) |
| **`campaign` 战役** | 边疆/铺格 + 产粮 + 敌人 + UNO | [`docs/00-已锁定决策.md`](./docs/00-已锁定决策.md) |

**总申明：** [`docs/00-双模式声明.md`](./docs/00-双模式声明.md)

```text
gameMode = 'puzzle' | 'campaign'   # 互斥
```

## 文档入口

[`docs/README.md`](./docs/README.md)

## Notebook

| 本 | URL |
|----|-----|
| uno棋盘版 | https://notebooklm.google.com/notebook/b3f24c16-ffe2-4aaf-9b97-4849b958448a |
| web 开发 | https://notebooklm.google.com/notebook/94978de0-fc1e-40d3-82e4-c6fd5cafa913 |

## 技术栈

Three.js + WebGPU（WebGL 回退）。见 `docs/00-技术栈.md`、`AGENTS.md`。

## 运行

```bash
npm install && npm run dev
```
