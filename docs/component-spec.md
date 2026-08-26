# Leadero 组件规格设计规范

> **文档定位**: 所有 shadcn/ui Base UI 组件的像素级规格来源。组件实现、样式覆盖、
> 消费点用法均必须回溯本规范。偏差需在 PR 中说明理由。
>
> **适用范围**: `src/react/components/ui/` 全部组件 + `src/react/components/Hub/`
> 复合组件 + 聊天界面（MessageList / Markdown / Input / AgentRun / LiveProgress / Cards）。
> 页面级 pane 遵循 §13 容器规格与 §1 令牌。
>
> **优先级约定**:
>
> - `[MUST]` — 所有消费点必须遵守，偏离需 tech lead 审批
> - `[SHOULD]` — 推荐遵守，存在合理场景可偏离
> - `[MAY]` — 可选，按语境自选
>
> **状态**: 当前 v1.64（2026-08-25）。修订记录外档：`docs/archive/component-spec-changelog.md`。

---

## 目录

1. [通用设计令牌](#1-通用设计令牌)
   1.1 [尺寸令牌](#11-尺寸令牌)
   1.2 [颜色令牌](#12-颜色令牌)
   1.3 [字号令牌](#13-字号令牌)
   1.4 [阴影系统](#14-阴影系统)
   1.5 [焦点环系统](#15-焦点环系统)
   1.6 [过渡与动画](#16-过渡与动画)
   1.7 [圆角用法矩阵](#17-圆角用法矩阵)
   1.8 [层级体系](#18-层级体系)
   1.9 [状态惯例](#19-状态惯例)
   1.10 [图标尺寸](#110-图标尺寸)
   1.11 [状态层与交互目标](#111-状态层与交互目标)
2. [Button](#2-button)
3. [Input / Textarea](#3-input--textarea)
4. [Select / Combobox](#4-select--combobox)
5. [Checkbox / Switch](#5-checkbox--switch)
6. [Dialog](#6-dialog)
7. [Tabs](#7-tabs)
8. [SidebarMenuButton](#8-sidbarmenubutton)
9. [Badge / Chip](#9-badge--chip)
10. [EmptyState / ErrorBanner / Spinner](#10-emptystate--errorbanner--spinner)
11. [Tooltip / Toast / ConfirmDialog](#11-tooltip--toast--confirmdialog)
12. [消费点检查清单](#12-消费点检查清单)
13. [Container Specs](#13-container-specs)
14. [补充 UI 组件](#14-补充-ui-组件)
15. [Hub 复合组件](#15-hub-复合组件)
16. [聊天界面规格](#16-聊天界面规格)
17. [实现偏差与不一致登记](#17-实现偏差与不一致登记)
18. [间距契约](#18-间距契约spacing-contract)
19. [Flat 基底](#19-flat-基底flatness-contract2026-08-18-v132-框架化)
20. [Swiss 网格与版式系统](#20-swiss-网格与版式系统)
21. [Minimalism 收敛规则](#21-minimalism-收敛规则)
22. [布局契约](#22-布局契约layout-contract2026-08-21-v135)
23. [三层融合总纲](#23-三层融合总纲design-language-charter-v144-2026-08-22)

---

## 1. 通用设计令牌

所有组件规格中的数值必须映射到以下令牌，禁止硬编码像素值（`leadero-tokens.css` 为单来源）。

### 1.1 尺寸令牌

| 令牌          | 值   | 用途               |
| ------------- | ---- | ------------------ |
| `--space-0-5` | 2px  | 紧凑间距           |
| `--space-1`   | 4px  | 图标间距、列表 gap |
| `--space-1-5` | 6px  | 卡片内间距         |
| `--space-2`   | 8px  | 标准间距           |
| `--space-3`   | 12px | 宽松间距           |
| `--space-4`   | 16px | 区块间距           |
| `--radius`    | 2px  | 表面族圆角基准（v1.45 全档压平；v1.65 四级梯子基底，见 §1.7/§19.3） |
| `--radius-btn`| 8px  | 控件族圆角（v1.46，见 §19.3） |
| `--radius-sm` | 4px  | 小件中间档（v1.65 恢复：菜单项/tooltip/骨架/徽标/勾选框/chip） |
| `--card-radius`| 6px | 卡片/面板档（v1.65：卡片/弹窗/横幅/浮层卡表面） |

### 1.2 颜色令牌（官方 Stone 主题层）

**2026-08-15 v1.3 换血**：shadcn 语义变量不再桥接 Zotero 灰阶，而是解析到
`leadero-tokens.css` 的「shadcn 官方主题变量」组（官方 Stone OKLCH 全套，
来源 ui.shadcn.com/r/colors/stone.json；暗色经 prefers-color-scheme 翻译，
保住 Zotero 明暗跟随）。primary 槽位初版为官方 amber-700（= 原 caramel #b45309）；v1.44 起单色化为近黑 stone-900，caramel 命名亦于 2026-08-25 正名 action-primary（见 §22 登记批 v1.64 条）。

| shadcn 变量                                   | 解析目标                         | 官方值（亮）                          |
| --------------------------------------------- | -------------------------------- | ------------------------------------- |
| `--color-primary`                             | `--primary`                      | `oklch(0.555 0.163 48.998)` amber-700 |
| `--color-primary-foreground`                  | `--primary-foreground`           | stone-50                              |
| `--color-background` / `--card` / `--popover` | 同名官方变量                     | `oklch(1 0 0)` / 暗色 stone 阶        |
| `--color-secondary` / `--muted` / `--accent`  | 同名官方变量                     | `oklch(0.97 0.001 106.424)` stone-100 |
| `--color-muted-foreground`                    | `--muted-foreground`             | `oklch(0.553 0.013 58.071)` stone-500 |
| `--color-destructive`                         | `--destructive`                  | `oklch(0.577 0.245 27.325)`           |
| `--color-border` / `--color-input`            | `--border` / `--input`           | stone-200；**暗色白透明 10%/15%**     |
| `--color-ring`                                | `--ring`                         | stone-400                             |
| `--color-sidebar*`                            | 官方 sidebar 组                  | stone-50/100/200                      |
| `--color-success/warning/info`                | 同名（Tailwind 官方 600 档扩展） | green/yellow/blue-600                 |

**遗留令牌遮蔽**：`--fill-*`/`--material-*` 在 `.leadero-root` 内被官方 Stone 阶
遮蔽定义（fill-primary=stone-900 … fill-senary=stone-100），300+ 遗留引用点零改动
换血；Zotero 原生值仍在 `:root` 与 XUL 路径生效（契约保留）。
**圆角换血**：官方单源派生 `--radius: 0.625rem`（sm ×0.6 / md ×0.8 / lg ×1 / xl ×1.4）。

#### 1.2.1 语义桥接层（Minimalism 用色入口）

以下令牌是组件消费颜色的推荐入口，底层解析到 §1.2 shadcn Stone 层：

| 语义令牌 | 解析目标 | 用途 |
|----------|----------|------|
| `--color-surface` | `var(--background)` | 页面/容器背景 |
| `--color-surface-raised` | `var(--card)` | 卡片、浮起区域 |
| `--color-text-primary` | `var(--foreground)` | 正文文字 |
| `--color-text-secondary` | `var(--muted-foreground)` | 辅助文字、placeholder |
| `--color-border-subtle` | `var(--border)` | 分割线、输入框边框 |

> [SHOULD] 组件样式优先使用语义桥接层（`bg-surface`、`text-text-primary`），不得直接引用 `--fill-*` 或 `--gray-*` 等视觉命名令牌。

### 1.3 字号令牌

| 令牌                     | 值   | 用途           |
| ------------------------ | ---- | -------------- |
| `--text-3xs`             | 10px | 极小角标（kbd 等）|
| `--text-2xs`             | 11px | 分组标题、角标 |
| `--text-xs`              | 12px | 辅助信息       |
| `--text-sm`              | 13px | 紧凑 UI、次要文字（与 base 同值——v1.38 档位合并） |
| `--text-base`            | 13px | UI 正文（v1.38 对齐宿主 Zotero base 13；与 `--text-sm` 同值=档位合并，靠字重/颜色区分） |
| `--text-prose`           | 13.5px | 衬线正文档（v1.69 用户裁决，原型 prose 档/.m-body=13.5）：markdown 正文/消息体，配套 `--leading-prose` 1.65 |
| `--text-control`         | 14px | 控件档（v1.66 用户裁决 2026-08-25，原型 `.btn/.input/.sel/.icon-btn`=14px）：按钮默认档/Input/Textarea/Select·Combobox 触发器；**v1.67 扩域菜单项**（下拉/右键/slash/model-switch/toolbar/命令面板列表行，原型 `.menu-item`=14px） |
| `--text-md`              | 15px | 小标题（v1.66 起兼 Button lg 档，原型 `.btn.xl` 40px/15px）         |
| `--text-lg`              | 16px | 标题           |
| `--text-xl`              | 20px | 大标题         |
| `--text-2xl`             | 28px | 退役候选（v1.34 后零消费者——display 已用 --text-xl，StatCard 数字=20px/xl） |
| `--font-weight-medium`   | 500  | 中等粗细       |
| `--font-weight-semibold` | 600  | 半粗           |
| `--font-weight-bold`     | 700  | 粗体           |

#### 1.3.1 语义角色映射

| 角色 | 映射令牌 | 字体家族 |
|------|----------|----------|
| display | var(--ui-font-display) | Inter / system-ui |
| heading | var(--ui-font-heading) | Inter / system-ui |
| body | var(--ui-font-body) | Newsreader（衬线） |
| meta | var(--ui-font-meta) | Inter / system-ui |
| caption | var(--ui-font-caption) | Inter / system-ui |

组件规格中引用字号时，优先写语义角色（如 `font-display`、`font-body`），不得直接写 `text-2xl` 等工具类（守卫脚本已覆盖此规则）。

**v1.33 消费总表（G1，`--ui-font-*` 首批消费者 = 换装批 V1-V8）**：

| 表面 | 角色 |
|------|------|
| Settings 区块标题（`hub-settings-view-title`）+ 分节大标题（无盒分节范式，v1.43）+ 数据大字 stat-value（v1.43 正名，原「唯一消费者」口径作废） | display |
| SectionHeader h2 / 卡片标题 / Dialog 标题 / 面板标题（dashboard/cron/following/tracking/settings-card） | heading |
| 列表行、控件标签（现有 text-sm/base + --font-sans） | UI 正文（无新 token） |
| 时间/计数/来源行（--ui-font-meta + tabular-nums） | meta |
| 分组标签、图例、palette 分组、TaskContext 标题 | caption |

### 1.4 阴影系统（[MUST]）

| 令牌                | 值                                                         | 用途                         |
| ------------------- | ---------------------------------------------------------- | ---------------------------- |
| `--shadow-xs`       | `0 1px 2px rgba(0,0,0,0.05)`   | 官方组件默认微影（Input 等） |
| `--shadow-sm`       | `0 1px 2px rgba(0,0,0,0.06)`   | 微浮层（v1.17 单层扁平）     |
| `--shadow-md`       | `0 2px 6px rgba(0,0,0,0.08)`   | 下拉面板、Popover            |
| `--shadow-lg`       | `0 8px 24px rgba(0,0,0,0.12)`  | Dialog、Toast、主浮层        |
| `--shadow-panel`    | `-4px 0 16px rgba(0,0,0,0.06)` | 侧栏抽屉（右侧，仅浮层语境） |
| `--shadow-vignette` | `inset 0 0 80px 0 var(--surface-tint)`                      | 力导向图暗角（仅图谱画布）   |

> **[MUST]** 阴影必须使用上述令牌，不得硬编码 `rgba` 值。
> **[SHOULD]** 同一浮层层级内的组件阴影保持一致（Dialog/Toast 同级用 `shadow-lg`；下拉/菜单/Popover 同级用 `shadow-md`，与 §19.1 法则 4 配方一致）。

### 1.5 焦点环系统（[MUST]）

| 令牌                  | 值                                                                | 用途                       |
| --------------------- | ----------------------------------------------------------------- | -------------------------- |
| `--focus-ring`        | `0 0 0 1.5px var(--data-blue), 0 0 0 3px var(--data-blue-bg)` | 主焦点指示（默认）         |
| `--focus-ring-subtle` | `0 0 0 2px var(--data-blue-ring)`                               | 轻量焦点（侧栏、次要控件） |


> **[MUST]** shadcn 组件使用 `focus-visible:ring-[3px] focus-visible:ring-ring/50`（`--ring`＝官方 Stone 灰环；
> 蓝色双环 `--focus-ring` 用于非 shadcn 原生元素，勿混淆两个体系）。
> **[SHOULD]** 非 shadcn 原生元素（如自定义滚动条、canvas）使用 `--focus-ring-subtle`。
> **[SHOULD]** 焦点环与相邻背景对比 ≥3:1（WCAG 1.4.11）；新增焦点样式主环宽度不得低于 1.5px，
> 新组件优先采用 `focus-visible:ring-2`（2px，WCAG 2.4.13 推荐值）。

### 1.6 过渡与动画（[MUST]）

#### 1.6.1 缓动曲线

| 令牌                | 值                                  | 用途                        |
| ------------------- | ----------------------------------- | --------------------------- |
| `--ease-decelerate` | `cubic-bezier(0.05, 0.7, 0.1, 1)`   | 入场动画（快起软落）        |
| `--ease-standard`   | `cubic-bezier(0.2, 0, 0, 1)`        | 交互过渡（Material 式减速） |
| `--ease-spring`     | `cubic-bezier(0.34, 1.56, 0.64, 1)` | 微交互（轻微过冲）          |

#### 1.6.2 过渡时长

| 令牌                   | 值                             | 用途                               |
| ---------------------- | ------------------------------ | ---------------------------------- |
| `--transition-instant` | `0.05s var(--ease-standard)`   | 即时反馈（按压、toggle）           |
| `--transition-fast`    | `0.12s var(--ease-decelerate)` | 快速 hover（按钮、导航）           |
| `--transition-normal`  | `0.2s var(--ease-decelerate)`  | 标准过渡（侧栏折叠、面板滑入）     |
| `--transition-spring`  | `0.35s var(--ease-spring)`     | 弹性动画（ Dialog 入场、下拉展开） |

#### 1.6.3 动画关键帧

| 动画                              | 用途                  | 触发条件                                       |
| --------------------------------- | --------------------- | ---------------------------------------------- |
| `accordion-down` / `accordion-up` | 折叠面板高度动画      | Toolbar accordion 展开/收起                    |
| `scroll-fade-reveal-*`            | 滚动边缘渐隐          | 长列表、时间线                                 |
| `shimmer` / `tw-shimmer`          | 加载占位 shimmer 文字 | RunStatusIndicator、RecommendCategory skeleton |
| `animate-spin`                    | 旋转加载              | Spinner、loading 态 icon                       |
| `animate-pulse`                   | 脉冲加载              | Badge pulse、Skeleton、Switch loading          |
| `le-breathe`                      | OrbitRings 呼吸       | GlobeSpinner 空闲态                            |

> **[MUST]** 所有动画必须配套 `motion-reduce:animate-none`，遵守 `prefers-reduced-motion`。
> **[MUST]** 自定义动画（非 Tailwind 内置）必须定义在 `shadcn-utils.css` 或 `leadero-theme.css`。

### 1.7 圆角用法（[MUST]，v1.65 四级梯子制）

现行圆角法 = §19.3 四级梯子（2026-08-25 组件矩阵裁决 ②⑮，与原型对齐）+ §23.6 token 清单：

| token            | 值   | 用途                                                                                                    |
| ---------------- | ---- | ------------------------------------------------------------------------------------------------------- |
| `--radius-btn`   | 8px  | 控件族（按钮全尺寸/输入控件四件套/按钮式 chip/侧栏导航项/发送键/清除钮/关闭钮/**菜单容器（Select/Dropdown/ContextMenu/Combobox 弹层/pill TabBar/TagInput 外壳）**） |
| `--card-radius`  | 6px  | 卡片/面板档（Card 组件/弹窗 Dialog/横幅 Banner/Toast/浮层卡/HITL 审批卡/命令面板（v1.66 归族））       |
| `--radius-sm`    | 4px  | 小件中间档（菜单项/tooltip/骨架条/徽标/勾选框/色块 chip/附件 chip）                                 |
| `--radius`       | 2px  | 基准（其余表面：列表行/代码块/笔记块/大区块/**kbd（v1.67 更正：原型 .kbd 实为 2px，原归 4px 档系归类笔误）**；xs/md/lg/xl 仍 = var(--radius) 别名）                      |
| full (50%)       | —    | 功能性几何（状态点/圆形指示器/开关轨道）                                                                |

> **[MUST]** 同一语义层级的圆角必须一致；新组件先归族再选档，禁止中间值字面量。
> 旧法沿革：v1.43–v1.46 两族制（控件 8 + 表面 2）→ v1.65 四级梯子（8/6/4/2，组件矩阵裁决）。更早矩阵（xs 3 / sm 6 / md 8 / lg 10 / xl 14 / pill 999）于 v1.43–v1.46 分批废止（历史见 changelog 外档）。

### 1.8 层级体系（Elevation）（[MUST]）

层级通过 **背景色 + 阴影 + 边框** 三者组合表达，不得仅用阴影。

| 层级    | 背景                                    | 阴影          | 边框              | 用途                           |
| ------- | --------------------------------------- | ------------- | ----------------- | ------------------------------ |
| L0 页面 | `--hub-bg-page` / `--card-bg` | 无            | 无                | Hub 主背景、Settings 内容区    |
| L1 浮起 | `--hub-bg-elev`                         | 无（border-only，§19.1 法则 2） | `--stroke-thin` | 设置卡片、侧栏悬浮项、统计卡   |
| L2 浮层 | `--card-bg`                   | `--shadow-lg` | `--border-border` | Dialog、Toast、Dropdown       |
| L3 模态 | `--card-bg`                   | `--shadow-lg` | 无                | Modal（全屏遮罩上）            |

> **[MUST]** L1 静态卡片 = 边框单信号（border-only，零投影）；阴影只属于浮层（见 §19.1 法则 2，2026-08-19 修正与 §19 冲突）。
> **[MUST]** L2 浮层背景使用 `--card-bg` 而非 `--hub-bg-elev`，保证 portal 出来后视觉一致。

### 1.9 状态惯例（[MUST]）

#### 1.9.1 Hover

| 组件                               | Hover 样式                                                             |
| ---------------------------------- | ---------------------------------------------------------------------- |
| Button (default/outline/secondary) | `hover:bg-primary/90` / `hover:bg-accent hover:text-accent-foreground` |
| Button (ghost)                     | `hover:bg-accent hover:text-foreground`                                |
| SidebarMenuButton                  | `hover:bg-sidebar-accent hover:text-sidebar-accent-foreground`         |
| SettingsNavItem                    | `background:var(--hub-bg-hover); color:var(--text-primary)`            |
| 设置卡片                           | 无 hover（静态容器）                                                   |
| 输入框                             | `focus-within:border-ring focus-within:ring-ring/50`（非 hover）       |

#### 1.9.2 Active / Pressed

| 组件                     | Active 样式                                                          |
| ------------------------ | -------------------------------------------------------------------- |
| Button (default)         | `active:not-aria-[haspopup]:translate-y-px`（按压下沉 1px）          |
| Tabs (solid)             | `data-[active]:bg-primary data-[active]:text-primary-foreground`     |
| Tabs (pill)              | `data-[active]:bg-[var(--leadero-brand-bg)]`（静态控件零投影，§19.1） |
| SidebarMenuButton        | `data-active:bg-sidebar-accent data-active:font-medium`              |
| SidebarMenuButton (lean) | 同 default，但无圆角                                                 |

#### 1.9.3 Disabled

| 组件                      | Disabled 样式                                      |
| ------------------------- | -------------------------------------------------- |
| 通用                      | `disabled:pointer-events-none disabled:opacity-50` |
| Input / Textarea / Select | `disabled:bg-input/50 disabled:dark:bg-input/80`   |
| Checkbox / Switch / Radio | `disabled:opacity-50 disabled:cursor-not-allowed`  |
| Badge pulse               | `disabled:animate-none`                            |

#### 1.9.4 Loading

| 模式           | 实现                                             | 用途                             |
| -------------- | ------------------------------------------------ | -------------------------------- |
| Spinner        | `animate-spin` + `border-2 border-t-transparent` | 内容区加载（EmptyState busy）    |
| Skeleton       | `animate-pulse` + `bg-muted`                     | 列表/卡片占位                    |
| Shimmer 文字   | `shimmer-text` class                             | RunStatusIndicator 文本流光      |
| Shimmer 骨架行 | `leadero-shimmer-line` class                     | RecommendCategory 数量未知加载态 |
| Button loading | `loading` prop → `<Spinner>` + `disabled`        | 表单提交、异步操作               |

> **[MUST]** 所有加载动画必须配套 `motion-reduce:animate-none`。
> **[SHOULD]** 同一视图内 loading 模式不超过 2 种（Spinner + Skeleton 为最常见组合）。

### 1.10 图标尺寸（[MUST]）

| 令牌          | 值   | 用途                        |
| ------------- | ---- | --------------------------- |
| `--icon-xs`   | 10px | 状态指示器、行内关闭        |
| `--icon-sm`   | 12px | 紧凑工具栏、tool call、搜索 |
| `--icon-base` | 14px | 标准按钮、卡片、homepage    |
| `icon-md`     | 16px | 中等进度步骤、内联时间线    |
| `icon-lg`     | 18px | 主操作、header              |
| `icon-xl`     | 24px | 投放区、大图标按钮          |
| `icon-2xl`    | 48px | 空态插图                    |

> **[MUST]** 图标尺寸使用 `ICON.*` 常量传入 SVG `size` prop，或使用 Tailwind `size-*` 类，不得混用。
> **[SHOULD]** 同一组件内的图标尺寸保持一致（如按钮内 icon 用 `ICON.base`，侧栏用 `size-4`）。

### 1.11 状态层与交互目标（[MUST]）

数值基准来自 Material 3 state layers（hover 8% / pressed 10–16%），详见
`docs/archive/design-systems-research-2026-08-15.md` §1.4。

#### 1.11.1 状态层透明度

自绘 hover/active 背景叠加（非语义令牌场景）必须落在以下区间：

| 状态                     | 透明度区间 | 叠加色                                         |
| ------------------------ | ---------- | ---------------------------------------------- |
| hover                    | 8%–12%     | 组件内容色（前景色），不得用黑色遮罩           |
| active / pressed         | 10%–16%    | 同上                                           |
| selected / active 持续态 | 不用透明度 | 使用容器色（如 `--hub-bg-hover`、`bg-accent`） |

> **[MUST]** 已有语义 hover 令牌（`--hub-bg-hover`、`hover:bg-accent`）的场景优先用令牌，
> 本节数值仅约束「需要自绘叠加层」的新组件。
> **[MUST]** 持续选中态不得用半透明叠加（与瞬时按压态不可区分）。

#### 1.11.2 最小交互目标

| 约束           | 值                                                                                   |
| -------------- | ------------------------------------------------------------------------------------ |
| 可点击元素热区 | ≥ 24×24px（WCAG 2.5.8 AA，桌面基准）                                                 |
| 图标视觉尺寸   | 可小于 24px（如 `--icon-xs` 10px），但热区必须通过 padding / 伪元素 / 父级点击区补足 |

> **[MUST]** icon-only 交互元素（含 `leadero-cron-item-actions` 等 `ICON.xs` 按钮组）的
> 实际点击热区 ≥ 24×24px；视觉 icon 小时用 padding 扩展，不改视觉尺寸。
> **[MAY]** 触屏场景（无）不适用 44px 目标；leadero 仅桌面。

---

## 2. Button

**文件**: `src/react/components/ui/button.tsx`
**底层**: `@base-ui/react/button` + `class-variance-authority` + Tailwind v4
**data-slot**: `button`

### 2.1 尺寸规格（[MUST]）

**控件高度阶梯（v1.39 立法）**：全控件族高度必须落在 4px 栅格阶梯 **24 (xs) / 28 (sm，触控下限) / 32 (default) / 40 (lg)**——按钮、输入、选择器、搜索框同行等高；偏差只能通过守卫 `ALLOWED` 登记并写明理由。**法定执行点（v1.40）：`check-control-ladder.cjs`**。

| size      | 高度               | 水平内边距       | 图标容器 | 宽度行为   |
| --------- | ------------------ | ---------------- | -------- | ---------- |
| `default` | `32px` (`h-8`)     | `12px` (`px-3`)  | 内含     | 内容自适应 |
| `sm`      | `28px` (`h-7`)     | `10px` (`px-2.5`)| 内含     | 内容自适应 |
| `xs`      | `24px` (`h-6`)     | `8px` (`px-2`)   | 内含     | 内容自适应 |
| `lg`      | `40px` (`h-10`)    | `24px` (`px-6`)  | 内含     | 内容自适应 |
| `icon`    | `32px` (`size-8`)  | —                | 32×32    | 固定正方形 |
| `icon-sm` | `28px` (`size-7`)  | —                | 28×28    | 固定正方形 |
| `icon-xs` | `24px` (`size-6`)  | —                | 24×24    | 固定正方形 |

> **[MUST]** 不得为任意 size 添加 `min-width`、`max-width`、`w-*` 约束。
> `icon` size MUST NOT 显示文字 children。
> 输入/选择器族同行等高：Input default=`h-8`、Select default=`h-8`/sm=`h-7`、SearchInput md=`h-8`/sm=`h-7`、NumberField=`h-7`（紧凑档，A9 遗产）。

### 2.2 变体规格（[MUST]）

| variant       | 背景             | 文字                          | 边框                  | 悬浮态                                         | 激活态                  | 禁用态                           |
| ------------- | ---------------- | ----------------------------- | --------------------- | ---------------------------------------------- | ----------------------- | -------------------------------- |
| `default`     | `bg-primary`     | `text-primary-foreground`     | `border-transparent`  | `hover:bg-primary/90`                          | `active:translate-y-px` | `opacity-50 pointer-events-none` |
| `destructive` | `bg-destructive` | `text-destructive-foreground` | `border-transparent`  | `hover:bg-destructive/90`                      | —                       | 同 default                       |
| `outline`     | `bg-background`  | `text-foreground`             | `border border-input` | `hover:bg-accent hover:text-accent-foreground` | —                       | 同 default                       |
| `secondary`   | `bg-secondary`   | `text-secondary-foreground`   | `border-transparent`  | `hover:bg-secondary/80`                        | —                       | 同 default                       |
| `ghost`       | `transparent`    | `text-foreground`             | `border-transparent`  | `hover:bg-accent hover:text-foreground`        | —                       | 同 default                       |
| `link`        | `transparent`    | `text-primary underline`      | `border-transparent`  | `hover:underline`                              | —                       | 同 default                       |

### 2.3 基线样式（[MUST]）

```
inline-flex items-center justify-center gap-2 whitespace-nowrap
rounded-lg text-sm font-medium
transition-colors
focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
disabled:pointer-events-none disabled:opacity-50
active:not-aria-[haspopup]:translate-y-px
```

### 2.4 扩展 props（[MUST]）

| prop          | 类型           | 行为                                        |
| ------------- | -------------- | ------------------------------------------- |
| `icon`        | `ReactElement` | 渲染为左侧图标，自动 `shrink-0`             |
| `loading`     | `boolean`      | 显示 `Spinner` 替代 icon，设置 `disabled`   |
| `loadingText` | `string`       | loading 态时替换 children 显示              |
| `tooltip`     | `string`       | 包装 `Tooltip > TooltipTrigger`             |
| `ariaLabel`   | `string`       | 映射到 `aria-label`（icon-only 按钮必须传） |
| `render`      | `ReactElement` | Base UI render-as-child 模式                |

### 2.5 消费点规则（[MUST]）

1. **优先使用 `size="sm"`** 于设置卡片、对话框操作栏、列表行内操作。
2. **优先使用 `variant="outline"`** 于次要操作（导出、取消等）。
3. **优先使用 `variant="destructive"`** 于不可逆破坏操作（删除、清空）。
4. **`variant="ghost"`** 仅用于工具栏图标按钮和已明确定义的 ghost 场景。
5. **不得在 Button 上写 `width`、`min-width`、`max-width`**；需要固定宽度时使用 `className` 配合 `min-w-[Npx]` 并在 spec 中登记。
6. **可点击行 = 通栏 ghost Button（v1.73 立法，2026-08-26 用户裁决）**：整行可点的列表行（Home 关注行 / 讨论室入口卡 / Graph 节点列表等）统一用 `<Button variant="ghost" className="flex items-center … w-full min-h-[var(--row-height-*)] px-0 text-left min-w-0">` 承载，行间分割线挂行自身 border-top；原型 `.row`（div 容器 + 行尾独立小按钮）为示意形态，真机以整行为准。约束：行内不得再嵌套 Button（嵌套场景如 ReadinessCard「去配置」行，外层退回 div 容器）；行高走 `--row-height-md`(48)/`-lg`(56) 阶梯。

### 2.6 当前偏差登记

| 位置                           | 偏差                                                    | 状态                       |
| ------------------------------ | ------------------------------------------------------- | -------------------------- |
| `leadero-brain.css` ×6 | 使用 `--btn-padding-compact`（4px 8px）而非标准 size    | `[~]` 老组件，待迁移       |
| `hub-cron-confirm`             | `background:var(--data-blue)` 覆盖 variant default 色 | `[MAY]` 品牌蓝按钮，已登记 |

---

## 3. Input / Textarea

**文件**: `src/react/components/ui/input.tsx`、`textarea.tsx`
**底层**: `@base-ui/react` 对应原语
**data-slot**: `input` / `textarea`

### 3.1 Input 规格（[MUST]）

| 属性       | 值                                                                          |
| ---------- | --------------------------------------------------------------------------- |
| 高度       | `32px` (`h-8`)                                                              |
| 水平内边距 | `10px` (`px-2.5`)                                                           |
| 垂直内边距 | `8px` (`py-1`) / `6px` (`py-1.5` variant)                                   |
| 字号       | `--text-control` (14px，v1.66 控件档)                                      |
| 圆角       | `rounded-[var(--radius-btn)]` (8px，控件族)                                |
| 边框       | `border border-input` (1px `--border-subtle`)                                |
| 背景       | `bg-transparent`                                                            |
| 焦点       | `focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3` |
| 禁用       | `disabled:bg-input/50 disabled:dark:bg-input/80`                            |
| 文件上传   | `file:h-6 file:text-sm file:font-medium`                                    |

### 3.2 Textarea 规格（[MUST]）

| 属性       | 值                         |
| ---------- | -------------------------- |
| 最小高度   | `min-h-8`（与 Input 等高） |
| 水平内边距 | `px-2.5`                   |
| 垂直内边距 | `py-1.5`                   |
| 字号       | `text-sm` (13px)           |
| 圆角       | `rounded-lg`               |
| 边框       | 同 Input                   |
| resize     | 原生（由消费点控制）       |

### 3.3 XUL 保护（[MUST]）

`leadero-layout.css` 的 XUL reset 和 `appearance: auto` 恢复块已加 `:not([data-slot])`，
shadcn Input/Textarea 不会被重置击穿。消费点不得移除该保护。

---

## 4. Select / Combobox

**文件**: `src/react/components/ui/select.tsx`、`combobox.tsx`

### 4.1 Native Select 规格（[MUST]）

| 属性         | 值                                        |
| ------------ | ----------------------------------------- |
| 高度         | `h-7`=28 单档（v1.70 用户裁决 2026-08-26 照原型 .sel=28；32/28 双档分界退役，size prop 保留不改变高度） |
| 边框         | `border-input`                            |
| 焦点         | `focus-visible:ring-ring/50`              |
| 内容 padding | `p-1`（官方 v4 类串直写，cn-\* 层已退役） |
| 选项最小宽度 | `min-w-[8rem]`                            |
| 选项最大高度 | `max-h-96`                                |

### 4.2 Combobox 规格（[MUST]）

| 属性   | 值                                                                                                                      |
| ------ | ----------------------------------------------------------------------------------------------------------------------- |
| 触发器 | `flex h-7 w-full items-center justify-between rounded-[var(--radius-btn)] border border-input bg-transparent px-3 py-2 text-[length:var(--text-control)]`（v1.70 同 Select 28 单档） |
| 内容   | `max-h-96 min-w-[8rem] overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-md`    |

---

## 5. Checkbox / Switch

### 5.1 Checkbox 规格（[MUST]）

| 属性   | 值                                                |
| ------ | ------------------------------------------------- |
| 尺寸   | `size-4`（16×16）                                 |
| 边框   | `border border-input`                             |
| 圆角   | `rounded-[var(--radius-sm)]`（4px）               |
| 选中态 | `bg-primary border-primary`                       |
| 指示器 | `size-2.5 rounded-full bg-primary-foreground`     |
| 焦点   | `focus-visible:ring-ring/50 focus-visible:ring-3` |

### 5.2 Switch 规格（[MUST]）

| 属性     | 值                                                    |
| -------- | ----------------------------------------------------- |
| 轨道尺寸 | `h-5 w-9`（20×36）                                    |
| 轨道背景 | `bg-input`（关）/ `bg-primary`（开）                  |
| 圆角     | `rounded-full`                                        |
| 拇指尺寸 | `size-4`（16×16），白色                               |
| 阴影     | `shadow-[0_0_0_2px_var(--text-primary)]`（模拟 Ring） |

### 5.3 RadioGroup（原语已移除）

> `ui/radio-group.tsx` 已于 2026-08-22 死档清除（零消费者——设置页已全面迁移 ToggleGroupField/RadioField，ExtractionPanel 迁 TabBar）。Base UI `@base-ui/react/radio-group` 仍可按需重新封装。

### 5.4 选择控件语义分工（[MUST]，v1.19 立法）

同一语义必须用同一控件，禁止跨形态表达：

| 语义 | 唯一控件 | 说明 |
| --- | --- | --- |
| 筛选数据视图（多选） | ToggleGroup `variant="filter"` multiple | GraphFilterDialog / LiteratureSearchPage 模板；支持 dotColor 色点 |
| 筛选/视图切换（单选） | ToggleGroup `variant="filter"` `multiple={false}` 或 TabBar pill | 行内紧随内容用前者（Graph 图层切换）；页面级视图用后者 |
| 开关（布尔设置/启用禁用） | Switch（ui/switch `Toggle`） | **禁止用 Checkbox 表达开关**（v1.19 收编三处违规：全文检索/显示隐藏/cron 启用） |
| 批量选择对象 | Checkbox | 仅用于"对列表对象做批量操作"的选择 |
| 长列表过滤（>6 选项） | Select 下拉 | 领域/分类等长选项集 |

**filter chip 形态（v1.54 用户裁决「裸 chip 不合理」）**：chip 本体 = **描边控件**——透明底 + `1px solid var(--input)`（与 Input/Select 触发器同源边线，暗色自动跟随）+ `--radius-btn`；hover 灯罩；选中 = 黑底白字、边框融合同色（保持尺寸一致）；dotColor 色点嵌于边框内。**组容器仍无盒**（不装盒、无组背景——v1.45 拆盒立法不回滚，回退的只是 chip 本体的可供性）。**v1.55（用户裁决「对齐 button」）**：水平内距 `--space-2`（8px = Button xs 档 px-2，0.67em）+ `min-height: 24px` 归位控件高度阶梯 xs 档（此前渲染高 22px 落在 24/28/32 阶梯之外）；垂直内距维持 `--space-0-5`；内距入 §18.1 契约 + 守卫 CONTRACT（三处同步）。**v1.57（用户裁决「多选容器必须支持换行」）**：组容器 `flex-wrap: wrap`（条目多时换行，不横向溢出/裁切——原型为参照，真机此前 inline-flex 无 wrap）；组内间距 2→4px（`--space-1`，对齐原型）。

ui/Chip 原语已于 v1.21 删除（收编筛选两处后 0 消费者）；展示型 chip（QuoteChip/CollectionChip 等各自组件）**禁止用作筛选控件**。

---

## 6. Dialog

**文件**: `src/react/components/ui/dialog.tsx`

### 6.1 规格（[MUST]）

| 属性         | 值                                                                |
| ------------ | ----------------------------------------------------------------- |
| 内容背景     | `bg-popover`（= `--card-bg`，Hub 中为 `--hub-bg-elev`） |
| 内容圆角     | `rounded-lg`                                                      |
| 内容阴影     | `shadow-xl` 或自定义                                              |
| 内容最大宽度 | 消费点控制（推荐 `max-w-lg` = 512px）                             |
| 内容 padding | 消费点控制（推荐 `p-0`，内部自行布局）                            |
| Backdrop     | `bg-black/50`（Base UI 默认）                                     |
| 关闭按钮     | `size="icon"` + `variant="ghost"`，右上角                         |

### 6.2 Hub 对话框约定（[SHOULD]）

```
<DialogContent className="discovery-form-dialog">
  <div className="discovery-form-header">  ← 标题行
    <span className="discovery-form-title">...</span>
  </div>
  <div className="discovery-form-body">    ← 表单区
    ...
  </div>
  <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
    ← 操作栏（Cancel + Confirm）
  </div>
</DialogContent>
```

---

## 7. Tabs

**文件**: `src/react/components/ui/tabs.tsx`
**底层**: `@base-ui/react/tabs`

### 7.1 变体规格（[MUST]）

| variant             | 用途                   | 激活态样式                                                                         |
| ------------------- | ---------------------- | ---------------------------------------------------------------------------------- |
| `solid`             | 顶层功能 tab           | `bg-primary text-primary-foreground`                                               |
| `pill`              | 分段控件 / layer chips | `bg-[var(--leadero-brand)] text-[var(--text-on-accent)]`（零投影，§19.1） |
| `underline`（默认） | 子 tab                 | `border-b-2 border-primary`                                                        |

### 7.2 基线样式（[MUST]）

```
inline-flex items-center gap-1.5
border-b-2 border-transparent
px-3 py-1.5 text-sm font-medium text-muted-foreground
transition-colors hover:text-foreground
data-[selected]:border-primary data-[selected]:text-foreground
disabled:pointer-events-none disabled:opacity-50
```

---

## 8. SidebarMenuButton

**文件**: `src/react/components/ui/sidebar.tsx`
**data-slot**: `sidebar-menu-button`

### 8.1 尺寸规格（[MUST]）

| size      | 高度   | 字号      | 图标       |
| --------- | ------ | --------- | ---------- |
| `default` | `h-8`  | `text-sm` | `size-4`   |
| `sm`      | `h-7`  | `text-xs` | `size-3.5` |
| `lg`      | `h-12` | `text-sm` | 内含       |

### 8.2 变体规格（[MUST]）

| variant   | 圆角           | 背景                                                         | 悬浮态                                                         | 激活态                                                                                             |
| --------- | -------------- | ------------------------------------------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `default` | `rounded-md`   | 透明                                                         | `hover:bg-sidebar-accent hover:text-sidebar-accent-foreground` | `data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground data-active:font-medium` |
| `outline` | `rounded-md`   | `bg-background` + `shadow-[0_0_0_1px_var(--sidebar-border)]` | `hover:shadow-[0_0_0_1px_var(--sidebar-accent)]`               | 同 default                                                                                         |
| `lean`    | `rounded-md`（v1.43 勘误：代码自 v1.17 起即 rounded-md，原登记 rounded-none 失实） | `transparent`                                                | `hover:bg-sidebar-accent hover:text-sidebar-accent-foreground` | 同 default                                                                                         |

> **[MUST]** `lean` 为 Hub 全局导航专用 variant，`px-3`（12px 水平内边距）。

### 8.3 折叠态（[MUST]）

```
group-data-[collapsible=icon]:size-8!  ← 32×32 纯图标
group-data-[collapsible=icon]:p-2!
[&>span:last-child]:truncate           ← 文字截断
```

---

## 9. Badge / Chip

### 9.1 Badge 规格（[MUST]）

| variant     | 背景             | 文字                        | 边框                  |
| ----------- | ---------------- | --------------------------- | --------------------- |
| `default`   | `bg-primary`     | `text-primary-foreground`   | 无                    |
| `secondary` | `bg-secondary`   | `text-secondary-foreground` | 无                    |
| `outline`   | `bg-transparent` | `text-foreground`           | `border border-input` |
| `brand`     | `bg-primary/10`  | `text-primary`              | 无                    |

| 属性       | 值                    |
| ---------- | --------------------- |
| 高度       | `h-5`                 |
| 水平内边距 | `px-2`                |
| 圆角       | `rounded-4xl`（胶囊） |
| 字号       | `text-xs`             |
| 字体粗细   | `font-medium`         |
| 过渡       | `transition-all`      |

### 9.2 Chip（原语已移除）

> `ui/Chip.tsx` 已于 v1.21 删除（收编筛选消费点后 0 消费者）。展示型 chip（QuoteChip/CollectionChip 等）由各自业务组件承担；**任何 chip 形态禁止用作筛选控件**（§5.4）。

---

## 10. EmptyState / ErrorBanner / Spinner

### 10.1 EmptyState 规格（[MUST]）

| 属性     | 值                                                |
| -------- | ------------------------------------------------- |
| 图标尺寸 | `size-12`（48px）或按传入                         |
| 标题     | `text-sm font-medium text-foreground`             |
| 描述     | `text-xs text-muted-foreground mt-1`              |
| 间距     | `gap-2`（图标 + 文字）                            |
| 容器     | `flex flex-col items-center justify-center py-12` |

### 10.2 ErrorBanner 规格（[MUST]）

| 属性     | 值                                  |
| -------- | ----------------------------------- |
| 背景     | `bg-destructive/10`                 |
| 边框     | `border-destructive/40`             |
| 圆角     | `rounded-lg`                        |
| 内边距   | `p-3`                               |
| 文字     | `text-sm text-destructive`          |
| 重试按钮 | `variant="ghost" size="sm"`，右对齐 |

### 10.3 Spinner 规格（[MUST]）

| 属性     | 值                                                  |
| -------- | --------------------------------------------------- |
| 默认尺寸 | `size-4`（16px）                                    |
| 大尺寸   | `size-8`（32px）                                    |
| 颜色     | `text-primary` 或 `text-muted-foreground`（按语境） |
| 动画     | `animate-spin`（Tailwind 内置，1s linear infinite） |

---

## 11. Tooltip / Toast / ConfirmDialog

### 11.1 Tooltip 规格（[MUST]）

| 属性     | 值                        |
| -------- | ------------------------- |
| 背景     | `bg-popover`              |
| 文字     | `text-popover-foreground` |
| 圆角     | `rounded-md`              |
| 阴影     | `shadow-md`               |
| 内边距   | `px-3 py-1.5`             |
| 字号     | `text-xs`                 |
| 最大宽度 | `max-w-72`（288px）       |
| 箭头     | `size-2`，背景同容器      |
| 延迟     | `delay-0`（默认无延迟）   |

### 11.2 Toast 规格（[MUST]）

| 属性     | 值                                  |
| -------- | ----------------------------------- |
| 背景     | `bg-popover`                        |
| 边框     | `border border-border`              |
| 圆角     | `rounded-lg`                        |
| 阴影     | `shadow-lg`                         |
| 内边距   | `p-4`（16px，官方 port 形态）        |
| 最大宽度 | `sm:max-w-[340px]`（字面量；原 `--toast-max-width` 法条自 v1.59 立法起从未接线，2026-08-25 随 token 清退）  |
| 图标     | `size-4`，成功绿 / 错误红 / 信息蓝  |
| 关闭按钮 | `size-6` icon button，`-mr-1 -mt-1` |

### 11.3 ConfirmDialog 规格（[MUST]）

| 属性     | 值                                                                     |
| -------- | ---------------------------------------------------------------------- |
| 标题     | `text-sm font-semibold`                                                |
| 描述     | `text-sm text-muted-foreground mt-1`                                   |
| 危险态   | `danger: true` → 确认按钮 `variant="destructive"`                      |
| 操作栏   | `flex items-center justify-end gap-2 border-t border-border px-4 py-3` |
| 按钮尺寸 | `size="sm"`                                                            |

---

## 12. 消费点检查清单

每个组件消费点（使用该组件的 .tsx 文件）在 code review 时 MUST 检查以下项：

- [ ] **variant** 是否匹配操作语义（primary / secondary / destructive / ghost）
- [ ] **size** 是否匹配所在容器的密度（sm = 紧凑区，default = 标准区，lg = 独立操作）
- [ ] **data-slot** 元素是否受到 XUL reset / appearance auto 的 `:not([data-slot])` 保护
- [ ] **className** 是否覆盖了 variant 的关键属性（bg / border / text / p-\*）
- [ ] **aria-label** 是否在 icon-only 按钮上传入
- [ ] **loading** 态是否配套 `loadingText`
- [ ] **width / min-width / max-width** 是否在 spec 中登记

---

## 13. Container Specs

> **期刊布局层（2026-08-15）**：`leadero-journal.css`（Edition/MIT 派生）叠加在
> hub 与 session 样式之上、tw.css 之前（无层规则恒胜 utilities）。覆盖点：
> Hub 报头双细线+衬线页名（.journal-masthead）、侧栏衬线字标（.journal-logotype）、
> Home hero 去盒子+28px 衬线大标题、节标题 kicker 化（uppercase/字距/hairline）、
> 设置卡片去盒子（顶 hairline 分节）、Following 单列目录式、次指标 hairline、
> 会话列表目录式（衬线标题+hairline 行，hover/active 底色保留）、Usage 表格数字。
> 只做 CSS 后代覆盖，DOM 与交互零改动。

容器规格定义页面级布局壳层和复合容器的结构、间距、响应式行为。
所有 Hub 页面和 Settings 页面必须遵循以下容器结构。

### 13.1 HubShell（Hub 窗口根布局）

**文件**: `src/react/components/Hub/HubShellV2.tsx`
**CSS**: `leadero-hub.css` + `leadero-theme.css`（sidebar 已是官方 v4 纯工具类形态，无 cn-\* 依赖）

```
ThemeScope (.leadero-root)
  └─ SidebarProvider
       ├─ Sidebar (collapsible="icon")
       │    ├─ SidebarHeader   (logo)
       │    ├─ SidebarContent  (nav groups)
       │    └─ SidebarFooter   (settings button)
       └─ SidebarInset
            ├─ pane 首行（工具行, 按页各异；v1.36 页头退役，页不设 PageHeader）
            └─ div.hub-content
                 ├─ HubSidebar (pane="task" only)   ← optional task sidebar
                 └─ HubMainArea
                      └─ hub-pane-slot[] (keep-alive panes)
```

| 属性              | 值                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| 根容器            | `flex h-full w-full overflow-hidden`                                                             |
| Sidebar 宽度      | `--sidebar-width: calc(var(--spacing) * 52)` (=208px，与 --dash-nav-width 统一；--hub-nav-width 同值双名已于 2026-08-25 清退)  |
| Header 高度       | `h-14` (=56px，SidebarHeader 品牌行)                                                             |
| 背景              | `bg-background` ( Hub warm-paper scope 内为 `--hub-bg-page`)                                     |
| 内容区头行        | （面包屑已移除；v1.36 起页不设页头，各 pane 首行=工具行或内容顶格）                              |
| 内容区            | `flex flex-1 min-h-0 overflow-hidden`                                                            |
| HubSidebar (task) | `w-[var(--dash-nav-width)] shrink-0 flex flex-col min-h-0`                                       |

> **[MUST]** HubShell 内所有直接子容器必须带 `min-h-0` 或 `min-w-0`，防止 flex 子项溢出。
> **[MUST]** SidebarProvider 的 `className="h-full"` 不可移除，否则 SidebarInset 高度塌陷。

### 13.2 SettingsPane 布局（左导航 + 右内容）

**文件**: `src/react/components/Hub/SettingsPane.tsx`
**CSS**: `.hub-settings-layout` / `.hub-settings-nav` / `.hub-settings-content`

```
hub-settings-pane
  └─ hub-settings-layout (grid)
       ├─ nav.hub-settings-nav
       │    └─ hub-settings-nav-group[]
       │         ├─ hub-settings-nav-group-label
       │         └─ hub-settings-nav-item[] (Button ghost sm)
       └─ main.hub-settings-content
            └─ hub-settings-view[]
                 ├─ SettingsSectionHeader
                 └─ hub-settings-card[]
                      ├─ hub-settings-card-title (optional)
                      └─ hub-settings-card-body
```

| 属性     | 值                                                       |
| -------- | -------------------------------------------------------- |
| 布局     | `grid-template-columns: var(--dash-nav-width) 1fr`        |
| 导航宽度 | `var(--dash-nav-width)` (= `var(--spacing) * 52` = 208px，三栏统一) |
| 导航背景 | `var(--hub-bg-elev)`                                     |
| 导航边框 | 右侧 `1px solid var(--border-subtle)`（§19.2，着色侧影已退役）|
| 导航滚动 | `overflow-y: auto; scrollbar-width: thin`                |
| 内容区   | `flex flex-col gap-[var(--space-4)]`                     |
| 视图间距 | `gap: var(--space-4)`（section 之间）                    |

> **[MUST]** nav 宽度使用 `var(--dash-nav-width)` 而非硬编码 px（2026-08-25 起，原 --hub-nav-width 已并入）。
> **[SHOULD]** 内容区 section 数量 > 5 时考虑滚动容器。

### 13.3 Settings Card（设置卡片）

**文件**: 所有 `src/react/components/Hub/settings/*.tsx`
**CSS**: `.hub-settings-card` / `.hub-settings-card-title` / `.hub-settings-card-body`

```
hub-settings-card
  ├─ hub-settings-card-title (optional, 带分割线)
  └─ hub-settings-card-body
       └─ (form fields / buttons / etc.)
```

> **v1.45 压平修订 + v1.52 对齐**：上表 8px 盒壳描述已过期（实现为 v1.45 压平形态）。现行制式：
> 卡壳 `border: none; background: transparent; radius 0`（无盒）；`hub-settings-card-title` =
> overline 制式（`--ui-font-overline` 大写宽字距 + `--text-tertiary`，标题→内容 `--space-4`）；
> `hub-settings-card-body` 行间 `> * + *` 相邻 border-top `--hub-row-divider`。
> **[MUST]** 标题区用 `hub-settings-card-title`，内容区用 `hub-settings-card-body`，不得混用。
> **[SHOULD]** 操作按钮组使用 `hub-settings-actions` 容器，右对齐。
> 历史盒壳参数见 changelog 外档 v1.45。

### 13.4 Dialog 内容布局（表单对话框）

**CSS**: `.discovery-form-dialog` / `.discovery-form-header` / `.discovery-form-body` / `.discovery-form-actions`

```
DialogContent.discovery-form-dialog
  ├─ div.discovery-form-header
  │    └─ span.discovery-form-title
  ├─ div.discovery-form-body
  │    └─ (Input / Select / etc.)
  └─ div.discovery-form-actions (optional)
       └─ (Cancel + Confirm buttons)
```

| 属性     | 值                                                                     |
| -------- | ---------------------------------------------------------------------- |
| 容器     | `DialogContent`（Base UI Dialog）                                      |
| 标题     | `flex items-center justify-between px-4 py-3 border-b border-border`   |
| 标题字号 | `text-sm font-semibold`                                                |
| 内容区   | `px-4 py-3`（或 `p-0` 由消费点控制）                                   |
| 操作栏   | `flex items-center justify-end gap-2 border-t border-border px-4 py-3` |
| 按钮尺寸 | `size="sm"`                                                            |
| 最大宽度 | 推荐 `max-w-lg`（512px）                                               |

> **[MUST]** 操作栏必须放在 DialogContent 内部（不在 body 内），保证滚动时固定底部。
> **[SHOULD]** 表单字段之间使用 `gap-2` 或 `space-y-2`，保持与 Settings card 一致的密度。

### 13.5 Hub Pane Slot（通用 keep-alive 容器）

**文件**: `src/react/components/Hub/HubMainArea.tsx`
**CSS**: `.hub-pane-slot`

```
hub-pane-slot (flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden)
  └─ ErrorBoundary
       └─ (active pane component)
```

| 属性     | 值                                                     |
| -------- | ------------------------------------------------------ |
| 布局     | `flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden` |
| 非激活态 | `display:none`（`.hidden` class）                      |
| 错误隔离 | 每个 slot 内独立 `ErrorBoundary`                       |

> **[MUST]** 所有 Hub 功能页（Home/Graph/Search/Research/Stats/Following/Brain/Workspace/Automation/Settings）
> 必须通过 `HubMainArea.slot()` 渲染，不得在 `HubShellV2` 内直接条件渲染。
> **[MUST]** slot 的四类 flex 保护类（`flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden`）不得省略。

### 13.6 响应式断点（[SHOULD]）

| 断点    | 侧栏行为                                     | 导航行为                        |
| ------- | -------------------------------------------- | ------------------------------- |
| >1024px | 完整侧栏（图标+文字）                        | Settings nav 完整显示           |
| ≤1024px | Hub 侧栏折叠为图标栏（`collapsible="icon"`） | Settings nav 隐藏 label，仅图标 |
| ≤768px  | —                                            | Settings nav 转为顶部横向滚动条 |

---

## 14. 补充 UI 组件

本章覆盖 §2–11 之外的 `src/react/components/ui/` 组件。所有数值为**实际实现**记录。

### 14.1 Alert / Banner（[MUST]）

**文件**: `src/react/components/ui/alert.tsx`（`Banner.tsx` 为兼容 shim，新代码直接 import `ui/alert`）
**底层**: 自绘（原生 `div`/`button` + 内部复用 `Button`）
**data-slot**: `alert` / `alert-close`

| 属性      | 值                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------- |
| 布局      | `flex items-center gap-3`                                                                         |
| 圆角      | `rounded-lg`                                                                                      |
| 边框      | `border` + `border-success/30` / `border-destructive/30` / `border-info/30`（按 tone）            |
| 背景/文字 | `bg-success/10 text-success` / `bg-destructive/10 text-destructive` / `bg-info/10 text-info`      |
| 内边距    | `px-3 py-2`                                                                                       |
| 字号      | `text-sm`                                                                                         |
| 关闭按钮  | `shrink-0 rounded-sm text-current/60 hover:text-current focus-visible:ring-2 ring-ring`，内容 `×` |
| 语义      | error → `role="alert"` + `aria-live="assertive"`；其他 → `role="status"` + `aria-live="polite"`   |

**tone**（默认 `info`）：success / error / info。
**props**: `message`（优先于 children）、`onDismiss`（渲染关闭按钮，根节点 `tabIndex={0}` + Enter/Space 关闭）、`onRetry`（ghost sm 重试按钮）。

### 14.2 Avatar（[MUST]）

**文件**: `src/react/components/ui/avatar.tsx` · **底层**: `@base-ui/react/avatar`

| 属性     | 值                                  |
| -------- | ----------------------------------- |
| 尺寸     | `size-8`（32px），`rounded-full`    |
| Image    | `aspect-square size-full`           |
| Fallback | `bg-muted text-xs font-medium` 居中 |

### 14.3 Breadcrumb（原语已移除）

> `ui/breadcrumb.tsx` 已于 2026-08-22 死档清除（零消费者——HubShellV2 实际未使用，README 旧断言已修正）。如需面包屑可从 shadcn registry 重新引入。

### 14.4 Skeleton（[MUST]）

**文件**: `src/react/components/ui/skeleton.tsx` · **底层**: 自绘 div

| 属性 | 值                                                |
| ---- | ------------------------------------------------- |
| 动画 | `animate-pulse`，`motion-reduce:animate-none`     |
| 视觉 | 官方 `rounded-md bg-accent`（cn-skeleton 已退役） |

### 14.5 Slider（[MUST]）

**文件**: `src/react/components/ui/slider.tsx` · **底层**: `@base-ui/react/slider`

| 属性      | 值                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------ |
| 根        | `relative flex w-full touch-none select-none items-center`                                                         |
| Track     | `absolute h-1.5 w-full rounded-full bg-muted`                                                                      |
| Indicator | `absolute h-1.5 rounded-full bg-primary`                                                                           |
| Thumb     | `h-4 w-4 rounded-full border border-primary bg-background shadow`；focus `ring-2 ring-ring`；disabled `opacity-50` |

**props**: 受控单值 API（`value: number`，非数组）、`min`/`max` 必填、`ariaLabel` 强烈建议。
**[MUST]** 类串对齐官方 v4（track bg-muted / thumb hover:ring-4）；cn-slider-\* 层已随退役删除。

### 14.6 ScrollArea（[MUST]）

**文件**: `src/react/components/ui/scroll-area.tsx` · **底层**: `@base-ui/react/scroll-area`

| 属性     | 值                                                                         |
| -------- | -------------------------------------------------------------------------- |
| Root     | `relative overflow-hidden`                                                 |
| Viewport | `size-full rounded-[inherit]`                                              |
| 滚动条   | vertical `w-2.5 border-l-transparent p-[1px]`；horizontal `h-2.5 flex-col` |
| Thumb    | `rounded-full bg-border`                                                   |

> **[MUST]** 内容必须放在 Viewport 内部——它是唯一 `overflow:scroll` 元素，滚动条靠测量它定位。

### 14.7 Sheet（已退役 2026-08-26）

~~`src/react/components/ui/sheet.tsx`~~ 已删除（用户裁决）：唯一消费点是 sidebar 的 mobile 态，
两独立窗口 min 900×600 立法下 `isMobile` 恒 false，为死路径。sidebar.tsx 同批剥离
openMobile/isMobile 管线，`hooks/use-mobile.ts` 连带退役。若未来需要侧滑抽屉形态，
以原型铸原语为前置（三体分工：原型=裁决载体）。

### 14.8 DropdownMenu（[MUST]）

**文件**: `src/react/components/ui/dropdown-menu.tsx` · **底层**: `@base-ui/react/menu`

| 属性       | 值                                                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Positioner | `z-dropdown`，`align="start"`、`sideOffset={4}`                                                                                    |
| Popup      | 官方 `bg-popover rounded-md p-1 shadow-md`，`min-w-[8rem] overflow-x-hidden overflow-y-auto`                                       |
| Item       | `rounded-md px-2 py-1.5 text-sm`；highlighted `bg-accent text-accent-foreground`；disabled `opacity-50`；danger `text-destructive` |

**props**: 声明式 API——`trigger` + `items: {label, onClick, danger?, disabled?}[]`。

> **[MUST]** 键盘导航/焦点陷阱/外点关闭由 Base UI 提供，不得自绘。

### 14.9 NumberField（[MUST]）

**文件**: `src/react/components/ui/number-field.tsx` · **底层**: `@base-ui/react/number-field`

| 属性        | 值                                                   |
| ----------- | ---------------------------------------------------- |
| 高度        | `h-8`，圆角 `rounded-lg`                             |
| 边框/背景   | `border border-input bg-background`                  |
| 内边距/字号 | `px-3 py-1` / `text-sm`                              |
| 焦点/禁用   | `ring-2 ring-ring` / `cursor-not-allowed opacity-50` |

**props**: 受控 `value: number | null`（null=空）、`onChange(v | undefined)`（清空为 undefined）、`className` 透传到 Input（命中 `.leadero-form-input` 等消费端选择器）。

### 14.10 Progress（[MUST]）

**文件**: `src/react/components/ui/progress.tsx` · **底层**: `@base-ui/react/progress`

| 属性      | 值                                                   |
| --------- | ---------------------------------------------------- |
| 轨道      | `h-2 w-full rounded-full bg-muted overflow-hidden`   |
| Indicator | `bg-primary transition-all`，内联 width clamp 0–100% |

### 14.11 Separator（[MUST]）

**文件**: `src/react/components/ui/separator.tsx` · **底层**: `@base-ui/react/separator`

`bg-border`；horizontal `h-px w-full`；vertical `w-px self-stretch`；`shrink-0`。`orientation` 默认 horizontal。

### 14.12 ConfirmButton（[MUST]）

**文件**: `src/react/components/ui/ConfirmButton.tsx` · **底层**: `Button` + `useConfirm()`

| 属性         | 值                                                       |
| ------------ | -------------------------------------------------------- |
| 触发默认     | `variant="outline" size="md" tone="default"`             |
| success tone | `bg-success text-success-foreground hover:bg-success/90` |

legacy → shadcn 映射：`solid→default`、`subtle→secondary`、`solid+danger→destructive`；size `compact→sm`、`md→default`、`base→lg`。

> **[MUST]** 点击不直接执行——先弹 `danger: true` 确认弹窗；`confirmLabel` 必填。

### 14.13 TintedIcon（组件已移除）

> v1.52（2026-08-22 审计修复批）退役：状态表达唯一制 = 6px 色点 + 纯文字（§23.4），
> 彩底图标方块构成双重状态编码。TaskCard 四态已改点+文字。

### 14.14 SidebarPane（[MUST]）

**文件**: `src/react/components/ui/SidebarPane.tsx`

| 属性   | 值                                                               |
| ------ | ---------------------------------------------------------------- |
| 根     | `hub-sidebar leadero-sidebar-pane`（leadero-theme.css，自包含） |
| 结构   | `.sb-head`（title/subtitle/actions）+ `.sb-list`（滚动列表体）   |
| 响应式 | ≤768px 隐藏（由 DetailPanel 浮动抽屉接管）                       |

> **[MUST]** 空状态由调用方负责。

### 14.15 ErrorBoundary（[MUST]）

**文件**: `src/react/components/ui/ErrorBoundary.tsx`

| 属性   | 值                                                                                |
| ------ | --------------------------------------------------------------------------------- |
| 容器   | `flex-1 flex flex-col items-center justify-center p-[var(--space-8)] text-center` |
| 主消息 | `--text-lg` medium `--color-error`                                                |
| 详情   | `--text-xs` `--text-tertiary` max-w-400px                                         |
| 重试   | `Button outline` + action-primary 主操作色覆盖（原 caramel，2026-08-25 正名）     |

> **[MUST]** componentDidCatch 写 `Zotero.debug`（带 componentStack）；重试 = 重置 state 重渲子树。

### 14.16 Donut（组件已移除）

> `ui/Donut.tsx` 已于 2026-08-22 死档清除（零消费者）。环形图需求由 chart 族（`--chart-c*`）或 Heatmap 承担。

### 14.17 TagInput（[MUST]）

**文件**: `src/react/components/ui/TagInput.tsx`

视觉全由 leadero-theme.css `leadero-tag-input*` 定义。**props**: 受控 `values` + `onAdd`/`onRemove`、`dedupe`（默认 case-insensitive）。

> **[MUST]** Enter 添加（preventDefault）、空输入 Backspace 删末位、重复 tag 静默丢弃。

### 14.18 SearchableSelect / Combobox（[MUST]）

**文件**: `src/react/components/ui/SearchableSelect.tsx`（re-export `ui/combobox.tsx`）· **底层**: `@base-ui/react/combobox` inline 模式

| 属性     | 值                                                                                            |
| -------- | --------------------------------------------------------------------------------------------- |
| Input    | `h-9 rounded-md border border-input px-3 py-2 text-sm shadow-sm`；focus `ring-2 ring-ring`    |
| 清除按钮 | `absolute right-2 h-4 w-4 text-muted-foreground`，`tabIndex={-1}`，onMouseDown preventDefault |
| Popup    | `max-h-96 min-w-[8rem] rounded-md border border-border bg-popover shadow-md`                  |
| Item     | `rounded-sm py-1.5 pl-8 pr-2 text-sm`；hover+highlighted `bg-accent`；selected `font-medium`  |
| 选中指示 | `CheckIcon size-4 absolute left-2`                                                            |
| 空态     | `py-1.5 pl-8 text-sm text-muted-foreground`（`ui-combobox-no-match`）                         |

> **[MUST]** 对外 API 用 `id`；清除按钮 onMouseDown 必须 preventDefault（防下拉先收起）。

### 14.19 DetailPanel（[MUST]）

**文件**: `src/react/components/ui/DetailPanel.tsx`

| 属性   | 值                                                    |
| ------ | ----------------------------------------------------- |
| 根     | `leadero-detail-panel`，open 时追加 `open`            |
| 宽度   | open = `width` prop 或 `--pg-right-width`；closed = 0 |
| 响应式 | ≤1024px 变浮动抽屉                                    |

> **[MUST]** 内容判空用 `React.Children.toArray`；Escape 关闭仅 `open && onClose` 时绑定。

### 14.20 ContextMenu（[MUST]）

**文件**: `src/react/components/ui/ContextMenu.tsx` · **底层**: 自绘（fixed 定位，**无 portal**）

| 属性    | 值                                                                                     |
| ------- | -------------------------------------------------------------------------------------- |
| 定位    | `fixed z-dropdown` 内联 left/top，clamp 距视口 8px                                     |
| Content | `min-w-[10rem] border border-border p-1`                                               |
| Item    | `rounded-md px-2 py-1.5 text-sm`；focus-visible `bg-accent`；danger `text-destructive` |

> **[MUST]** 祖先无 transform（fixed 逃逸 overflow 裁剪前提）；关闭 = 外点/Escape/选中；
> **无键盘上下导航（有意为之，菜单通常 1–2 项）**。

### 14.21 GlobeSpinner / OrbitRings（图形组件）

**文件**: `src/react/components/ui/GlobeSpinner.tsx`、`OrbitRings.tsx`

| 参数           | GlobeSpinner                                          | OrbitRings                                                           |
| -------------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| size 默认      | 200px（球半径 ×0.35，倾角 23.5°）                     | 16px（= `--icon-sm`）                                                |
| 动画           | rAF 72 帧 ×5°，一圈 36s                               | 环1 r×1.2 弧 75° 6s 正转；环2 r×1.1 弧 50° 9s 反转 + `le-breathe 4s` |
| 颜色           | `--text-tertiary` stroke + `--card-bg` 球面 | `--text-tertiary`                                                    |
| reduced-motion | matchMedia 一次性快照（冻结静态帧）                   | state + 事件监听（运行时可响应）                                     |
| 内存           | 峰值 ~4MB 帧缓存，卸载释放                            | —                                                                    |

Globe 外层需 `aria-busy="true"` + aria-label；OrbitRings `aria-hidden`。

### 14.22 BackendEventToastBridge（基础设施）

**文件**: `src/react/components/ui/BackendEventToastBridge.tsx`

处理 `navigateToPdfFailed`（按 reason 区分文案 → warning）与 `progress` recommend_added/failed → success/warning；toast 时长统一 **4000ms**。

> **[MUST]** 挂载在 `<ToastProvider>` 内部；卸载退订全部事件。

### 14.23 PortalScope / useReuiPortal（基础设施，[MUST]）

**文件**: `src/react/components/ui/portal-scope.tsx`、`reui-portal.tsx`

所有 design token 挂在 `.leadero-root`，CSS 选择器强制以 `.leadero-root` 起始（check-css-scope.cjs）；
Base UI 浮层默认 Portal 到 `document.body` 会脱离该子树。`PortalScopeRoot` 在每个 React 根渲染
`<div class="leadero-root leadero-portal-layer" data-leadero-portal-layer aria-hidden>` 并经 Context 暴露 ref。

> **[MUST]** 传 Base UI Portal container 时必须解 ref：`container={portalRef?.current ?? undefined}`——
> 直接传 RefObject 会在 `ref.current === null`（首帧/ErrorBoundary 恢复期）导致 floating-ui 崩溃。
> **[MUST]** PortalScope 是承重墙，不可删除。

### 14.24 SearchInput（[MUST]，v1.32）

**文件**: `src/react/components/ui/SearchInput.tsx` · **底层**: wrapper div + `ui/input`

| size | 高度 | 图标 | 用途（§21.2 语义） |
| ---- | ---- | ---- | ------------------ |
| `sm` | h-8 | size-3.5 | 紧凑工具栏 / 全局 header |
| `md`（默认） | h-9（Input 基线） | size-4 | 页面内搜索行 |
| `lg` | h-10 | size-4 | 独立搜索页主输入 |

| 属性 | 值 |
| ---- | -- |
| 图标 | lucide `SearchIcon`，`absolute left-3 top-1/2 -translate-y-1/2 z-10 text-muted-foreground`，pointer-events-none |
| 输入左内边距 | `!pl-[var(--space-8)]`（32px，避开图标；important 压过 Input 基线 px-3） |
| className 归属 | wrapper（布局语境：flex-1 / 工具行弹性宽 / 既有配方类如 `leadero-brain-filter-search`） |
| inputClassName | 边缘覆盖直达内部 Input |

> **[MUST]** 搜索语义唯一形态（§21.2）；消费点禁止手写 absolute 图标 + `!pl` 覆盖组合。
> 已迁移消费点：LiteratureSearchPage / JournalSearchDashboard / BrainConceptsTab / BrainAnatomyTab。

### 14.25 LoadingState（[MUST]，v1.32）

**文件**: `src/react/components/ui/LoadingState.tsx` · **底层**: `EmptyState busy`（默认形态）/ 自绘行（inline）

| 形态 | 结构 | 用途 |
| ---- | ---- | ---- |
| 默认 | `EmptyState busy` + Spinner 16px + `py-12` | 区级占位（页面/面板无内容时） |
| `inline` | 自绘行：Spinner 16px + 文案，`p-[var(--space-4)]` 左对齐 fill-tertiary | 密集列表/工具行（§21.3：密集区不用呼吸留白） |

`title?: React.ReactNode`；无 title = 纯 spinner。SectionLoading（§15.6）委托本组件（单一来源）。

> **[MUST]** 加载占位语义唯一形态（§21.2）；禁止消费点手写 spinner/骨架 div。

### 14.26 ErrorState（[MUST]，v1.32）

**文件**: `src/react/components/ui/ErrorState.tsx` · **底层**: 自绘 + `ui/button`

| 属性 | 值 |
| ---- | -- |
| 布局 | 居中列（与 EmptyState/LoadingState 同族），`role="alert"` |
| 图标 | lucide `CircleAlertIcon` size-10 `text-destructive` |
| 容器 | `border-dashed border-destructive/40 bg-card/50` + `py-12`（§19.1 单一分离机制：虚线边框，零投影） |
| 重试 | `onRetry` + `retryLabel` 双传才渲染（组件 locale 无关），Button outline sm |
| 分工 | 面级/区级错误占位用本组件；**行内错误横幅用 ErrorBanner（§10.2）**，两者不混用 |

> **[MUST]** 错误占位语义唯一形态（§21.2）。

---

## 15. Hub 复合组件

### 15.1 SettingsSectionHeader（[MUST]）

**文件**: `src/react/components/Hub/settings/SectionHeader.tsx`

```
fragment
 ├─ header.hub-settings-view-header（flex gap-2）
 │   ├─ h2.hub-settings-view-title（font-display --text-lg semibold）
 │   └─ children（操作按钮/Badge）
 └─ p.hub-settings-view-desc（兄弟节点，--text-sm --text-tertiary）
```

> **[MUST]** 不得再手写 `hub-settings-view-header` markup——本组件是唯一来源。

### 15.2 PrefFields 字段库（[MUST]）

**文件**: `src/react/components/Hub/settings/PrefFields.tsx`

通用约定：读 `usePref`（跨窗口同步）；写经 `usePrefWriter`（try/catch + toast.error + 回滚）；
`writeCase` 默认 `"settings.setGlobalParam"`（需 host reload 副作用的字段必须显式传对应 case）；
行布局 `.hub-settings-form-row`（单行字段唯一形态；多行/textarea 用 `.hub-settings-form-field` 纵排，§15.2 不可混用）。

**提交语义**：

| 字段            | 提交时机        | 特殊行为                                                  |
| --------------- | --------------- | --------------------------------------------------------- |
| Toggle / Select | onChange 即时写 | —                                                         |
| Number          | onBlur/Enter    | clamp [min,max] 回显；非法输入回滚                        |
| Text            | onBlur/Enter    | `password` 隐含 asciiCheck；非 ASCII → `.is-invalid` 红字 |
| TextArea        | onBlur/Enter    | `jsonValidate` 失败阻止提交保留 draft                     |

> **[MUST]** 单行字段用 `form-row`，多行（纵向）字段用 `form-field`——两类不可混用。

### 15.3 TabBar（[MUST]）

**文件**: `src/react/components/ui/tabs.tsx`（导出）

| variant             | 用途         | 激活态                                                               |
| ------------------- | ------------ | -------------------------------------------------------------------- |
| `underline`（默认） | 子 tab       | `data-[active]:border-primary`（2px 下边框）                         |
| `solid`             | 顶层功能 tab | `data-[active]:bg-primary text-primary-foreground`（圆角顶）         |
| `pill`              | 分段控件     | 容器 `rounded-lg bg-muted p-1`；激活 `--leadero-brand-bg` + semibold |

键盘：manual activation（方向键移焦点，Enter/Space 切换）。

> **[MUST]** 所有 tab 切换 UI 统一用 TabBar，不得手写 tablist；`activeId` 必须对应 `tabs[].id`。

### 15.4 SettingsSearch（组件已移除）

> 2026-08-17 移除（Hub 设置侧栏搜索栏退役；⌘K 命令面板承担跳转），v1.52 补墓碑。
> 残留 API（ApiKeyInput isSearching/renderLabel）已随 v1.52 审计批清除。

### 15.5 ApiKeyInput（[MUST]）

**文件**: `src/react/components/Hub/settings/ApiKeyInput.tsx`

| 属性        | 值                                                  |
| ----------- | --------------------------------------------------- |
| 容器        | `.hub-api-key` 纵向 gap-1，相邻字段 1px dashed 分隔 |
| mask        | `••••<last4>` font-mono（≤8 字符全 `••••`）         |
| saved 反馈  | 绿 ✓ 1.2s 消失，`role="status"`                     |
| copied 反馈 | ✓ 1.5s 消失                                         |
| 状态类      | `.is-configured` / `.is-invalid`（ASCII 校验失败）  |

> **[MUST]** 受控 `value` + `onCommit`（onBlur/Enter；抛错回滚 + toast）；saving 期忽略重复 commit；
> 搜索态强制展开为 input；mask 形态 Enter/Space 进编辑；Escape 放弃回滚（仅此组件实现该键）。

### 15.6 SectionLoading（[MUST]）

**文件**: `src/react/components/Hub/settings/SectionLoading.tsx`

`EmptyState busy` + `Spinner size=20`。（v1.32 起实现委托 `ui/LoadingState`，本组件保留为 settings 命名消费端。）

> **[MUST]** 所有异步加载的 settings section 用本组件，不得自写 loading。

### 15.7 QuickStartWizard（[SHOULD]）

**文件**: `src/react/components/Hub/settings/QuickStartWizard.tsx`

容器 `.hub-wizard`（gap-2 p-3、1px 边框、`--radius-lg`）；字段 max-width 420px；
单一 `busy: "test"|"finish"|"signin"|null`，busy 期全按钮禁用。
完成动作链：`updateProvider` → `addModel(capabilities ["chat","agent"])` → `setFeatureModel` **写两次**（chat + agent）。

> **[MUST]** 不得只写 chat（AgentEngine 在 chat 模式下也解析 "agent"）。

### 15.8 CommandPalette（[MUST]）

**文件**: `src/react/components/Hub/CommandPalette.tsx` · **CSS**: `leadero-theme.css`

| 属性   | 值                                                                                               |
| ------ | ------------------------------------------------------------------------------------------------ |
| 面板   | fixed top 12vh 居中，`width: min(560px, 92vw)`，`max-height: 70vh`，`--radius-lg`，z `--z-modal` |
| 输入行 | p-3/4 + 底部 1px 分隔；input 透明 `--text-md`                                                    |
| 组标题 | `.hub-overline` 单源类：12px/600 大写宽字距 `--text-tertiary`（v1.45 §23.6 立法、v1.52 S4 收编；2026-08-24 对齐批修正本表滞后的 --text-3xs 口径） |
| 命令项 | flex gap-2.5 p-2/4 `--text-control`（14px，v1.67 菜单项对齐原型 .menu-item；08-24 批曾回归 --text-base 13）；hover/`.is-focused` bg `--hub-bg-hover` + 品牌色左侧细条 |
| 图标   | `--icon-md` stroke-width 1.7                                                                     |
| footer | kbd 键帽 min 18px、radius-sm、font-mono                                                          |

交互：↑/↓（capture 阶段 window 监听）、Enter、Escape/backdrop 关闭、hover 同步焦点、query 变化重置焦点。

### 15.9 MethodSelector（[SHOULD]）

**文件**: `src/react/components/Hub/research/MethodSelector.tsx`

启用方法大卡（padding 3/4、1px 边框、`--card-radius`、hover 加深、active 品牌色边/底）；
禁用方法缩为 muted 单行（`text-xs text-muted-foreground`，`·` 分隔）。

> **[MUST]** 禁用方法不得渲染大卡。

### 15.10 CronManagerPanel（[SHOULD]）

**文件**: `src/react/components/Hub/CronManagerPanel.tsx`

列表项 `.hub-cron-item`（flex gap-1.5 p-1/2、1px 边框、radius-md、`.is-disabled` opacity .5）；
行内 Checkbox 启停 + name/schedule(font-mono xs)/message/nextRun + run/edit/delete 三 icon 按钮。
数据经 `useHubResource("cron.list", {transport:"bridge"})`；delay 类型创建即 `deleteAfterRun: true`。
编辑 Dialog 复用 `discovery-form-dialog`（只支持 cron kind）。

### 15.11 TaskContextPanel / DashboardPanel（[SHOULD]）

**TaskContextPanel**（`Hub/TaskContextPanel.tsx`）：标题 + 28×28 加号 → 折叠创建行（Enter 提交 +
scale `⚡/◯/⟳/◆` 四档 + 32×32 确认）→ 列表（scale 符号 + label + ×）。Spinner 16px。
**DashboardPanel**（`Hub/DashboardPanel.tsx`）：`dashboardFocusAtom` 驱动；mode auto/pinned/hidden
（`dashboardPanelModeAtom`）；展开 `flex: 1 1 60%`，收起 `flex: 0 0 48px` 整条 handle；内容按
focus.type 分发（concept-graph/search-results/paper-card/gap-list，其余 EmptyState）。

### 15.12 HubSidebar（[MUST]）

**文件**: `src/react/components/Hub/HubSidebar.tsx`

`aside.hub-sidebar.hub-sidebar-pane-task`，宽 `var(--dash-nav-width)`；pane==="task" 渲染 ResearchTaskList。

> **[MUST]** 侧栏内容必须是自管理面板组件；容器只管宽度与 flex 约束。

---

## 16. 聊天界面规格

本章覆盖消息区/Markdown/流式滚动/输入区/进度与 thinking/交互卡片。
基准对照见 `docs/archive/design-systems-research-2026-08-15.md` §3，差异登记见 §17。

### 16.1 消息区布局（[MUST]）

| 属性       | 值                                                                                                                                  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 滚动容器   | `overflow-y:auto overflow-x:hidden`，padding `8px 12px 16px`                                                                        |
| 分组       | 用户消息 + 后续助手消息 = 一个 run；间隔 ≥5 分钟（`TIMESTAMP_GAP_MS`）渲染 TimestampGap，<5 分钟 `compact`（run pt 16px→4px）       |
| 时间分隔条 | 居中 `--text-2xs` tertiary，pt-12 pb-4，相对时间                                                                                    |
| 分页       | 初始 50 run，「加载更多」+50 并经 `data-run-id` 锚定恢复视口；剩余 >50 显示「加载全部」                                             |
| 用户消息   | 右对齐气泡：内距 8/12（py-2 px-3）、圆角 `--radius-btn` 8px 统一（v1.66 对齐原型 `.msg-u`，不对称尾角退役）、`--user-bubble-bg` 灰灯罩、13px/1.5（v1.38 随 --text-base 13）、max-width `--bubble-max-width: 75%`（v1.66 原型 75%，原 85%）、无 hover（v1.66：`--user-bubble-hover` 退役，蓝 hover 违单色制） |
| 助手消息   | **无气泡**（`bg-transparent rounded-none px-0 py-8px`），左对齐全宽，13px/1.6（v1.38 随 --text-base 13）                                                       |
| 消息操作栏 | 气泡下方占位（`opacity-0` → hover/`focus-within` 显示）；用户侧 copy/edit/delete，助手侧 copy/source/regenerate/save-as-note/delete |

> **[MUST]** 助手消息永不使用气泡背景；时间戳仅间隔 ≥5 分钟渲染且首 run 不渲染；
> 错误消息走 `RunErrorDisplay`（不渲染用户气泡，重试 = regenerate 前一条用户消息）。

### 16.2 Markdown 渲染（[MUST]）

**管线**: remark `[remarkGfm, remarkMath]` → rehype `[rehypeRaw, rehypeSanitize(sanitizeSchema), rehypeKatex]`；
**基座**：官方 `@tailwindcss/typography` `.prose`（2026-08-15 v1.3 起，github.css/markdown-body 退役）。

**预处理顺序**: streaming→`processPartialContent` → 代码段 `\u0000CODE{n}\u0000` 哨兵隔离 →
`preprocessCitations` → `preprocessVerificationTags` → 搜索高亮 → 还原代码段。

**学术层**（`leadero-markdown.css`，容器 `.leadero-markdown.prose` 复合选择器抬特异性）：

| 元素       | 实际值                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------- |
| 正文       | `--font-serif`（Newsreader→Georgia→宋体）、`--text-prose`(13.5px)/`--leading-prose`(1.65)（v1.69 用户裁决对齐原型 .m-body）、oldstyle 数字、`text-wrap: pretty`          |
| 标题       | 衬线 600（不用 700）、行高 1.3、负字距 -0.1px；**降级**：h1=1.4em / h2=1.2em / h3=1.05em（无 GitHub 下划线）   |
| 段落/列表  | p margin-bottom 12px；ul/ol padding-left 2em；li 间距 0.25em                                                   |
| 表格       | th/td padding `6px 13px`、1px hairline 边框、斑马纹、0.9em，容器 `overflow:auto`                               |
| 引用块     | 学术式：斜体衬线 + 左缩进 1.5em + 2px hairline 左线 + cite 右对齐 small-caps（背景 tint 退役）                 |
| 分隔线     | **1px hairline**（0.25em 色条退役）                                                                            |
| 代码块     | p-16、12px/1.45、圆角 6px；inline code 85%、fill-senary 底                                                     |
| 代码块折叠 | >20 行折叠 + 渐变遮罩；header 恒渲染；复制反馈 2s                                                              |
| 整体折叠   | `CollapsibleBlock`：>400px → maxHeight 400 + 「展开全文」                                                      |
| pre 分发   | `language-mermaid/svg/card` → 专用 Block，其余 → CodeBlock                                                     |
| 墨色       | `--tw-prose-*` 变量映射 leadero 令牌（body=stone-600 / headings=stone-900 / captions=stone-500），暗色自动翻转 |

> **[MUST]** 预处理器不得进入代码 span/fence 内部（NUL 哨兵隔离）。
> **[MUST]** 流式渲染必须先经 `processPartialContent`：未闭合 fence 之后内容**整段截断**（不补全渲染）。

### 16.3 Citation 交互（[MUST]）

**格式**: `[[itemId:N]]`、`[[itemId:N:page=5]]`、`[[itemId:N:ann=K]]`、带 `|title=…|doi=…` meta、
`[[chat:sid:ts]]`、`(Author, Year)` 启发式。
**样式**: 0.8em、fill-senary 底、圆角 6px、accent-blue 字色。
**hover** = 原生 `title`（title+DOI 拼接，仅 meta 齐全时）；**点击** = 事件委托 → navigateToPdf（带
page/ann）/ navigateToChat / (Author,Year) 后端解析（单匹配直跳、多匹配消歧 picker、零匹配 toast）。

> **[MUST]** citation hover 预览 = 原生 title，不引入异步悬浮卡片（性能约束，见 §17-C5）。

### 16.4 流式与滚动（[MUST]）

| 参数         | 值                                                             | 来源                   |
| ------------ | -------------------------------------------------------------- | ---------------------- |
| 向上判定阈值 | 累计向上 **15px**（`CUMULATIVE_UP_THRESHOLD`）；向下即清零     | `useAutoScroll.ts`     |
| 滚动事件节流 | 单次位移 <10px 忽略                                            | 同上                   |
| 底部恢复区   | 距底 ≤ 视口 ×0.5                                               | 同上                   |
| 执行期跟随   | rAF 跟踪 scrollHeight，scrollTop 赋值节流 100ms                | 同上                   |
| 响应定位     | debounce 400ms；结束将下一 run 顶到视口顶（底部半区直接到底）  | 同上                   |
| 流式 buffer  | token 入 `tokenBufferRef`，**150ms setInterval** flush 到 atom | `useProgressEvents.ts` |
| 内容收缩     | scrollHeight 变小保位不跳                                      | `useAutoScroll.ts`     |

> **[MUST]** 执行中显示「新内容提示条」（spinner + 末 60 字符），空闲显示 ScrollToBottomButton（含未读角标）——两者互斥。
> **[MUST]** 流式 token 必须经 150ms buffer 合并后才触发 markdown 重渲。

### 16.5 输入区（[MUST]）

| 属性          | 值                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| textarea 高度 | min 88px / max 200px（`useAutoResize(200)`）                                                                |
| padding       | `12px 92px 12px 12px`（右侧 92px 浮动按钮保留区）；13px/1.5（v1.38 随 --text-base）无边框                                          |
| 容器          | fill-senary 底、1px 边框、圆角 10px；`:focus-within` 焦点环（accent-blue 边 + 3px ring）                    |
| Enter         | 空闲 Enter 发送 / Shift+Enter 换行；SlashMenu 开启时让位；**执行中 Enter（无 Shift）且有文本 → steer 插话** |
| 历史          | 输入空或（光标 0 且单行）时 ↑/↓ 进历史；进前保存草稿                                                        |
| 字数          | 上限 50,000；计数器仅 >80% 显示，达限变红                                                                   |
| 附件          | chip 超 5 个显示 `+N`；附件区 max-height 100px 内滚                                                         |
| 发送按钮      | 圆形 `--icon-xl` action-primary；ready glow 2s×3；steer 橙；stop 红                                     |

### 16.6 进度与 Thinking（[MUST]）

| 属性          | 值                                                                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------- |
| ThinkingBlock | 默认收起（CSS 层）；「显示更多/更少」手动切换；最后一步带 OrbitRings                                       |
| 空占位过滤    | 纯 `.`/`…` step 整体滤掉；全滤后渲染「🧠+OrbitRings」极简行                                                |
| 步骤排序      | 有 `completedAt` 即按时间升序（并发工具按完成时间线）                                                      |
| 工具卡片      | 完成 → 可展开卡片（最近完成 `autoExpand=true`，`agent` 工具例外）；运行中 → 单行 spinner+名+描述           |
| 子时间线      | 嵌套 LiveProgress 默认收起，截 50 条 + 「+N more」                                                         |
| 结果路由      | `ResultDisplay` 按 toolName + result 结构分发 Diff/Image/Search/Note/Code/PdfExcerpt/KeyValue/Text/Metrics |
| 图标映射      | `getToolInfo` 显式表 → `detectCategory` 前缀正则（兜底 read）                                              |
| RunStatus     | 无步骤时 shimmer 行（OrbitRings + mm:ss 计时器，`aria-hidden`）                                            |
| Token 用量    | `输入 X · 输出 Y`，≥1000 显 `1.2k`，11px tertiary                                                          |
| 步数上限      | progressSteps 累积截断 20 条                                                                               |

> **[MUST]** thinking 完成后**不自动折叠**——由 CollapsibleBlock(400px) 兜底，展开由用户手动切换（与业界「自动折叠为一行」不同，见 §17-C7）。

### 16.7 交互卡片（[MUST]）

| 卡片         | 约定                                                                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| ApprovalCard | Block（destructive）/ Allow Once（default）/ Allow Session（success），size lg；**300s 超时自动 block**，倒计时 mm:ss 可见；提交期全禁用 |
| GrillCard    | 每题 textarea rows=3；新批次 50ms 后聚焦首题；Submit/Skip/End Session；无超时                                                            |
| 浮层定位     | overlay-zone `absolute bottom-0 pointer-events-none`（卡片自身 auto），**不挤压消息列表**                                                |

### 16.8 空态（HomePage，[MUST]）

Globe 动画（reader 100px / 库 180px）→ 标语 → 水平动作卡片（库 3 张 / reader 4 张）→ 命令面板入口（`<kbd>/</kbd>`）。

> **[MUST]** 建议卡片点击前做选择上下文守卫——无选中项 toast 警告而非直接发送。

### 16.9 讨论室消息流（Discussion Room，2026-08-21 批次 1；同日群聊化改造）

讨论室（HubFunc "discuss"）左栏继承本章全链路。**交互模型为群聊式（2026-08-21
用户裁决）**：hero 输入框零设置开局（一句话自动召集相关角色）；发言节奏由
路由器裁决（reply / join 拉新人 / silent 冷场等用户），阶段结构隐式不设 UI；
自动流动为默认（开关可退回逐步模式）。差异点如下（参与者 = 多 soul 以
assistant 语义发言；用户 = 插话者）：

| 元素 | 约定 |
| --- | --- |
| 参与者发言 | 助手语义：**无气泡**、左对齐全宽（§16.1 [MUST] 延伸），前缀行 = Avatar 字形(50%) + soul 名(meta) + #turnIndex(caption)；正文走 `.leadero-markdown.prose`（G6 合法栖身地） |
| 用户插话 | 用户消息语义：右对齐气泡 `--user-bubble-bg`、圆角 10/10/4/10、max-width 85%（§16.1 同款） |
| 主持人模板播报（开场/转场/跳过） / 错误 | 居中斜体 meta 行（对齐 leadero-system-message 形态）；错误行 destructive 色 |
| 主持人 LLM 产出（介入引导/纪要，role=assistant + facilitator soul） | 参与者发言同款：无气泡 + 前缀行（Avatar 字形 + 主持人名）+ prose 正文（2026-08-21 批次 2 起用；长引导语居中不可读，故与模板播报分流） |
| 工具调用跨轮记忆 | assistant 消息 metadata.timeline → `<tool-call-history>` 块注入后续轮次历史（8 工具/1500 字符截断，与 chat rebuildHistoryWithToolContext 同配方）；审批卡带 300s mm:ss 倒计时（§16.7 对齐），队列为数组不覆盖 |
| 发言占位 | `discussion:speaker_start` 事件 → 该参与者行内 OrbitRings；turn 落库后整段替换（**无打字机**，身份走事件不走 content_delta——其 30ms 节流会剥字段） |
| 滚动跟随 | 新消息贴底跟随；上滚超半屏停跟（§16.4 的消息粒度简化版；回底按钮批次 2） |
| 插话输入 | §16.5 原语复用（Textarea+useAutoResize+Enter 发送/Shift+Enter 换行），容器配方同款；ChatInput 整组件因深耦合 chat 会话 atoms 不引入 |
| 工具调用 | §16.6 工具卡片约定；审批卡 = §16.7 ApprovalCard 语义（Block/Allow Once/Allow Session），挂右栏 DiscussionPanel 顶部区 |
| hero 入口 | 空态大输入框（§16.5 键盘约定，Enter 发送）——说一句话即开：自动建场 + LLM 召集 2-3 位相关角色（默认搭档兜底）+ 路由器接第一轮；"自定义召集"向导降级为可选 outline 按钮 |
| 加入播报 | 路由器 join 裁决 → 参与者名单单写者更新 + 居中 system 播报（"XX 加入了讨论"）；冷场（silent）显示 meta 提示行，不弹窗 |

---

## 17. 实现偏差与不一致登记

规范与业界基准/自身约定的已知偏差。`[~]` = 已登记待整改，`[MAY]` = 有意为之不需整改。

### 17-A UI 组件层

| #   | 偏差                                                                                                                                  | 状态                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| A1  | 输入类高度不一致：NumberField `h-8 rounded-lg` vs SearchableSelect `h-9 rounded-md`                                                   | `[x]` 已关闭（2026-08-21 v1.39：控件高度族下沉 4px 阶梯，button/input/select 同行等高 32px；NumberField h-7 紧凑档为 A9 登记偏离） |
| A2  | 菜单浮层 min-width 不一致：MenuDropdown 8rem / ContextMenu 10rem / Combobox 8rem                                                      | `[~]`                                 |
| A3  | 菜单项高亮选择器不一致：`data-[highlighted]` / `focus-visible` / 两者兼有                                                             | `[~]`                                 |
| A4  | token 双轨：shadcn 语义色 vs Zotero `--fill-*`/`--accent-*` 体系并存（ErrorBoundary/Donut/GlobeSpinner 等用后者）                     | `[~]` 中期项（2026-08-21 v1.37 审批升级）：下次主题重构窗口做三轨收敛（shadcn 语义 / --fill·--accent / hub material → 单源），窗口前冻结新增第三轨词汇 |
| A5  | reduced-motion 三种粒度：Tailwind `motion-reduce:` / state+监听（OrbitRings）/ 一次性快照（GlobeSpinner）                             | `[MAY]` Globe 快照可接受              |
| A6  | 关闭按钮字符不一：alert `×`(U+00D7) vs DetailPanel `✕`(U+2715)                                                                        | `[~]` 待统一为 lucide XIcon           |
| A7  | 按钮尺寸 API 双轨：ConfirmButton legacy（icon/compact/md/base）vs shadcn（icon/sm/default/lg）                                        | `[~]` legacy 收敛中                   |
| A8  | ContextMenu 无键盘导航、无 portal                                                                                                     | `[MAY]` 菜单通常 1–2 项               |
| A9  | 官方 v4 移植偏离：Select trigger 默认 `size="sm"`+`w-full`（官方 default h-9 w-fit）、NumberField `h-8`（官方 h-9）——保持既有表单行高；Select 增可选 `size` prop（"sm"\|"default"，默认 sm 不变，default=h-9 供搜索行与 Input/Combobox 等高） | `[MAY]` 行高稳定优先                  |
| A10 | tabs pill/underline 对齐官方 default/line 变体，`solid` 为 leadero 品牌扩展（官方无对应）。**2026-08-21 v1.38 偏离**：pill active 的官方 `shadow-sm` 换 `border-input` 描边（§19.2 静态控件判例，用户裁决）；slider thumb 同批 | `[MAY]` 品牌保留 + §19.2 裁决偏离 |
| A11 | sidebar：无 cookie 持久化（iframe 不支持）/无 Ctrl+B（Zotero 冲突）/恒 block+flex（桌面 iframe，无 md: 断点）/无条件 border-r         | `[MAY]` 环境适配                      |
| A12 | Banner(tone 三态)/TabBar/Toggle/SearchableSelect/MenuDropdown 保留 leadero 受控 API，仅视觉对齐官方（官方 split API 不兼容消费点）    | `[MAY]` API 冻结                      |
| A13 | 边框色 token 双轨：手写 CSS 用 `--border-subtle`、Tailwind 类用 `--border`（两值同为 stone-200）；`--card-border`(stone-300) 仅 2 处消费。语义上「表面分隔线」与「组件描边」为两个概念，值相同属巧合一致；2026-08-25 五问审计批 --card-border 纯转发节点已清退，卡片描边直用 --border-strong | `[MAY]` 2026-08-18 裁决不收敛（49 处纯语义重构零视觉收益） |
| A14 | EmptyState 虚线边框（`border-dashed`，全库唯一）：虚线 = 空态/可放置区通用语义 | `[MAY]` 语义正当 |

### 17-B Hub 层

| #   | 偏差                                                                                     | 状态                        |
| --- | ---------------------------------------------------------------------------------------- | --------------------------- |
| B1  | 校验红字复用 `.hub-api-key-warn`（语义越界到非 api-key 场景）                            | `[~]` 应抽 `.hub-form-warn` |
| B2  | Spinner 尺寸：SectionLoading 20px vs TaskContextPanel 16px                               | `[~]`                       |
| B3  | 数据层不统一：CronManagerPanel 用 `useHubResource`，TaskContextPanel 手写 loading        | `[~]`                       |
| B4  | Escape 取消编辑仅 ApiKeyInput 实现，PrefFields 无                                        | `[~]` 键盘约定应统一        |
| B5  | delay cron 编辑即转 cron（创建支持 delay 编辑不支持）                                    | `[~]` 能力不对称            |
| B6  | 面板头加号按钮 28×28 手写样式（cron/taskcontext 两处重复），taskcontext-confirm 又 32×32 | `[~]` 应抽共享规格          |
| B7  | QuickStartWizard 用 `leadero-form-select` 而非 `hub-settings-form-select`                | `[~]` 命名空间混用          |
| B8  | 命令面板项激活指示 = inset 3px 品牌色左条 + 灰底（与常驻导航的「品牌色文字」形态不同）   | `[MAY]` 浮层键盘导航语境，不与常驻导航构成不一致 |
| B9  | sidebar lean 变体 `focus-visible:ring-0`：Firefox 引擎鼠标点击也匹配 :focus-visible，深环会残留在点过的导航项上——位置指示由 hub-bg-hover 背景 + 文字提亮承担 | `[MAY]` 环境适配（键盘可达性经背景变化保持） |
| B10 | settings 左导航 `:focus-visible { box-shadow: none }` 同因（Firefox 点击残留）；同为文字提亮做位置指示 | `[MAY]` 同 B9 |
| B12 | TSX 中 Tailwind `z-*` 工具类 | `[~]` §22.4 [SHOULD]：自有代码 2 处已迁 `z-[var(--z-base)]`（2026-08-22 v1.51：SearchInput 图标/Discussion 回底钮）；余 3 处为 official port（avatar/sidebar），registry 对齐保留 |

### 17-C 聊天层（对照业界基准）

| #   | 业界基准                       | leadero 实际                                                   | 状态                                           |
| --- | ------------------------------ | -------------------------------------------------------------- | ---------------------------------------------- |
| C1  | 消息流 max-width ≈720px 阅读列 | 仅用户气泡 85%；助手全宽                                       | `[MAY]` 窄侧栏场景全宽合理，独立窗口可考虑上限 |
| C2  | 行高统一 1.6                   | 用户 1.5 / 助手 1.6                                            | `[MAY]` 有意区分                               |
| C4  | 自动滚动阈值 60px              | 累计上滚 15px 即停跟随；恢复区 50% 视口                        | `[MAY]` 更激进但配合提示条工作正常             |
| C5  | citation hover 富预览          | 原生 title                                                     | `[MAY]` 性能约束下的有意取舍                   |
| C6  | fence 闭合后渲染半成品代码     | 未闭合整段截断（闭合瞬间整块出现）                             | `[MAY]` 避免闪烁                               |
| C7  | thinking 完成自动折叠          | 不自动折叠，400px CollapsibleBlock 兜底                        | `[MAY]` 长思考可回看                           |
| C9  | 消息操作悬浮不占位             | 操作栏占位（opacity 0→1）                                      | `[MAY]` 高度恒定防跳动                         |
| C10 | Cmd/Ctrl+Enter 发送备选        | 无；且行内编辑器 Ctrl+Enter 保存、Enter 换行（语义相反）       | `[~]` 编辑/发送两态 Enter 语义易混             |

### 17-D 令牌层（对照 design-systems-research G 清单）

| #   | 差距                                                                               | 状态               |
| --- | ---------------------------------------------------------------------------------- | ------------------ |
| D1  | 暗色边框未验证白色透明度惯例（G2）——需审计 `--border-subtle`/`--stroke-thin` 暗色值 | `[~]` 待审计       |
| D2  | 文字层级档数未验证 4 级（G3）——需审计 `--fill-*` 对比度                            | `[~]` 待审计       |
| D3  | 颜色令牌未迁 OKLCH（G6）                                                           | `[~]` 下次主题重构 |

---

## 18. 间距契约（Spacing Contract）

> v1.7（2026-08-15 间距审计后立约）。**法定执行点：`scripts/check-spacing-conventions.cjs`**（构建链第五道守卫，
> 挂在 check-tokens 之后）。改配方必须同 commit 改三处：本表 + CSS + 守卫契约表。
> 原则：令牌只保证「值在刻度上」，本契约保证「同一关系用同一档」——既有守卫验证叶子（令牌存在），本契约验证关系（该用哪档）。

### 18.1 关系表（每条关系唯一令牌）

| 关系 | 唯一值 | 语义 |
| --- | --- | --- |
| 页面分节 ↔ 分节 | `var(--space-8)` (32) | 预览 `.page gap-8`；主页 pane gap = 设置 view gap |
| 分节内 标题→内容 | `var(--space-4)` (16) | 预览 `.section gap-4` |
| tab 行 | `padding: var(--space-4) var(--page-content-padding) 0` | 顶部 16 + 水平 24，底 0（内容自带 top）；v1.36 页头退役后全站统一（`.hub-search-seg` 恢复标准配方） |
| pane 滚动内容 | `padding: var(--space-8) var(--page-content-padding)` | 全 Hub 唯一配方（**v1.71 布局批 2026-08-26：顶 16 → 上下 32 照原型 .page 立法**；v1.52b：stats 页独立壳退役——`.usage-dashboard` 基座即本配方，hub-stats-pane 覆盖去重；2026-08-25 补位：滚动面同归基座 `overflow-y:auto`+`scrollbar-width:thin`——v1.52b 只迁了 padding 漏了滚动，hub-stats-pane 为 overflow:hidden，底部内容曾不可达；Home 页自补 Q 起由 HomePane tsx utility 承载 `hub-home-body`，脱离 CSS 守卫覆盖，改动时人工对照本表；search pane 恒 is-self-scroll 由视图自管滚动，slot 基座仅 flex 骨架；**v1.73（2026-08-26 用户裁决）：Settings/Brain 的 `hub-settings-content`/`leadero-brain-content` 自旧配方顶 16 提至本配方上下 32，全 Hub 页面级垂直边距归一**） |
| 卡片内部 | 标题行 `12/16`（space-3/space-4）、纯内容卡 `16` | 全卡族 |
| 行阶梯 | 48（标准）/ 56（两行） | 见 §13 尺度章 |
| 统计合并页分节 | 容器 gap-6 + 分节包装 margin-top-2 = 32 | 与页面分节节奏同值（§18.3 特例登记；v1.52：选择器改裸 `.usage-section-gap` 包装类——原 `.usage-section-title.usage-section-gap` 复合形式永不匹配消费点） |
| 控件内距 · filter chip | `padding: var(--space-0-5) var(--space-2)`（2/8）+ 高度 24 | v1.55 用户裁决「对齐 button」：水平 8 = Button xs 档（0.67em，原 6px 为全族最紧的 0.5em）；min-height 24 归位控件高度阶梯 xs 档（形态详见 §5.4 filter chip 段；守卫 CONTRACT 首条控件内距条目） |

### 18.2 裸 px 禁令与白名单

`margin/padding/gap`（含逻辑属性）禁止裸 px，必须走 `--space-*` 刻度（注意 `--space-0-75: 3px` 存在）。
白名单仅限：`0px`、`1px`（发丝线）、`17px`（stepper 连接线几何补偿）、`60px`（chat 欢迎卡 hero，刻度上限外一次性值）、
`64px`（api-key 输入右侧按钮留位）。新增例外 = 编辑守卫脚本 `PX_WHITELIST` 并写明理由。

辖域澄清（v1.35）：间距刻度管 `margin/padding/gap` + 刻度内小钳制（≤ `--space-8` 的 min/max 尺寸）；
超出刻度上限的尺寸钳制归 §22.1 布局钳制常量辖域，禁止借道 `--space-*`。

### 18.3 已知例外登记

- `--space-8` 是刻度上限；hero 级一次性间距（60px）走白名单而非新增令牌
- research-dash 的 `margin-top: 17px` 是 `18-1` 圆心几何补偿，不是间距决策

---

## 19. Flat 基底（Flatness Contract，2026-08-18，v1.32 框架化）

> v1.44：本节受 §23 三层融合总纲统摄。

设计红线（**v1.43 修订**，用户 2026-08-21 终审「太立体了，哪里扁平了，页面哪里瑞士风格了」）：Flat 是三层框架的基底——**近尖角（≤2px）方正几何；扁平设计；反多层立体；反灰阶分层**。原红线①「组件必须带圆角」就此废除（裁决承继记录见 changelog 外档 v1.43）。Swiss 网格与版式见 §20，Minimalism 收敛规则见 §21。审计报告（均已归档 `docs/archive/`）：design-flatness-audit-2026-08-18（历史）、swiss-redo-audit-2026-08-21、swiss-redo-legislation-audit-2026-08-21。

**法定执行点**（v1.37 起；**v1.43 扩域**）：`check-flat-conventions.cjs`——法则 2/3（令牌外阴影、hover 位移）、装饰渐变禁令、**active:scale 拟物微动效禁令**机械执法；**扫描辖域扩至 `addon/content/css` 与 `addon/content/cron`**；法则 1 与法则 4（单一分离机制 / 浮层组合豁免）是设计判断，仍由 review 把关。

### 19.1 四法则

1. **[MUST] 单一分离机制**：一个表面只允许一种边缘信号——border XOR 阴影 XOR 背景差，禁止叠加。**浮层豁免**见法则 4。**v1.43 收敛**：「背景差」不适用于页/卡容器关系（页与卡必须同为方案 A 白，见 §19.2 材质一致性——立法动因：a780109d 借泛化措辞将页底铺灰）；背景差仅限卡片内部分区与状态指示。
2. **[MUST] 阴影只属于浮层**：Dialog/Popover/Dropdown/Toast/tooltip 可有阴影（token 单层小扩散：md=下拉、lg=对话框）；静态内容卡片零投影（border-only，Linear/Primer 路线）。
3. **[MUST] hover 不抬升**：交互反馈 = `--hub-bg-hover` 背景叠层（或边框加深），禁止 shadow 升档、禁止 translateY/scale 位移。
4. **[MUST] 浮层边缘配方（v1.42 立法，用户裁决「浮层都要立法」）**：浮层表面**豁免法则 1 的 XOR 禁令**——border 与阴影允许组合（空间抬升语义的成对信号，shadcn/Linear 惯例），但两者必须各走法定词汇：
   - border 一律 `1px var(--border-subtle)`（或 Tailwind `border-input`）；
   - 阴影一律 §1.4 阶梯：下拉/菜单/Popover = `--shadow-md`，Dialog/Toast/主浮层 = `--shadow-lg`（画布浮层可用 `--shadow-sm`）。

   **浮层清单（法定判据：脱离文档流、悬浮于内容之上、通常消费 `--z-dropdown` 及以上层级）**：Dialog、Popover、DropdownMenu、ContextMenu、菜单面板、Toast、Tooltip、命令面板、搜索下拉，以及画布浮层（图谱 legend/zoom/tooltip、聊天 scroll-down、热图 tooltip）。

   单一机制（shadow-only 或 border-only）在浮层上同样合法——组合是**允许**而非必须（判例：2026-08-21 深扫把 graph-legend、scroll-down 收敛为 shadow-only，保留）。

### 19.2 表面策略（方案 A：全白边框制）

- 页面底 `--hub-bg-page` = 纯白（浅色）；卡片 = 白 + 1px `--border-subtle` 边框 + 圆角。暖色温保留在 Stone 色相里（背景/边框/文字仍带暖灰）。
- 暗色沿用既有策略：白透明边框（`--border: oklch(1 0 0 / 10%)`）承担层级，阴影降为辅助。
- Tailwind 阴影已桥接单源（`tw-source.css` @theme `--shadow-*` → 运行时 token，`.shadow-*` 输出 `var(--shadow-*)`）；改 token 即全局生效，禁止再写阴影字面量。
- 栏/窗分隔一律 1px 边框（`--border-subtle`），禁止着色侧影（`4px 0 12px -4px` 类技法已退役）。

**静态控件选中态判例（2026-08-21 用户裁决，v1.38）**：阴影禁令覆盖静态控件的选中态指示——pill 分段器 active thumb 的官方 `shadow-sm` 换 `border-input` 描边（tabs.tsx），slider thumb 同批去 shadow 改 `border-2 border-primary`。浮层族（sheet/select/dropdown/tooltip）的阴影不受影响。

**材质一致性（v1.40 立法 + 执行点 `check-surface-materials.cjs`）**：浅色模式全部容器表面（--background/--card/--popover/--sidebar/--hub-bg-page/--hub-bg-elev）必须同为方案 A 白 `oklch(1 0 0)`——单一材质，分隔只靠边框；偏差只能经守卫 `ALLOWED_DEVIATIONS` 登记并写明理由。立法动因：侧栏暖灰 0.985 与纯白页面拼贴存活多日无人发现——法条只点名了 --hub-bg-* 族，桥接层词汇无人对表。

**v1.43 豁免撤销 + 程序收紧**：`--hub-bg-page` 的 stone-50 豁免（a780109d 于 v1.41 修复灰页的下一 commit 引入，依据为审计伪造引文「或背景差」——spec 全文无此措辞）**撤销**，页面底回 `oklch(1 0 0)`。**豁免通道程序立法：任何 `ALLOWED_DEVIATIONS` 登记必须同 commit 附 spec 版本修订记录；无版本记录的豁免视为无效偏差，守卫应报红。**（动因：豁免通道为边缘例外而设，被用于推翻立法主意图，造成「守卫全绿与用户所见完全相反」。）

### 19.3 圆角-元素尺寸映射（v1.65 四级梯子，2026-08-25 组件矩阵裁决 ②⑮ 与原型对齐）

| 族 | 元素 | 档位 |
| --- | --- | --- |
| **控件族**（交互可供性圆角，v1.46b 扩域） | 按钮（全尺寸/icon）/ 侧栏导航项（SidebarMenuButton 全变体）/ 按钮式 chip（ToggleGroup item）/ 发送键 / 清除钮 / 关闭钮 / **输入控件（Input/Textarea/Select 触发器/Combobox 触发器/SearchInput）** / **菜单容器（Select/Dropdown/ContextMenu/Combobox 弹层 + pill TabBar + TagInput 外壳）** | `--radius-btn`（8px） |
| **卡片/面板族**（v1.65 立档，原型 `--r-card`） | Card 组件 / 弹窗 Dialog / 横幅 Banner（alert）/ Toast / 浮层卡（图例等）/ HITL 审批卡 / 命令面板（⌘K，v1.66 用户裁决归族） | `--card-radius`（6px） |
| **小件族**（v1.65 恢复中间档，原型 `--radius-sm`） | 菜单项（select/dropdown/combobox/context/slash/citation）/ tooltip / 骨架条 / 徽标 badge / 勾选框 / 色块 swatch / 附件 chip | `--radius-sm`（4px） |
| **基准表面族**（sharp 近尖角） | 列表项 / 行 / 代码块 / 笔记块 / diff 块 / 大区块 / 头像 / kbd（v1.67 更正归族，原型 .kbd=2px） | `--radius`（2px） |
| **功能性几何** | 状态点 / 圆形几何指示器 | full（50%） |
| **功能性几何** | 开关（轨道 + 滑块，v1.46b：轨道回 full——控件整体圆） | full |
| **功能性几何** | 进度条轨道（v1.65 矩阵 ④：4px 高方角灰轨黑条） | sharp（2px） |

> 沿革：v1.43-v1.45 全档压平 → v1.46 两族制（按钮族恢复圆角，表面族维持 2px）→ v1.65 四级梯子（组件矩阵 ①②⑮ 裁决：菜单容器入控件族 8px、卡片立 6px 档、小件恢复 4px 档）。被否决的从来是「立体灰按钮」，不是圆角本身；控件圆角=可供性信号。

强调左条（未读/选中）统一 2px。

> ~~过渡条款（v1.43）~~ 已结案：radius 全档压平随 v1.45 token 批执行；v1.46 两族制 → v1.65 四级梯子为现行法。旧矩阵（lg 10 / md 8 / sm 6 / pill）作废（历史见 changelog 外档）。

---

## 20. Swiss 网格与版式系统

> v1.44：本节受 §23 三层融合总纲统摄。

> v1.32（2026-08-19）立法。基准环境：Zotero 9+（CSS Grid 可用）。
> 本节定义页面级栅格、字体层级家族分层、对齐规则——所有 Hub 页面和
> Settings 页面必须遵守。组件规格（§2–§14）和容器规格（§13）必须在本节
> 框架内展开。

### 20.1 页面栅格

Hub 主视图采用 **8 列流体栅格**（非对称，Swiss 经典比例）。

| 区域 | 栅格占比 | 说明 |
|------|----------|------|
| 侧边栏 | 固定 208px（终裁） | Hub 全局导航 + Settings 左导航，三谱系统一（2026-08-16 裁决 + v1.31） |
| 主内容 | 5fr（约 83% 内容区） | 功能页主体（Brain / Search / Following / Stats） |
| 细节面板 | 1fr（约 17% 内容区） | 可选的详情/上下文面板（占列形态时） |

实现方式：
- 侧边栏列由 HubShell SidebarProvider（flex）承担，**固定 `--dash-nav-width` = 208px**（原 --hub-nav-width 同值双名已并，2026-08-25），不做流体上浮（2026-08-16 终裁）
- 内容区「主内容 + 细节面板」两列公式：`grid-template-columns: minmax(0, 5fr) minmax(0, 1fr);`——法定载体为 utility 类 `.hub-grid-detail`（`leadero-layout.css`）
- 无细节面板的内容区 = 主列占满（无列布局需求，普通 flex/block 即可，不设单轨 grid utility）
- 当前 DetailPanel 为 canvas 浮层形态（v1.18 起，不占列）；`.hub-grid-detail` 是未来「细节面板占列」布局的法定载体
- Settings 页左导航沿用现有 `grid-template-columns: var(--dash-nav-width) 1fr;`（§13.2），与本节侧边栏宽度统一
- **低于 1024px**：`.hub-grid-detail` 细节列并入主列（单列退化），侧边栏折叠为 icon-only（已有 `collapsible="icon"` 机制）

> [MUST] 所有 Hub 页面的内容区列布局必须使用 `.hub-grid-detail` 或其衍生变体（5fr/1fr 家族），不得自创页面级列布局。

**衍生变体登记（2026-08-21）**：`.hub-grid-discussion`（leadero-layout.css）——讨论室专用
`minmax(0,1fr) + var(--discussion-panel-width)` 固定宽右栏（控制面板需容纳参与者列表与审批卡，
1fr 细节栏宽度不足）；token `--discussion-panel-width: 320px` 登记于 Layer 3 组件常量
（leadero-tokens.css §1.3.1 v1.33 块后追加）。≤1024px 单列退化同 §20.1 折叠条款。
> [SHOULD] 同一页面内的卡片/区块边界应对齐栅格列线（或居中对齐于内容列）。

### 20.2 字体层级（五级标尺 + 家族分层）

§1.3 现有像素值表保留作为参考，本节定义**语义角色**——实现时必须映射到 §1.3 令牌。

| 角色 | 字号 | 字重 | 字体家族 | 用途 |
|------|------|------|----------|------|
| display | 20px（--text-xl） | 600 | Inter / system-ui | **（v1.43 恢复双职责；v1.43b 密集页例外）** Settings 区块标题 + **页内分节大标题（稀疏展示页；密集控制页用 overline 制式——§22.2 两制式）+ 数据大字（stat-value 等 tabular 数字）**。页面门面标题（页头）仍禁（v1.36 不变）——**分节标题 ≠ 页头**：分节标题属于滚动 body 内的分区结构，不占页首门面段。立法动因：v1.34 封顶 + v1.36 页头退役的合成效应把大字清零，视觉层级只能靠卡片/底色制造（卡片汤的结构性动因，swiss-redo R5） |
| heading | 16px（--text-lg） | 600 | Inter / system-ui | 区块标题（SectionHeader、卡片标题、Dialog 标题、面板标题） |
| body | 13.5px（--text-prose，v1.69 用户裁决对齐原型 prose 档；原 15px Distill 折中退役） | 400 | Newsreader（衬线） | 正文阅读（摘要、翻译、markdown 正文） |
| meta | 12px（--text-xs） | 400 | Inter / system-ui | 辅助信息（时间戳、统计标签、描述文字） |
| caption | 10px（--text-3xs） | 500 | Inter / system-ui | 最小文字（micro-overline 分组标签、图例、kbd 键帽） |

> v1.33 勘误：本表 v1.32 初稿的 24/18/15/13/11px 与同日落地的 token 实值（28/16/15/12/10px）不符，
> 以 token 实值为准修正（display 取 --text-2xl、heading 取 --text-lg、meta 取 --text-xs、caption 取 --text-3xs）。

> **v1.34 修订（宿主对齐）**：display 由 28px/700 降为 **20px/600**。依据（双源）：① 用户实测反馈 28px 偏大；
> ② 宿主参照 zotero/zotero scss/abstracts/_variables.scss（font-size-h1=20px / h2=16px / base=13px / headings-font-weight=400）
> ——宿主 UI 不存在任何 >20px 文字，条目窗分节标题更是 13px@600 纯字重分层。插件页标题取宿主 h1 尺寸 + 重一档字重（600 vs 400）。heading 16px 恰与宿主 h2 同尺寸。

字体家族分层规则：
- **UI 层**（display / heading / meta / caption）：Inter / system-ui，用于导航、按钮、标签、设置、所有交互元素
- **内容层**（body）：Newsreader（已引入），用于论文摘要、翻译结果、markdown 正文、任何用户需要长时间阅读的文本
- 边界不可交叉：UI 字体不得出现在正文阅读区，Newsreader 不得出现在按钮或导航中

> [MUST] 信息层级必须通过字号/字重/字体家族区分，不得用颜色或装饰表达层级。
> [SHOULD] 同一页面内标题层级不超过 2 层（display + heading，或 heading + body），避免三级标题造成的层级噪音。
> [SHOULD] body 角色默认使用 Newsreader（衬线），适用于超过 200 字的连续阅读文本。短文本（设置描述、按钮标签、列表项）可沿用 Inter。

**v1.33 衬线边界细化（G6）**：Newsreader 的合法栖身地只有三处——`.leadero-markdown.prose` 正文、
研究报告正文、Brain digest 内容。UI chrome（标题、标签、按钮、列表行、横幅、**统计数值**）一律 sans。
存量衬线泄漏 7 处（BrainOverview h3 / BrainLensTab 标题 / 概念卡名按钮 / LiteratureSearchPage:616 横幅 /
SessionPane 标题 / 研究报告 h1h2 / `stat-value`）由换装批 V1-V7 逐一清除。

**v1.33 统一值（G7）**：进度条高度全站统一 **4px**（ExtractionPanel 与 Overview 的 8px 收敛到 4）；
micro-overline（分组标签/图例/palette 分组）统一 **caption 10px**（存量 11px 的收编）。

### 20.3 对齐规则

| 元素 | 对齐 | 说明 |
|------|------|------|
| 面板标题、正文、列表项 | 左对齐 | Swiss 左对齐基线 |
| 数值列（统计数字、表格右栏） | 右对齐 | 形成扫读垂直线，便于比较数值 |
| 时间戳、标签 pill | 左对齐，跟随其所附着的元素 | 不独立成列 |

> [MUST] 所有 Hub 面板标题和正文左对齐，不得居中（空态插图可居中）。
> [SHOULD] 数值列右对齐时，列宽应容纳最大数值（不截断、不换行）。

### 20.4 间距与栅格的关系

§18 间距契约继续有效。本节补充：间距刻度必须与栅格列宽协调。

- 页面分节间距 `--space-8`（32px）= 栅格列 gutter 的基准
- 区块内标题→内容 `--space-4`（16px）= 栅格内微间距
- 行阶梯 48/56px 对应栅格 4px 基准的 12/14 倍

> [MUST] 栅格 gutter 和间距契约使用同一套间距刻度（--space-*），不得混用两套间距体系。

---

## 21. Minimalism 收敛规则

> v1.44：本节受 §23 三层融合总纲统摄。

> v1.32（2026-08-19）立法。核心原则：每一处留白、每一个组件、每一
> 种颜色都必须为内容服务。装饰性元素必须证明其存在价值。

### 21.1 色彩经济（Color Economy）

每页（单个 Hub pane 或 Settings view）最多出现 **3 种功能色**：

| 角色 | 数量 | 说明 |
|------|------|------|
| Primary | 1 | 主操作、当前选中态、主链接（amber-700） |
| Accent | 1 | 图表第二数据系列、hover 高亮、状态指示 |
| Semantic | 1 | 成功/警告/错误之一（按页面上下文只选一个） |

其余元素全部使用灰度（Stone 色相）。`--chart-c*` 和热图渐变属于**数据可视化功能色**，不受本节限制。但每个数据系列必须有语义（如 token/reading/time-range），不得为装饰目的添加无色意义的色条。

**v1.33 计数细则（G4，2026-08-20 裁决）**——「功能色」的计数对象与豁免清单：

- **计数对象**：品牌色、激活通道色、页面特有装饰色。
- **豁免 1 · 语义状态四件套**：success / warning / destructive / info 是语义基础设施而非装饰，不计入；
- **豁免 2 · 数据编码色**：`--type-*` / `--level-*` / `--chart-c*` / `--discovery-*` / graph 边色 / 热图色阶
  等同图表色豁免，但**只能标注数据，禁止用作交互态**（hover/选中必须走中性或品牌）；
- **豁免 3 · 中性系**：`--fill-*` / material / hub 表面色不计。
- 判例：LiteratureSearch 页 5 个 accent 实为 2 功能（blue 通道 + brand）+ 3 语义 → 合规；
  BrainConceptsTab 的 8 色族全是数据编码 → 豁免；Research dash 的问题在词汇不统一（fill/accent/shadcn 三套并存），不在数量。
- **v1.43 废除（用户 2026-08-21 裁决「黑白 + 品牌红单色」）**：双暖判例作废——品牌红 #b5343a 为**唯一功能色**（导航激活 / 关键动作 / 关键数据 / 2px 指示条）；主按钮琥珀退役（`--primary` 值改中性黑，主操作 = 黑底白字，语义通道不变）；交互态蓝色清退（focus ring 改黑；数据可视化蓝豁免划界随 Batch 3 裁决）。语义四件套与数据编码色豁免不变。清退规模：琥珀族 CSS 46 点 + TSX `bg-primary` 消费族；蓝族 58 点。

> [MUST] 新增组件/页面时先问：「这是第几种颜色？」超过 3 种必须走设计评审。
> [SHOULD] 灰度范围覆盖背景、边框、文字，用 §1.2 shadcn 语义变量（--background / --muted / --border / --foreground）而非直接引用 --fill-*。

### 21.2 组件单一职责

同一语义功能在全 App 只允许一种组件形态：

| 语义 | 唯一组件 | 已有立法位置 |
|------|----------|-------------|
| 数据筛选（多选） | ToggleGroup variant="filter" multiple | §5.4 |
| 视图切换（单选） | ToggleGroup variant="filter" single 或 TabBar pill | §5.4 / §7 |
| 布尔开关 | Switch | §5.4 |
| 批量选择对象 | Checkbox | §5.4 |
| 长列表过滤（>6 选项） | Select | §4 |
| 搜索输入 | SearchInput（size sm/md/lg） | §14.24（v1.32 落地） |
| 空/加载/错误占位 | EmptyState / LoadingState / ErrorState | §10.1 / §14.25 / §14.26（v1.32 落地） |

> [MUST] 不得引入第二种组件表达同一语义（如 Chip 当筛选控件已立法禁止，§5.4）。
> [MUST] 搜索输入统一为 SearchInput 组件，size 区分场景：sm=全局 header、md=页面内、lg=独立搜索页。删除 lit-search-input / semantic-search-input 等死类名。
> [MUST] 状态占位统一为三个组件，禁止在消费点手写 div 空态/加载/错误。

### 21.3 留白意图化

留白是 Minimalism 的核心手法，但留白必须有意图：

- **结构性留白**：栅格 gutter、§18 间距契约——法定留白，不可随意增减
- **呼吸留白**：卡片内部、面板标题上方——用于降低信息密度，帮助扫读
- **聚焦留白**：空态插图周围、重要操作按钮周围——引导用户注意力

> [SHOULD] 每个页面至少有一个「聚焦留白」区域——通常是空态或主操作入口。
> [MUST] 不得在信息密集区（如 Stats paper list、Tracking 事件流）使用呼吸留白——那里的间距应服从 §18 行阶梯契约，保持扫读效率。

---

## 22. 布局契约（Layout Contract，2026-08-21，v1.35）

> v1.35 立法。布局层与三层框架横切：§19/§20/§21 管「表面长什么样」，本章管「结构怎么搭」。
> 既有布局立法继续有效——§13 容器处方、§18 间距关系、§20.1 栅格公式与变体登记制——本章补齐四个法外维度：
> 钳制常量、页面解剖、滚动所有权、层叠阶梯。法定执行点：`check-spacing-conventions.cjs` RULE 3（§22.1）。

### 22.1 布局钳制常量（Clamp Constants）

尺寸钳制（`min-width` / `max-width` / `min-height` / `max-height`）分两类，辖域不同：

| 类别 | 值域 | 合法载体 | 判例 |
|------|------|----------|------|
| 刻度内小钳制 | ≤ 32px（--space-1 ~ --space-8） | `--space-*`（触控目标与刻度同源：28px 点击目标 = --space-7 本就是刻度语义） | `min-height: var(--space-7)`（28px 点击目标，存量合法） |
| 布局钳制常量 | > 32px，或与 4px 刻度无关（88~480px 等） | Layer 3 语义常量（--detail-aside-width 式命名）或 §18.2 白名单一次性值 | `--discussion-panel-width: 320px`（§20.1 已登记变体） |

> [MUST] 钳制属性禁止消费超出刻度上限的 `--space-*`（--space-9 及以上）。间距刻度是 4px 倍数语义，
> 120px 的 min-width 塞进刻度属类别错误。立法动因：2026-08-21 令牌化清扫曾把 88~480px 钳制映射进
> --space-10/11/12（两枚未定义 → 25 处静默失效；已定义者数值缩水近 10 倍）。
> [MUST] 已有语义常量可复用时禁止再造刻度别名（--space-9: 36px ≡ --row-height-sm、--space-12: 48px ≡ --row-height-md 即属重复造轮）。
> [MUST] 新增布局钳制必须登记 Layer 3 语义常量，命名含用途不含数字（--detail-aside-width / --discussion-panel-width 同族），禁止新增裸 px。
> [SHOULD] 存量硬编码钳制按触点迁移（touch migration）：改到该行时登记 token，不做专项清扫。

登记表（与 tokens.css Layer 3 组件常量块同源，新增须两处同步）：

| token | 值 | 用途 | 登记 |
|-------|----|------|------|
| --row-height-md / --row-height-sm | 48 / 36px | 分隔线列表行（Home 活动 / Following / Cron / Tracking；TaskContext 密集行） | v1.33 |
| --row-height-lg | 56px | 两行行（Home 讨论入口 / hero 输入壳）；v1.52 补登记——曾消费未定义静默失效 | v1.52 |
| --detail-aside-width | 240px | Research dash active 右侧 sticky 栏 | v1.33 |
| --discussion-panel-width | 320px | 讨论室右栏控制面板（§20.1 变体） | 2026-08-21 |
| --stage-circle-md / --stage-circle-sm | 36 / 26px | StageCard 相位圆 | v1.33 |
| --palette-max-w | 560px | 命令面板最大宽 | v1.52 |
| --dialog-max-h / --dialog-body-max-h | 80vh / 60vh | 表单 Dialog 最大高 / Dialog 滚动 body | v1.52 |
| --canvas-overlay-max-h | 40vh | 画布浮层（图谱 legend/图层错误表/讨论窄窗右栏） | v1.52 |
| --form-view-max-w | 600px | 研究新任务表单视图宽 | v1.52 |
| --filter-select-min-w | 7rem | 筛选控件最小宽 | v1.52 |
| --evidence-tooltip-min-w / --evidence-tooltip-max-w | 220 / 320px | 证据富卡 tooltip 宽度域（v1.52 立法；2026-08-25 自 --tooltip-min/max-w 正名，与图谱悬浮卡分轨） | v1.64 |
| --graph-tooltip-max-width | 260px | 图谱节点悬浮小卡宽度上限（hub-graph-tooltip / brain-force-tooltip 专用，勿用于富内容 tooltip） | v1.64 |
| --chip-max-w | 240px | filter chip 单枚最大宽（长中文集合名 ellipsis 防溢出） | v1.53 |

（执行计划 `docs/archive/visual-overhaul-plan-2026-08-20.md` §10.3 豁免清单中的钳制值——min-w-[120px]×3、w-48、Workspace 320/560px、48px 折叠轨、max-height:150px / 40vh 等——自本条起转为「待登记候选」，口径由「留档不再追」升级为「按触点迁移」。）

> **[LAW] Token 粒度五问审计批（v1.64，2026-08-25）**：
> ① **全局只留跨组件语义**——单消费组件契约 token 下放消费文件本地契约块（pagination/taginput/scrollbar → theme.css；badge/bubble/timestamp/timeline-tool/doc 系 → components.css；dialog-bg → hub.css；mermaid 两档退役、markdown.css 内联字面量）；
> ② **可读限宽档全退**——--readable-max-width/-wide 退役，内容默认占满容器宽度（用户裁决），个别 pane 需收窄在自身作用域显式声明，不复活全局档；
> ③ **别名层与转发节点不立法**——Brain 别名层 27 个退役直连上游；data-blue 温和裁档 11→9（subtle/intense 清退，文字档统一 vivid；faint~strong 五档为 Level 圆点亮度渐变编码载体，不可压扁）；--stroke-secondary/--card-border 清退；
> ④ **同值双名禁令**——一值一名：--hub-nav-width 并 --dash-nav-width、--radius-badge 并 --radius-pill、--opacity-loading 并 --opacity-disabled；
> ⑤ **正名**——--brand-caramel* → --action-primary*（v1.44 单色制后名实不符）。


### 22.2 页面解剖范式（Page Anatomy）

> **v1.36 修订（用户裁决 2026-08-21）：Hub 页一律不设页头**——导航身份由全局侧栏承担，内容顶格起步
> （Graph 页先例升为通例）。PageHeader 组件与全部 12 处消费同批退役，页头专用 locale 键 19 枚清除，
> `.hub-search-seg` 顶部间距恢复 tab 行标准配方（§18.1）。v1.35 初稿的四段式（含页头段）作废。

标准 Hub 页三段式骨架（自上而下）：

| 段 | 载体 | 规则 |
|----|------|------|
| 工具行（可选） | 独立 flex 行 | 页首行即工具行（筛选/视图切换/搜索）；≥2 控件或含输入类控件独立成行 |
| 滚动 body | `*-body` 唯一滚动容器 | 见 §22.3；无工具行的页（Home/Graph）body 直接顶格 |
| 粘性底栏（可选） | 同工具行配方 | 仅输入区（ChatInput 类）；不引入第二滚动 |

> [MUST] 同 tab 家族内首行形态必须一致（同为工具行或同为内容直接起步），tab 身份由 tab 行自身承担。
> [MUST] 禁止重新引入页级门面标题（h1/h2 大标题行）；页面级操作入口走工具行。
> [MUST] 页内分区用 SectionHeader（heading 档）；同页标题层级 ≤2 层（§20.2）。
> [MUST] 空/加载/错误占位与 body 同层整块替换（§21.2 三组件），占位态不得另起滚动容器。

**v1.43 新法 · 无盒分节范式（Swiss 去卡片化；v1.43b 补两制式）**：页内分区的**主形态** =

```
分节 = 节标签（两制式，按页面信息密度选一）
     + border-top: 1px var(--hub-hairline) 通栏横线（首节免）
     + 行级 border-b: 1px var(--border-subtle) 分隔（末行免）
—— 不装箱：无背景填充、无边框盒、无圆角壳、无阴影。
```

**v1.71 节奏立法（2026-08-26 用户裁决「推广 Home 制全页」+「立法上下 32 照原型 .page」）**：节节奏单源 = `.hub-sections` utility（leadero-layout.css）——每节 `padding-block: var(--space-6)`（24px，原型 `.section{padding-block:s6}`）+ 节间 1px hairline + 首节 pt-0 贴顶；容器级 gap 废止（与节内 py 叠加会翻倍）。页面垂直边距立法：滚动流页容器 `padding-block: var(--space-8)`（32px，原型 `.page`）+ 水平 `--page-content-padding`（40px）。已挂页：Home/Following/Stats/Gallery；**特化豁免登记**：Search 等全高工具条页（用户裁决保留吸顶形态，py 自治）、Settings（原型基准=卡片制非节线制）、Graph/Research/Workspace/Discussion（画布/双栏形态）、Brain（原型无独立页基准）。HomePane `SECTION_STYLE` 常量同批退役（单源归 utility）。

**v1.72 表单容器与网格清账（2026-08-26 布局审计批；原型容器五原则对账终态）**：原型原则——固定列数网格（列数是设计的一部分，auto-fill 仅限条目无界的陈列墙）/整页单滚动/容器无装饰/衬线长文限行宽/设置表单单列。落地与裁决：

1. **表单容器单列法**：`.hub-settings-form` auto-fit 字段墙退役（唯一消费点 AgentSection 弹窗表单迁纵排单列；墙在 440px 弹窗排两列曾挤碎 220px 标签行）。两制立法：页内表单 = `hub-settings-form-row`（220px 标签列单列堆叠，v1.61 法）；弹窗表单 = `hub-settings-form-field` 纵排单列（label 在上、控件在下；ModelDialog 字段同本形，其 2 列容器 `hub-model-dialog-form` 属弹窗紧凑制合法存续）。Agent 编辑弹窗保留即改即存（commitField 行内保存 + SaveMark）。
2. **销案登记（结构等价/非出入，勿再立案）**：设置导航常驻——真机为导航列固定+内容列独立滚动，等价原型 `.set-rail` sticky；对话框头/脚常驻——头脚在滚动区外，等价原型 `.dlg` 结构；讨论室右栏 264px 为原型内嵌演示卡尺度（非页面法值，真机 320px 合法）；Graph 左轨 180 vs 172 原型自身不一致（已裁统一 176）；备份组 auto-fit 140 墙 = 真机独有功能、内容墙原则合法。
3. **死代码/过期注释清退**：`.usage-stats-grid` 顶层 auto-fit 死规则（两消费点全在 duo 半列，固定 repeat(2) 覆写恒生效）——基座改固定 `repeat(2,minmax(0,1fr))`，duo 覆写退役；AiModelsSection/ApiKeysSection 头注 "sticky header" 系过期描述，勘误（代码无 sticky）。
4. **用户裁决登记**：文献搜索结果摘要**维持铺满**（原型 68ch 行宽否决——信息密度优先）；Profile 三栏中列 `minmax(300px,360px)` 弹性登记为**真机需要**（八维雷达图+维度标签；原型 280 固定系示意值），列距 24 同理，勿「对齐」。

**v1.73 画廊↔原型组件库清账（2026-08-26 画廊审计批；九项用户裁决 + 画廊自愈 + 覆盖补陈列）**：画廊（零漂移终审面）↔ 原型 kit 全量对账后落地：

1. **画廊自身修复（终审资格）**：GraphLegend demo 挂进 relative 示意画布盒（canvas absolute 浮层曾脱离流钉死面板左下角）；NavOutlineDemo 激活态改**品牌红字**（08-25 深夜终裁单源，红左条 demo 与过期注释清除）；Checkbox 暴露 `indeterminate` prop（Base UI Root 原生支持；demo 三态补标签）；画廊 Field 标签列 200→**220px**（v1.61 法值）。
2. **按原型改（真机随动）**：①锚点/引用/集合 chip 原型化——白底细边框（--border-subtle）+ radius-btn 近直角 + **标题衬线**（quote-chip/collection-chip/画廊 composer chip；hover 收敛 --hub-bg-hover 灯罩）；**衬线红线例外登记**：仅 chip 内论文标题/引文用 --font-serif，「衬线不进控件」红线在此开口（用户裁决 2026-08-26）。②讨论室右栏：容器左缘 2px line-strong（退役 1px hairline）；发言指示 = 行左缘 2px 品牌条（absolute；原在名字右侧，DiscussionPanel+画廊 demo 同步）。③Select 触发器内联化——`inline-flex + w-fit`（退役 w-full；w-fit 防 grid stretch）；需撑满的消费点显式传 `w-full`（存量显式 100% 的 leadero-form-select / research-dash-form-select 不受影响）。④Button 补第六变体 **`danger-ghost`**（透明底红字，行内危险动作；收编 ghost+手写红字类，迁移=触点迁移制）。⑤PdfExcerptDisplay 页文档化——页线（aria-hidden 装饰）+ info 高亮摘录（衬线）+ 底部注脚行（标题左·页数右），对照原型 .pdfx。⑥AvatarGroupCount 方块计数片退役 → 纯文字（原型 .avcount 制）。
3. **登记为合法分歧（勿再立案）**：Quartile = 真机纯文字四色（Q1绿/Q2青/Q3黄/Q4橙；原型蓝描边徽标否决——符合「语义色只在点与文字」）；雷达图 demo 几何（3 环+顶点+data-blue）登记（真机活件为八维雷达，demo 本系等形重写）；Diff 无行号（真机 update 场景无行号数据，原型 ln 列不实施）；Button 尺寸命名 lg=40px 对应原型 xl（同值异名，shadcn 惯例保留）。
4. **画廊补陈列（D 组四桶全补）**：浮层五件（GraphFilterDialog 真件挂空数据 / ⌘K 经 HubRoot Provider 真 open / 快捷键捕获=等形复刻（真 modal prefs-bound）/ Lightbox=PaperImages fullview 引导 / Tooltip 专行）；内容渲染三件（diff append 变体 / KaTeX 真管线 / gnet 画布锚点 SVG 等形——节点三形状·边三线型·引文箭头，色板走 --type-*/--data-blue/--leadero-brand）；输入选择件（mono cron 输入 / 百分比滑杆+年份对 / 参与者勾选行 / 知识类型 6 类 dot chips / L1–L5 阶梯——色值用真机 --level-*，非原型灰→蓝）；反馈触发件（warn 横幅+关闭× / 空态图标+主钮 / ErrorState Retry / 图标钮选中态+悬停显影）。
5. **待办**：滑杆拇指截图呈蓝色而代码为 accent-color 近黑（v1.65 裁决）——疑旧 bundle，重部署复核后销案。

**节标签两制式（v1.43b，2026-08-22 用户否决首版试点后立法）**：

| 制式 | 形态 | 适用 | 依据 |
|------|------|------|------|
| **overline** | 12px/600 大写 + 宽字距 + stone-500；计数右轨 tabular | **密集控制页**（Following/设置/事件流——多节高密度扫读） | 大标题×N 节 = 全在喊；密集页层级靠网格与留白，不靠字号 |
| **display** | 20px/600 + 通栏线 | **稀疏展示页**（单节主导的仪表/报告页） | 大字在稀疏页建立版面对比 |

配套判例（v1.43b）：状态信息 = **色点（6px full）+ 纯文字**，禁用徽章盒表达状态（色语义只在点与文字）；行内动作按钮 = ghost（边框只留给全页唯一黑底主按钮）；行内容与节标签**严格 flush 左轨**（单一对齐纪律，缩进即破网格）；两级线制——节间规则线 `--hub-hairline`(stone-300)、行分割线 `--border-subtle`(stone-200)。

- 法定 token：`--hub-hairline`（分节线专用）、`--radius-sharp`（2px）——Layer 3 登记（leadero-tokens.css）。
- 卡片容器（hub-card / hub-settings-card 形态）**降级为次形态**：仅保留给真需要物理边界的场景（Dialog/浮层内部、数据密集表格）；存量卡片页按触点迁移（批次表 Batch 2/4）。
- 数值列右对齐 + `tabular-nums`；行 hover 用 `--hub-bg-hover` 单一通道。
- 试点：Following 页（Batch 1，2026-08-21）；试点期间页内 Badge/Switch 等原语的 sharp 化经页面作用域 CSS 预览，原语级改造随 Batch 3。

SectionHeader 两版分工（2026-08-21 审计澄清，两文件同名勿混）：
- **ui/SectionHeader**（§14）：通用页内分区标题（title/desc/action），heading 档单来源，消费点 HomePane 等；
- **settings/SectionHeader**（SettingsSectionHeader，§15）：settings 视图头专用（hub-settings-view-header 惯例类，收敛 30 处 markup 的 2026-08-14 M-2 件）。
  语义分工合法（通用分区 vs settings 视图头）；合并属零收益翻新（A13），不做。

### 22.3 滚动所有权（Scroll Ownership）

> [MUST] 每个 pane 恰一个滚动容器（惯例命名 `*-body`：hub-following-body 先例）；页头、工具行、侧栏不滚。
> [MUST] 根到滚动容器的高度链不得截断：flex/grid 子项须显式 `min-height: 0`（横向另加 `min-width: 0`）——否则内容固有高度撑破容器产生双滚动条（stats 页 100vh 双滚动修复的教训）。
> [SHOULD] 禁止嵌套滚动；豁免三类：代码块横向溢出、长列表虚拟滚动、pre 换行区。

chat 窗口消息区滚动规范见 §16.1（既有法，本节不重复立法）。

### 22.4 层叠阶梯（Stacking Layers）

tokens.css 12 级阶梯（刻意留间隔备扩展）自本条入法并冻结语义：

| token | 值 | 语义 |
|-------|----|------|
| --z-base | 1 | 局部微抬（相对定位元素压同层） |
| --z-toolbar | 2 | 吸顶/吸底工具行压内容 |
| --z-force-toolbar | 3 | 强制态工具行 |
| --z-input | 10 | 输入区附属浮层 |
| --z-layout | 20 | 布局级覆盖（侧栏滑出、resize 手柄） |
| --z-search / --z-search-dropdown / --z-setup | 30 / 40 / 50 | 搜索面板 / 搜索下拉 / 设置向导 |
| --z-dropdown | 100 | 菜单、Popover（含 Portal 出体者） |
| --z-modal | 1000 | Dialog 遮罩 |
| --z-tooltip | 9999 | Tooltip |
| --z-topmost | 10000 | Toast、快捷键捕获 modal（必须高于 tooltip） |

> [MUST] CSS 禁止裸 `z-index` 数字，必须消费 --z-*；新叠层先登记 token 再使用。
> [SHOULD] TSX 中 Tailwind `z-*` 工具类按触点迁移到语义 token（自有代码已清零，2026-08-22 v1.51；余 3 处 official port 保留，登记 §17-B12）。

**法定执行点**（v1.37）：`check-z-conventions.cjs`——CSS 裸 z-index 硬检（[MUST]）+ TSX Tailwind `z-*` 信息级跟踪（[SHOULD]）。存量偏差登记见 §17-B11（已修复）/B12。

---

## 23. 三层融合总纲（Design Language Charter，v1.44，2026-08-22）

> 用户裁决：「扁平、极简、瑞士风**三者要融合**」。本总纲统摄 §19/§20/§21——三者从此不是三层楼
> （分别合规即通过），而是**同一个设计语言的三个投影**。任何"分别满足三条"但整体不成的形态即分裂病。

### 23.1 一体三面

| 投影 | 回答的问题 | 手段 |
|------|-----------|------|
| **瑞士 = 结构** | 内容怎么放 | 网格、字阶、对齐、细线 |
| **扁平 = 材质** | 表面用什么做 | 单材质、零海拔、无装饰表面 |
| **极简 = 伦理** | 什么配留下 | 存在即需理由，减到本质 |

**融合公理：内容即界面**——页面不是"装内容的容器集合"，是"排在网格上的内容本身"。界面没有容器，只有位置。

### 23.2 融合判定法（代替三章节分别检查）

每个设计决策同时过三问，**全过才合规**：

1. **结构问（瑞士）**：它的位置、对齐、层级是否由网格和字阶表达？
2. **材质问（扁平）**：它的表面是否零海拔、单材质、无装饰？
3. **伦理问（极简）**：删掉它页面是否受损？（否 → 删）

### 23.3 分裂病判例（历史病根，审计透镜）

| 分裂组合 | 病症 | 历史现场 |
|----------|------|---------|
| Flat + 瑞士，无极简 | **卡片汤**——盒子在法条内合规增殖 | 2026-08-21 前的全站形态 |
| 瑞士 + 极简，无扁平 | **灰底分层**——网格正确但表面多层叠灰 | stone-50 页底（R1/R6） |
| Flat + 极简，无瑞士 | **无锚点裸列表**——拆盒没给结构 | 首版 Following 试点（被否） |

### 23.4 融合语言卡（唯一法定语法）

| 表达需求 | 融合手法（唯一） |
|----------|-----------------|
| 层级 | 字阶（overline / display 两制式）+ 字重 + 留白节奏 |
| 分离 | 细线两级（节间 hairline / 行间 quinary），1px |
| 指示（选中/未读/发言中） | 2px 品牌红左条 |
| 状态 | 6px 色点 + 纯文字（语义色只在点与文字） |
| 计数 | 右轨 tabular 数字 |
| 行内动作 | ghost（无边框） |
| 主动作 | 全页唯一黑底白字按钮（圆角 8px） |
| 次级动作 | ghost（无边框文字钮）或 outline（描边）——**灰实心（bg-secondary 类填充）非法（v1.46 用户裁决「立体灰按钮」禁令；secondary 变体已重定义为 ghost 同形）** |
| 色彩 | 黑白灰 + 品牌红单色（图表/语义豁免） |
| 容器 | 无（位置即容器；仅 Dialog/浮层/复杂子工具可盒） |
| 交互反馈 | hover 灯罩（--hub-bg-hover 单一通道） |

判例登记（v1.52 二轮，2026-08-22）：
- **Cron 行禁用态 = 整行降不透明度**——Toggle 是状态控件本体（控件态豁免，
  非状态指示），降透明是去强调而非状态表达；不另加点+文字。
- **热图格 hover = 1px 外框 + 层内微抬**（usage.css 画布网格）——数据网格
  的单元格不是交互控件，灯罩会污染数据色编码；外框属 §19.1 画布判例族。

> [MUST] §19/§20/§21 的一切条款以本总纲为解释上限：与融合形态冲突的旧条款按 §23 让位。
> 审计透镜从「违不违反 §19/§20/§21」升级为「三问是否全过」。

### 23.5 实施工序法（v1.45，用户裁决「先立法→再 token→再样式/组件→再框架布局」）

任何视觉改动的法定工序，**禁止跳级**：

```
① 立法（spec 定目标形态与判据）
② CSS Token（目标值落进 tokens.css 单源；Tailwind 经 tw-source 桥接自动跟随）
③ 样式/组件（原语消费 token；一处改全站生效）
④ 框架布局（分节原语/pane 解剖/壳层）
⑤ 页面（逐页手术，只处理页面特有的结构与语义）
```

跳级的教训：v1.43 试点批在立法未含 token 清单时直接改页面，导致 overline 三处手写、状态点 6px 硬编码、行分割线直用 fill-quinary——同名同值但无单源，后续无法一处换形。

### 23.6 Token 立法清单（§23.4 语言卡 → 法定 token 映射，v1.45）

| 语言卡手法 | 法定 token | 值 |
|-----------|-----------|----|
| 层级·overline 节标签 | `--ui-font-overline` | 600 var(--text-xs)/1.3 display 家族（大写+宽字距由消费类补足） |
| 分离·节间规则线 | `--hub-hairline` | = fill-quarternary（stone-300 档） |
| 分离·行分割线 | `--hub-row-divider` | = fill-quinary（stone-200 档；语义通道，勿在页面直用 fill-*） |
| 指示·2px 左条 | `--hub-indicator-width` / `--hub-indicator-color` | 2px / 品牌红文字档 |
| 状态·6px 色点 | `--hub-dot-size` | = space-1-5（6px） |
| 容器·表面族近尖角 | `--radius` 基准 | 2px（xs~xl 均 = var(--radius)；pill/full 仅功能性几何豁免） |
| 控件族圆角 | `--radius-btn` | 8px（v1.46 按钮族回拨） |
| 反馈·hover 灯罩 | `--hub-bg-hover` | 5% 黑（暗 8% 白），唯一 hover 通道 |

> [MUST] 新页面/组件只消费本表 token 与 §1 基础 token，禁止直用 fill-* 表达线/点语义。
> §19.3 过渡条款就此结案：radius 全档压平随 v1.45 token 批执行。

## 附录 A: 组件规格覆盖率

> 2026-08-15 v1.2 全量盘点后：**ui 基础组件 + Hub 复合组件 + 聊天界面全链路 100% 覆盖**。
> 页面级 pane（HomePane/BrainPane/UsageDashboard 等约 30 个）遵循 §13 容器规格 + §1 令牌，
> 不再单列组件规格；新增自绘组件时必须同步登记本章或对应章节。

| 分组      | 组件                                                                                                                                                                                                                                                                                                                                        | 规格章节                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| ui        | Button / Input / Textarea / Select / Checkbox / Switch / Dialog / Tabs / Sidebar / Badge / EmptyState / ErrorBanner / Spinner / Tooltip / Toast / ConfirmDialog                                                                                                                                                          | §2–11                                          |
| ui        | Alert(Banner) / Avatar / Skeleton / Slider / ScrollArea / DropdownMenu / NumberField / Progress / Separator / ConfirmButton / SidebarPane / ErrorBoundary / TagInput / SearchableSelect(Combobox) / DetailPanel / ContextMenu / GlobeSpinner / OrbitRings / BackendEventToastBridge / PortalScope / SearchInput / LoadingState / ErrorState / SectionHeader | §14                                             |
| Hub 复合  | SettingsSectionHeader / PrefFields / TabBar / ApiKeyInput / SectionLoading / QuickStartWizard / CommandPalette / MethodSelector / CronManagerPanel / TaskContextPanel / DashboardPanel / HubSidebar                                                                                                                        | §15                                             |
| 容器      | HubShell / SettingsPane / Settings Card / Dialog 布局 / AutomationPane / Hub Pane Slot / 响应式断点                                                                                                                                                                                                                                         | §13                                             |
| 聊天      | 消息区 / Markdown / Citation / 流式滚动 / 输入区 / 进度与 Thinking / 交互卡片 / 空态                                                                                                                                                                                                                                                        | §16                                             |
| Hub 复合 | DiscussPane / DiscussionPanel / DiscussionMessageList / DiscussionSetupDialog / DiscussionInterjectInput / discussionUi | §16.9（2026-08-21 批次 1 登记） |
| 图表/图谱 | UnifiedGraphCanvas / Heatmap / JournalMetricCard 等数据可视化                                                                                                                                                                                                                                                                               | §1 令牌 + `[~]` 待专项（消费 `--chart-*` 令牌） |

---

## 附录 B: 修订记录

> v1.0 起全量修订史已外档至 `docs/archive/component-spec-changelog.md`（2026-08-22 瘦身批外档 v1.0→v1.51，其后修订持续追加至外档，现已覆盖至当前版本）。
> 当前版本：**v1.64**（2026-08-25，token 五问粒度审计执行批；此前 v1.63 Following 双修 / v1.62 存疑台账收官双裁决 / v1.61 设置页收尾）。后续修订继续追加至外档，并在本行同步当前版本号。
