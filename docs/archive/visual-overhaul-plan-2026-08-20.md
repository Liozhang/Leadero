# Leadero 全量视觉换装规划（Hub + Chat 窗口）

> **日期**：2026-08-20
> **定位**：三层框架立法（spec v1.32：§19 Flat / §20 Swiss / §21 Minimalism）之后的**首个可见换装执行计划**。
> 立法已完成但视觉零消费者（见 `design-system-update-plan-2026-08-19.md` 顶部「预期管理」节）——本文档回答的是：**把这些法律施加到每一个页面上，屏幕具体会怎么变、分几批做、每批怎么验收**。
> **现状依据**：2026-08-20 三路实地勘察（Hub 主面 / Brain+Settings / Chat 窗口），全部条目引用真实类名与行号，非推测。

---

## 0. 怎么读这份文档

- 每一批次先讲「屏幕上会怎么变」，机制放后面（`plain-language-explanations` 原则）。
- 每条改动都标注类型（字阶/对齐/留白/色彩/令牌化/清硬编码/死规则/组件收敛）和所属批次。
- **只做有可见变化或有实证缺陷的条目**；零视觉收益的纯重构一律不做（A13 终裁，见 §8）。
- 全程不违反既有终裁清单（§8）；每批过六道守卫 + 双 tsc + tw.css 重建。

---

## 1. 现状诊断摘要

### 1.1 已经达标的部分（本轮不动）

- **间距体系**：全站已令牌化（`--space-*` 15 档 + `--page-content-padding`），页面节奏 = 区块间 `space-8` / 区块内 `space-3~4` / 48px 分隔线列表行，Home 与 Following 已经是分组留白。
- **分段器**：pill TabBar 已全域收敛，Brain 一个页面复用 6 处，无自制变体。
- **空/加载/错误态**：EmptyState / LoadingState / ErrorState / ErrorBanner 原语已收编（2026-08-19 Batch D）。
- **搜索框**：SearchInput 原语已迁移 4 处。
- **markdown 阅读层**：`.leadero-markdown.prose`（Newsreader 15px / 1.75 行高 / oldstyle-nums）已是理想的「内容学术层」，正是 §20.2 想要的形态。
- **Flat 基底**：2026-08-18 三批已落地（圆角/去阴影/表面策略 A）。

### 1.2 系统性问题（跨页面，按影响排序）

| # | 问题 | 证据（勘察实测） |
|---|------|------|
| **S1** | **标题阶梯四种方言**：同一「区块标题」角色存在 4 种配方、2 种字体家族 | PageHeader=sans 20px semibold；following/tracking/cron/dashboard 标题=sans 15px semibold（CSS）；BrainLensTab=Newsreader 20px bold；BrainGapsTab=sans 15px；BrainOverview h3=Newsreader 16px bold；chat sidebar-title=Newsreader 16px brand-red |
| **S2** | **衬线泄漏到 UI chrome**：Newsreader 本应只进 ≥200 字阅读正文 | BrainOverview h3、BrainLensTab 标题、概念卡名按钮、LiteratureSearchPage:616 工具横幅、chat SessionPane 标题、研究报告 h1/h2、**StatCard 数值（`stat-value` 用 `--font-display`，leadero-theme.css:72）** 共 7 处 |
| **S3** | **硬编码尺寸散布**：至少 25 处 raw px 绕过令牌 | 详表见 §3 各页「清硬编码」行；重灾区：Brain（热图 alpha 公式、`rgb(220,38,38)`、图几何常量）、Research dash（20px 徽章 ×6、26/36px 圆、240px 侧栏）、HubShellV2（11px 文字） |
| **S4** | **三套颜色词汇并存**：`--fill-*` + `--accent-*` + shadcn 语义色（color-mix） | Research dash 一个文件三套齐用；MessageSearch 混用 `bg-background` 与 fill token |
| **S5** | **同角色双实现**（utility vs 语义类两种方言写同一视觉） | 48px 分隔线列表行在 HomePane（Tailwind）与 Following/Cron/Tracking（hub-* CSS）各写一遍；SectionHeader 与 SettingsSectionHeader 平行实现；SourcePills 语义类上再叠 Tailwind 覆盖 |
| **S6** | **实证缺陷**（非风格问题，必须修） | `.lens-contradiction-list` 有 gap 无 display（死规则）；Insights digest h2(15px)<h3(16px) 字号反转；进度条同角色 4px/8px 两种高度；`type-latent` 无背景类；modality-possible 无语义 token（CSS 内自认） |

### 1.3 标题阶梯现状快照（S1 的完整证据）

