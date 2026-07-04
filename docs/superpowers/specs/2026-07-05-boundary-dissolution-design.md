# Leadero 内容边界消融设计

- **日期**: 2026-07-05
- **状态**: 设计已确认，待写实施计划
- **范围**: 全应用 UI（chat + dashboard 面板 + 设置）
- **下游**: 本 spec 为"设计语言 + 路线图"，每批改造另出 implementation plan

---

## 1. 背景

Leadero 当前 UI 走"学术克制 / 原生融合"路线，但全应用盘点显示**整体消融成熟度仅约 35%**：

- chat 消息流的 AI 侧是全应用最成熟的区域（已无气泡、文字直接落背景）
- 真正的重灾区在 dashboard 面板（Brain / Research / Literature / Discovery / Tracking / Usage），它们普遍默认"卡片化"
- 80+ 个具体问题点收敛为 **6 个跨面板反模式**

### 6 个反模式（80+ 问题点的归纳）

| # | 反模式 | 量级 | 代表 |
|---|---|---|---|
| A | "左色条做类型编码" `border-left: 2-3px <color>` | ~20 处 | `.discovery-evidence-item`（置信度）、`.brain-concept-type`（知识类型）、`citation-author-year` |
| B | "三件套内容卡" `border + bg + radius (+shadow)` | ~25 处 | `.brain-concept-card`、`.lit-result-card`、`.tool-call-result`、`.tracking-target-card` |
| C | "transparent border 占位 + hover/selected 靠 border-color 显形" | ~12 处 | `border: 1px solid transparent` → `:hover/.selected { border-color }` |
| D | "几何分隔线组织内容" `border-top/bottom/right 1px` | ~15 处 | `.tracking-section-title`、`.pipeline-dash-sidebar`、`.lit-results-header` |
| E | "outline 描边按钮变体"（源头） | 源头 + 10 处 | `.variant-outline` / `.variant-surface` |
| F | "card-on-card 嵌套" | ~5 处 | `.pref-api-group` + header、`.profile-facts-list` + `.profile-fact-item` |

### 三个源头决策支点

反模式 A/B/C 的下游修改被三个**源头级决策**阻塞，必须先定：

- **#1 用户气泡** — 实心 accent 色块强迫内部 chip 加边界（二级污染，30 行反色覆盖）
- **#10 按钮变体** — `shared.css` 的 outline/surface 是全应用几何边界源头
- **#11 左色条编码** — 全应用第一反模式，20+ 处用 `border-left` 表达类型

---

## 2. 目标

**全应用内容边界消融**：常规内容无 `border` / 无 `background` 底色卡 / 无 `box-shadow`，直接落在背景上，靠**底色深浅 + 排版**组织信息；几何边界只保留给浮层和强调操作。

---

## 3. 核心哲学

> **边界从"组织信息的默认手段"降级为"强调的例外信号"。**
>
> 常规内容 = 阅读流，无边界；浮层/强调操作 = 需要你注意，有边界。
> 边界本身成为一种信号语言，而非默认组织手段。

三个决策支点同源于一个根问题——"用什么区分层级/类型/发言者？"——答案统一为**底色深浅，不是几何描边**。

---

## 4. 决策记录

### 4.1 范围（全应用，分批执行）

全应用覆盖。本 spec = 设计语言 + 改造路线图。80+ 选择器不塞进单个 implementation plan，拆为 4 批次，每批单独 plan + 实现 + 验证。

### 4.2 视觉身份：双模式差异化

不引入新色相，借力 Zotero 原生双 token 语义：

| 模式 | 背景 | 额外处理 |
|---|---|---|
| 侧边栏（寄生 Zotero） | `var(--material-sidepane)`（现状） | 不变 |
| 独立窗口（独立画布） | `var(--material-background)`（Zotero 主区色，略浅） | 留白加大（`--space-3` → `--space-5`）+ 内容 `max-width: 720px` 居中 |

`material-background` 与 `material-sidepane` 是 Zotero 自己区分"主区 vs 侧栏"的原生 token，leadero 借用这套语义。**零新色、零维护**。`--leadero-window-bg`（#e6e2dc，定义未启用）删除。

### 4.3 决策支点 #1：用户气泡

- **user 消息**：右对齐 + 极淡 accent tint（3-5%），**无几何边框**
- **AI 消息**：左对齐，无底色（现状已达标）
- **连带清理**：`leadero-agent.css:108-138` 的 30 行 chip 反色覆盖整体删除（气泡不再是 accent 实心后，chip 用中性样式即可）

### 4.4 决策支点 #11：类型编码

