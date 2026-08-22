# Hub 三层框架合规审计（2026-08-21）

> 审计范围：Home / Graph / Search / Research / Stats / Following / Brain / Discuss / Settings / Workspace
> 对照规范：`component-spec.md` §19 Flat / §20 Swiss / §21 Minimalism
> 审计方法：CSS 全量 grep `--ui-font-*` / `--ui-family-*` 消费者 + TSX 逐页文本 token 扫描

---

## 总览

| 层级 | 已消费页面/规则 | 状态 |
|------|----------------|------|
| **Flat §19** | L1 卡片 border-only 已立法于 §1.8，但 `--hub-bg-page = --hub-bg-elev = 纯白` 导致白上白不可见 | ❌ 根因级 |
| **Swiss §20** | CSS 消费者 ~20 处（Following 标题、Settings view-title、Brain/Method 标题等）；TSX 文本层 0 消费者 | ⚠️ 半层 |
| **Minimalism §21** | 色彩经济/组件单一职责/留白意图化 无系统性消费证据 | ❌ 零消费者 |

---

## P0 — 全局/根因级违规

| # | 违规 | 规则 | 位置 | 影响面 |
|---|------|------|------|--------|
| G1 | `--hub-bg-page = oklch(1 0 0)` 与 `--hub-bg-elev = oklch(1 0 0)` 同值，卡片与页面背景无视觉差 | Flat §19.2 表面策略 A（白卡需靠边框或背景差分离） | `leadero-tokens.css:684-685` | **全页面** |
| G2 | `--ui-font-*` 五级标尺在 TSX 文本层 0 消费者（全走 `text-sm`/`text-base` 工具类） | Swiss §20.2 字体角色映射 | 全 Hub TSX | **全页面标题层级** |
| G3 | StatCard hover `:hover` 应用于所有实例（含非交互展示卡），违反 hover 只属于交互元素 | Flat §1.9.1 / §19.1 法则 3 | `leadero-theme.css:454` | Home/Brain/Usage 统计卡 |
| G4 | DiscussionPane/DiscussionPanel 无任何 `--ui-font-*` 消费，标题/元数据/时间戳全旧体系 | Swiss §20.2 | `DiscussPane.tsx`、`DiscussionPanel.tsx` | 讨论室 |
| G5 | 每页功能色普遍 4-6 种（brand/amber/blue/green/yellow/red），超出 Minimalism 每页 3 功能色 | Minimalism §21.1 | 全页面 | 全页面 |

---

## P1 — 逐页违规清单

### HomePane

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| H1 | SectionHeader 标题 16px/600，但 Home 页主标题应为 display 20px/600 | Swiss §20.2 五级标尺 | `HomePane.tsx:417,540,564,642`（4 处 SectionHeader） |
| H2 | StatCard label 用 CSS `.stat-label { text-transform: uppercase; letter-spacing: wide }`，但值/副标题未走 `--ui-font-display`/`--ui-font-meta` | Swiss §20.2 | `leadero-theme.css:462-521` |
| H3 | 卡片容器 `bg-[var(--hub-bg-elev)] border-[var(--hub-border-card)]` 在 `--hub-bg-page = --hub-bg-elev` 时等效于无背景差 | Flat §19.2 | `HomePane.tsx:497,535` |
| H4 | FocusItem 行内 Badge + ChevronRight + 文本混排，色彩无经济性 | Minimalism §21.1 | `HomePane.tsx:499-513` |
| H5 | ActivityItem 图标 `text-tertiary opacity-60` 与正文 `text-primary` 对比度过低 | Swiss §20.3 对比度 | `HomePane.tsx:275,292` |

### SettingsPane

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| S1 | 导航项用 Base UI `Button variant="ghost"` 而非 lean 导航语义词，hover/active 语义与侧栏不一致 | Minimalism §21.2 组件单一职责 | `SettingsPane.tsx:376-388` |
| S2 | 导航分组标题 `hub-settings-nav-group-label` 用 `text-2xs uppercase tracking-wider`，属 caption 级但未显式声明 | Swiss §20.2 | `leadero-hub.css:1853-1860` |
| S3 | 表单标签 `hub-settings-form-label` 13px/常规，应为 meta 12px | Swiss §20.2 | `leadero-hub.css:2102-2108` |
| S4 | Settings 卡片 `.hub-settings-card` 有 `border + bg-elev + shadow?`，需核实 shadow | Flat §19.1 | `leadero-hub.css:2038-2043` |

### FollowingPane

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| F1 | 域名标题 `hub-following-domain-title` 已用 `--ui-font-heading` ✓；但 meta 行 `hub-following-card-meta` 用 `text-2xs` 而非 `--ui-font-meta` | Swiss §20.2 | `leadero-hub.css:1052-1059` |
| F2 | Badge tone 用 neutral/success/warning，info 色出现于追踪状态，超出 3 色预算 | Minimalism §21.1 | `FollowingPane.tsx:222-234` |
| F3 | Toggle/Button 行内密集排列，间距无结构性呼吸 | Minimalism §21.3 | `FollowingPane.tsx:236-246` |