| 表面 | 现配方 | 目标（G1） |
|------|--------|-----------|
| 页标题（Home/Search/Following + Brain 4 个 tab） | sans `text-xl` 20px semibold（PageHeader） | `--ui-font-display` sans **20px/600**（v1.34 对齐宿主） |
| Settings 区块标题 | sans 20px semibold（CSS 平行实现） | 同上（决策点 2；v1.34 后与旧值同尺寸，仅收敛为单 token） |
| 区块/卡片标题（following/tracking/cron/dashboard/settings-card） | sans `text-md` 15px semibold | `--ui-font-heading` sans 16px semibold |
| Dialog 标题（AddTracker/GraphFilter/模型编辑） | sans `text-lg` 16px semibold | 不变（已等于 heading 级） |
| micro-overline（TaskContext 标题、分组标签、palette 分组、图例） | `text-2xs` 11px 与 `text-3xs` 10px 混用 | 统一 `--ui-font-caption` 10px |
| chat SessionPane 标题 | Newsreader 16px semibold brand-red | sans 16px semibold brand-red（色保留） |

---

## 2. 全局设计决策（G1–G7，先立法后动工）

> V0 批次把 G1/G4/G6/G7 写入 spec v1.33；G2/G3/G5 已有法可依（§20.3/§21.3/§19），本节只定执行口径。

### G1 五级字阶消费总表（核心决策）

| 角色 | Token | 用在哪 | 屏幕上会怎么变 |
|------|-------|--------|----------------|
| 页标题 | `--ui-font-display`（sans **600 20px**，v1.34） | 所有 Hub 页 PageHeader + Settings 区块标题 | 尺寸维持 20px（用户反馈 28 偏大 + 宿主 Zotero h1=20px 无更大文字）；价值在单源 token 化 + 衬线清除，层级靠与 heading(16) 的档差 |
| 区块/卡片标题 | `--ui-font-heading`（sans 600 16px） | section h2 / 卡片标题 / Dialog 标题 / 面板标题 | 15px→16px，半号提升，全站一致 |
| UI 正文/控件 | 现有 `text-sm/base` + `--font-sans` | 列表行、标签、按钮 | 不变（已达标） |
| meta | `--ui-font-meta`（sans 12px） | 时间、计数、来源行 | 不变，补 tabular-nums（G2） |
| micro-overline | `--ui-font-caption`（sans 500 10px） | 分组标签、图例、palette 分组 | 11px 的缩到 10px，微小但统一 |
| 阅读正文 | `--ui-font-body`（Newsreader 15px） | **仅** markdown 层 / 研究报告正文 / digest | 不变；UI chrome 的 6 处衬线全部移除（S2） |

**首消费者即本计划**：`--ui-font-*` 五个 token 从 0 消费者变为全站字阶单来源。

### G2 对齐规则（§20.3 执行口径）

- 列表行：名称左对齐、时间/计数右对齐（Home 活动行、Following 事件行、Brain 活动行统一补齐）。
- 所有统计数字、时长、计数徽章加 `font-variant-numeric: tabular-nums`（部分已有，补全）。
- 表格列头文字左对齐、数值列右对齐（CoverageHeatmap、metrics 表、报告 bibliography）。

### G3 留白节奏三档（§21.3 执行口径，现有节奏合法化）

| 档 | 值 | 用途 |
|----|----|------|
| 区块间 | `--space-8` | 页面级分组（已普遍，合法化） |
| 组内 | `--space-3/4` | 卡片之间、表单行组 |
| 密集区 | `--space-1/2` + 48px/36px 分隔线行 | 列表行、表格单元、白名单 |

新增组件常量（Layer 3）：`--row-height-md: 48px`、`--row-height-sm: 36px`——行高不是间距配方，单点定义即可清掉 ≥6 处硬编码。

### G4 色彩经济计数细则（§21.1 细化，V0 入法）

**计数对象 = 功能色**：品牌色、激活通道色、页面特有装饰色。
**豁免三类**：
1. **语义状态色四件套**（success / warning / destructive / info）——语义基础设施，不是装饰；
2. **数据编码色**（`--type-*` / `--level-*` / `--chart-*` / `--discovery-*` / graph 边色 / 热图色阶）——等同图表色，**只能标注数据，禁止用作交互态**（hover/选中必须走中性或品牌）；
3. 中性 `--fill-*` / material 系。

**每页功能色 ≤3。判例**：LiteratureSearch 的 5 个 accent 实为 2 功能（blue 通道 + brand）+ 3 语义 → 合规；BrainConceptsTab 的 8 色族全是数据编码 → 豁免；Research dash 的 8 hue 三词汇 → 真问题在词汇不统一（S4），不在数量。

### G5 表面层级（§19 重申）

页面底 / 卡片 / 浮层三级封顶。本轮唯一新裁决：**浮层卡片三壳归一**（见组件层 C3）。

### G6 衬线边界（§20.2 细化，V0 入法）

- UI chrome（标题、标签、按钮、列表行、横幅、**统计数值**）**全部 sans**。
- Newsreader 只进三处：`.leadero-markdown.prose` 正文、研究报告正文、Brain digest 内容。
- 迁移清单（S2 的 7 处）：BrainOverview h3、BrainLensTab 标题、概念卡名按钮（表格模式已是 sans）、LiteratureSearchPage:616 横幅、SessionPane 标题、报告 h1/h2（V7 顺带改字阶时一并 sans 化）、StatCard 数值（`stat-value` 衬线→sans，V1）。

