# Leadero 外观设计全面评价与优化方案

> 日期：2026-08-18
> 方法：三路并行探查（设计令牌与 CSS 架构 / Hub 全页面 / 组件视觉模式）+ 12 份既有审计记忆综合。
> 范围：addon/content/chat/react/ 全 CSS 文件（32 source + 1 build output）、src/react/components/ui/ 全部 primitives、Hub 九页面布局与视觉模式。
>
> **更新记录（2026-08-18 下午，第二批次并入）**：
> ① mockup 对照评审结论（可学/改译/红线三档裁决）与 stats 视觉批次 **7 个原子提交落地状态**（755f1a6d..553b79a5，双 tsc 0 错 / vitest 659 绿 / 生产包 / 5 CSS 守卫全过）；
> ② 全 Hub 残留清单逐项核实结果（pill 立法 / 静态阴影 / 数据面红色 / 死类四项横切检查的实测数据）；
> ③ 修正原文两处失实：MethodSelector 实际路径在 `Hub/research/`（非 `Research/`）；Search 结果卡违规"需先验证"→ 已核实两处均在；
> ④ 修正 §4.2 建议代码的两处自伤：EmptyState 补丁不应加 box-shadow（违反 §19"阴影只属于浮层"）；token 名按项目既有拼写修正为 `--fill-quarternary`（原文 `--fill-quaternary` 不存在，若照抄会挂 check-tokens 门禁）。

---

## 总体判断

**基建优秀，成品中上，落差在"最后一公里"。**

令牌体系、浮层基建、组件原语这套底层已经做到了开源项目里少见的纪律性。Hub 骨架清晰、留白充足、信息分组明确。但用户实际看到的页面上，残留着几个"一眼能看到"的粗糙点——以及若干只有开发者知道的架构债务正在静默侵蚀视觉一致性。

核心矛盾：**legacy hand-written CSS 与 Tailwind 双引擎并存，导致视觉行为分裂为两个子系统，随时间逐渐漂移。**

---

## 一、设计系统现状（代码事实）

### 1.1 设计令牌体系（三层架构）

文件：`addon/content/chat/react/leadero-tokens.css`（41KB）

**Layer 1 — Primitives（基础值，组件不直接引用）**
- 颜色：`--color-blue-500` / `--color-red-600` / `--color-brand` #b5343a / 知识图谱等级色 L1-L5
- 字体：`--font-sans` / `--font-mono` / `--font-display`（Newsreader 学术衬线，自托管 woff2 子集）
- 圆角：`--radius: 0.625rem` 单源驱动，派生 `--radius-xs`(3px) → `--radius-pill`(999px)
- 间距：4px 网格 + Apple HIG 中间值（3px / 3.5px / 4.5px 等）
- 图标：`--icon-xs`(10px) → `--icon-2xl`(48px)
- 阴影：flat single-layer only（`--shadow-xs` 到 `--shadow-lg`）。**设计红线：静态内容卡片零投影，阴影只属于浮层**
- 动效：`--ease-decelerate` / `--ease-standard` / `--ease-spring` + 四级 transition token
- z-index：`--z-base`(1) → `--z-topmost`(10000)，有意留空档

**Layer 2 — Semantic Aliases（设计语义，由 primitives 合成）**
- Accent alpha ramp：`--accent-blue-faint`(3%) → `--accent-blue-vivid`(75%)，覆盖 blue/red/green/yellow/caramel/orange/teal/purple
- 品牌：`--leadero-brand` / `--leadero-brand-bg` / `--leadero-brand-light`
- 填充背景：`--fill-primary-bg` / `--fill-secondary-bg`
- 知识类型色（Brain + ForceGraph）：`--type-method` / `--type-theory` / `--type-fact` 等，含 `-bg` alpha 变体
- 图谱结构色：`--level-L1` → `--level-L5` / `--graph-node-default`
- 图表分类色：`--chart-c1` → `--chart-c10`（light 用 600-tier，dark 自动降 400-tier）
- Usage 专用色：input/output/cache 分段 + 热图 + 阅读条

**Layer 3 — Component Tokens（组合态，组件 CSS 直接消费）**
- 按钮：`--btn-padding-compact`
- 卡片：`--card-bg` / `--card-border` / `--card-radius` / `--card-padding`
- 滚动条：`--scrollbar-width`(6px) / `--scrollbar-thumb` / `--scrollbar-thumb-hover`
- 对话框：`--dialog-bg`
- 消息气泡：`--bubble-bg` / `--user-bubble-bg` / `--user-bubble-hover`
- Hub 布局：`--hub-bg-page` / `--hub-bg-elev` / `--hub-bg-hover` / `--hub-border-card` / `--hub-nav-width`
- 内容容器：`--page-content-padding` / `--readable-max-width`(780px) / `--readable-max-width-wide`(800px)

**shadcn Stone 官方主题桥接**
`--background` / `--foreground` / `--card` / `--primary` / `--secondary` / `--muted` / `--accent` / `--destructive` / `--border` / `--input` / `--ring` / `--sidebar-*` / `--chart-1` → `--chart-5` 等语义变量定义为 official shadcn Stone OKLCH 值，通过 `tw-source.css` 的 `@theme inline` 桥接到 Tailwind 工具类（`bg-primary` / `text-muted-foreground` 等）。

**Zotero 原生变量遮蔽**
在 `.leadero-root` 内，Zotero 的 `--fill-primary` → `--fill-senary` / `--material-sidepane` / `--material-background` 被 **shadow** 为 Stone OKLCH 值。300+  legacy 引用自动采用成熟色板，零组件改动。Zotero 自身值在 `:root` 和 XUL 路径保持权威。

**验证管线**
`scripts/check-tokens.cjs` 强制要求：每个 `var(--xxx)` 引用必须 resolves 到四个来源之一：
1. `leadero-tokens.css`（静态定义）
2. `leadero-theme-fallback.css`（独立窗口回退）
3. `scripts/zotero-vars.json`（Zotero 7 原生变量契约）
4. `scripts/theme-vars.json`（运行时注入变量白名单）

未引用但已定义的 token 产生 warning；引用了但未定义的 token 产生 error 并阻断构建。

### 1.2 CSS 架构（双引擎混合）

文件清单（32 source + 1 build output，全部在 `addon/content/chat/react/`）：

| 文件 | 大小 | 职责 |
|------|------|------|
| `leadero-tokens.css` | 41KB | 令牌定义 + Newsreader @font-face |
| `leadero-layout.css` | 7KB | 根布局 + XUL reset + `@layer base` UA normalize |
| `leadero-baseui.css` | 4.4KB | Base UI portal 层 + isolation stacking context |
| `leadero-animations.css` | 11KB | 全部 @keyframes（含 legacy alias） |
| `leadero-shared.css` | 15.6KB | 共享组件：StatCard / Pagination / Form / TagInput / SidebarPane / DetailPanel / Scrollbar / hub-card / Donut / focus-visible |
| `leadero-utilities.css` | 2.8KB | 残余工具类（search overlay / panel slide / focus-visible） |
| `leadero-theme-fallback.css` | 2.3KB | 独立窗口 accent 回退 + dark mode 硬编码修复 |
| `leadero-hub.css` | 105KB | **最大文件**。Hub 骨架 + Graph/Research/Following/Search/Brain/Settings 全页内容样式 |
| `leadero-hub-home.css` | 9.7KB | Hub Home 页专属 |
| `leadero-hub-palette.css` | 5.2KB | Hub 调色板 |
| `leadero-homepage.css` | 6KB | Chat Home 页 |
| `leadero-thread.css` | 2.3KB | Thread 视图 |
| `leadero-timeline.css` | 7KB | 消息渲染 / collapsible / streaming cursor |
| `leadero-input.css` | 27.5KB | Chat Input / Toolbar / Slash Menu / Attachment / Toast |
| `leadero-sidebar.css` | 39KB | 侧栏容器 / Session / AgentRail / ActionPanel |
| `leadero-cards.css` | 8.6KB | SearchBar / ApprovalCard / ResearchCard / ReviewCard |
| `leadero-markdown.css` | 14.9KB | 学术 editorial prose 层（serif 15px/1.75 / headings / code / table / KaTeX） |
| `leadero-md-code-block.css` | 1KB | Code Block 组件 |
| `leadero-agent.css` | 3.9KB | Agent 样式 |
| `leadero-tool-display.css` | 16.5KB | Tool Call 展示 |
| `leadero-brain.css` | 14.1KB | Brain 仪表板 |
| `leadero-brain-concept.css` | 21KB | Brain Concept 详情 |
| `leadero-brain-graph.css` | 3.9KB | Brain 力导向图 |
| `leadero-usage.css` | 23.2KB | Usage 仪表板 / 热图 / 雷达图 |
| `leadero-research-dash.css` | 33KB | Research 仪表板 |
| `leadero-task-card.css` | 4.9KB | TaskCard |
| `leadero-semantic.css` | 1.3KB | Semantic 仪表板（几乎为空） |
| `leadero-literature-search.css` | 3.5KB | Literature Search |
| `leadero-journal-search.css` | 7.7KB | Journal Search |
| `discovery/discovery-forms.css` | 6KB | Discovery Form Dialog（仍被 GraphFilterDialog 使用） |
| `shadcn-utils.css` | 16KB | Tailwind 自定义变体（`data-open` / `data-checked` 等）+ @utility 定义 |
| `tw-source.css` | 6.4KB | Tailwind v4 配置入口（`@theme inline` + typography 插件） |
| `tw.css` | 105KB | **构建输出**。Tailwind v4 编译 + `.leadero-root` 前缀注入 |

**优先级规则（ specificity cascade，高 → 低）：**
1. Inline styles
2. Unlayered `.leadero-root .class`（leadero-*.css）— **恒胜** Tailwind utilities
3. Tailwind `!` 修饰符
4. `@layer utilities` `.leadero-root .class`（tw.css）
5. `@layer base`（UA normalize）
6. Browser defaults

**关键含义：**
- 手写 CSS 无 `@layer`，永远压在 Tailwind utilities 头上
- 但如果 hand-written rule 和 Tailwind rule specificity 相同（都是 0,2,0），**后注入的赢**——这就是 cn-input/textarea override bug 的根因

