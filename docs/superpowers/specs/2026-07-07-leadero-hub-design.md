# LeaDero Hub 统一工作台 设计

| 字段 | 值 |
|---|---|
| 日期 | 2026-07-07 |
| 版本 | v1（基于 mockup v7） |
| 状态 | 待审核 |
| Mockup | `tmp/hub-mockup.html`（v7） |
| 相关 | `memory/zotero-details.md`、`memory/bug-history.md` |

---

## 1. 目标与动机

把 LeaDero 现有 **11 个独立 iframe 窗口**（Brain / Paper Graph / Cross-Domain / Discovery / Literature Search / Semantic / Research / Tracking / Pipeline / Chat / Usage）**有机融合**为一个统一研究工作台「Hub」——不是入口搬运（11 个孤立 tab + 壳），而是围绕用户研究工作流组织，功能间有上下文流转、共享研究主题（Domain）上下文。

**动机**：
- 现状每个功能是独立 OS 窗口，用户需分别打开、分别定位，认知负担高，功能间无协同。
- 数据层已半通（Domain 是 Research/Pipeline 父级、`DomainEntityStore.getUnifiedItemView()` 已实现跨系统查询、各功能通过 Zotero item 关联），具备融合基础。
- design-language-unify 已统一全部窗口的设计 token，视觉基础一致。

**非目标**：
- 不重写各功能的业务逻辑（复用现有 Dashboard 组件为主）。
- 不改 Zotero 原生界面。
- Sidebar（Zotero 侧边栏嵌入式 Chat）保留独立形态，不并入 Hub。

---

## 2. 合并决策（证据支撑）

| 功能簇 | 决策 | 杀手锏证据 |
|---|---|---|
| **图谱**（Brain + Paper Graph + Cross-Domain） | ✅ **合并**：统一画布 + 图层切换 | 三者已共享 `useForceGraphInteraction` hook（缩放/拖拽/悬停/tooltip 全统一）+ d3-force 物理引擎。合并是"收拢已有共享"，不是硬接异构。证据：`src/react/hooks/useForceGraphInteraction.ts:1-9`、`Brain/ForceGraph.tsx`、`Brain/PaperGraph.tsx`、`Discovery/DomainMap.tsx` |
| **研究**（Research + Pipeline） | ✅ **合并**：统一任务台 + 方法选择器 | Research **已经是 Pipeline 的一个 preset**：`src/core/pipeline/presets/research-task.ts`，用 `PipelineEngine` 执行。底层早已统一，UI 跟上即可 |
| **搜索**（Literature Search + Semantic） | ❌ **不合并**：并列两子工具 | 结果数据结构根本不兼容：Literature = 外部学术库（DOI/作者/期刊/引用数/翻译/导入），Semantic = 本地条目（itemID/similarity/章节/重复检测）。本质是不同工具：外部发现 vs 本地检索。强行合并丢失 30-40% 特色 |

---

## 3. 整体架构

**形态**：独立大窗口（沿用现有 iframe 窗口机制 `XUL → iframe → React`，复用架构最多、改造最小）。

**三段式布局**：

```
顶部功能区 tab（6 + 设置）      ← 选「做什么」（动作/视角）
─────────────────────────────
左栏（自适应）    │  主窗       ← 选「该动作的对象」+ 工作区
─────────────────────────────
状态栏
```

**核心范式**：「**顶部选动作 + 左栏选该动作的对象 + 主窗工作**」——每个功能区自洽。不强行全局统一"对象"概念（图谱对象是主题/文献，研究是任务，对话是会话，追踪是追踪项，搜索/统计无对象）。

> 注：之前提的「二维正交（视角×对象）」**只在图谱功能区成立**（图层×主题/文献），不是全局范式。本设计避免该过度概括。

---

## 4. 窗口与入口