### G7 两个统一值（V0 入法）

- **进度条高度统一 4px**（现状 4px/8px 并存，ExtractionPanel vs Overview；Flat 基底下细条更对）。
- **micro-overline 统一 10px**（`--ui-font-caption`）。

---

## 3. 页面逐一规划

> 每页格式：现状一句 → 改动清单（类型 | 内容 | 屏幕上会怎么变 | 批次）。「令牌化」「死规则」「清硬编码」类条目多数不单独可见，**必须搭所在批次的可见改动一起做**（A13）。

### 3.1 Home（概览页）— 先锋批

现状：单列滚动 + 分组留白已成型；标题用 PageHeader 20px；h2 区块标题内联复制 5 次 + 负 margin hack；StatCard 数字体系已在。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 字阶 | PageHeader → `--ui-font-display` 28px | 主标题明显变大变重 | V1 |
| 组件 | 新建 `ui/SectionHeader`（title/desc/action 槽），替换 5 处内联 h2+负 margin hack | 标题 15→16px；描述与标题间距正常化 | V1 |
| 字阶 | StatCard 数值：衬线→sans（`stat-value` 的 `--font-display` 移除）；`tabular-nums` 已有核对即可；尺寸维持 20px（display 28px 留给页标题，数字不与标题抢层级） | 概览/统计数字从衬线老式数字变为无衬线直体数字 | V1 |
| 对齐 | 活动行时间右对齐 | meta 靠右 | V1 |
| 清硬编码 | `min-h-[48px]`→`--row-height-md`；20px 复选框占位→icon token；`p-3`→space token | 不可见 | V1 |

### 3.2 Search（搜索页）

现状：PageHeader + pill 分段 + 双源并联已成型；页面内字号 base/sm 混用；5 个 accent（判例合规）；工具横幅衬线。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 字阶 | PageHeader → 28px | 同上 | V3 |
| 字阶 | 输入行标签 `text-base`→`text-sm`，与全站控件标签统一 | 标签微缩 1px | V3 |
| 字阶(S2) | L616 工具横幅 `font-[var(--font-display)]`→sans | 横幅从衬线变无衬线 | V3 |
| 清硬编码 | `min-w-[120px]`×3、`w-48 h-[3px]` 进度条、`h-auto!` 写法 | 进度条改 4px 统一高度 | V3 |

### 3.3 Following（关注页）+ Cron

现状：语义类驱动（与 Home 的 utility 方言并存——**本轮不统一方言**，只调值）；区块标题 15px；dialog footer 混 Tailwind 刻度。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 字阶 | PageHeader → 28px | 同上 | V4 |
| 字阶 | `.hub-following-domain-title` 等 5 条标题规则 `--text-md`→`--ui-font-heading` | 区块标题 15→16px | V4 |
| 清硬编码 | AddTracker/Cron dialog footer `px-4 py-3`→space token；cron 区块 `gap space-2`→`space-3` 对齐兄弟区块 | 区块间距一致性 | V4 |
| 死规则 | `hub-settings-field-label` 类似别名如有涉改动文件顺带清 | 不可见 | V4 |

### 3.4 Graph（图谱页）

现状：无 PageHeader（唯一工具条直入的页）；58 个 hub-graph-* 选择器；~30 个数据编码色（豁免）。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 布局 | **维持无页头**（canvas 最大化，决策点 4） | 不变 | — |
| 字阶 | 图例/分组标签统一 caption 10px | 微小 | V8 |
| V9 | **display 降档（用户反馈触发）**：`--ui-font-display` 28px/700 → 20px/600（= 宿主 Zotero $font-size-h1，源码参照见 spec v1.34）；单 token 全站生效，无其他文件改动 |
| 清硬编码 | legend `max-height:40vh` 等如有涉改顺带 | 不可见 | V8 |

> 本页几乎不动：数据可视化面，色彩全豁免，布局已对。

### 3.5 Brain（六 tab + lens）

现状：pane 壳最干净；但 tab 间标题方言最乱（S1 重灾区）；热图 alpha 写死在 TSX。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 字阶 | Gaps/Lens 两 tab 补 PageHeader（titleAs h2，28px），删手写标题 | 两个 tab 的标题从 15px/衬线 20px 统一为 28px sans | V5 |
| 字阶(S2) | BrainOverview h3、Lens 标题、概念卡名按钮 → sans；卡片名保留 bold、表格名保留 medium（双密度有意，家族统一） | 衬线标题全部消失 | V5 |
| 死规则(S6) | Insights digest `h2(text-md) < h3(text-lg)` 反转修正 | digest 层级恢复正常 | V5 |
| 死规则(S6) | `.lens-contradiction-list` 补 `display:flex`（gap 生效）；`.type-latent` 补背景类 | 矛盾卡间距出现；latent 类型有底色 | V5 |
| 令牌化(S6) | 热图色阶 TSX alpha 公式（0.08+ratio*0.47）→ CSS `--heatmap-a1..a5` 五档 token，TSX 按档取类 | 视觉等价（同色阶），可主题化 | V5 |
| 死规则(S6) | UncertaintyIndicator `rgb(220,38,38)`→`--accent-red-strong`；modality-possible 补语义 token | 视觉等价 | V5 |
| 统一(G7) | ExtractionPanel 4px / Overview 8px 进度条 → 全 4px | 概览进度条变细 | V5 |
| 组件(S5) | SourcePills 删语义类上的 Tailwind 叠层，单源 CSS | 不可见 | V5 |

