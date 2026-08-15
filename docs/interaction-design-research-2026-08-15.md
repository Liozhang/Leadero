# UI 与前端交互设计规范调研

> **日期**: 2026-08-15
> **目的**: 为 component-spec 补齐交互层规范依据；与 `design-systems-research-2026-08-15.md`（视觉层）配对。
> **方法**: 三路并行 —— 平台交互规范（HIG/M3/Fluent + NN/g 时间基准）、Web 交互模式实证（NN/g/APG/社区）、桌面工具惯例（VS Code/Linear/ChatGPT/Claude）。

---

## 1. 平台交互规范

### 1.1 交互时间基准（NN/g 三限制，量化硬底线）

| 阈值 | 含义 | 规则 |
|---|---|---|
| **100ms** | 感知即时上限 | hover 反馈、点击高亮、拖动跟随 ≤100ms |
| **1s** | 思维流保持 | 0.1–1s 无需进度指示；**>1s 必须给处理中指示** |
| **10s** | 注意力上限 | >10s 必须进度 + 预估 + **可中断** |

工程补充共识：loading 指示 <400ms 不显示（防闪烁），一旦显示保持 ≥500–600ms。

### 1.2 Apple HIG（交互要点）

- 反馈必须即时：拖动实时跟随、放置目标立即高亮、菜单无感知延迟
- 拖放：预览为半透明轻量表示；有效目标悬停高亮、无效目标否定反馈；Esc 可取消且无损返回；**要求完整键盘模式可达**
- 撤销哲学：**可轻松撤销的常见操作不弹确认框**；仅「不常见 + 不可逆」才 Alert；生成式 AI 章节另规定「不得自动化破坏性或难撤销的操作」
- 上下文菜单只含针对当前对象的操作；高频操作标注快捷键

### 1.3 Material Design 3（状态机）

- State layer 完整透明度：hover 8% / focus 10% / press 10% / pressed 12% / dragged 16%，颜色取组件内容色
- **状态可叠加**（focus+hover+selected 各自独立层），非互斥覆盖
- Disabled 不用状态层：整体降不透明度（容器 12%、内容 38%），**任何交互不产生状态变化**
- **selected ≠ activated**：selected = 用户持久选择（勾选条目）；activated = 当前导航位置。列表勾选用前者、导航高亮用后者，不得混用

### 1.4 Fluent 2 / Windows（键盘规范最完整）

- Tab 顺序 = 视觉/阅读顺序；**初始焦点严禁落在破坏性按钮**（官方例：邮件页不得初始聚焦删除）
- 方向键 = 复合控件内部导航，不跳出；单列 ↑↓、单行 ←→、多列四键
- 弹层循环：菜单打开 ↓ 到首项、↑ 到末项，末项 ↓ 循环回首项；**循环仅限弹层**
- 按键语义：Space=选择/执行、Enter=激活主命令、**Esc=取消瞬态 UI 并回滚其未提交更改（不退出页面/应用）**、Home/End=首末项、**F6/Shift+F6=窗格间循环**（多窗格桌面工具关键约定）
- 多选：Ctrl+点击切换单项、Shift+点击/方向键连续选择、Ctrl+A 全选
- Ctrl+字母=全局加速键（只配高频命令）、Alt+字母=窗格内访问键

### 1.5 流式界面交互特例（Teams streaming UX + Apple GenAI）

- 流式期间**不硬禁用输入框**：发送键置换为 Stop 按钮，停止后立即可改写重发
- 停止必须立即生效（后台 abort），已流出内容不改动的响应标记「不完整」
- 双阶段反馈：生成前「信息性更新」（如「正在检索文献…」），首个 token 到达后切换正文，二者不混用
- 平滑输出：缓冲 token 约 1.5–2s 后稳定节奏渲染（≤1 次/秒更新），避免逐 token 抖动
- 引用/反馈按钮仅最终消息呈现

---

## 2. Web 交互模式实证

### 2.1 表单校验

- **blur 时 inline 校验**为最优（经典眼动研究：完成速度最快、错误最少、满意度最高）；不在 keystroke 中报错、不只靠 submit 后报错
- 错误放字段旁；顶部汇总只能补充不能唯一；**不得用 tooltip/hover 承载错误**
- 文案：明确说「如何修」而非只命名问题；红色=错误配图标（色盲辅助）；只动画图标不动画文本
- **必填标记取舍（Caroline Jarrett）**：多数字段必填时，标「可选（optional）」而非标必填——例外才是用户需要的信息