- **Hub 窗口**：新注册 `windowtype = leadero:hub`，独立 OS 窗口，单 iframe 承载 React `HubRoot`。
- **入口路由**：所有原有入口（Tools 菜单、右键 build-graph、快捷键、工具栏按钮）全部改为打开 Hub 并定位到对应功能区/对象。工具栏按钮改为 toggle Hub。
- **Sidebar 保留**：Zotero 侧边栏嵌入式 Chat（`ChatSidebar`）不并入 Hub，继续作为轻量快捷对话入口。Hub 的对话功能区是完整对话（带主题上下文）。

---

## 5. 顶部功能区（6 + 设置）

| tab | 内含 | 主窗形态 |
|---|---|---|
| 图谱 | Brain + Paper Graph + Cross-Domain（图层合并） | 统一画布 + 图层 toggle |
| 搜索 | Literature + Semantic（并列） | 搜索框 + 模式 toggle + 结果 |
| 研究 | Research + Pipeline（任务台合并） | 任务详情 + 实时进度 |
| 追踪 | Tracking | 追踪项列表 + 变更 diff |
| 对话 | Chat | 气泡流 + 输入 |
| 统计 | Usage | stat-grid + 热力图 |
| ⚙设置 | Pipeline 全局配置 + 偏好 | 分类导航 + 内容 |

视觉权重：顶部 tab（实底 active）→ 主窗 segmented（pill）→ 工具内 tab（下划线），三层降级避免显深。

---

## 6. 左栏自适应（VS Code 模式）

左栏内容随功能区语义变化（不同功能区的操作对象不同）：

| 功能区 | 左栏 pane | 内容 |
|---|---|---|
| 图谱 | topic | 研究主题树 + 主题下文献条目 |
| 追踪 | track | 追踪项列表（文件/网页 + 变更数） |
| 研究 | task | 研究任务列表（method-badge + 状态） |
| 对话 | chat | 会话列表（标题 + **围绕关联** + 时间） |
| 设置 | settings | 分类导航（方法/适配器/数据源/索引/追踪规则/常规/快捷键） |
| 搜索 | —（无左栏） | 主窗全宽 |
| 统计 | —（无左栏） | 主窗全宽 |

左栏底部「+新建」按钮随 pane 变（新建主题/添加追踪源/新建任务/新建会话）。

---

## 7. 各功能区详解

### 7.1 图谱（图层合并 · 最复杂）

- **工具条**：图层 chips（概念层/引用层/跨域层，**多选可叠加**）+ 视图 toggle（随主图层自动换）+ 重新挖掘按钮
- **视图 toggle**（概念层 = Brain 的 4 视图，**真切换主窗**）：
  - 概述 = 主题概览（stat-card + 关键概念列表）
  - 概念 = 知识图谱 ForceGraph（默认）
  - 洞察 = Brain InsightsTab 的 AI 洞察卡列表
  - 视角 = Brain Lens 视图
- **统一画布**：复用 `useForceGraphInteraction`，三层节点用形状区分（概念=圆、论文=圆角矩形、跨域实体=菱形），颜色全 token（`--type-*` / `--discovery-*` / `--edge-*`）
- **右侧详情面板**：概念/论文/实体三 tab；实体卡用 `leadero-tinted-icon`（`--discovery-*-bg` tint + 类型图标，对齐 Discovery）
- **图例**：随激活图层动态显示

### 7.2 研究（任务台合并）

- **左栏**：任务列表（深度研究/文献扫描/引文追踪/Gap 分析，method-badge + 状态点）
- **主窗任务详情**：标题 + 5 阶段进度 + **`semantic-progress` 实时面板**（进度条 + 已引用证据数 + Token + 证据冲突警告）+ 产出卡（报告草稿）
- **方法选择器**：新建任务时选 Pipeline preset（research-task / literature-scan / citation-trace / gap-analysis）
- **底层复用**：直接用 `PipelineEngine` + `PipelineSession`，Research 不再有独立 session

### 7.3 搜索（并列两子工具，不合并）

- **工具条**：模式 toggle（文献搜索 / 语义搜索）
- **文献搜索**：搜索框 + 高级过滤（年份/作者/期刊/数据源）+ 结果卡（DOI/引用/摘要）+ **批量导入栏** + 摘要 AI 翻译
- **语义搜索**：相似度阈值 + 全文/章节定位 + 相似度彩色条 + 重复检测分组
- 两者各自完整功能保留，不融合