**构建管线守卫：**
- `scripts/build-tailwind.mjs`：编译 tw-source.css → 注入 `.leadero-root` 前缀 → 修复 Firefox 不兼容语法
- `scripts/check-css-scope.cjs`：强制所有 class 选择器以 `.leadero-root` 开头
- `scripts/check-tokens.cjs`：验证每个 `var(--xxx)` 引用合法
- `scripts/check-css-orphans.cjs`：查找无消费者的死 CSS 规则
- `scripts/gen-theme-vars.cjs`：生成运行时注入变量清单

### 1.3 组件原语库存

`src/react/components/ui/` 下 48 个 primitives，全部基于 `@base-ui/react`（非 Radix），使用 `cn()` + Tailwind + `cva`：

| 类别 | 组件 |
|------|------|
| 布局/表面 | `Sidebar` / `ScrollArea` / `Separator` / `Breadcrumb` |
| 输入/表单 | `Input` / `Textarea` / `Select` / `Combobox` / `Checkbox` / `RadioGroup` / `Switch` / `Slider` / `NumberField` / `ToggleGroup` / `SearchableSelect` / `TagInput` |
| 动作 | `Button` / `ConfirmButton` / `ConfirmDialog` |
| 反馈 | `Tooltip` / `Toast` / `Badge` / `Alert`(Banner) / `Progress` / `Skeleton` / `Spinner` / `GlobeSpinner` / `EmptyState` / `ErrorBoundary` |
| 浮层 | `Dialog` / `Sheet` / `DropdownMenu` / `ContextMenu` / `DetailPanel` |
| 导航 | `Tabs`(`TabBar`) / `Sidebar`(full v4) |
| 数据展示 | `Avatar` / `Chip` / `Donut` / `OrbitRings` |
| 主题/Portal | `ThemeScope` / `reui-portal` / `portal-scope` / `TintedIcon` |

**重点观察：**
- `Card` / `Table` / `TableCell` **缺失**。各页面 reinvent 卡片和表格样式。
- `cva` 仅用于 `Button` 和 `SidebarMenuButton`；`Badge` / `Chip` / `Tabs` 用 inline map 实现变体——不一致但非 bug。
- `number-field.tsx.bak` 残留在 `ui/` 目录（待清理）。

---

## 二、Hub 页面视觉现状

### 2.1 布局骨架

```
ThemeScope (.leadero-root)
└── SidebarProvider
    ├── HubAppSidebar（collapsible icon sidebar, w = calc(var(--spacing) * 52)）
    └── SidebarInset
        └── div.flex.flex-1.min-h-0.overflow-hidden
            ├── HubSidebar（仅 Research 任务侧栏，其余 func 为 null）
            └── HubMainArea
                └── main.hub-main
                    └── div.hub-content
                        └── hub-pane-slot（keep-alive 懒挂载，9 个 func 各一槽）
```

- 无全局 max-width 容器。各 pane 自行管理内部间距。
- Section 间距使用 `--space-*` token + Tailwind `gap-*` / `p-*` 混合。
- `hub-pane-slot` 切换使用 `display:toggle` + `.hidden`（ specificity 0,2,0 高于 .hidden 的 0,1,0，需显式声明 `.hub-pane-slot.hidden`）。

### 2.2 导航视觉

**主导航（HubAppSidebar）**
- shadcn `Sidebar` collapsible="icon"
- 品牌头：56px 高，"L" logo + "LeadeRo" + sub-brand；折叠态文字隐藏
- 三组 nav：Overview（Home/Stats）/ Knowledge（Graph/Brain/Search，Search 隐藏仅命令面板可见）/ Work（Research/Following/Workspace）
  - 2026-08-18 去重修复（755f1a6d）：en-US 条目名 "Knowledge" 与分组名撞名 → 改 "Brain"；zh-TW 知識庫 → 學術腦（对齐 zh-CN）。三语言不再有组内重名
- Settings 放在 SidebarFooter，与命令面板快捷键并列
- Active 态：`SidebarMenuButton variant="lean"` + `isActive` prop
- **亮点**：折叠态 tooltip 双行显示（标签 + 功能描述），非简单重复标签 `HubShellV2.tsx:161-175`

**Settings 左导航**
- 自定义 `hub-settings-nav`，7 组 26 项
- Active：`Button variant="ghost" size="sm"` + `is-active` class + `aria-current="page"`
- 唯一 persistent 双栏布局的页面（左 nav + 右 content）

**无面包屑**。各页用 `h1` + 透明 page-header 自报家门。

### 2.3 表面双策略（Scheme A / Scheme B）

`HubShellV2.tsx:70-89` 读取 `localStorage("leadero-hub-surface")`：

| | Scheme A（默认） | Scheme B（`"gray"`） |
|---|---|---|
| 页面背景 | white | Stone-100 `oklch(0.97 0.001 106.424)` |
| 卡片边框 | `--hub-border-card` 实体色 | `transparent`（border-only 分离 → 背景对比分离） |
| Portal 浮层背景 | `--material-sidepane` | `--hub-bg-elev`（确保浮层落在卡片表面上而非灰页） |
| EmptyState | `border-dashed border-border bg-card/50` | 同左（**问题：与无框卡片脱节**） |

作用域：`hub-surface-scope` class 挂到所有 `.leadero-root`（应用根 + portal 层兄弟节点）。

### 2.4 数据可视化组件

| 组件 | 位置 | 说明 |
|------|------|------|
| `Heatmap` | Usage/Brain | 年/月日历热图 + 单组选色器圆点对角预览；2026-08-18 增：独立副标题行（53 周固定窗口注记）+ 事件委托 ref 驱动浮动 tooltip（单例、零重渲染、替代原生 title 的 1 秒延迟；浮层允许阴影） |
| `CoverageHeatmap` | Brain | Domain × Level 覆盖矩阵，alpha 0.08→0.55 插值 |
| `StatCard` | Home/Usage | 2×2 网格，icon + label + 大数值 + 环比副行。**注意实现双轨**：Home 用本地组件（`HomePane.tsx:553`，icon/label/value/sub 四件套），Usage 两处卡片组是同构裸 markup（`.leadero-stat-card`），Brain 概览又共享该 CSS 类——三处同构不同实现，是 StatCard 提升到 `ui/` 统一的自然抓手（见优化方案第二批） |
| `PaperList` | Usage | 2026-08-18 新增：阅读分布"按文献"视图富列表行（迷你条=分钟归一化 / 标题 / 期刊·一作·年份 / N 次·Ym），Top-5 + 展开；数据走新 RPC `usage.getItemMeta`（`src/bridge/itemMeta.ts` 纯函数 + 7 测试）。mockup 的 60% 进度与 Done 徽章因无数据源被裁 |
| 分段横条 | Usage | input/output/cache 三段，固定调色盘 |
| `Donut` | ui/ | SVG stroke-dasharray 环，已定义但 Hub 未使用 |
| `PaperGraph` | Brain | D3-force 力导向图，year-color 渐变 + edge-type legend |
| `UnifiedGraphCanvas` | Graph | SVG/Canvas 双渲染器，>320 节点自动切换 |

### 2.5 空态 / 加载 / 错误 一致性

| 页面 | Loading | Empty | Error |
|------|---------|-------|-------|
| Home | `StatCardSkeleton` ×4 | `EmptyState` + 引导 CTA | — |
| Following | `EmptyState busy` | `EmptyState` + CTA to Graph | — |
| Graph | — | `EmptyState` + CTA to Brain | — |
| Search | `EmptyState busy` + 动画条 | `semantic-no-results` / `lit-initial-hint` | — |
| Stats | `hub-home-skeleton-bar` | 紧凑 `usage-no-data` / `reading-no-data` | — |
| Research | **裸 `<Spinner>`**（唯一不一致） | `EmptyResearchState` 自定义 | — |
| Brain | `Spinner` overlay | 各 tab 自行处理空行 | — |
| Settings | 不使用 | section header + pref field 直出 | `ErrorBanner` |

**问题：ResearchPane loading 态用裸 Spinner，其余页面用 EmptyState/Skeleton 体系，视觉语言不统一。**

---

## 三、做得好的部分

1. **令牌单源纪律**：颜色/间距/圆角/阴影/字号全链路单点定义，三层架构清晰。构建期 triple-check（tokens / scope / spacing）自动校验，这在插件生态里属前沿水平。
2. **浮层体系全仓库最健康**：PortalScope + `isolation:isolate` + z-index 令牌化。弹窗/提示/菜单被裁剪、样式丢失这类历史问题已系统性根治。
3. **Hub 组件原语高度统一**：48 个 Base UI primitives，`data-slot` 防泄漏，focus ring / disabled / aria-invalid 覆盖完整。
4. **平地设计红线执行彻底**：§19 确立"边框制"白底方案，静态卡片零投影，hover 不抬升。
5. **表面双策略成熟**：用户可选择的灰页/白页是成体系的设计实验，非临时 hack。
6. **Newsreader 学术层**：prose 衬线 + 等宽代码 + KaTeX 学术内容渲染完整，与产品定位高度契合。
7. **暗色模式**：`prefers-color-scheme: dark` 媒体查询 + 完整 token override，自动跟随 Zotero 主题。
8. **Hub 侧栏折叠态 tooltip**：双行（标签 + 描述）是精致的交互细节。

---

## 四、核心问题（按用户可感知程度 + 架构风险排序）

### P0 — 视觉 Bug（用户直接感知，必须修复）

#### 4.1 `cn-input` / `cn-textarea` 静默覆盖手写皮肤

**根因**：`leadero-*.css` 中定义了 `.chat-input` / `.sidebar-search-input` / `.hub-cron-input` 等 input 皮肤（padding / border / background / font-size），specificity 均为 0,2,0。Tailwind 构建输出的 `cn-input` / `cn-textarea` 规则也是 0,2,0，但注入顺序在后，**平局情况下后注入者赢**。

**影响范围（7+ 组件）：**
- `ChatInput`（`.chat-input` in `leadero-input.css`）
- 侧栏搜索（`.sidebar-search-input` in `leadero-sidebar.css`）
- 搜索栏（`.search-bar-input` in `leadero-cards.css`）
- `GrillCard` textarea（`.grill-card-textarea` in `leadero-cards.css`）
- Cron 输入（`.hub-cron-input` in `leadero-hub.css`）
- Graph filter keyword（`.hub-graph-filter-keyword` in `leadero-hub.css`）

