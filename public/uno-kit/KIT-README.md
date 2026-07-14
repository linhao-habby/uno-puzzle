# UnoCardKit

3D 卡牌模板 + 2K 图集 + 实例化预览页，供 Habby 类 UNO 拓展玩法开发对接。

> IP：与 Mattel / UNO 合作项目内部资产，仅限项目组使用与对接分享。

---

## 包内容

| 路径 | 说明 |
|------|------|
| `card-overview.html` | 唯一牌面 / 完整 108 / Atlas 格子总览；右侧 Tweakpane 可微调 UV |
| `models/UnoCard.glb` | 卡牌 3D 模板（Front + Back + Border） |
| `models/UnoAtlas2K.png` | 2048×2048 卡面图集（与 glb 内嵌贴图一致，方便 2D/对照） |

---

## 快速预览

必须用本地 HTTP（不要 `file://` 直接打开）：

```bash
cd UnoCardKit
python3 -m http.server 8765
# 浏览器打开 http://localhost:8765/card-overview.html
```

- 左栏：模式切换、翻面、Outline、完整度清单  
- 右栏：Tuning（像素单位 UV 微调）  
- 拖拽旋转 · 滚轮缩放 · 右键平移  

---

## 模型约定

### 节点命名（glTF）

```
Card_Template                 # Empty 父节点
├── Card_Template_Front       # 正面 · UV 为整卡 0–1 · 用 instanceUV 采样图集
├── Card_Template_Back        # 背面 · UV 已烘焙到牌背格 · 全实例共用
└── Card_Template_Border      # 描边 outline · 纯色、无贴图
```

几何约：Front / Back ~256 tri，Border ~440 tri。薄片在 XZ 平面，厚度沿 Y。

### 材质

- Front / Back：同一张 2K 图集（PBR baseColor）  
- Border：黑色不透明  

---

## 图集 UV（实例化正面）

glTF 贴图为 `flipY = false`。  
**row 0 = 图集底行**（牌背 / 万能），与 `Card_Template_Back` 烘焙 UV（V ≈ 0.876）一致。

默认常数（2048 基准）：

```text
scaleU   = 0.077317    // 158.4 px
scaleV   = 0.122233    // 250.3 px
strideU  = 0.081806    // 167.54 px
strideV  = 0.126227    // 258.5 px
marginU  = 0.001552    // 3.1 px
marginV  = 0.001350    // 2.8 px
biasU    = 0
biasV    = 0
grid     = 13 列 × 8 行
```

公式（Front 顶点 `localUV ∈ [0,1]²`）：

```js
offsetU = marginU + col * strideU + biasU
offsetV = 1 - marginV - scaleV - row * strideV + biasV   // 注意 V 原点
atlasUV = localUV * vec2(scaleU, scaleV) + vec2(offsetU, offsetV)
```

`instanceUV` 建议：`vec4(scaleU, scaleV, offsetU, offsetV)`。

### 行内容（row0 = 底）

| row | 内容（col 从左到右） |
|-----|----------------------|
| 0 | 牌背, Wild×5, +4×5, Wild 空白 |
| 1 | 黄 1–9, 0, +2, skip |
| 2 | 黄 reverse, 红 1–9, 0, +2 |
| 3 | 红 skip/reverse, 蓝 1–9, 0 |
| 4 | 蓝 +2/skip/reverse, 绿 1–9 |
| 5 | 绿 0, +2, skip, reverse |
| 6–7 | 空 |

点数在图集内为 **1→9 顺序**（勿按双头数字误读成 1,5,3…）。

---

## 渲染建议（Three.js）

1. 加载 glb，**clone** 三个 geometry（勿污染模板）。  
2. 三个 `InstancedMesh`：Front / Back / Border，**同一套** `setMatrixAt`。  
3. 仅 Front 绑 `InstancedBufferAttribute` 的 `instanceUV`。  
4. Back 用烘焙 UV + 同一 atlas；Border 纯色。  
5. 关阴影即可；108 张 ≈ **3 draw call**。  

预览页用 `MeshBasicMaterial` + `onBeforeCompile` 注入 UV；正式项目可换 PBR / TSL。

### 标准 108 张

```
每色 25 张：0×1 + (1–9)×2 + skip×2 + reverse×2 + +2×2
× 4 色 = 100
+ Wild×4 + Wild+4×4 = 108
```

玩法唯一牌面约 **54**；图集有效格约 **64**（含牌背与 Wild/+4 美术变体）。  
重复点数共用同一 `instanceUV`，只改 `instanceMatrix`。

---

## 验收清单

- [ ] 唯一牌面：四色 0–9、功能牌、Wild / +4 齐全  
- [ ] 完整 108：数量 108，无大片黑块  
- [ ] Atlas 格子：底行 = 牌背与万能  
- [ ] 翻面：能看到 UNO 牌背  
- [ ] 绿/红等点数从左到右为 1…9  

---

## 版本

| 项 | 值 |
|----|-----|
| 模板 | `UnoCard.glb` |
| 图集 | 2048² PNG |
| 预览 | Three r170 + Tweakpane 4（CDN） |
| 校准 | UV V 原点按 glTF；bias 默认 0 |

问题或 UV 再校准：用 overview 右上角 **Copy params** 导出常数即可对齐。
