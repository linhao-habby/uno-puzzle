# NotebookLM 索引

本项目多笔记本 **职责分离**。本地 `docs/` 与 **uno棋盘版** 对齐（2026-07-13 收束）。

---

## 1. 开发指导（工程）

| 项 | 内容 |
|----|------|
| 名称 | web开发笔记本 |
| ID | `94978de0-fc1e-40d3-82e4-c6fd5cafa913` |
| URL | https://notebooklm.google.com/notebook/94978de0-fc1e-40d3-82e4-c6fd5cafa913 |
| 用途 | Vite / Three / WebGPU / 工程实现 |

---

## 2. 棋盘专项（规则主源 · 与 docs 同步）

| 项 | 内容 |
|----|------|
| 名称 | **uno棋盘版** |
| ID | `b3f24c16-ffe2-4aaf-9b97-4849b958448a` |
| URL | https://notebooklm.google.com/notebook/b3f24c16-ffe2-4aaf-9b97-4849b958448a |
| 用途 | 现行 Demo 5×5、产粮、敌人 C、边疆 9×9 设计、表现规格、总制作清单 |
| 本地 | 本目录 `docs/`（见 README.md） |

---

## 3. 玩法总册（历史/宽域）

| 项 | 内容 |
|----|------|
| 名称 | UNO |
| ID | `99b1e6e6-38eb-4496-ac4b-0d7cb68a758d` |
| URL | https://notebooklm.google.com/notebook/99b1e6e6-38eb-4496-ac4b-0d7cb68a758d |
| 说明 | 早期同步本；**冲突时以 uno棋盘版 + docs/00-已锁定决策 为准** |

---

## 4. 竞品手感

| 项 | 内容 |
|----|------|
| 名称 | 小丑牌 |
| ID | `75878377-475d-47a9-8644-255e483ae399` |
| URL | https://notebooklm.google.com/notebook/75878377-475d-47a9-8644-255e483ae399 |
| 用途 | Balatro Juice 参考，非本游戏规则源 |

---

## 5. 查询决策树

```
工程 / Three / WebGPU → web开发笔记本
棋盘规则 / 敌人 / 产粮 / 边疆设计 → uno棋盘版 或 docs/
手感参考 → 小丑牌笔记本
经典 UNO 原文 → docs/legacy/01-…
```

---

## 6. Agent 硬性

```
1. 规则拍板 → docs/00-已锁定决策.md
2. 分层协议 → docs/00-顾问协议-产品分层.md
3. 棋盘专项 → Notebook b3f24c16-… 或 docs/
4. 工程 → Notebook 94978de0-…
5. 渲染 → Three.js + WebGPU，WebGL 回退
```