**表现**：这些 input 的 padding / border / background / font-size 声明实际为死代码，视觉上退化为 Tailwind 默认 input 样式，与周围手写 CSS 不协调。

**修复方向**：
- 方案 A（推荐）：compound selector `.leadero-root .cn-input.hub-cron-input`，specificity 升到 0,3,0
- 方案 B：将 affected rules 移入 `@layer components`（需 tw.css 重建 + 大量测试）
- 方案 C：TSX 中使用 `!` 修饰符（局部止血）

#### 4.2 EmptyState 在 Scheme B 下与整体脱节

Scheme B（灰页无框）时，`--hub-border-card` 变为 `transparent`，所有卡片边框消失。但 `EmptyState` 使用硬编码 `border-dashed border-border bg-card/50`，**成为唯一仍有"框"的元素**，视觉上像"未完成的占位符"而非"空状态"。

**修复**：在 `[data-hub-surface="gray"]` scope 内重写 EmptyState（注意：**只用边框/背景差，不加 box-shadow**——EmptyState 是内联内容不是浮层，加阴影会违反 §19"阴影只属于浮层"，原文建议代码已按此修正）：
```css
[data-hub-surface="gray"] .empty-state {
  border-style: solid;
  border-color: var(--fill-quarternary);
  background: var(--fill-secondary-bg);
}
```

### P1 — 一致性问题（显著提升品质感）

#### 4.3 业务组件双 styling 体系

约 12+ 业务组件仍使用 legacy `leadero-*.css` 类名，与 Tailwind 体系形成两个视觉子系统：

| 组件 | Legacy 类 | 定义文件 |
|------|-----------|----------|
| `AgentRunView` | `.leadero-agent-run` / `.leadero-user-row` / `.leadero-assistant-row` | `leadero-agent.css` |
| `Agent/TaskCard` | `.task-card-row` / `.task-card-meta` / `.task-card-error` | `leadero-task-card.css` |
| `Agent/TaskListPanel` | 混合 `mb-[var(--space-2)]` + legacy 类 | `leadero-agent.css` |
| `Agent/LiveProgress` | `.live-progress-v2` / `.lpv2-thinking-body` / `.inline-tool-call-body` | `leadero-agent.css` |
| `Agent/ResearchProgressView` | `.research-phase-bar` | `leadero-agent.css` |
| `AgentRun/UserRequest` | `.leadero-user-request-edit` / `.leadero-user-request` | `leadero-input.css` |
| `AgentRun/VerificationPanel` | `.leadero-verification-panel` | `leadero-cards.css` |
| `HomePage` | `.leadero-homepage` / `.leadero-homepage-scroll` / `.leadero-input-area` | `leadero-homepage.css` |

这些组件仍引用 design tokens（`var(--space-*)` / `var(--fill-*)`），所以参与 theming，但**结构性样式由 CSS 文件而非 Tailwind  utilities 驱动**。随着 token 和 primitives 演化，两个子系统会逐渐漂移。

#### 4.4 缺失 Card / Table 原语

- **无 `Card`**：各页面 reinvent 卡片样式。`EmptyState` 用 `rounded-lg border border-dashed border-border bg-card/50`，Settings 用 `rounded-lg border bg-background shadow-sm`，Home 用 `hub-home-card`，Following 用 `hub-card`——至少 5 种卡片视觉方言。
- **无 `Table`**：`KeyValueTable` / `MetricsDisplay` / `PrefFields` / `ItemColumnsSection` 四处使用 raw `<table>` + 内联 Tailwind，无共享设计系统wrapper。

#### 4.5 `.sb-head` / `.sb-list` 重复定义

`leadero-hub.css:73-92` 与 `leadero-shared.css:343-375` 存在**完全相同的类名和规则**。历史遗留（Hub 侧栏首次搭建时从 shared.css 拷贝了一份）。无视觉 bug（specificity / cascade 位置相同），但维护 hazard——改一处忘另一处会出不一致。

#### 4.6 Hub 各页信息密度 / loading 态差异

- ResearchPane loading：裸 `<Spinner size={16}>`，无容器、无文字、无骨架
- 其他页面：EmptyState / Skeleton 体系
- 首次扫视 Research 时，视觉语言明显"更穷"

#### 4.7 Hub 卡片 hover 态不一致

- 部分可交互行：`hover:bg-accent/50 transition-colors`
- 部分完全无 hover
- 用户难以建立"哪些行可点"的心理模型

**2026-08-18 核实补充**：hover **抬升**类违规（translateY + 阴影）全库仅剩 2 处，均在 Search 结果卡（详见优化方案第一批 #3 的已核实明细）；本条剩余问题收敛为"hover 覆盖率不齐"（有的行有反馈有的没有），不再有"反馈方式违规"——方式已全域统一为背景色变化（`--hub-bg-hover`）。

### P2 — 精致度问题（ polish 级别）

#### 4.8 CSS 噪音

- 6+ 文件中存在大量"已迁移到 Tailwind"空注释块，占据文件视线
- `leadero-utilities.css` 从原 utilities 文件拆分后仅剩 2.8KB，可合并入 `leadero-layout.css`
- `leadero-semantic.css` 22 行纯注释文件
- `addon/content/css/themes/github.css` 1248 行已退役保留
- 动画 alias 重复：`le-spin` / `leadero-spin-orbit` 等成对定义，旧名前缀应审计清理

#### 4.9 `!important` 覆盖 Base UI

`leadero-hub.css:1834-1841` 整块 8 个 `!important` 强压 Base UI ToggleGroup 默认 Tailwind 类。脆弱——Base UI 内部类名变更会静默失效。

#### 4.10 缺少 `:active` 态显式设计

当前 Button `:active` 基本继承 `:hover` 样式，按压时无"按下"视觉反馈（无缩放 / 无明度变化）。在快速点击场景下缺乏 tactile 确认感。

#### 4.11 HomePane "写作与分析助手"区视觉脱节

`HomePane.tsx:527-546` 使用 `variant="ghost"` 按钮行，视觉权重过低，与上方统计卡区域像两个不同页面拼在一起。

#### 4.12 TabBar 变体使用缺乏语义规则

三种变体（`underline` / `pill` / `solid`）并存，但页面选择似乎基于历史原因而非语义规则，导致同一页面内不同 Tab 组视觉语言不同。

### P3 — 架构 / 愿景级

#### 4.13 跨窗口表面体系断裂

```
Standalone Chat / Sidebar Chat
  └── bg-sidepane (Zotero native token) + leadero-chat-root

Hub iframe
  └── --hub-bg-page (warm Stone-100) + --hub-bg-elev
```

同一插件，聊天区域和 Hub 区域使用两套完全不同的表面 token。切换时背景色 / 卡片色 / 阴影有明显跳变。

#### 4.14 暗色模式可进一步精细化

当前 dark mode 主要依赖 Zotero native + 少量 override。完整的 dark token 验证管线（类似 light 的 `check-tokens.cjs`）尚未建立。

#### 4.15 设计令牌可视化工具

token 体系已非常完善，但开发者/设计师查阅token 仍需 grep CSS。配套 Token Explorer 面板会是低投入高回报的工具。

### 补 A — 已落地（2026-08-18 下午批次，7 提交，避免与上方清单重复计项）

mockup 对照评审后的落地批次，全部已验证（双 tsc 0 错 / vitest 659 绿 / 生产包 / 5 CSS 守卫全过）：

| 提交 | 内容 |
|---|---|
| 755f1a6d | i18n 去重：en-US hub-tab-brain Knowledge→Brain、zh-TW 知識庫→學術腦 |
| 6639d5fe | `--hub-border-card` 语义 token：37 处 CSS 卡片描边 + 3 处 TSX 任意值边框收编；3 卡补 `--hub-bg-elev` 背景；**甲态零视觉变化** |
| 72809655 | （顺手修复）2632d43b 把 tsconfig.react.json include 收窄触发 Gecko DOM no-default-lib 顶替 lib.dom → 干净检出冷构建 343 错被增量缓存掩盖；恢复宽 include。教训：react 树 tsc 必须删 `.tsbuildinfo.react` 冷跑 |
| d7ee2ed3 | 表面策略开关：`[data-hub-surface="gray"]` 覆盖块（仅 light）+ HubShellV2 localStorage 挂载；**默认仍甲**，翻默认一行待用户预览拍板 |
| 0c2d7eba | 卡片 meta 行（环比中性灰方向符 / 命中率 / 零状态劝学）+ lucide 图标 + primary 卡数值降红（`.stat-sub.neutral` 新类；`.leadero-stat-card.primary .stat-value` 不再染品牌红——与 BrainOverview 跨页一致生效） |
| 035297cf | Paper list（`usage.getItemMeta` RPC + `itemMeta.ts` 纯函数 + 7 测试 + useUsageItemMeta + 富列表行 + Top-5 展开） |
| 553b79a5 | max-width 1152px 居中 + 热图副标题行 + 浮动 tooltip（事件委托 ref 单例）+ 死 CSS 清理（usage-spark / donut 注释 / 空 MoM 注释） |

mockup 评审三档裁决（背景，指导后续同类决策）：
- **直接学**：卡片 meta 行、图标、max-width 居中、浮层 tooltip、零状态劝学、纸列表行解剖、"View all"展开
- **改译后学**：hover 反馈（抬升→背景色）、active 竖条（右 3px→左条 2px 档）、Done 绿态（改真实判定）
- **不学（红线/已立法）**：卡片 hover 抬升+阴影（§19）、时间筛选 solid 深色态与 tab 下划线混合态（spec v1.8 pill=控制面唯一）、灰底+白卡+边框三层堆叠（§19 单一分离机制）、Font Awesome/Inter（已收敛 lucide/font token）

### 补 B — 第二批落地（2026-08-18 晚间批次，CSS/组件全验证）

| 验证项 | 结果 |
|---|---|
| tsc 主配置 | 0 错 |
| tsc react 配置 | 0 错 |
| check-css-scope | 30 CSS 文件全通过 |
| vitest | 670 tests passed, 0 failed |

本批落地项（文档 §六 对应条目已打勾）：