### 3.6 Stats（统计页，UsageDashboard）

现状：无页头，pill 分段直入；图表色已用 `--chart-c*`。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 字阶 | 新增 PageHeader（28px + 副题） | 页面有了门面 | V2 |
| 色彩(G4) | 非图表色审计：功能色 ≤3（预计 brand + 1 通道色即达标，若有第 4 个装饰色收掉） | 个别装饰色回归中性 | V2 |
| 对齐 | 统计数值 tabular-nums + 右对齐复查（byxxx 行已两轮修复，保成果） | 数字稳定 | V2 |

### 3.7 Research（深度研究，chat 侧仪表盘）— 最大单面

现状：active 双列（main+240px sticky aside）；completed 报告自建标题体系（h1 衬线 bold + h2 品牌色条）；状态徽章 color-mix 三词汇；20px 徽章复制 6 次。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 字阶 | 报告 h1/h2/h3 → 五级字阶（h1=display 28 sans、h2=heading 16、h3=body 强调），**移除 h2 品牌色条**（决策点 3） | 报告层级靠字号不靠色条，更 Swiss | V7 |
| 色彩(S4) | 状态徽章统一走 shadcn 语义四件套（color-mix 族保留为唯一来源），`--accent-*` 退出交互态、只留数据编码 | 个别绿/红深浅统一 | V7 |
| 组件 | 20px 徽章 6 处复制 → `StatusBadge` 原语（或 Badge size 统一） | 视觉等价 | V7 |
| 清硬编码 | StageCard 26/36px 圆 → 组件 token；aside 240px → token（`--detail-aside-width`） | 不可见 | V7 |
| 布局 | active 双列维持；`.hub-grid-detail` 继续空置（240px 固定 aside ≠ 1fr 流体列，不强行套） | 不变 | — |

### 3.8 Workspace + DashboardPanel

现状：左 chat 40% / 右 AI 可视化面板；面板标题 15px。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 字阶 | `.hub-dashboard-title` → heading 16px | 半号提升 | V8 |
| 清硬编码 | 320/560px 宽度钳制、48px 折叠轨 → token | 不可见 | V8 |

### 3.9 Settings（26 区块）

现状：左 7 组导航 + 单区渲染；SectionHeader 与 PageHeader 平行实现（S5）；QuickStartWizard 用 raw 600/500 字重；AiModels 删除按钮 raw Tailwind 色。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 字阶 | 区块标题 20px→display 28px（决策点 2） | 每个设置区有了页级门面 | V8 |
| 组件(S5) | SettingsSectionHeader 委托 ui/PageHeader（DOM 保留，类名收敛） | 不可见 | V8 |
| 清硬编码 | Wizard raw 600/500→`--font-weight-semibold/medium`；AiModels `text-destructive`→语义类；`hub-settings-field-label` 死别名清理 | 不可见 | V8 |

### 3.10 浮层与全局壳

| 表面 | 内容 | 批次 |
|------|------|------|
| HubShellV2 | 11px 文字→`--text-2xs`；`pr-3/size-7/h-14`→token | V8 |
| TaskContextPanel | micro 标题保留（caption 级合法）；22px 关闭钮→icon token | V8 |
| CommandPalette | kbd 20px×3→token + 第三处补 `hub-palette-reset` | V8 |
| HubSidebar | 无改动（208px 终裁） | — |

---

## 4. Chat 窗口规划（独立于 Hub 的第二战场）

### 4.1 空态 HomePage

现状：中性色 + 地球 + 标语，已经很 Minimalism。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 清硬编码 | 2rem 分隔线→token；HomePage 提示行 2 处内联 `style`→工具类 | 不可见 | V6 |
| 布局 | 维持（居中构图已是留白意图化的好例子） | 不变 | — |

### 4.2 对话流（MessageList + AgentRun）

现状：用户气泡 + 助手「文档感」无框排版——本身就是 Swiss 的形态，**不动结构**。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 色彩(S4) | MessageSearch 的 `bg-background/text-muted-foreground` 与 fill token 混用→统一 fill 系 | 视觉等价 | V6 |
| 组件 | VerificationPanel 内联样式→类（3 个 accent 点保留语义豁免） | 不可见 | V6 |
| 死规则 | `.action-btn` 残留 padding 规则核对 | 不可见 | V6 |