### 7.4 追踪（重构：项列表 + 变更 diff）

- **左栏**：追踪项列表（文件/网页图标 + 标题 + 变更数 badge）
- **主窗**：选中追踪项的详情（标题 + 追踪天数/检查频率 + **变更 diff**：旧值→新值对比 + 时间 + 历史快照列表）
- 工具条：过滤 toggle（全部/有变更/无变更）

### 7.5 统计

- **工具条**：时间 toggle（今日/本周/本月）+ 维度 toggle（Token/阅读/资料）
- **stat-grid**：`auto-fit minmax(220px,1fr)` 自适应，`leadero-stat-card`（含 `.stat-weekly` 周环比）
- **阅读维度**：额外显示阅读热力图（20 周 × 7 天，`--accent-blue` alpha 色阶，暗色 override）

### 7.6 设置

- **左栏分类导航** → 主窗对应内容：方法流水线（preset 管理）/ AI 适配器（开关 + 模型）/ 数据源 / 索引嵌入 / 追踪规则 / 常规 / 快捷键
- **Pipeline 拆分**：执行（入研究任务台）+ 全局配置（入设置·方法流水线）

### 7.7 对话

- **左栏**：会话列表（标题 + **围绕关联标签**：围绕主题/围绕文献/自由 + 对象名 + 时间）
- **工具条**：上下文 toggle（围绕主题/围绕文献/自由对话）
- **气泡流**：AI（`--fill-senary`）/ 用户（`--accent-blue-bg`），max-width 72%

---

## 8. 跨功能区流转（有机融合的"流"）

- **操作菜单**：图谱详情面板任一卡（概念/论文/实体）点击弹菜单 →「在研究中打开 / 查看相关论文（切引用层）/ 查看跨域实体（切跨域层）/ 就此发起对话 / 加入追踪 / 复制」
- 底层由 `DomainEntityStore.getUnifiedItemView()` 支撑（已实现，给定 item 跨 Brain/Discovery/Evidence 查关联）
- 切功能区保留对象上下文（如在概念→研究，带入该概念）

---

## 9. 弹窗与创建流（`leadero-dialog`）

| 弹窗 | 触发 | 内容 |
|---|---|---|
| 新建研究主题 | 图谱/追踪左栏「+新建研究主题」 | 主题名 + 关联 Zotero 集合 + 种子文献 DOI + 「立即挖掘实体」开关（**Discovery 并入左栏的核心操作**） |
| 新建研究任务 | 研究左栏/工具条「+新建研究任务」 | 方法选择器（2×2 preset）+ 研究问题 + 围绕主题 |

按钮用 `variant-solid` / `variant-ghost`，textarea `max-height:160px`。

---

## 10. 设计语言与组件对齐

- **真实 token**：Georgia 衬线标题 / 酒红 `#b5343a` 品牌 / 焦糖 `#b45309` 交互 / 单色蓝 accent / 4px 网格 / 纸张柔阴影——全部来自 `leadero-tokens.css`，禁止硬编码颜色（v6 已修：图谱节点全 token 化）。
- **对齐 leadero 真实组件类名**（实现时直接用，不臆造）：
  - `.leadero-stat-card`（含 .primary/.stat-label/.stat-value/.stat-sub/.stat-weekly）
  - `.variant-solid` / `.variant-ghost`（按钮）
  - `.leadero-dialog` / `.leadero-dialog-overlay` / `.leadero-dialog-actions`
  - `.leadero-task-card`（任务卡）
  - `.leadero-tinted-icon`（实体图标）
  - `.leadero-badge--brand/blue/caramel/neutral`（method-badge 颜色对齐：research=brand、scan=blue、cite=neutral、gap=caramel）
  - `.leadero-cards` / `.leadero-timeline`（通用卡/timeline）
- **新组件**（Hub 特有，需新建）：顶部功能区 tab、左栏自适应容器、图层 chip、segmented 视图 toggle、追踪 diff 卡、阅读热力图。