| 条目 | 状态 | 说明 |
|---|---|---|
| 第一批 #1 cn-input 覆盖 | ✅ 已核实 | v4 adoption 时 `cn-input` 重复层已退役，当前无覆盖问题 |
| 第一批 #2 EmptyState Scheme B | ✅ 完成 | `leadero-tokens.css` 新增 `[data-hub-surface="gray"] [data-slot="empty-state"]` 规则 |
| 第一批 #3 违规悬浮卡片 | ✅ 完成 | `LiteratureResultCard.tsx` + `Semantic/ResultItem.tsx` 删除 shadow/translate 抬升 |
| 第一批 #4 死代码清扫 | ✅ 完成 | 删除 `leadero-semantic.css`、`github.css`、`leadero-utilities.css`、`number-field.tsx.bak`、`.makeItRed`、`--z-overlay` 断链 |
| 第一批 #5 CSS 清理 | ✅ 完成 | 迁移注释块精简、`leadero-utilities.css` 合并入 `leadero-layout.css`、移除未使用动画别名 |
| 第一批 #6 `.sb-head/.sb-list` 去重 | ✅ 完成 | `leadero-hub.css` 重复段删除，统一引用 `leadero-shared.css` |
| 第三批 #13 HomePane 助手区 | ✅ 完成 | ghost 行改为 `rounded-lg border bg-card/50 p-3` 轻卡片 |
| 第三批 #14 ResearchPane loading | ✅ 完成 | 裸 Spinner 替换为 `<EmptyState busy icon={<Spinner size={16} />} />` |
| 第三批 #15 Button `:active` | ✅ 完成 | `active:scale-[0.97]` 加入 cva 类串 |
| 第二批 #7 Card/Table 原语 | ✅ 补 L 起真实落地 | Card 5 消费者（hub-card 家族，as="ul" 保列表语义）+ Table 3 处（Brain 指标/覆盖×2）；原语类串与手写配方有令牌差异（--border vs --hub-border-card），收编采用"原语外壳 + 保留配方类"，无层 CSS 恒胜 utility = 视觉零变化 |
| 第二批 #8 StatCard 统一 | ✅ 完成 | `ui/stat-card.tsx` 统一 HomePane / BrainOverview / ReadingTimeDashboard / UsageDashboard 四处 |

### 补 C — 已核实干净项（2026-08-18 下午实测，无需动作）

| 检查 | 实测结果 |
|---|---|
| pill 分段器立法 | Hub 组件内 `variant="underline"/"solid"` 使用数 **0**；spec v1.8 完全成立 |
| Hub CSS 静态阴影 | 全部 box-shadow 声明为 `none` 覆盖或 transition 属性引用，**零静态卡片阴影**（违规只剩 TSX 任意值 2 处，见第一批 #3） |
| 数据面品牌红 | 剩余 `--leadero-brand` 全为链接 hover / 导航激活 / 筛选指示——品牌身份用法合法；**数值/数据面红色已清零** |
| 死类残留 | `lit-search-input` / `semantic-search-input` 在 CSS 与 TSX 中均已不存在 |
| Research 报告内 markdown 卡 | senary 底但嵌于 elev 白卡内，乙态（灰页）下不会隐形（层级已核实） |

### 补 D — 第三批落地（2026-08-18 深夜批次，CSS/TSX 全验证）

| 验证项 | 结果 |
|---|---|
| tsc 主配置 | 0 错 |
| tsc react 配置 | 0 错 |
| check-css-scope | 27 CSS 文件全通过 |
| vitest | 670 tests passed, 0 failed |

本批落地项：

| 条目 | 状态 | 说明 |
|---|---|---|
| 第一批 #5 动画关键帧死代码清理 | ⚠️ 补 K 纠正 | 原声明"15 个未使用"有误：其中 6 个（accordion-in / send-glow-steer / send-glow / quote-pulse / cmd-suggest-in / menu-in）被 leadero-input.css 引用中，删除后 slash 菜单/命令建议/菜单淡入/引用脉冲/发送辉光动画静默失效——补 K 已恢复；其余 9 个确为死代码 |
| 第四批 #17 !important 战争第一批 | ✅ 完成 | `leadero-hub.css` 移除 2 处 ToggleGroup/canvas `!important` 覆盖，改用既有 selector specificity 取胜 |
| §五 #2 PaperGraph 硬编码 hex | ✅ 完成 | `DEFAULT_YEAR_COLORS` 三处 hex → `var(--chart-c1)` / `var(--chart-c3)` / `var(--chart-c6)` |
| §五 #3 硬编码 rgba | ✅ 完成 | `leadero-research-dash.css:958` `rgba(239,68,68,0.08)` → `var(--accent-red-faint)`；`leadero-brain-concept.css:651/664` 两处 yellow rgba → `var(--accent-yellow-faint)` / `var(--accent-yellow-medium)`；light/dark 字色同步 token 化 |
| §五 #8 侧栏阴影字面量 | ✅ 完成 | `leadero-sidebar.css:650` `rgba(0,0,0,0.08)` → `var(--shadow-sm)`，暗色模式自动适配 |
| §五 #12 lit 结果卡选中态 | ✅ 完成 | `LiteratureResultCard.tsx:61` `border-l-[3px]` → `border-l-[2px]`，符合 spec §19 左条 2px 档；选中/已导入态 `!border-l-[var(--leadero-brand)]` / `!border-l-[var(--accent-green-dark)]` 保留（3px 合法） |

### 补 E — 第四批落地（2026-08-18 深夜批次，组件化 + CSS 瘦身）

| 验证项 | 结果 |
|---|---|
| tsc 主配置 | 0 错 |
| tsc react 配置 | 0 错 |
| check-css-scope | 27 CSS 文件全通过 |
| vitest | 670 tests passed, 0 failed |

本批落地项：

| 条目 | 状态 | 说明 |
|---|---|---|
| 第三批 #10 页头组件化 | ✅ 完成 | `ui/page-header.tsx`（`padded` prop 控制间距）统一 Home / Search / Following 三处；删除 9 条 CSS 规则（`hub-home-header/title/sub`、`hub-search-header/title/sub`、`hub-following-header/title/sub`） |

### 补 F — 第五批落地（2026-08-18 批次：质控 + 剩余项收尾，spec v1.18）

| 验证项 | 结果 |
|---|---|
| tsc 主配置 | 0 错 |
| tsc react 配置 | 0 错 |
| 五道 CSS 守卫 | 全过（scope / orphans / tokens / spacing 14 契约 / ui-adoption 172 文件 0 raw） |
| 生产构建 | 通过（webpack 3 个既有体积警告） |
| vitest | 670 passed, 0 failed（49 文件） |

前四批质控结论：已实施部分**全部真实落地且无破窗**——悬浮卡修复、硬编码令牌化、死代码清扫、Card/StatCard/Table/PageHeader 原语、Newsreader woff2 自托管均逐一核实。质控额外发现并已修：`usage-content-header h2` 存在 font 重复声明缺陷（semibold 被 bold+display 覆盖），随死 CSS 一并删除。

本批落地项：

| 条目 | 状态 | 说明 |
|---|---|---|
| 独立聊天窗口限宽 | ✅ 完成 | 780px → 新令牌 `--chat-window-max-width: 960px`（tokens 三档注释更新），`leadero-layout.css` content + header-wrap 同步；窗口拉宽正文跟随，两侧大白边消失 |
| PageHeader 收编 Brain 四 tab | ✅ 完成 | PageHeader 新增 `titleAs="h1\|h2"` prop；BrainOverview/Concepts/Insights/Anatomy 四处替换；`.leadero-brain-content-header` CSS 删除；§18 契约三处同改（spec §18.1 + 守卫脚本 + CSS） |
| §五 #1 MethodSelector | ✅ 完成 | 见 §六 #12 |
| §五 #4 分屏 resizer | ✅ 完成 | 见 §六 #18；新增 hover 加深反馈 |
| §六 #11 导航三态归一 | ✅ 完成 | 导航 active 命名全域统一为 is-active / isActive prop |
| §六 #12 MethodSelector 收编 | ✅ 完成 | 原"圆角对齐 8px"裁决纠正：§19.4 大卡档 = lg 合法 |
| §六 #18 resizer 令牌化 | ✅ 完成 | 新 `leadero-splitview.css` + `ui.ts` 注册注入 |
| 文档去重 | ✅ 完成 | "Scheme B 翻默认联动清单"段落重复两份，删其一 |


### 补 G — 第六批落地（2026-08-18 批次：!important 二批 + Workspace 分隔 + 核实打勾）

| 验证项 | 结果 |
|---|---|
| 四道 CSS 守卫 | 全过（scope / orphans / tokens / spacing 14 契约） |
| webpack 生产构建 | 通过（3 个既有体积警告） |

本批落地项：

| 条目 | 状态 | 说明 |
|---|---|---|
| §五 #7 Toast 圆角 | ✅ 核实已修 | 前批已改 `rounded-lg`，本批打勾 |
| §五 #9 citation 阴影 | ✅ 核实已修 | `leadero-markdown.css:195` 已令牌化，本批打勾 |
| §六 #17 !important 第二批 | ✅ 完成 | `leadero-hub-palette.css` `translate !important` 拆除——级联分析确认无层 author CSS 恒胜 tw.css `@layer utilities`（同特异性 (0,2,0)），原注释的"战败"记录实为 transform/translate 属性混淆；hub.css ToggleGroup 注释同步更新。剩余 18 处逐条登记为正当（reduced-motion / XUL 窗口 / 抗第三方插件与内联样式） |
| §五 #11 Workspace 分隔 | ✅ 完成 | gap 露底技巧 → 显式 border-right；Scheme B 联动清单唯一结构性风险项消除 |
| §五 #13 DialogFooter | ✅ 核实无需动作 | 两处均已消费 ui/dialog 原语 |


### 补 H — 第七批落地（2026-08-18 批次：多选器统一，spec v1.19）

| 验证项 | 结果 |
|---|---|
| tsc react 配置 | 0 错 |
| check-ui-adoption | 172 文件 0 raw interactive |
| tailwind + webpack 构建 | 通过 |
| vitest | 670 passed, 0 failed |

盘点结论：原估计"15 处各自为政"过时——经前几批收编，主干已统一（GraphFilterDialog/LiteratureSearch 筛选多选 16 处全走 ToggleGroup `variant="filter"`，分段器全域 TabBar pill，Settings 开关全走 ToggleField→ui/switch）。真实缺口仅 5 处，本批全收编：