### 4.3 输入区（ChatInput/Toolbar/SlashMenu）

现状：聚焦 3px ring + 卡片容器，形态对。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 维持 | 全部（Toolbar Base UI 回退、SlashMenu capture listener 均为既定裁决） | 不变 | — |

### 4.4 SessionPane（历史浮层）

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 字阶(S2) | `.sidebar-title` Newsreader→sans（brand-red 保留为唯一功能色） | 标题字体变化，最直观的衬线清除 | V6 |
| 维持 | state 类字符串→data-attr **不做**（零视觉，A13） | — | — |

### 4.5 浮层卡片（Approval/Grill/Review/Resume）

现状：三套卡壳（approval 2px 边 + quinary 底；grill/overlay 1px 边 + material 底）。

| 类型 | 内容 | 屏幕上会怎么变 | 批次 |
|------|------|----------------|------|
| 组件(G5) | 新建 `ui/OverlayCard` 单壳，四卡迁移 | approval 卡边框 2px→1px、底色统一——浮层观感一致化 | V6 |
| 字阶 | ApprovalCard 标题 mono bold→sans semibold（mono 只留给代码/ID） | 标题字体统一 | V6 |

### 4.6 工具结果展示（tool-display.css）

现状：`--text-2xs/xs` 密集层，数据展示密度合理。

| 类型 | 内容 | 批次 |
|------|------|------|
| 维持 | 全部（密集数据区豁免留白节奏） | — |

---

## 5. 组件层规划

### 5.1 新建原语（3 个）

| 原语 | 职责 | 消费端 | 批次 |
|------|------|--------|------|
| `ui/SectionHeader` | 区块标题+描述+动作槽，heading 级 | Home ×5、后续各区 | V1 |
| `ui/OverlayCard` | 浮层卡单壳（1px 边 + material 底 + fade-in） | Approval/Grill/Review/Resume | V6 |
| `StatusBadge`（或 Badge 加 size 规范） | 20px 状态徽章单源 | Research dash ×6+ | V7 |

### 5.2 存量组件处置表

| 组件 | 处置 | 依据 |
|------|------|------|
| PageHeader | 升 display 级 + SettingsSectionHeader 委托 | G1 |
| StatCard | 数值 tabular-nums 复查 | G2 |
| Progress（两处自制） | 统一 4px | G7 |
| SearchInput/LoadingState/ErrorState/EmptyState/ErrorBanner | 已达标，不动 | — |
| TabBar pill | 不动（终裁：控制面唯一） | §8 |
| ChatInput 悬浮按钮组 | 不动 | — |

### 5.3 明确不做（A13 拦截清单）

- utility vs 语义类**方言统一**（只调值不改写法）
- CSS 大拆分（leadero-hub.css 3222 行保持；Brain 样式跨文件归属保持）
- SessionPane data-attr 化、SlashMenu 重迁移 Base UI、shadcn/accent 全站词汇合并（只在 V7 研究面内做）

---

## 6. 实施批次 V0–V8

| 批 | 内容 | 涉及文件（主） | 屏幕上会怎么变 | 风险 |
|----|------|----------------|----------------|------|
| **V0** | 立法增补：G1 映射表入 §1.3.1、G4 计数细则入 §21.1、G6 衬线边界入 §20.2、G7 两统一值入 §14；新增 `--row-height-md/sm`、`--detail-aside-width`、`--heatmap-a1..a5` token | spec + tokens.css | 零（纯立法） | 零 |
| **V1** | **Home 先锋批**（§3.1 全表）+ SectionHeader 原语 | HomePane/page-header/tokens | 页标题 28px；区块标题 16px；数字右对齐稳定 | 低 |
| **V2** | Stats（§3.6） | UsageDashboard | 统计页有门面；色彩审计 | 低 |
| **V3** | Search（§3.2） | LiteratureSearchPage（CSS 整合后位于 `Hub/search/`） | 标签统一；衬线横幅消失 | 低 |
| **V4** | Following+Cron（§3.3） | leadero-hub.css 5 条规则 + 2 dialog | 区块标题 16px | 低 |
| **V5** | Brain（§3.5） | brain*.css + 3 tsx + CoverageHeatmap | 标题归一；digest 层级修复；进度条 4px | 中 |
| **V6** | Chat 基建（§4.1/4.2/4.4/4.5） | sidebar/cards/timeline css + 3 tsx | SessionPane 标题 sans；浮层卡壳统一 | 中 |
| **V7** | Research dash（§3.7） | research-dash.css + 2 tsx | 报告标题字阶化；状态色统一 | 中 |
| **V8** | Settings+壳+收尾（§3.8–3.10） | settings ×4 + shell + palette | 设置区 28px 门面（若决策点 2 通过） | 低 |