### 2.2 反馈通道决策树（NN/g）

```
与用户当前输入相关？ → inline validation（必须行动才消除）
系统事件 + 需要行动  → 侵入式（dialog）
系统事件 + 仅告知    → 被动通道（toast / badge / popover）
持续状态            → indicator
```

- **错误绝不用 toast**（NN/g 实录：5s 消失的 toast 用户没看到，白等 5 分钟）；含可复制内容、需修复行动的错误用 inline 或持久 banner
- toast 时长：**5s 起 + 每词 ~500ms，上限 10s**；需 ARIA live region (polite)
- 位置远离焦点或有错过风险的 toast 应持久显示（WCAG 2.2.1）

### 2.3 加载状态

- 内容型区域（列表、聊天记录）用 **skeleton**；操作确认（按钮提交）用 **spinner + disabled**（ACM 2018 实证：skeleton 感知速度与易导航性均优）
- 乐观更新适用：失败概率低 + 幂等 + 无不可逆后果；失败恢复前状态 + 明确错误 + retry

### 2.4 空状态四分类

first use / no result / **error（不得与无数据混淆）** / cleared。NN/g 三准则：① 传达系统状态 ② 情境化学习线索 ③ **直达关键任务的 CTA**。绝不能先显示「No records」再被加载内容替换。

### 2.5 键盘与焦点（WAI-ARIA APG 硬规范）

- Dialog Modal：打开焦点入内 → Tab 循环 + 背景 inert → Esc 关闭 → **关闭后焦点返回调用元素**
- Command palette 共识（cmdk/kbar/Raycast）：⌘K 打开即聚焦输入、**重开清空 query**、空 query 显示最近命令、↑↓ wrap、Enter 执行、**Esc 分层退出**（有 query 先清 query）、hover 不抢键盘高亮
- 快捷键展示：`<kbd>` 键帽样式右对齐于菜单项；菜单内可见是主要发现渠道

### 2.6 列表交互

- 桌面多选事实标准：Shift=区间、Ctrl/Cmd=单项、Ctrl+A=全选（APG listbox）
- 批量操作条：≥1 项选中即出现，常显已选数量 + 清除选择
- 虚拟列表键盘导航：高亮项移出视区必须 scrollIntoView；用 `aria-activedescendant` 而非移动真实焦点

### 2.7 破坏性操作（NN/g 实证立场）

- **确认弹窗仅用于后果严重且不可逆**；常规删除不加确认（cry wolf 效应让弹窗失效）
- 首选**软删除 + toast 内 Undo**（Gmail 模式）
- 必须确认时：复述具体对象（名称/数量）、按钮写结果动词（不用 Yes/No）、不设默认焦点

---

## 3. 桌面工具惯例实证

### 3.1 快捷键体系

| 产品 | 做法 |
|---|---|
| VS Code | chord 序列键（Ctrl+K 前缀）扩展命名空间；`when` 子句限定上下文；用户绑定覆盖默认 |
| Linear | Cmd+K 面板是万能兜底——「每个动作可按名搜索」，忘记快捷键时的回退路径 |
| 展示惯例 | macOS 菜单项右侧 key equivalent 右对齐；空间不足时 tooltip 附加 |

### 3.2 上下文菜单

- 条目 ≤8–10 项（社区共识，非权威数字）；按语义分组加分隔线；**危险项置底、独立分组、红色**
- 右键与 ⋯ 菜单**同源**；仅 1–2 个动作时不收进菜单，直接展示按钮（NN/g：kebab 图标信息气味低）
- NN/g 警告：低显著度图标会被完全忽略；⋯ 不得用于非「动作」用途

### 3.3 面板布局持久化

- VS Code：侧栏/面板宽度全局持久化（不按工作区）、最小宽度硬编码（侧栏 ~170px）、重启恢复布局
- 无公开的「吸附宽度档位」规范——业界均为硬编码 min-width + 记忆上次值
- 键盘调整面板尺寸业界普遍未做（VS Code 8 年未关的 feature request）

### 3.4 长列表与表格（PatternFly 规则）