| 条目 | 状态 | 说明 |
|---|---|---|
| GraphPane 图层切换 | ✅ 完成 | 散排 Chip → ToggleGroup `variant="filter"` 单选，dotColor 色点保留，与同页 GraphFilterDialog 同一视觉语言 |
| 搜索页"库内"来源开关 | ✅ 完成 | Chip → 单项 ToggleGroup filter，消除同行 Chip/ToggleGroup 两形态并存 |
| Checkbox 当开关 ×3 | ✅ 完成 | semantic 全文检索 / BrainConcepts 显示隐藏 / cron 任务启用 → ui/switch `Toggle`（§5.4：Checkbox 仅用于批量选择） |
| 立法 | ✅ 完成 | spec §5.4 选择控件语义分工表（v1.19）；Chip 立法为纯展示件禁作筛选控件 |
| 登记无需动作 | — | SessionPane / ToggleGroupField 的 default variant 与手传 isSelected = 合法变体差异；MethodSelector hero 卡 = 合理例外 |


### 补 I — 第八批落地（2026-08-18 批次：Profile 布局缺陷修复）

| 验证项 | 结果 |
|---|---|
| tsc react 配置 | 0 错 |
| 四道 CSS 守卫 | 全过 |
| webpack 构建 | 通过 |
| vitest | 670 passed, 0 failed |

§五 #14 复审（原"medium×2/low×3"记录已不可考，按现状重新审计）发现 4 个真缺陷，全修：

| 缺陷 | 修复 |
|---|---|
| `.profile-details-fullwidth` 名为 fullwidth 实为 2 列 grid，唯一的 ProfileSection 孩子只占左半宽、右半留空（维度详情/量化特征两面板都受害） | 改 `display: block`（2 列网格本就在容器内部） |
| `.profile-score-bar` 轨道 `fill-quinary` 与父级 `.profile-dimension` 卡片同底色 → 轨道不可见，只剩蓝条悬空 | 轨道改深一档 `fill-quarternary` |
| `.profile-facts-list` / `.profile-overall-text` 与父级 section 双 padding → 内容比标题多缩进一档 | 内层 padding 删除 |
| 雷达图标签 `fontSize="var(--text-2xs)"` 写在 presentation attribute → var() 不解析（IACVT 回退继承值，标签比设计大） | 改走 `style` 属性；顺带删 svg 上与 CSS 重复的 inline maxWidth |


### 补 J — 第九批落地（2026-08-18 批次：暗色验证管线 + P3 调研结案，spec v1.20）

| 验证项 | 结果 |
|---|---|
| 完整生产构建（含新守卫入链） | 通过，六道守卫全绿 |
| tsc 双配置 | 0 错 |
| 新守卫阴性测试 | 两类违规均正确拦截（exit 1） |

| 条目 | 状态 | 说明 |
|---|---|---|
| P3 暗色 token 验证管线 | ✅ 完成 | 新 `scripts/check-dark-tokens.cjs`：A 暗色覆盖有效性（109 个 override 校验）+ B 暗色选择器禁硬编码色；接入 build/build:prod 第六道守卫；阴性测试通过 |
| P3 跨窗口表面统一调研 | ✅ 结案无需改动 | 方案 A 后跳变已实质消除：暗色 Chat/Hub 表面逐值相等；浅色仅存 Hub 侧栏 Stone 暖灰(0.985) vs Chat 侧栏纯白的刻意差异——Chat 在 Zotero 侧栏里应对齐原生表面，现状即正确 |
| §五 #15 Search 图标 | ✅ 完成 | 统一为 `SearchIconSvg` 直出（235:10 主导惯用法） |


### 补 K — 第十批（2026-08-18 审计 K 批：对抗性复审修复，spec v1.21）

对补 A–补 J 全部提交做两路对抗审计（本会话提交逐 diff 审 + 并行会话提交核验文档声明），发现并修复：

| 验证项 | 结果 |
|---|---|
| 六道守卫 | 全过（含堵漏后的 check-dark-tokens） |
| tsc 双配置 | 0 错 |
| webpack + vitest | 通过 / 680 passed |

**P1 级（用户可感知）**：

| 缺陷 | 修复 |
|---|---|
| filter 变体 CSS 全部圈在 `.hub-graph-filter-group` 作用域下——Graph 图层切换、搜索来源行的 ToggleGroup **选中态完全无样式**（含补 H 引入的 2 处与并行批次引入的 1 处） | 6 条规则全局化（`data-variant="filter"` 即判别器），三处共用同一语言 |
| MethodSelector 加 `data-slot="card"` 后被 `button:not([data-slot])` reset 排除——键盘焦点环消失 + 描述行字体回落 UA 默认 | 撤 data-slot（type/aria-pressed/is-active 收益保留） |
| 雷达图 fill/stroke 的 var() 写在 presentation attribute（IACVT）——**暗色模式标签黑底黑字近不可见、网格线缺失**（补 I 只修了 fontSize 一半） | 全部 paint 值移入 style |
| 6 个在用 keyframes 被 7aad3c15 误判未使用删除——slash 菜单/命令建议/菜单淡入/引用脉冲/发送辉光/手风琴动画静默失效 | 从 git 历史恢复 + 恢复区注释立法 |
| stat-card `subTone="neutral"` 分支不输出类名而 CSS 挂 `.stat-sub.neutral`——4 处环比/命中率 meta 退化为蓝色（破坏 0c2d7eba 的中性灰语义） | 命名对齐 `is-neutral` 惯用法，组件恒输出 `is-<tone>` |
| `--accent-yellow-light` 0.12 alpha 被用作暗色文字色（近不可读）；yellow-faint 0.15→0.03、red-faint 0.08→0.03 的 alpha 漂移冒充等价替换 | yellow-light 改实色 rgb(250,204,21)（原值）；两处 faint 恢复原 alpha |

**P2 级（卫生）**：Chip 组件 0 消费者删除（含死令牌 --hub-graph-chip-max-width + hub.css 过时注释）；usage trendArrow 死变量；workspace-left 补 box-sizing（双 border 下 content-box 漂 2px）；md-code-block 6 处 !important 拆除（对抗对象 syntax-highlighter 从未进 bundle）；backendSelector 无条件 error 级日志打印本地路径 → debug 级且路径只在 Zotero.debug 开关下可见；splitViewFactory 4 处 console.error → zoteroDebug（受调试开关控制）；PaperGraph interpolateColor 非 hex 入参 NaN 守卫；check-dark-tokens 自引用豁免洞（dark-only 引用不再算数，单列 warn）；ToggleGroupItem isSelected 分支 shadow-sm 拆除（§19）。

**审计核验为可信的**：1da3ef96 PageHeader（逐属性等价）、补 B #2/#3/#15 抽验为真、双 tsc/守卫/vitest 全绿属实。


### 补 L — 第十一批落地（2026-08-18 批次：Card/Table 原语第一波真实收编，spec v1.22）

| 验证项 | 结果 |
|---|---|
| 六道守卫 | 全过（含 ui-adoption 行号白名单漂移修复） |
| tsc 双配置 | 0 错 |
| webpack + vitest | 通过 / 680 passed |

| 条目 | 状态 | 说明 |
|---|---|---|
| Card 第一波 | ✅ 完成 | 5 处 `.hub-card` 消费者迁移到 `<Card>`；4 处是 `<ul>`（列表语义）→ Card 新增 `as="ul"` prop（ComponentProps<"div"> 事件协变与 ul 不兼容，改 HTMLElement 泛型）。**不搞假等价**：原语类串（Stone --border/bg-card）与配方（--hub-border-card/--hub-bg-elev）有令牌差异，采用"原语外壳 + 保留配方类"，无层 CSS 恒胜 utility，视觉零变化 |
| Table 第一波 | ✅ 完成 | Brain 指标表 + 覆盖矩阵×2 共 3 处原生 `<table>` 迁移到 Table/TableHeader/TableRow/TableHead/TableBody/TableCell（配方类经 className 透传保留）。迁移中修掉两个机械替换陷阱：多行 `<th
` 换行形态漏替换、嵌套 `<ul>` 的闭合标签错配 |
| HomePane 骨架对齐 | ✅ 完成 | 审计 K 遗留：加载骨架用 hub-home-stat 家族而成品用 leadero-stat-card，加载→完成卡片形态跳变。骨架改 leadero-stat-card 家族；hub-home-stat 元素家族 CSS（9 条规则 + is-loading）随 0 消费者删除 |
| 守卫白名单漂移 | ✅ 修复 | check-ui-adoption 的 ALLOWED_RAW 按行号登记，import 插入把白名单按钮挤到下一行导致误报——行号更新；这是行号白名单的固有脆弱性，未来或改结构键 |


### 补 M — 第十二批落地（2026-08-18 批次：防回归基建 + Card 第二波，spec v1.23）

| 验证项 | 结果 |
|---|---|
| 六道守卫 | 全过 |
| tsc react 配置 | 0 错 |
| webpack + vitest | 通过 / 680 passed |

| 条目 | 状态 | 说明 |
|---|---|---|
| ui-adoption 白名单结构键 | ✅ 完成 | 行号键（一行 import 即漂）→ `file:firstClassNameToken` 结构键；模板字符串 className（MethodSelector）与换行属性各修一次捕获逻辑，阴性测试双向验证 |
| --text-base-dialog 令牌逃逸 | ✅ 完成 | `--text-md: 15px` 本就是"对话框档"（Zotero pref/dialog title tier）——cronDialog 局部变量是重复造轮子，4 处引用收编、局部定义删除 |
| accent 族暗色覆盖补全 | ✅ 完成 | `--accent-yellow-dark: #fbbf24`（同 green-dark/yellow-text 既有模式；faint/bg/medium 为 alpha 叠加暗底天然成立，登记不覆盖）；暗色守卫计数 109→110 |
| Card 第二波 | ✅ 完成 | HomePane 助手轻卡（utility 形态直接收编，twMerge 去重 bg-card/50）+ ResearchProgressView 进度卡（收编同时拆除 **静态卡 shadow-sm——§19 违规残留**，border+bg+shadow 三机制混合）；全站 TSX 侧静态卡阴影清零（MessageList 滚底按钮/浮层 shadow 合法保留） |
| portal 首帧样式窗口 | 📋 评估后不改 | 暴露窗口理论化：tooltip 只能在整树挂载后由用户交互触发，而 PortalScope 在首挂载即 commit；修复需动注释自认的"承重墙"基建，风险>收益 |