- **移除所有** `border-left: 2-3px solid <color>` 类型编码
- 改用 `accent-*-bg` 体系（3-8% tint）表达类型
- 已有完整 tint token（`--type-method-bg` / `--type-theory-bg` / `--accent-blue-bg` / `--accent-red-bg` 等），天然支撑

### 4.5 决策支点 #10：按钮变体

> **实施方式校准（writing-plans 阶段，2026-07-05）**：采用 **CSS 层消融**，保留 `Button` API 和 11 个 variant class 名不变，只在 `shared.css` 改样式——避免 122 处 TSX 迁移（`variant` prop 全应用 41 文件 122 处使用）。API 清理（11→4 枚举 + 迁移）作为未来独立重构。

视觉目标——层级用底色深浅，删几何描边：

| variant class | 当前 | 目标 |
|---|---|---|
| `variant-solid` / `solid-red` / `solid-green` | 实心 bg + 同色冗余 `border` | 实心 bg，**删 border** |
| `variant-surface` / `surface-light` | 描边 + 底色 | 底色，**删 border** |
| `variant-outline` | 描边 + transparent | transparent + hover 显底色（变 ghost 风），**删 border** |
| `variant-outline.danger` | 红描边 | 改红实心（danger 实心比描边更有效） |
| `variant-ghost` / `ghost-secondary` / `ghost-tertiary` / `thread-menu` | 已 `border: 0` | 不变（已达标） |

按钮哲学：层级用底色深浅（实心 / 灰填充 / 透明），不用几何描边。

---

## 5. 视觉编码语言（改造宪法）

下游 80+ 处修改，每一处对照本节判定。

### 5.1 三条编码原则

| 维度 | 旧手段（几何边界） | 新手段（底色 + 排版） |
|---|---|---|
| 类型编码 | `border-left: 2-3px <color>` | `background: <type>-bg`（3-8% tint） |
| 按钮层级 | outline 描边 / surface 描边+底色 | 底色四级（实心 / 灰填充 / ghost / 红实心） |
| 发言者 | user = accent 实心气泡 | user = 右对齐 + 3-5% accent tint |

### 5.2 状态反馈语言（针对反模式 C）

- **hover** = 底色加深一档（`fill-senary` → `fill-quinary`），**不动 border**
- **selected / active** = `var(--accent-blue-bg)` tint，**不动 border**
- **删除所有** `border: 1px solid transparent` 占位
- 反例（须改）：`.tracking-target-card:hover` 改 `border-left-color`、`.lit-result-card:hover/.selected/.imported` 改 `border-color`、`.research-dash-task:hover/.selected` 改 `border-color`

### 5.3 边界判定规则

| 保留几何边界（= "需要你注意/操作"） | 消融（= "阅读流"） |
|---|---|
| 浮层：popover / dropdown / modal / tooltip / toast | 常规内容卡（concept / result / stat / evidence 卡） |
| 输入控件 ring（input / textarea focus） | 列表行分隔（`border-top/bottom` → 纯 `margin`/`padding` 间距） |
| 强调操作卡（approval / 确认 / warning banner） | 类型左色条 → 底色 tint |
| 临时 overlay（drag-drop / item-picker） | card-on-card 嵌套（删内层卡） |

**判定原则**：有边界 = 需要注意/操作；无边界 = 阅读流。

---

## 6. 改造路线图

### 批次 1：共享层 + chat 主界面（最高优先级）

源头先行：`shared.css` 按钮变体重构影响全应用，先改，避免下游产出新 outline 按钮。

- **shared.css**：删除 `variant-outline` / `variant-surface` / `variant-surface-light`，建立底色四级（primary/secondary/ghost/danger）；`variant-solid` 删冗余 border；`.leadero-stat-card` 去三件套 + `border-left` 强调改 tint；`.leadero-pagination` active 改底色
- **消息流**：用户气泡改造（#1）、chip 反色覆盖清理（`leadero-agent.css:108-138`）、`.msg-att-chip` 与 `.attachment-chip` 体系统一（消除发送前后视觉跳变）
- **markdown 渲染**（基础排版 `pre` / inline `code` / `citation-link` 已克制，**仅处理应用层叠加**）：`leadero-timeline.css` 的 `citation-author-year` 左色条 → tint；`blockquote` 左色条 → tint（引用块改极淡蓝底）；表格去 `border-radius` 卡片化；`.leadero-system-message` 去底色卡
- **工具展示**：`.tool-call-result` / `.tool-result-note` / `.diff-*-block` / `.diff-card-*` 去底色卡 + 左色条 → tint；图片去 `border`
- **输入区 / homepage / header**：`.leadero-input-area` 弱化（去外卡，保留 textarea ring）、`.leadero-action-card` 扁平化、header `border-bottom` 弱化
- **引用组件**：chip 类型编码统一到 tint（collection/quote/prompt/bypass 去左边框，保留底色）