- 行内编辑：1–2 字段快速高频修改、保持列表上下文
- **侧面板是中间态**：比弹窗少打断、比行内多空间——研究类工具复杂编辑首选
- Actions on hover 折中方案：**主操作常显 + 次要操作 hover 展开**，⋯ 菜单兜底

### 3.5 AI 工具特有交互

| 专题 | 实证惯例 |
|---|---|
| 停止生成 | ChatGPT：发送↔停止**同位互换**（主流）；Claude 缺失该按钮曾被社区强烈要求补上；停止必须在任何工具调用阶段即时生效 |
| 流式期间输入 | 三种模式并存：①禁用（Plane）②**排队**（Claude「Queue」，当前回复结束后自动发送）③**插话 steer**（Claude mid-conversation system message） |
| 消息操作 | 桌面 hover 显示于消息下方；copy 全量消息、retry/regenerate 仅最后一条 AI 回复（ChatGPT 移除 retry 曾引发社区反弹） |
| 会话管理 | hover ⋯ 菜单（Rename/Archive/Delete）；**滑动删除是移动端手势，桌面不用** |

### 3.6 多窗口 / iframe（Zotero 场景）

- 「焦点窗口拥有键盘事件」是桌面通行规则：插件面板**获得焦点才响应快捷键**，不吞宿主键
- 子窗口关闭后焦点归还不受 OS 保证——需显式 `focus()` 回主窗口
- zotero-plugin-toolkit KeyManager 提供 conflict-free 注册（检测并避开 Zotero 已占用键位）

---

## 4. 交互共识底线（可直接入规范 [MUST]）

1. 破坏性操作：能撤销则撤销，确认弹窗仅限「罕见 + 不可逆」
2. 键盘完全可达：Tab 到达、Enter/Space 执行、Esc 退出瞬态 UI（并回滚未提交更改）；Esc 绝不导航后退
3. **Hover 态不得是唯一信息载体**——持久状态必须有 selected/activated/focus 表达
4. 反馈时序：≤100ms 即时；>1s 处理指示；>10s 进度 + 可中断
5. **错误绝不用自动消失的 toast 承载**
6. Ctrl/Shift/Ctrl+A 保留系统级多选语义，不自定义覆盖
7. selected 与 activated 语义分离（勾选 vs 导航高亮）
8. 初始焦点不落破坏性按钮；F6 在 Hub 窗格间循环

---

## 5. 对照 leadero 现状的差距分析

### 5.1 已符合惯例（component-spec §16 对照）

| 项 | leadero 现状 | 惯例 |
|---|---|---|
| 停止/发送同位互换 | steer 橙 / stop 红按钮 | ChatGPT 主流 ✓（颜色区分额外加分） |
| 流式插话 steer | 执行中 Enter → steer 插话 | Claude 模式 ✓（业界三模式中最先进的一档） |
| 消息操作位置 | 气泡下方 hover 显示、占位防跳动 | 桌面惯例 ✓（占位设计还解决了高度跳动） |
| 流式 buffer | 150ms 合并渲染 | Teams 建议 1.5–2s 的轻量版，方向一致 ✓ |
| CommandPalette | 打开清 query、↑↓、Enter、Esc 关闭、hover 同步焦点 | cmdk 共识基本齐 ✓ |
| 空态行动导向 | HomePage 动作卡片 + 上下文守卫 | NN/g 三准则 ✓ |
| 分页锚定 | 加载更多 data-run-id 锚定 | ✓ |

### 5.2 候选差距（待核实后决定是否入 §17）