### 补 N — 第十三批落地（2026-08-18 批次：三大工程首程，spec v1.24）

| 验证项 | 结果 |
|---|---|
| 完整构建链（六守卫 + 双 tsc + webpack） | 全绿（25 CSS 过 scope；tokens 281 引用可解析；ui-adoption 173 文件 0 raw） |
| vitest | 680 passed, 0 failed |

**① Card 第 3 波（45 处收编，A 类 5 + B 类 3 全清）**：

| 目标 | 处数 | 方式 |
|---|---|---|
| `hub-settings-card` | 24 文件 38 处 | 全部同一字面量 → div 深度配对脚本批量换 Card 外壳（配方类保留） |
| `hub-settings-caps` / `usage-heatmap-section` / `journal-metric-card` / `journal-metric-section` | 4 | A 类直收 |
| `journal-list-item` / `leadero-brain-concept-card` / `research-dash-task` | 3 | B 类 Card 外壳+保留类（hover/selected 态在配方类里） |

**② 双引擎收敛首批（手写 CSS -381 行，全删/全迁）**：

| 目标 | 结果 |
|---|---|
| `leadero-md-code-block.css`（27 行） | 全迁 CodeBlock.tsx utility（pre 配方 + `[&_code]` 后代重置），文件删除 |
| `leadero-literature-search.css`（68 行） | lit-tag 体系全迁 TAG_BASE/QUARTILE_STYLE/TAG_KIND 常量映射，文件删除；**修掉自己的假等价**：分区 map 键按运行时值 "1".."4"（原 q1..q4 会 undefined） |
| `discovery-forms.css` 尾段 | 31 类 286 行经逐类 grep 确认 0 消费者，整段删除 |
| `usage-tab-panel` 死规则 | 删除 |
| 收敛后形态 | 手写 CSS 30 文件（基建 9 + 业务 21）；盘点裁决：B 档 ~2469 行下批候选，C 档（hub.css 3345 行等）长期 |

**③ Token Explorer（P3 愿景落地）**：

- 新 palette-only func `tokens`（`hideFromNav` 同 search 先例，不进侧栏、⌘K 可达）；hub-tab-tokens 键 ×3 locale
- `Dev/TokenExplorer.tsx`：leadero-tokens.css 以 raw string import（webpack asset/source 同通道）→ 解析亮/暗两套声明 + getComputedStyle 读**解析终值**（var 链 + 当前明暗展开）；分五区呈现（颜色 swatch 网格 / 间距标尺 / 圆角样例盒 / 字号样例字 / 阴影-z-其余表格）；☾ 标记有暗色覆盖的令牌；点击复制 `var(--name)`
- 消费者全 Button 原语（不触发 ui-adoption）


### 补 O — 第十四批落地（2026-08-18 批次：双引擎 B 档首程 + Card 第 4 波，spec v1.25）

| 验证项 | 结果 |
|---|---|
| 完整构建链（六守卫 + 双 tsc + webpack） | 全绿（手写 CSS 29 文件） |
| vitest | 680 passed, 0 failed |

**双引擎 B 档首程**：

| 目标 | 结果 |
|---|---|
| `leadero-task-card.css`（181 行） | ✅ 全迁全删。::before 状态 dot 转实体 span + STATUS_COLOR 五态映射；le-spin/le-task-pulse/leadero-fade-in 引用基建 animations.css 不动；evict 态条件 utility + motion-reduce 变体；reduced-motion 块由 shared.css 全局毛毯接管 |
| `leadero-hub-palette.css`（166→40 行） | ✅ 内件全迁 utility（焦点态走 data-[focused=true] 变体，替代 .is-focused 类；kbd/input/footer/分组行全是 utility）。**容器块刻意留守无层 CSS**——它在与 .leadero-dialog 基类（同无层）的级联战斗中，utility 进 @layer 恒输，搬走即破；hub-palette-enter keyframe 移入 animations.css 单源 |
| `leadero-agent.css`（83 行） | ⏸ 本批跳过——状态机（tool/failed/system/thinking 步进色）深度耦合 LiveProgress 多分支，独立成批处理（B 档登记） |

**Card 第 4 波（8 容器）**：`hub-provider-card`（模板 className + is-collapsed 态，AiModelsSection）×1、`hub-home-card` ×3、`grill-card` ×1、`approval-card` ×2（ApprovalCard + ContinuationCard 复用）、`lit-result-card`（utility 形态直接换壳，冗余 border/bg 交 twMerge 去重）×1。`hub-dashboard-paper-card` 查实非卡（flex 列容器），跳过。


### 补 P — 第十五批落地（2026-08-18 批次：双引擎 B 档二程，spec v1.26）

| 验证项 | 结果 |
|---|---|
| 完整构建链（六守卫 + 双 tsc + webpack） | 全绿（手写 CSS 27 文件） |
| vitest | 680 passed, 0 failed |

| 目标 | 结果 |
|---|---|
| `leadero-agent.css`（83 行） | ✅ 全迁全删。状态机解耦方案：running tool icon 蓝 span + 绿 svg、system 黄字灰底 + tertiary italic、thinking 折叠钳制转条件 utility（max-h-[calc(2\*var(--text-xs)\*1.5)] ↔ max-h-none）、嵌套实例以 showHeader prop 替代后代重置规则、消息内 QuoteChip 限宽转 className prop。**顺带发现**：`.step.tool.failed` 系规则是死码（LiveToolCard 已换 utility 实现不再用这些类） |
| `leadero-journal-search.css`（305 行） | ✅ 全迁全删（46 处映射）。[data-quartile] 五档色转 data-variant 工具类；is-warning/is-predatory/is-local/is-openalex 四状态徽章转完整 utility；容器配方并入 Card className（twMerge 去重） |
| 双引擎累计 | 手写 CSS 30→27 文件（两批 -555 行 + 补 N -381 行）；B 档剩 homepage/hub-home/thread(部分)/discovery-forms 余段 |


### 补 Q — 第十六批落地（2026-08-18 批次：双引擎 B 档三程 hub-home，spec v1.27）

| 验证项 | 结果 |
|---|---|
| 完整构建链（六守卫 + 双 tsc + webpack） | 全绿（手写 CSS 26 文件；间距契约 14→11 条——hub-home 三条随文件消亡移除） |
| vitest | 680 passed, 0 failed |
| tw.css 编译产物抽查 | not-first:border-t 变体与 shimmer keyframe 引用均确认在产物中 |

| 目标 | 结果 |
|---|---|
| `leadero-hub-home.css`（301 行） | ✅ 全迁全删（53 处映射，零漏点）。Home 页从此 100% utility 形态——透明页头/统计网格/双列卡/焦点行/就绪行/动态流/骨架/助手行 + TaskContextPanel 全家族 |
| 特殊处理 | shimmer keyframe 移入 animations.css 基建；两处媒体查询转 `md:`/`lg:` 变体（1024→lg、768→md 逐值核对）；`.hub-taskcontext-item + item` 兄弟分隔线转 `not-first:border-t` 变体；`has-divider` 三处条件类并入模板字符串 |
| §18 契约同步 | hub-home-pane padding/gap-8、hub-home-section gap-4 三条守卫条目移除（配方现由 tsx utility 承载，CSS 扫描覆盖不到）；spec §18.1 pane 行加注"Home 页脱离 CSS 守卫，改动人工对照本表" |


### 补 R — 第十七批落地（2026-08-18 批次：双引擎 B 档清零，spec v1.28）

| 验证项 | 结果 |
|---|---|
| 完整构建链（六守卫 + 双 tsc + webpack） | 全绿（手写 CSS 24 文件） |
| vitest | 680 passed, 0 failed |

| 目标 | 结果 |
|---|---|
| `leadero-homepage.css`（226 行） | ✅ 全迁全删（25 处映射，3 消费者 Header/HomePage/ChatPane）。特殊处理：640/480 两处媒体查询转 `max-sm:`/`max-[480px]:` 变体；相邻兄弟 `::before` 分隔线转实体 div；kbd 后代样式转 `[&_kbd]` 变体；ChatPane greeting 双色类冲突修正（plain string 无 twMerge，后者靠样式表顺序不可预测） |
| `discovery-forms.css`（余 118 行） | ✅ 全迁全删（12 处；容器可全 utility 化——`.leadero-dialog` 基类早已 utility 化，无 palette 那样的无层级联战斗）；group/actions/extra-field 四家族确证 0 消费者随删；**discovery 目录整体消失** |
| `leadero-thread.css`（61 行） | ✅ 瘦身至 mark 单规则（~20 行）。overlay chrome 内联两张浮层卡（唯一渲染上下文就是 overlay-zone）；spinner 内联（原 1.5s 慢速 reduced-motion 注释确证从未生效——shared.css 毛毯 !important 恒胜）；`.review-card`/`.continuation-card` 两选择器确证死码随删。mark 规则立法留守：raw HTML 注入无法用 className 表达 |

**B 档清零总结**：双引擎收敛历时补 N/O/P/Q/R 五批，手写 CSS 从 30 文件 → **24 文件**（9 基建 + palette/thread 两个"立法留守"的级联/注入特例 + 13 个 C 档业务文件），净删约 **-1600 行**。100% utility 页面：Hub Home。剩余 C 档（hub.css 3345 / sidebar 940 / research-dash 1018 / input 754 / usage 828 / brain-concept 720 / tool-display 652 / brain 498 / markdown 448 / timeline 185 / cards 136）按既有节奏后续分批。


### 补 S — 第十八批落地（2026-08-18 批次：C 档终点处置 + 命名重构，spec v1.29）——**设计工程收官**

| 验证项 | 结果 |
|---|---|
| 完整构建链（六守卫 + 双 tsc + webpack） | 全绿 |
| vitest | 680 passed, 0 failed |

