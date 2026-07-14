# UNO 触发与状态机（实现细则）

> 配合《小丑牌 × UNO 混合玩法规则》，专写 **剩最后一张** 时的交互与程序状态。

---

## 1. 设计目标（已按 00-已锁定决策 更新）

- 点 UNO → **奖励**（最后一张效果 ×2）。  
- 不点就出 → **允许**，效果 ×1，**无惩罚**。  
- 不自动 UNO；状态清晰。

---

## 2. 何时显示 UNO 按钮

**显示条件（同时满足）：**

1. 当前处于出牌阶段；  
2. `hand.count == 1`；  
3. 该最后一张 **当前可以合法打出**（与弃牌顶匹配，或为万能）；**或** 即使暂不合法也显示但禁用出牌（二选一，推荐：仅可合法出时按钮可点且可出）。

**推荐 UX：**

- 剩 1 张且 **可合法打出**：高亮 【UNO】，出牌按钮在未点 UNO 前锁定。  
- 剩 1 张但 **不可出**：显示灰态提示「无法打出，请摸牌/结束」。

**隐藏条件：**

- `hand.count != 1`  
- 出牌阶段结束  
- 已打出最后一张  

---

## 3. 状态枚举

```text
UnoState:
  None          # 手牌不是 1 张
  Pending       # 剩 1 张，尚未点 UNO
  Armed         # 已点 UNO，允许打出最后一张，multiplier=2
  ResolvedOK    # 已以 UNO 成功打出
  ResolvedFail  # 已以未 UNO 打出（或等价失败）
```

---

## 4. 转移表

| 当前状态 | 事件 | 下一状态 | 副作用 |
|----------|------|----------|--------|
| None | 出牌后 hand==1 且可出 | Pending | 显示 UNO UI |
| None | 出牌后 hand==1 且不可出 | Pending（不可出） | 提示摸牌；multiplier 不适用 |
| Pending | 点击 UNO | Armed | `uno_active=true`, `last_mult=2` |
| Pending | 强行打出（锁定开放） | ResolvedFail | 结算 ×1；**无** draw bonus |
| Pending | 摸牌后 hand>1 | None | 隐藏 UNO |
| Pending | 摸牌后 hand==1 仍可出 | Pending | 保持 |
| Armed | 打出最后一张 | ResolvedOK | 按 ×2 结算该牌；bonus 不加 |
| Armed | 取消 UNO（若允许） | Pending | `uno_active=false`, `last_mult=1` |
| * | 回合结束清理 | None | 保留 `next_draw_bonus` 到下回合抽牌 |

---

## 5. 伪代码

```text
function onCardPlayed(card):
  resolveCard(card, mult=1)  # 非最后一张逻辑见主规则
  updateDiscardTop(card)
  if hand.count == 1:
    unoState = Pending
    showUnoButton()
    lockPlayLastUnlessArmed()
  else if hand.count == 0:
    # 不应在未走 UNO 流程时出现 0；若从 2 张直接出到 0 也不行
    endPlayPhase()

function onUnoButton():
  require unoState == Pending
  unoState = Armed
  last_mult = 2
  unlockPlayLast()

function onPlayLast(card):
  require hand.count == 1 and card == hand[0]
  if unoState == Armed:
    resolveCard(card, mult=2)
    unoState = ResolvedOK
    next_draw_bonus += 0
  else:
    // 锁定：允许强行出，无惩罚
    resolveCard(card, mult=1)
    unoState = ResolvedFail
  hand.clear()
  endPlayPhase()

function onRoundDraw():
  n = base_draw  // 锁定 8；无 fail 加抽
  draw(n)
```

---

## 6. UI 文案建议

| 情境 | 文案 |
|------|------|
| Pending | 「最后一张！点击 UNO 可使效果翻倍」 |
| Armed | 「UNO！打出最后一张（效果 ×2）」 |
| 强行出 | 「不喊 UNO 打出：不翻倍，下回合多抽 2 张」 |
| 惩罚将生效 | 「下回合抽牌 +2」 |
| 成功 | 「UNO！效果翻倍」 |

---

## 7. 测试用例清单

1. 2 张手牌，打出 1 张后出现 UNO，点 UNO 再出 → ×2，下回合不 +2。  
2. 同上，强行出 → ×1，下回合 +2。  
3. 剩 1 张不匹配 → 摸到可出后仍要 UNO。  
4. 剩 1 张时摸到牌变 2 张 → UNO UI 消失。  
5. 连续两回合未 UNO → 第二回合只受「上一回合」一次 +2，不叠成永久（每次成功结算后清零）。  
6. 最后一张带功能效果 → 仅自身效果 ×2，不双倍整链历史分。  
7. 点 UNO 后取消（若有）→ 恢复 Pending，不能享受 ×2。  

---

## 8. 配置项

```yaml
uno:
  require_button_before_last: false
  allow_force_play_without_uno: true
  success_multiplier: 2
  fail_next_draw_bonus: 0            # 锁定：无惩罚
  fail_still_scores: true
```

---

*与主规则文档同步版本：v0.1*