### BrainPane

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| B1 | TabBar pill 已符合 Flat §19.1；但 BrainOverview 统计卡若复用 `.leadero-stat-card`，受 G3 hover 问题影响 | Flat §19.1 | `leadero-theme.css:454` |
| B2 | `BrainOverview` / `BrainConceptsTab` 等子组件 TSX 文本层 `text-sm`/`text-base` 未走 `--ui-font-*` | Swiss §20.2 | Brain tab 子组件（未逐文件展开，同 G2） |

### DiscussPane / DiscussionPanel

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| D1 | 消息标题/时间戳/参与者名全用 `text-sm`/`text-xs` + `text-foreground`，无字体层级 | Swiss §20.2 | `DiscussionMessageList.tsx:113-117,130-131` |
| D2 | 右栏 `discussion-panel-aside` 用 `border-l border-border bg-background`，与主区同白底，仅靠边框分离——符合 Flat 但缺 hover 反馈 | Flat §19.1 | `DiscussionPanel.tsx:138` |
| D3 | 审批卡 `rounded-lg border p-space-3` 手写配方，未走 Card 原语 | Minimalism §21.2 | `DiscussionPanel.tsx:204-240` |
| D4 | 用户气泡 `discussion-user-bubble` 圆角 10/10/4/10 + `bg-[var(--user-bubble-bg)]`，需核实是否引入额外表面色 | Flat §19.1 | `DiscussionMessageList.tsx:86` |

### GraphPane

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| G1 | 图谱节点标签 `hub-graph-node-label` 用 `text-3xs` caption 级，正确；但 tooltip 标题 `hub-graph-tooltip-title` 用 `text-base` 而非 `--ui-font-heading` | Swiss §20.2 | `leadero-hub.css:334-340` |
| G2 | 图层 chip `hub-graph-layer-*` 已用 pill ✓；但 filter 区域标题 `hub-graph-filter-section-title` 用 `text-2xs uppercase`，应显式 `--ui-font-caption` | Swiss §20.2 | `leadero-hub.css:1743-1751` |

### ResearchPane

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| R1 | MethodCard `hub-research-method-card` 有 `border + bg-elev + hover:bg-hover`，符合 Flat；但 `is-active` 态用品牌红底+品牌红边框，双重信号 | Flat §19.1 border XOR 背景差 | `leadero-hub.css:585-588` |
| R2 | 方法卡标题 `hub-research-method-name` 已用 `--ui-font-display` ✓；描述 `hub-research-method-desc` 用 `text-2xs` 而非 `--ui-font-caption` | Swiss §20.2 | `leadero-hub.css:621-626` |

### SearchPane

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| S1 | `LiteratureSearchPage` / `JournalSearchDashboard` 子组件 TSX 文本层同 G2 | Swiss §20.2 | 子组件（未展开） |

### Stats（UsageDashboard）

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| U1 | Profile 标题 `profile-loaded-title` 在 Hub 内已 `display:none` ✓；但 heatmap 色阶 token 已迁移 ✓ | — | `leadero-hub.css:666-668` |
| U2 | StatCard 同 G3 hover 问题 | Flat §19.1 / §1.9.1 | `leadero-theme.css:454` |

### Workspace

| # | 违规 | 规则 | 位置 |
|---|------|------|------|
| W1 | 左侧 `hub-workspace-left` 用 `bg-[var(--fill-primary-bg)]` + `border-right`，右侧 Dashboard 同色，分隔靠边框——符合 Flat | Flat §19.1 | `leadero-hub.css:2954-2964` |
| W2 | Dashboard 标题 `hub-dashboard-title` 已用 `--ui-font-heading` ✓；paper 标题 `hub-dashboard-paper-title` 已用 `--ui-font-heading` ✓；摘要 `hub-dashboard-paper-summary` 已用 `--ui-family-body` ✓ | Swiss §20.2 | `leadero-hub.css:3024-3080` |

---

##  Fix 优先级（按视觉影响排序）

| 优先级 | 改动 | 影响面 | 规则 |
|--------|------|--------|------|
| **P0-Fix** | `--hub-bg-page: oklch(0.985 0.001 106.423)`（stone-50） | 全页面 | Flat §19.2 |
| **P1-Fix** | HomePane 4 处 SectionHeader 改 PageHeader / 升 display 级 | Home | Swiss §20.2 |
| **P1-Fix** | DiscussionPane 文本层注入 `--ui-font-*`（标题/元数据/时间戳） | Discuss | Swiss §20.2 |
| **P2-Fix** | Settings 导航/表单标签改 `--ui-font-meta` | Settings | Swiss §20.2 |
| **P2-Fix** | `.leadero-stat-card:hover` 限缩到 `.clickable:hover` | Home/Brain/Stats | Flat §19.1 |
| **P3-Fix** | 其余页面 TSX 文本层 `[font:var(--ui-font-*)]` 逐点迁移 | 全页面 | Swiss §20.2 |