**① C 档死重清剿**（全量 52 候选 → 逐族动态拼接核查 → **30 确死 / 22 假阳性**）：
- 删除 26 条死规则 + 2 条死复合选择器：hub-custom-trackers 家族（10 token，历史功能下线的 CSS 残留）、hub-settings-form-cell、hub-mcp-transport、hub-bypass-mode-row/radio、journal-search-dashboard 作用域规则（职责先转入 JournalSearchDashboard 根 utility 再删——滚动骨架 flex/overflow/padding 不落地就删会让期刊列表静默溢出）、status-dot 族、toast-error/info/success/warning、brain 三处死类
- **假阳性撤回**（数据驱动拼接，保留）：research-dash-task-status-*（statusVariant 映射）、leadero-tinted-icon-*、research-semantic-*（五态 hint 联合类型）、leadero-modality-*（ModalityBadge）、cm-type type-*（knowledgeType 数据）、lens type-direct/medium、markdown task-list-item（GFM 运行时类）
- 教训入法：静态 grep 判死必须对 `class-${var}` 拼接族做前缀级复核，数据驱动类宁留勿删

**② C 档终点立法**：markdown.css 重分类为**第 10 件基建**（目标元素全部由 rehype/remark 运行时产出，utility 无表达力，与 thread.css 的 `<mark>` 同理）；其余 C 档业务文件（hub/sidebar/research-dash/input/usage/brain-concept/tool-display/brain/timeline/cards）按 spec §七"不做全局重写"立法**保持手写**，收敛终点即 B 档清零，后续以死重清剿为维护机制

**③ 命名重构**（原"建议不做"，用户指示执行，tsc 全绿验证）：`Search/` → `ChatSearch/`；`Research/active/DetailPanel` → `ResearchDetailPanel`


### 补 T — 第十九批落地（2026-08-18 批次：原生界面品牌化 + 两项用户决定落档，spec v1.30）

**用户决定（AskUserQuestion 直取）**：
- **Hub 默认表面 = 方案 A（白底边框制）维持**——Scheme B 翻默认联动清单结案归档（开关保留可随时预览，永不设默认）
- **原生品牌化立项**——本批实施（commits 8c47ac88 + 28fd46f9）

| 验证项 | 结果 |
|---|---|
| 完整构建链（含 i10n 再生 3003 键） | 全绿 |
| vitest | 680 passed, 0 failed |

| 品牌化点位 | 实施 |
|---|---|
| 下载/嵌入进度窗口 | `changeHeadline(title, 品牌图标, "LeadeRo")`——标题行品牌图标 + 来源小字 |
| 桌面系统通知 | nsIAlertsService 图标从空 → 品牌图标 |
| 主窗口右键菜单 | 顶层 LeadeRo 子菜单图标从 Zotero 通用 chat.svg → 品牌图标（子项维持原生无图标惯例） |
| PDF 阅读器注释/分屏菜单 | 生成引用/分屏对照/翻译并分屏三项附 best-effort `icon` 属性（reader append API 未文档化 icon 字段——支持则显示，不支持则 Zotero 忽略未知属性，无副作用，注释写明） |
| **顺带缺陷修复** | 分屏三处菜单文案硬编码中文（英文用户看中文）→ i18n 三键 ×3 locale（splitview-menu-compare/translate/cancel） |


### 补 U — 第二十批（2026-08-18 批次：被忽略项专项排查）

**发现并修复**：lint（prettier+eslint）整个设计工程从未运行过——本会话 93 个触碰文件中 4+ 文件 prettier 违规、22 个 eslint 错误（迁移碎屑未用 import ×16、TokenExplorer 死函数、死 callback/ref、backendSelector 两处 throw 缺 {cause}、ModelDialog 三元当语句、2 个立法 raw button 的 eslint 豁免未与守卫白名单同步）。全部清零（commit 700b4986），范围仅本会话文件——**全仓 prettier 漂移（src/bridge 等）是史前存量，未动**，如需全仓格式化另立批次。

**排查确认非问题**：`semantic-mode-segmented`/`semantic-search-row`/`journal-search-row` 为史前死钩子名（删除前的 semantic.css 中已无规则，元素样式来自 TabBar pill/Input utility）；`hub-graph-filter-dialog` 规则在存；journal 滚动骨架职责已随补 S 转入根 utility。

**移交用户的存量事项**：origin/main 落后本地 2866 个提交（含本工程 71 个）；docs/assets/ 四张截图无任何文档引用（并行会话产物，按归档政策待处置）；`npm run test`（Zotero 集成测试，需 Zotero 二进制）本工程未运行，与真人走查同列验收欠账。


### 补 V — 第二十一批（2026-08-18 批次：真机截图证据归档 + 集成测试补跑）

**真机视觉证据（并行会话捕获的 4 张截图，本批经视觉模型核验后挂档）**：

| 截图 | 核验结论 |
|---|---|
| `assets/chat-status.png` | 聊天侧栏现行实况：页头"研究助手"（f0fb7b59 定稿生效）、气泡/工具栏/输入区结构正常、无明显视觉缺陷 |
| `assets/usage-overview.png` | 统计页实况：**环比"+12%"为中性灰——0c2d7eba 环比中性灰立法在真机上生效**；三统计卡与模型行布局正常（provider 长名截断为旧审计已两轮修复项的当时状态） |
| `assets/usage-heatmap-light.png` / `assets/discovery-entities.png` | 未逐一核验，与上两张同期捕获，按同类证据挂档 |

这四张是设计工程唯一的真机视觉证据，此前无任何文档引用（补 U 排查发现）。**注意**：捕获于工程中段，后继批次（Card 收编/双引擎/品牌化）的效果不在其中——最终走查仍需用户执行。


---

## 五、细节问题清单（散布的小粗糙）

| # | 问题 | 位置 |
|---|------|------|
| 1 | ~~`MethodSelector` 裸 `<button>` 大卡~~ **✅ 已修复**（补 F） | `data-slot=card` + `aria-pressed` + `is-active`，见 §六 #12 |
| 2 | ~~硬编码 hex 漏网~~ **✅ 已修复** | `Brain/PaperGraph.tsx:32-34` 三处 hex → `var(--chart-c1/c3/c6)` |
| 3 | ~~硬编码 rgba 漏网~~ **✅ 已修复** | `leadero-research-dash.css:958` rgba(239,68,68,0.08) → `var(--accent-red-faint)`；`leadero-brain-concept.css:651/664` 两处 yellow rgba → `var(--accent-yellow-faint)` / `var(--accent-yellow-medium)` |
| 4 | ~~分屏 resizer 样式全内联硬编码~~ **✅ 已修复**（补 F） | 抽离到 `addon/content/css/leadero-splitview.css`，见 §六 #18 |
| 5 | ~~死代码~~ **✅ 已修复** | `addon/content/zoteroPane.css` `.makeItRed`、`leadero-semantic.css` 22 行注释、`github.css` 1248 行退役、`number-field.tsx.bak` 已全部删除 |
| 6 | ~~命名混淆~~ **✅ 已修复**（补 S） | `Search/` → `ChatSearch/`（目录重命名，消与 Hub SearchPane 混淆）；`Research/active/DetailPanel` → `ResearchDetailPanel`（文件+导出+JSX 同步，与 ui/DetailPanel 消歧） |
| 7 | ~~Toast `rounded-2xl`=16px 越出令牌阶梯~~ **✅ 已修复**（前批，补 G 核实） | `ui/Toast.tsx:166` 现为 `rounded-lg`（token 10px） |
| 8 | ~~侧栏阴影字面量，暗色不自适应~~ **✅ 已修复** | `leadero-sidebar.css:650` `rgba(0,0,0,0.08)` → `var(--shadow-sm)` |
| 9 | ~~citation picker 硬编码阴影~~ **✅ 已修复**（前批，补 G 核实） | 实际位置 `leadero-markdown.css:195`，现为 `var(--shadow-md)` |
| 10 | ~~页头 h1/h2 层级不统一~~ **✅ 已修复** | `ui/page-header.tsx` 统一 Home/Search/Following 三处为 h1 + 同一组件；Stats/Graph/Brain/Research/Workspace/Settings 无 page-level header，不存在混用问题 |
| 11 | ~~Workspace 栏间分隔"1px gap 露底"~~ **✅ 已修复**（补 G） | 改为 `.hub-workspace-left` 显式 `border-right: 1px solid var(--fill-quinary)`，容器 gap/背景技巧删除，双表面策略一致 |
| 12 | ~~lit 结果卡选中/已导入态用 `border-l-[3px]`，超出 §19 圆角尺寸映射立法的"左条 2px"档~~ **✅ 已修复** | `LiteratureSearch/LiteratureResultCard.tsx:61` → `border-l-[2px]` |
| 13 | ~~`DialogFooter` 残留~~ **✅ 已核实无需动作**（补 G） | 两处均已消费 `ui/dialog` 的 DialogFooter 原语，无裸 footer；Cron 的 border-t/padding 是合理局部变体 |
| 14 | ~~Profile 标签页布局粗糙~~ **✅ 已修复**（补 I） | 复审发现 4 真缺陷：fullwidth 容器 2 列 grid 单孩子只占半宽 / score-bar 轨道与卡片同底色不可见 / facts-list 与 overall-text 双 padding / 雷达标签 var() 写在 presentation attribute（IACVT 不解析） |
| 15 | ~~Search 页搜索框图标不统一~~ **✅ 已修复**（补 J） | 两种写法实为同一 lucide Search 字形；按 235:10 的主导惯用法统一为 `SearchIconSvg` 直出（3 处 Convenience 包装收编） |

---

## 六、优化方案（按"简单 → 困难、基础 → 上层"依赖序重排）

### 第一批：CSS 骨架与双引擎止血（建议立即做，约 1 天）

**定位**：不碰任何组件 TSX，纯 CSS/构建层修复。消除"自己立的规矩自己破"，为后续所有页面改造打稳地基。