**执行纪律**：
1. **V1 完成后停下来等用户肉眼验收**（重启 Zotero 看 Home），通过才继续 V2+；不通过就地调 token（28px 嫌大改一个变量全站生效）。
2. 每批同 commit 改三处（组件 + spec 若涉配方 + 守卫基线若漂移），过六守卫 + 双 tsc + `build-tailwind.mjs`（新组件含 Tailwind 类时必跑）。
3. 每批提交前核对并行会话状态（他山 AI 仍在活跃编辑研究管线）。
4. 批间可乱序（V2-V4 可互换），V5-V7 各自独立，V8 收尾。

---

## 7. 决策点（2026-08-20 用户授权自主裁决，全部按推荐执行）

| # | 问题 | 选项 | **裁决** |
|---|------|------|------|
| 1 | 页标题 28px 是否过大？ | A. 28px 标准 Swiss；B. 保守 20px 只加粗 | ~~A~~ → **B（v1.34 追改）**：用户实测反馈 28 偏大；Zotero 源码参照（h1=20px/h2=16px/base=13px，宿主无 >20px 文字）→ `--ui-font-display` = 600 20px/1.2 |
| 2 | Settings 区块标题也升 28px？ | A. 升（同页同律）；B. 保持 20px（表单页克制） | **A**（同页同律） |
| 3 | 研究报告 h2 品牌色条 | A. 移除，纯字阶；B. 保留（品牌记忆点） | **A**——色条是层级外包，Swiss 靠字号 |
| 4 | Graph 无页头 | A. 维持 canvas 优先；B. 补 PageHeader | **A**（维持） |

> 授权语境：用户回复「你可以自主决策」→ 视为「按推荐来」+ 开工许可。V1 验收门保留但后移：
> 28px 若事后嫌大，改 `--ui-font-display` 一个 token 全站回退，因此不必阻塞后续批次。

---

## 8. 红线与既有终裁（不可违反）

1. **A13**（§17）：零视觉收益纯重构不做——本计划所有「不可见」条目必须搭车可见批。
2. **侧边栏 208px 固定**（2026-08-16 终裁）：V0-V8 任何批次不碰。
3. **§18 间距契约**：不新增 spacing 档位（行高/宽度是组件常量，不是 spacing 配方）。
4. **pill = 控制面唯一分段器**（v1.19）：V5 不新增 tab 变体。
5. **Flat redline**（§19）：无新阴影、无立体；进度条统一 4px 是收紧不是放松。
6. **热图/图表/数据编码色豁免**（§21.1 + G4）：但禁作交互态。
7. **Newsreader ≥200 字阈值**（§20.2）：UI chrome 全 sans（G6）。
8. **spacing 三处同步**：任何配方改动同 commit 改组件+spec+守卫。

---

## 9. 验收标准（Definition of Done）

- [x] 全站标题只用五级字阶中的某级，`--ui-font-*` 消费者达标（display：PageHeader + Settings 区块标题；heading：SectionHeader/Home 5 处 + following/tracking/events/cron/dashboard 5 条 CSS + Brain 三处；详见落地记录），游离字号（方言标题）= 0
- [x] UI chrome 衬线 = 0（S2 七处清除：stat-value / LitSearch 横幅 / BrainOverview h3 / Lens 标题 / 概念卡名 / SessionPane 标题 / 报告 h1h2h3）
- [x] 每页功能色 ≤3（G4 口径）；完成态绿统一 --success（accent-green 退出该语义）
- [x] 硬编码 px 清单逐项关闭或降级为「布局钳制常量」（见落地记录豁免清单）
- [x] S6 实证缺陷 = 0（死规则/反转/双高度/缺类/缺 token 全修）
- [x] 六守卫 + 双 tsc + vitest 689 全绿；tw.css 重建类名核对通过
- [ ] 用户肉眼验收：终验门（全站巡览，重启 Zotero 后）——**唯一遗留，需用户执行**
- [x] spec 升 v1.33（修订记录含 G1/G4/G6/G7）

---

## 10. 落地记录（2026-08-20，V0-V8 当日全部完成）

### 10.1 批次执行摘要

