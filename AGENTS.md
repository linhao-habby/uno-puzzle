# Agent 说明

## 三模式（强制）

本项目 **三种互斥模式**，见 `docs/00-双模式声明.md`：

1. **`puzzle` 拼图** → `docs/08-拼图模式-今晚简版.md` · 入口 `index.html`（默认）  
2. **`campaign` 战役** → `docs/00-已锁定决策.md` 及边疆/敌人/算分  
3. **`versus` 对战** → `docs/08-对战模式.md` · 入口 **`index-versus.html`**  

回答或实现前先写：`【模式：puzzle / campaign / versus】`。  
**禁止**混用通关条件。

## 对战工程隔离

见 `docs/design/08-对战模式-开发计划.md` **§0.0 硬约束**。  
独立 `VersusGame` / `VersusHud` / `VersusBoardView`；**打破硬约束须用户确认**。

## 优先级

1. `docs/00-双模式声明.md`  
2. 当前模式的规则真源  
3. `docs/README.md`  
4. **禁止** `docs/legacy/*` 当现行规则  

## Notebook

- 棋盘：https://notebooklm.google.com/notebook/b3f24c16-ffe2-4aaf-9b97-4849b958448a  
- 工程：https://notebooklm.google.com/notebook/94978de0-fc1e-40d3-82e4-c6fd5cafa913  

## 技术栈

Three.js + WebGPU / WebGL 回退。