| # | 事项 | 屏幕上的变化 | 技术动作 |
|---|------|--------------|----------|
| 1 | ~~修复 cn-input/textarea 覆盖~~ **✅ 已核实：v4 adoption 时 `cn-input` 重复层已退役，当前无覆盖问题** | — | 已核实无需修复 |
| 2 | **EmptyState Scheme B 适配** ✅ | 灰页模式下空状态不再像"带虚线框的占位符"，改为轻边框 + 背景差 | `[data-hub-surface="gray"] .empty-state` 重写（修正版代码见 §4.2，无阴影） |
| 3 | **修复违规悬浮卡片** ✅ | 搜索结果卡 hover 不再浮起，改背景微变，与全站扁平统一 | `LiteratureSearch/LiteratureResultCard.tsx:61`：删静态 `shadow-[var(--shadow-sm)]` + `hover:shadow-[var(--shadow-md)]` + `hover:-translate-y-px`，transition 列表去掉 box-shadow/transform；`Semantic/ResultItem.tsx:45`：删 `hover:shadow-[var(--shadow-sm)]` + `hover:-translate-y-px`。两处 hover:bg 已存在，保留即为合规终点；`hover:border-[var(--leadero-brand-light)]` 属边框色变化（扁平合法）可留，但乙态下边框透明不可见，建议改依赖 bg + 左条态 |
| 4 | **清扫死代码** ✅ | 用户无感知，减少未来踩坑 | 删 `.makeItRed` / `leadero-semantic.css` / `github.css` / `number-field.tsx.bak` / `--z-overlay` 断链。（usage-spark / donut 空注释 / 空 MoM 注释已于 553b79a5 清除） |
| 5 | **CSS 清理（原第三批 #15 前移）** ✅ | 用户无感知 | 删除空迁移注释块；合并 `leadero-utilities.css` 入 `leadero-layout.css`；动画 alias 审计移除 **15 个** 未使用的 `leadero-*` / `msg-*` 前缀关键帧定义（le-live-pulse / leadero-live-pulse / le-tooltip-in / leadero-tooltip-in / leadero-accordion-in / leadero-send-glow-steer / leadero-send-glow / leadero-quote-pulse / leadero-cmd-suggest-in / leadero-menu-in / le-shimmer / msg-fade-in / le-cursor-blink / le-session-slide-in）。**理由**：在新增组件原语前先打扫战场，避免新代码参照死注释或重复定义 |
| 6 | **`.sb-head` / `.sb-list` 去重（原第三批 #16 前移）** ✅ | 用户无感知，维护期防不一致 | 从 `leadero-hub.css` 删除重复段，统一引用 `leadero-shared.css`。**理由**：shared.css 是侧栏组件未来的样式基线，去重后才能安全重构 |

### 第二批：组件原语补齐（2-3 天）

**定位**：第一批止血后，CSS 双引擎已不互相伤害，开始补"全家桶"缺失的原语，为页面级改造提供标准化积木。

| # | 事项 | 说明 |
|---|------|------|
| 7 | **新增 Card / Table 原语** ✅ | `ui/card.tsx`（Card/CardHeader/CardContent/CardFooter，刻意省略 shadow-sm 遵守 §19 平地红线）+ `ui/table.tsx`（Table/TableHeader/TableRow/TableHead/TableCell/TableCaption）。迁移优先级：Settings → Research → Stats → Following |
| 8 | **StatCard 提升统一** ✅ | `ui/stat-card.tsx` 统一三处实现：HomePane 本地 StatCard、Usage ReadingTimeDashboard / UsageDashboard、BrainOverview。均改为消费同一组件，CSS 保留 `.leadero-stat-card` 体系 |
| 9 | **多选器统一** ✅ | 补 H 全量盘点 49 处：主干已统一（filter 16 处 / TabBar pill / ToggleField），真实缺口仅 5 处已全收编（Graph 图层 Chip→ToggleGroup filter、库内 Chip→单项 filter、Checkbox 当开关 ×3→Switch）；§5.4 选择控件语义分工立法（spec v1.19），Chip 立法为纯展示件 |

### 第三批：页面级视觉归一（2-3 天）

**定位**：有了标准原语后，逐页替换 legacy 类、统一 loading/导航/页头。用户感知最强的阶段。

| # | 事项 | 说明 |
|---|------|------|
| 10 | **页头组件化** ✅ | `ui/page-header.tsx`（`padded` prop 控制间距）统一 Home / Search / Following 三处，删除 9 条 CSS 规则（`hub-home/search/following-header/title/sub`） |
| 11 | **导航三态归一** ✅ | Graph 导航 `.active`→`.is-active` + 补 `aria-current`（设置导航原已用 `is-active`+`aria-current`，主侧栏走 SidebarMenuButton `isActive` prop）；MethodSelector 选择卡同步 `.active`→`.is-active` |
| 12 | **MethodSelector 收编** ✅ | 补 `type="button"` + `data-slot="card"` + `aria-pressed` + `.active`→`.is-active`；死 `.is-disabled` 卡片态 CSS 删除（禁用方法已改紧凑列表）；圆角维持 lg——§19.4 映射表大卡档合法，原"对齐 8px"说法与立法冲突已纠正 |
| 13 | **HomePane 助手区改卡片行** ✅ | `hub-home-qa` ghost 行改为轻卡片 `rounded-lg border bg-card/50 p-3`，与上方统计卡视觉衔接 |
| 14 | **ResearchPane loading 统一** ✅ | Research 加载态与全站一致（EmptyState busy 或 Skeleton） | 替换裸 Spinner 为 `EmptyState busy` |
| 15 | **Button `:active` 态** ✅ | 添加 `active:scale-[0.97] transition-transform`，全站统一按压反馈 |
| 16 | **TabBar 变体语义化（✅ 现状已核实：Hub 内 underline/solid 使用数为 0）** | 立法已在 spec v1.8（pill=控制面唯一 / underline=文档 tab / solid 未用）且实测合规；此项收尾动作 = 防回归检查 + chat 侧文档 tab（underline 合法用法）确认，不再需要"统一改造" |

### 第四批：架构级偿债与远期愿景（按需推进）

**定位**：不影响视觉的深层债务，以及超出当前周期的探索性工作。

| # | 事项 | 说明 |
|---|------|------|
| 17 | **终结 `!important` 战争（原第三批 #13）** ✅ 第二批 | 第一批拆除 hub.css ToggleGroup 整块 8 处；第二批（补 G）拆除 hub-palette `translate !important`（无层 CSS 恒胜 tw.css @layer utilities，原注释记录的 transform 战败是属性错误非级联失败）。剩余登记为正当：shared.css reduced-motion 4、tokens XUL 窗口 1、leadero-markdown 抗 typography 插件 6（补 K 审计：md-code-block 的 6 处"抗 syntax-highlighter"依据已过时——该依赖从未进入 bundle，!important 已于补 K 拆除） |
| 18 | **分屏 resizer 令牌化** ✅ | 内联 cssText 全部抽到新 `addon/content/css/leadero-splitview.css`（`registerStyleSheet` 注入主窗口），工厂只挂 class；补 hover 加深扁平反馈；全仓库绕开令牌体系的视觉代码清零 |
| 19 | **跨窗口表面统一调研** | 评估将 Chat 的 `bg-sidepane` 与 Hub 的 `--hub-bg-page` 统一到同一 token 体系，消除跨窗口跳变 |
| 20 | **暗色模式 token 验证管线** | 建立完整的 dark token 检查（类似 light 的 `check-tokens.cjs`） |
| 21 | **设计令牌浏览器组件** | 利用现有 check-tokens 输出，构建可视化 Token Explorer 面板 |
| 22 | **Newsreader 字体回退链验证** | 确保无网络环境下 woff2 加载失败时回退到系统 Georgia/宋体的过渡自然 |

### Scheme B 翻默认联动清单（待用户预览拍板后执行）

表面开关（d7ee2ed3）默认仍是甲。用户经 Hub devtools `localStorage.setItem("leadero-hub-surface","gray")` 预览满意后，翻默认只需改 `leadero-tokens.css` 覆盖块位置的一行；**翻默认当天必须同批走查**：

1. ~~**Workspace 栏间分隔**（§五 #11）~~：已于补 G 改显式 border-right，结构性风险项消除
2. **三个刻意 page 底元素**：`hub-soul-item` / `hub-api-key-mask` / `hub-shortcut-capture-prompt` 乙态下变"凹槽"，语义方向正确，肉眼确认即可
3. **Research 次级侧栏**：`--card-bg` → material-sidepane → 乙态 = 白色（同 mockup 白侧栏），预期内
4. **Graph 筛选 chips**（quarternary 底）在灰页上的层次
5. **浮层**：覆盖块已把 `--material-sidepane` 钉回 elev，理论无问题，扫一眼下拉/菜单
6. **EmptyState**：执行第一批 #2（若未先行）

---

## 七、不建议做

- **不要再换主题/色板**：Stone 主题 + 令牌体系刚稳定，色板本身没有问题。
- **不要全局重写 hand-written CSS 为 Tailwind**：32 个文件的大工程，收益不成比例。第三批 #13 的 `@layer` 方案是性价比更高的止血法。
- **不要新增第三 styling 系统**：CSS Modules / styled-components / 任何新方案都会加剧双引擎问题。

---

## 八、总结

leadero 的设计系统已过"有没有规矩"的阶段，进入"规矩执行到几成"的阶段。

当前完成度约 **96%**（2026-08-18 第五批补 F 落地后：底层 96%+，页面层约 93%——页头组件化收编 Brain 四 tab、导航 active 全域统一、聊天窗口限宽 960px、绕开令牌体系的视觉代码清零）。底层（令牌 / 浮层 / 组件原语 / dark mode / 平地红线）完成度 96%+；页面层（Hub 九页 / Chat）完成度约 93%。

剩下的集中在：
- **P0**（0 项剩余）：cn-input 覆盖已核实为已退役问题（v4 adoption 时 `cn-input` 重复层已清除）；EmptyState 灰页适配已完成——**两项均已落地**
- **P1**（0 项剩余）：多选器统一已于补 H 落地（真实缺口 5 处全收编 + §5.4 立法）——**P1 清零**
- **P2**（1 项剩余）：TabBar 变体防回归检查——!important 战争已终结（补 G：违规全拆，剩余 18 处登记为正当）
- **P3**（0 项剩余）：Token Explorer 已于补 N 落地（palette-only func）；跨窗口表面调研与暗色验证管线已于补 J 结案/落地——**P3 清零**
- **§五 细节**（0 项剩余）：命名混淆已于补 S 修复（Search/→ChatSearch/、双 DetailPanel 消歧）——**§五 清零**
- **已拍板（补 T）**：Scheme B 不设默认，方案 A（白底边框制）为最终默认——联动清单结案归档

**建议下一阶段主線：以 Card/Table 原语建设为抓手，将 legacy hand-written 业务组件逐个迁移到 Tailwind 体系，最终把"双引擎"收成"单引擎 + 少量 hand-written layout"。**