---

## 11. 暗色模式

- 机制：`@media (prefers-color-scheme: dark)` + Zotero 原生 `--fill-*` / `--material-sidepane` 变量自动适配 + leadero token 在 `.leadero-root` 内 dark override。
- **关键**：所有颜色必须 token 化（v6 实测：图谱节点 fill 暗色解析为 `rgb(96,165,250)=#60a5fa`，自动跟随）。禁止硬编码 hex。
- `prefers-reduced-motion`：关闭脉冲动画（sp-dot）。
- 实现时核对：track-badge.ok / method-badge / heatmap-cell 的暗色 override。

---

## 12. 响应式与尺寸约束

Zotero 窗口可缩放，必须落实（mockup 固定大窗口看不出，真实环境必测）：

| 约束 | 规则 |
|---|---|
| Hub 窗口 | `min(1280px,100%)` × `min(860px,94vh)` |
| stat-grid | `repeat(auto-fit, minmax(220px, 1fr))` 自适应列数 |
| 左栏 | 默认 256px；`@media ≤1024px` 收窄 200px + 概念面板隐藏；`@media ≤768px` 收 48px 图标条 |
| 文字溢出 | `ellipsis`（主题/条目/会话/任务标题） |
| 气泡 | `max-width:72%` + `word-break` |
| Modal | `max-width:92%` + `max-height:86%` + 内容滚动；textarea `max-height:160px` |
| 图谱 SVG | `viewBox` 缩放 |
| 工具条 | `overflow-x:auto`（窄时不换行，可横滚） |
| Gecko 兼容 | 验证 `color-mix` / `aspect-ratio` / `grid auto-fit` 在 Zotero 7 Gecko 支持；不支持则降级 |

---

## 13. 复用清单（leadero 现组件直接套用）

mockup 仅占位、实现时复用现成组件：
- **Brain**：InsightsTab 洞察卡（Network Graph + Digest Browser）、ConceptsTab、LensTab
- **Research**：ActiveResearchView（semantic progress）、CompletedResearchView（报告/参考文献/evidence-map 三 tab）、TaskCard、SubtaskList
- **Usage**：阅读热力图、Token 消耗趋势图
- **Tracking**：变更 diff 视图、快照对比
- **CrossDomain**：推理链（ReasoningChain）、候选解卡（isomorphismScore/migrationFeasibility）
- **Discovery**：TintedIcon 实体卡、领域活动 timeline
- **Literature**：批量导入栏、摘要翻译
- **Semantic**：重复检测分组、相似度彩色条
- **共享**：`useForceGraphInteraction`、`DomainEntityStore.getUnifiedItemView()`、`PipelineEngine`、全部 `leadero-shared.css` 组件

---

## 14. 状态保持（keep-alive）

切换功能区/对象时，各视图保留状态（搜索词、滚动、未提交表单、图谱缩放位置）——UI 准则 `state-preservation`。Hub 内导航不丢工作。实现：React 状态提升 + 各 view 组件不 unmount（display 切换或缓存）。

---

## 15. i18n 同步

新 Hub 组件（顶部 tab、左栏、操作菜单、弹窗、各 toggle 标签）**必须三层同步**：FTL 文件 + `i10n.d.ts` + Bridge `LOCALE_KEYS`。禁止裸 id。iframe locale 异步加载，模块顶层禁止 `getString()`。

---

## 16. 风险与对策

| 风险 | 性质 | 对策 |
|---|---|---|
| Discovery 改造为左栏（最大改动） | Discovery 现是独立 Dashboard | P5 单独处理，先做主题树 CRUD，实体挖掘二期 |
| 图谱视图层组织（概述/洞察/视角 接入） | Brain 4 视图接入统一画布壳 | P2 复用 Brain 现有 tab 组件，包一层视图路由 |
| Pipeline 拆分（执行 vs 配置） | PipelineDashboard 是方法配置器，非任务台 | 执行入研究任务台、配置入设置·方法流水线 |
| 三层导航显深 | 顶部 tab + segmented + 工具内 tab | 视觉降级（实底→pill→下划线），必要时压平 |
| 大文件（Hub 可能超 500 行） | CLAUDE.md 要求拆分 | HubRoot 拆为 TopTabs/Sidebar/MainArea 各 < 500 行 |
| i18n 三层同步 | 新组件多 | P7 集中同步，CI 校验裸 id |
| Gecko CSS 兼容 | color-mix/aspect-ratio/grid | 实现时逐项验证，降级方案 |
| 二维正交 UX 实测 | 推测，未经用户实跑 | P7 Zotero 实测收集反馈 |