### 批次 2：dashboard 面板

Brain / Research / Literature / Discovery 的系统性消融。

- **三件套卡消融**：`.brain-concept-card`、`.lit-result-card`、`.discovery-domain-card`、`.discovery-entity-card`、`.discovery-entity-detail-meta`、`.discovery-evidence-item`、`.research-dash-report-content`、`.research-dash-evidence-map-stat`、`.brain-digest-content`、`.brain-extraction-panel`
- **左色条 → tint**：`.brain-concept-type`（知识类型）、`.discovery-evidence-item`（置信度）、`.research-semantic`（方向）、`.research-dash-report-content h2/blockquote`、`.lit-result-abstract`
- **状态反馈统一**：`.brain-concept-card:hover`、`.lit-result-card:hover/.selected/.imported`、`.research-dash-task:hover/.selected`、`.discovery-domain-card:hover`、`.brain-cm-row`、`.brain-seed-chip`、`.brain-extraction-mode` 去 border-color 反馈，改底色
- **几何分隔线 → spacing**：`.brain-nav border-right`、`.brain-graph-header border-bottom`、`.lit-results-header` 上下双线、`.research-dash-report-tab + report-tab border-left`、`.discovery-sidebar` 各 `border-bottom`
- **保留**：图谱节点/边（数据可视化）、force-toolbar/tooltip（浮层）

### 批次 3：其余面板

Tracking / Usage / Pipeline / preferences / cron 的同模式清理。

- **Tracking**：`.tracking-target-card` 去三件套 + 左色条；`.tracking-status-badge` 改 tint；`.tracking-freq-option.selected` 改底色；`.tracking-overview/.tracking-changes-section` 去卡；timeline 几何竖线评估保留（范式性强）
- **Usage**：`.usage-heatmap-section` 去三件套；`.profile-facts-list` + `.profile-fact-item` 解 card-on-card；`.profile-status-block` / `.profile-overall-text` / `.profile-dimension` 去底色卡；`.usage-dashboard-tab.active` 改底色（去 `border-bottom-color`）
- **Pipeline**：`.pipeline-block` / `.pipeline-detail-params` / `.pipeline-preview-content` 去卡；`.pipeline-action-btn` 等一批 outline 按钮迁移到底色四级；三栏 `border-right/border-left` 评估（结构线，可能保留弱化版）
- **preferences**：`.pref-api-group` + header 解 card-on-card；`.pref-about-card` / `.tool-list-container` / `.pref-prompts-view-prompt` 去卡；`.pref-sub-settings border-inline-start` 改缩进 + tint；adapter tag 改底色（去 border）
- **cron**：`.cron-job-card` 去卡；`:hover` 去阴影改底色；`.cron-form` 去卡容器

### 批次 4：双模式差异化 + 收尾

- **双模式落地**：独立窗口根背景 `var(--material-background)`；留白 `--space-3` → `--space-5`；内容 `max-width: 720px` 居中；侧边栏不变
- **token 清理**：删除 `--leadero-window-bg`（#e6e2dc 浅色 / #2c2824 暗色）
- **渐变遗留修复**（违反 memory 禁令）：`leadero-timeline.css` 的 `.leadero-collapsible-content::after`（`linear-gradient` 淡出）改为纯色 opacity 过渡；`.leadero-shimmer-line` 渐变骨架评估替换
- **ItemTree**：跳过（已达标，纯 `color` + `font-weight` 编码，是范式参照）

---

## 7. 约束（继承 memory）

- 禁止渐变背景（批次 4 修复历史遗留）
- 禁止毛玻璃效果
- 禁止 `var(--xxx, fallback)`，所有变量须在 tokens 定义
- `??` 用于数值和可能为 0 的偏好（不用 `||`）
- 新代码必须 `runningInIframe()` 兼容（双模式）

---

## 8. 不在范围

- ItemTree 列样式（已达标）
- 功能行为变更（本改造仅视觉，不动交互逻辑）
- 国际化、Bridge 通信等非视觉层

---

## 9. 开放问题（实现时验证）

- 独立窗口 `material-background` 与 `material-sidepane` 的实际视觉差异程度，需在真机比对（可能需微调留白/max-width 强化差异）
- Tracking timeline 的几何竖线（范式性强）是否保留，需实现时看效果
- Pipeline 三栏的结构性 `border-right/left` 是否完全去，还是保留极弱版（结构识别价值）
- `.cron-job-card` 等浮层内常规内容卡的消融程度（浮层内是否也全面消融，还是保留浮层容器的边界、内部消融）