| 批 | 实际落地 |
|----|----------|
| V0 | spec v1.33（§20.2 勘误对齐 token 实值 + G6/G7 细则、§21.1 G4 计数细则 + 三判例、§1.3.1 G1 消费总表）；token 增补：`--ui-font-*` 五枚内建行高（size/line-height 简写）、`--row-height-md/sm`、`--detail-aside-width`、`--stage-circle-md/sm`、`--heatmap-a1..a5`、`--modality-possible-bg/text`（亮暗双档） |
| V1 | PageHeader h1 → `[font:var(--ui-font-display)]`（20→28px）；ui/SectionHeader 新建（含 descClassName）；HomePane 6 处内联 h2+负 margin hack 收编；stat-value 衬线移除（tabular-nums 原已有，勘误）；48px→`--row-height-md`、复选框占位→icon-lg+radius-xs、`p-3`→token；活动行时间补 tabular-nums |
| V2 | UsageDashboard 顶部 PageHeader（usage-title + 新 key `usage-page-sub` ×3 locale）；色彩审计通过（非图表功能色仅 accent-blue 单通道） |
| V3 | LiteratureSearchPage：4 处标签 base→sm、工具横幅衬线移除（L616）、进度条 3px→4px（`--space-1`） |
| V4 | following/tracking-events/tracking-entities/cron 四条标题规则 → `font: var(--ui-font-heading)`；AddTracker/Cron dialog footer → space token；cron 区块 gap 2→3 对齐兄弟 |
| V5 | Gaps/Lens 收编 PageHeader（titleAs=h2）+ 工具行（Anatomy 模式）；死规则×2 修（lens-list 补 flex、type-latent 补类）；digest h2<h3 反转修复；热图色阶 TSX 公式 → `data-density` 五档 × `--heatmap-a*` token（视觉等价）；`rgb(220,38,38)`→`--accent-red-strong`；modality-possible 语义 token 化（暗色走 tokens 同名覆盖）；概念卡名/Overview h3/ExtractionPanel h3 衬线清除；进度条 8px→4px；SourcePills Tailwind 叠层剥离（CSS 单源 + hover 补位）；gaps/lens 死 CSS 规则删除 |
| V6 | SessionPane 标题衬线→sans（品牌红保留）；approval 卡归一基座配方（2px 边+quinary 底 → 1px+material-sidepane）；grill-card 并入基座选择器去重 |
| V7 | 报告 h1/h2/h3 衬线清除 + h2 品牌色条移除（D3）；evidence-map 分节标题色条移除；20px 徽章族 8 处复制 → 共享基座 + 配色变体（-90 行）；相位圆 36/26px + aside 240px → token；完成态 `--accent-green`→`--success`（同语义单源） |
| V8 | Settings 区块标题 → display 28px（D2）；dashboard 标题 → heading；Wizard raw 600/500 → token；HubShellV2 11px×2 + pr-3 → token；TaskContext 36px 行 + 22px 关闭钮 → token；CommandPalette kbd ×3 → `--space-5` + 第一枚补 reset 类；`hub-settings-field-label` 死别名删除（McpSection 两处改 form-label） |

### 10.2 实施偏差裁决（与 §3-§6 原文的差异，均当场裁决并记录）

| # | 原计划 | 实际 | 依据 |
|---|--------|------|------|
| 1 | Gaps/Lens 用 SectionHeader 收编 | 改用 **PageHeader titleAs=h2**（28px）+ 工具行 | 兄弟 tab（Overview/Concepts/Anatomy/Insights）全是 PageHeader——tab 间一致性优先 |
| 2 | ApprovalCard 标题 mono→sans | **保留 mono** | skillId 是工具 ID，「mono 只留给代码/ID」惯例本身合法（§16.6） |
| 3 | VerificationPanel 内联样式类化 | **取消** | 勘察指控不实：实为纯 Tailwind 工具类，无内联 style 对象；迁移=零视觉翻新 |
| 4 | MessageSearch shadcn/fill 混用统一 | **取消** | `--muted-foreground` ≡ `--fill-tertiary`（oklch 0.553 同值），纯词汇洁癖 |
| 5 | HomePage(chat) 内联样式/2rem 分隔线清理 | **取消** | 零视觉，A13 |
| 6 | ui/OverlayCard TSX 原语 + 四卡迁移 | **CSS 层归一替代**（approval 并基座、grill 并选择器） | 视觉等价；TSX 包装层属零收益翻新 |
| 7 | StatCard 数值升 display 28px | **维持 20px** | 数字不与页标题抢层级；display 留给每页唯一门面 |
| 8 | 热图「TSX alpha 公式改 CSS」 | 落为 **data-density 五档 + token** | 同目标更干净：TSX 只算档位，颜色可主题化 |
| 9 | 页面页头（PageHeader h1/h2 门面）全站保留 | **全站退役**（2026-08-21 用户裁决「所有页都不需要 pageheader」，spec v1.36） | 导航身份由侧栏承担，Graph 先例成通例；12 处消费删除 + 19 死键清除 + hub-search-seg 间距恢复 |

### 10.3 豁免常量清单（S3 关闭口径：判为「布局钳制/图几何常量」，留档不再追）

`min-w-[120px]`×3（搜索筛选器最小宽）、`w-48`（不确定进度条宽）、`h-auto!`（合法 Tailwind v4 important 语法）、Workspace 320/560px 宽度钳制、48px 折叠轨、`h-14` 品牌头（2026-08-16 立法常量）、PaperGraph 图几何常量（MIN_NODE_R 等，canvas 内）、`max-height: 150px`（knowledge-item 数据区钳制）、`max-height:40vh`（图例响应式）、Spinner size 数字（16 为 v1.31 立法值）。

> **2026-08-21 spec v1.35 §22.1 立法后口径升级**：本清单中的钳制类值转为「待登记候选」，按触点迁移进 Layer 3 语义常量（登记表见 component-spec §22.1）；图几何常量（canvas 内）与 Spinner size 维持原豁免口径。完整候选清单（HEAD ~30 处含建议归宿，同日 §22 合规审计）见 `docs/layout-contract-audit-2026-08-21.md`。