---

## 17. 分阶段实施路线图

| 阶段 | 内容 | 风险 |
|---|---|---|
| **P1 Hub 骨架** | 注册 `leadero:hub` 窗口 + iframe + `HubRoot`（TopTabs + 自适应 Sidebar + MainArea 路由壳）；各现有 Dashboard 原样挂入主窗；左栏 4 pane 框架（topic/task/chat/settings/track）；入口路由改造（菜单/右键/快捷键→Hub） | 低（复用为主） |
| **P2 图谱合并** | `UnifiedGraphCanvas`（复用 useForceGraphInteraction）+ 图层 toggle + 视图 toggle（接入 Brain Overview/Concepts/Insights/Lens）；PaperGraph/CrossDomain 作为图层接入 | 中（视图层组织） |
| **P3 研究合并** | `UnifiedTaskDashboard`（复用 PipelineEngine + research-task preset）+ 方法选择器；接入 Research ActiveView/CompletedView | 中（已共享底层） |
| **P4 追踪/设置/对话细化** | 追踪项左栏 + 变更 diff；设置分类导航 + 内容；对话会话关联标签 + 上下文 toggle | 低-中 |
| **P5 Discovery 并入左栏 + Pipeline 拆分** | Discovery 主题管理改为左栏操作；Pipeline 配置入设置 | 高（Discovery 改造大） |
| **P6 流转 + 状态保持** | 操作菜单跨功能区；keep-alive；getUnifiedItemView 接入 | 中 |
| **P7 打磨** | 响应式 + 暗色核对 + i18n 同步 + Zotero 实测 + 大文件拆分 | 低 |

每阶段独立 commit + 子 agent 审核（CLAUDE.md 要求）。

---

## 18. mockup 局限说明

`tmp/hub-mockup.html`（v7）是布局/IA 验证工具，与真实实现的差距：
- **图谱是手绘 SVG**，非真实 ForceGraph（无 d3-force 物理模拟、拖拽节点、缩放、悬停高亮邻居、tooltip）——实现用 `useForceGraphInteraction`。
- **部分 toggle 占位**（研究筛选、对话上下文实际生效需实现；图谱视图已真切换）。
- **窗口控制用 macOS 红绿灯**——Zotero 用原生窗口边框，不需自绘。
- **Zotero 原生变量 `--fill-*`/`--material-sidepane` 模拟赋值**——真实环境自动适配。
- **数据全 mock**。

---

## 19. 验收标准

- [ ] 11 个原窗口全部能从 Hub 访问，入口路由正确（菜单/右键/快捷键）
- [ ] Sidebar 保留独立可用
- [ ] 图谱图层 toggle + 视图 toggle 真切换，三层节点正确渲染
- [ ] 研究任务台能跑 research-task preset，实时进度+警告显示
- [ ] 搜索两模式各自完整（文献导入/翻译、语义重复检测）
- [ ] 追踪左栏选顶 → 主窗 diff；设置分类切换；对话会话关联
- [ ] 操作菜单跨功能区流转 work
- [ ] 暗色模式全程无对比度问题（颜色全 token）
- [ ] 响应式（窄屏左栏收窄/全宽）正常
- [ ] i18n 三层同步，无裸 id
- [ ] keep-alive 切换不丢状态
- [ ] tsc 全零错，独立子 agent 审核通过

---

## 下一步

本 spec 经用户审核后，转入 `writing-plans` 出可执行的分步实施计划（按 P1-P7 拆 task）。