| # | 差距 | 惯例基准 | 建议 |
|---|---|---|---|
| I1 | **错误经 toast 传递**：`BackendEventToastBridge` 用 `toast.warning` 报 `navigateToPdfFailed`/`recommend_add_failed`；`usePrefWriter` 失败走 `toast.error` | 「错误绝不用自动消失的 toast」 | 核实这些错误的严重度；需用户行动的改 inline/banner，纯告知可留 toast 但评估时长 |
| I2 | **ConfirmButton 全量确认弹窗**：所有删除类操作都弹确认 | 优先软删除 + Undo | Zotero 有 trash 兜底的删除可考虑免确认（与「erase vs trash」工具审计结论联动） |
| I3 | **Enter 排队模式缺失**：执行中 Enter 是 steer，无 Claude 式 Queue | 排队更适合长研究任务 | [MAY] 保持 steer 即可；可作为增强项 |
| I4 | **retry 限最后一条**：助手消息 regenerate 是否仅末条可用待核 | copy 全量 / retry 仅末条 | 核实 ModelResponse 的 regenerate 约束 |
| I5 | **F6 窗格循环**：Hub 三栏（侧栏/内容/任务栏）无 F6 导航 | Fluent 多窗格关键约定 | 可访问性增强项 |
| I6 | **Esc 分层语义**：聊天输入框 Esc 行为、CommandPalette 内 Esc 是否先清 query 待核 | cmdk「有 query 先清」 | 核实 palette Esc 分层 |
| I7 | **表单校验时机**：PrefFields 是 blur/Enter 提交 + 失败红字（符合 blur 模式 ✓），但 ApiKeyInput 有 Escape 回滚而 PrefFields 无（已登记 §17-B4） | blur 校验 + Esc 回滚统一 | 并入 §17-B4 |
| I8 | **必填标记方向**：Hub 设置表单是否标必填待核 | 多数必填时标 optional | 低优先级核对 |
| I9 | **会话删除无 Undo**：SessionItem 删除是否直接执行待核 | 软删除 + toast Undo | 核实后定 |
| I10 | **上下文菜单危险项位置**：ContextMenu danger 项是否置底分组待核 | 危险项置底 + 独立分组 | 核实 items 排序约定 |

### 5.3 建议入 component-spec 的新 [MUST]（通用交互层）

建议在 component-spec 增设「§18 交互通用规范」，收录 §4 的 8 条底线 + 本节核实后的结论；
数值类（状态层透明度、toast 时长公式、loading 阈值）并入 §1 令牌区。

---

## 6. 来源

**平台**: [HIG Drag and drop](https://developer.apple.com/design/human-interface-guidelines/drag-and-drop) · [HIG Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) · [HIG Generative AI](https://developer.apple.com/design/human-interface-guidelines/generative-ai) · [M3 State layers](https://m3.material.io/foundations/interaction/states/state-layers) · [Windows Keyboard interactions](https://learn.microsoft.com/en-us/windows/apps/develop/input/keyboard-interactions) · [NN/g Response times](https://www.nngroup.com/articles/response-times-3-important-limits/) · [Teams Streaming UX](https://learn.microsoft.com/en-us/microsoftteams/platform/bots/streaming-ux)

**Web 模式**: [NN/g Form errors](https://www.nngroup.com/articles/errors-forms-design-guidelines/) · [NN/g Indicators/Validations/Notifications](https://www.nngroup.com/articles/indicators-validations-notifications/) · [NN/g Empty states](https://www.nngroup.com/articles/empty-state-interface-design/) · [NN/g Confirmation dialog](https://www.nngroup.com/articles/confirmation-dialog/) · [NN/g Contextual menus](https://www.nngroup.com/articles/contextual-menus-guidelines/) · [A List Apart inline validation](https://alistapart.com/article/inline-validation-in-web-forms/) · [APG Dialog Modal](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) · [APG Listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) · [LukeW Avoid the Spinner](https://www.lukew.com/ff/entry.asp?1797) · [Roselli Toasts](https://adrianroselli.com/2020/01/defining-toast-messages.html)

**桌面工具**: [VS Code Keybindings](https://code.visualstudio.com/docs/configure/keybindings) · [VS Code Custom Layout](https://code.visualstudio.com/docs/configure/custom-layout) · [Linear Invisible details](https://medium.com/linear-app/invisible-details-2ca718b41a44) · [Command palette 综述](https://philipcdavis.com/writing/command-palette-interfaces) · [PatternFly Inline Edit](https://v5-archive.patternfly.org/components/inline-edit/design-guidelines) · [setProduct AI chat UI](https://www.setproduct.com/blog/ai-chat-interface-ui-design) · [Anthropic mid-conversation system messages](https://platform.claude.com/docs/en/build-with-claude/mid-conversation-system-messages) · [zotero-plugin-toolkit](https://windingwind.github.io/zotero-plugin-toolkit/) · [Zotero 快捷键清单](https://www.zotero.org/support/kb/keyboard_shortcuts)