### 10.4 终验矩阵（2026-08-20）

| 检查 | 结果 |
|------|------|
| 六守卫（scope/orphans/tokens/dark/spacing/ui-adoption） | ✅ 全绿（0 raw interactive / 174 文件） |
| 双 tsc（主树 + tsconfig.react.json，i10n 再生后复跑） | ✅ |
| vitest | ✅ 689 passed / 4 skipped |
| build-tailwind.mjs | ✅ 935 规则；`[font:var(--ui-font-*)]`/`--row-height-*`/`--space-5` kbd 逐一核对编译在产物 |
| zotero-plugin build --dev + gen-locale-keys | ✅ 3066 keys（含 usage-page-sub） |
| 用户肉眼验收 | ⏳ 待重启 Zotero 巡览（唯一用户侧遗留） |

### 10.5 全项复核（2026-08-20 深夜，CSS 整合后按新文件结构）

对 V1-V8 全部剩余子项（首轮只抽查各批代表点）逐一 grep 实测，**全部落地**：
V1 HomePane（SectionHeader×6 消费 + row-height-md×3 + tabular-nums）；V3（衬线横幅 0 残留 / text-base 标签 0 / 进度 4px）；V4（双 dialog footer 令牌化 + cron gap space-3）；V5 九子项全中（Gaps/Lens PageHeader / digest h2=lg / lens-list 补 flex / type-latent 补类 / rgb 0 残留 / modality token 3 处消费（原文「×10」系把 token 定义与暗色档计入的过宽计数，2026-08-21 审核勘误）/ SourcePills 单源 / 进度 4px）；V7（几何 token×3 + 完成态 --success）；V8 全项（settings display / raw 字重 0 / 11px 0 / TaskContext×2 / palette reset×3 / field-label 死别名清除）。

**V6 超额**：并行会话把四卡（Approval/Grill/Review/ResearchResume）在 TSX 层统一挂 `.leadero-overlay-card` 基座类（本计划原为 CSS 级归一），per-card 选择器保留但为空——§10.2 偏差 #6 的「CSS 归一替代」再被升级为组件级归一。

**有意未做**（非遗漏）：§10.2 八项 A13 裁决放弃项 + §10.3 豁免常量清单，维持原判。

---

## 11. 2026-08-21 全面审核补遗

> 用户指令「按照大规模实施文档对 leadero 的可视化部分进行全面的审核」→ 逐批 grep 实证 + 干净 worktree 复跑验证。

### 11.1 审核结论

| 维度 | 结果 |
|------|------|
| V0-V9 落地声明属实度 | **~98%**（逐批证据见审核会话记录；提交链 4f1f677e→4317310f 完整） |
| 提交态终验 | 六守卫 ✓ + 双 tsc exit 0 ×2 + vitest 684/685（唯一失败为 worktree 缺 gitignored `test/fixtures/a.pdf` 的工件，主树通过）——git worktree 在 HEAD=4317310f 干净树复跑证明 |
| 实质缺口 | **P1 ×1**：TSX 侧衬线残留（下节），当日修复 |
| 文档级出入 | P2 ×2：LiteratureSearchPage 路径漂移（已勘误）；modality「×10」过宽计数（已勘误） |

### 11.2 P1 衬线残留（双盲区，已修 2026-08-21）

S2 勘察（08-20）与「全量可视化组件合规审计」（08-20 深夜）都只扫了 **CSS 文件侧**的 `var(--font-display)`；**TSX 里的 Tailwind 任意值类** `font-[family-name:var(--font-display)]` 两轮均未覆盖。实际残留 4 文件 5 处（搜索结果卡/期刊卡标题，G6 列表行角色）：

| 文件 | 行 | 修复 |
|------|-----|------|
| `JournalSearch/JournalListItem.tsx` | 52 | → `--ui-family-display` |
| `JournalSearch/JournalMetricCard.tsx` | 55、321 | → 同上 |
| `LiteratureSearch/LiteratureResultCard.tsx` | 92 | → 同上（顺带规范为显式 `family-name:` 形式） |
| `Semantic/ResultItem.tsx` | 65 | → 同上 |

验证：全库 TSX 字体类残留 = 0；tw.css 重建 + 转义类名脚本核对编译在产物；守卫 5/6 绿（check-tokens 红 = 并行会话 space-10/11 清扫进行中，见 §22.1 立法，非本修引入）；react tsc 0 错误。**DoD「UI chrome 衬线 = 0」自此真实闭环。**

### 11.3 归因备注

审核时工作树的 tsc/vitest 红（memory.ts TS18046、discussion/ 新模块、catch 行为测试 ×6）经干净 worktree 对照全部归因于并行会话进行中的 catch 改造；memory.ts 错误后已由该会话自行修复。tw.css 类名核对必须走脚本文件查转义形式（shell 内嵌 grep 双重假阳性教训再验证）。
