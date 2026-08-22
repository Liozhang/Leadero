# Hub 设计规范全面排查报告

> 日期：2026-08-21  
> 范围：Home / Settings / Following / Brain / Discussion / Research / Search / Graph / Stats / Workspace（10 页）  
> 规范依据：`component-spec.md` §19 Flat / §20 Swiss / §21 Minimalism / §22 布局契约  
> 排查方式：代码静态扫描 + 截图视觉取证（Vision-agent 双盲） + 现有审计交叉验证
>
> **⚠️ 勘误（同日第二轮深度排查后）**：见 `hub-design-deep-sweep-2026-08-21.md`——
> ① 截图实为 **Settings 页 Research 分区**（非 Research 功能页）；② G0a 的"data-slot 缺失"根因**已被三次复核推翻**（Base UI 经 `state.slot` 动态发射 data-slot，grep 盲区误判）——真实缺口仅 combobox 清除按钮与 DetailPanel 关闭按钮两处 JSX 裸标签，已修；③ G0b「TSX 字体 token 零消费者」已过时（实测 89 处消费者，仅 5 处残留，已迁移）。

---

## 一、总览

| 层级 | 判定 | 说明 |
|------|------|------|
| **Flat §19** | ⚠️ 局部违规 | 侧边栏按钮疑似存在立体感残留（见 G-pre）；token 值立法正确（`--hub-bg-page=stone-50`）；其余卡片基本 border-only |
| **Swiss §20** | ❌ 半层合规 | CSS 消费者约 20 处已落地；TSX 文本层五级标尺 **0 消费者**，全走 `text-sm`/`text-base` |
| **Minimalism §21** | ❌ 零系统性消费 | 色彩经济/组件单一职责/留白意图化均无全局消费证据 |
| **布局契约 §22** | ✅ 基本合规 | 三段式骨架、滚动所有权、z-index token 均已立法并消费 |

---

## 二、视觉取证（截图 2026-08-21，Research 页面）

由 Vision-agent 对 `Research` 页面截图进行独立分析，关键发现：

| # | 视觉问题 | 严重度 | 说明 |
|---|---------|--------|------|
| V-1 | **侧边栏按钮呈现实体边框+凸起** | P0 | 与代码定义的 `variant="lean"`（bg-transparent，无 border/shadow）不符；疑似 XUL reset 覆盖或旧 CSS 残留 |
| V-2 | **Active 状态几乎不可识别** | P0 | Research 激活项与未激活项视觉差异极小，仅图标颜色微变 |
| V-3 | **下拉框原生 OS 控件** | P1 | Citation Style 使用原生 `<select>` 外观，粗边框+3D 箭头，与整体风格脱节 |
| V-4 | **色彩系统碎片化** | P1 | 至少 5-6 种灰色并存，无统一 token 感知 |
| V-5 | **搜索框风格与导航项割裂** | P2 | 底部搜索框无边框无阴影，与上方药丸按钮完全不同视觉语言 |
| V-6 | **标题/描述间距过近** | P2 | "Research" 标题与副标题间距不足 |
| V-7 | **下拉箭头可识别性弱** | P3 | 箭头颜色过浅，在浅色背景上对比度不足 |

---

## 三、全局 / 根因级问题

### G0a — 侧边栏按钮立体感残留（P0）

**现象**：截图显示侧边栏导航项带有明显凸起边框和阴影，与 Flat 规范直接冲突。

**代码现状**：
- `sidebar.tsx:538` — `variant="lean"` 定义正确：`bg-transparent`、无 border、无 shadow
- `HubShellV2.tsx:169-177` — 全部导航项使用 `variant="lean"` ✅

**根因判断**：lean 的 `bg-transparent` 在 Zotero XUL 环境下可能被父级 reset 覆盖；或存在 legacy CSS 规则（`leadero-layout.css` / `leadero-shared.css`）给 `.sidebar-menu-button` 添加了 `border` / `box-shadow`。

**修复方向**：在 `leadero-hub.css` 中显式声明 `.leadero-root [data-slot="sidebar-menu-button"]` 的 border/shadow 为 none，覆盖任何上游 cascade。

---

### G0b — 五级字体标尺 TSX 零消费者（P1，系统性）

**规范**：§20.2 规定五级角色（display 20px / heading 16px / body 15px Newsreader / meta 12px / caption 10px），TSX 文本层必须消费 `--ui-font-*` 简写。

**现状**：全 Hub TSX 文本层走 `text-sm` / `text-base` 工具类，`[font:var(--ui-font-*)]` 消费者几乎为零（CSS 层约 20 处已落地）。

**影响页面**：全 10 页的标题、meta、caption 层级缺失。

---

### G0c — 色彩超预算（P1，系统性）

**规范**：§21.1 每页最多 3 功能色（Primary + Accent + Semantic）。

**现状**：多数页面同时出现 amber（主按钮）+ blue（信息/链接）+ green（成功）+ yellow（警告）+ red（错误），普遍 4-6 种功能色并存。

**豁免说明**：语义状态四件套（success/warning/destructive/info）不计入预算；但 amber/blue/green/yellow 作为非语义功能色超限。

---

### G0d — StatCard hover 越权（P1）

**现状**：`leadero-theme.css:454` 定义的 `.leadero-stat-card:hover` 应用于所有实例，包括非交互的展示型统计卡。

**规范**：§19.1 法则 3 — hover 只属于交互元素，展示卡零交互反馈。

**修复**：给可点击的 StatCard 加 `.clickable` 类，hover 规则限缩到 `.clickable:hover`。

---

### G0e — Settings 导航变体偏离（P1）

**现状**：`SettingsPane.tsx:376` 使用 `Button variant="ghost"` 而非侧栏专用的 `variant="lean"`。

**规范**：§21.2 组件单一职责 — 侧边栏导航在全 App 只应有一种形态。

**影响**：Settings 导航的 hover/active 语义与 HubShellV2 侧栏不一致，破坏导航统一感。

---

## 四、逐页违规清单

### 4.1 HomePane

| # | 违规 | 规则 | 位置 | 严重度 |
|---|------|------|------|--------|
| H1 | SectionHeader 标题 16px/600（heading 级），但 Home 页主标题应为 display 20px/600 | §20.2 | `HomePane.tsx:417,540,564`（4 处 SectionHeader `level="display"` 未传） | P1 |
| H2 | StatCard `.stat-label` 已走 `--ui-font-meta` ✅；`.stat-value` 已走 `--ui-font-display` ✅；但 TSX 层 `formatCount()` 返回值无字体包装 | §20.2 | `HomePane.tsx:439,453` | P3 |
| H3 | Badge tone 同时出现 neutral/success/warning（3 种），合规 ✓；但 focus item 行内 chevron + badge + 文本混排色彩密度偏高 | §21.1 | `HomePane.tsx:499-514` | P2 |
| H4 | 4 张 StatCard 均带 hover 反馈（G0d 系统性） | §19.1 | `leadero-theme.css:454` | P1 |
| H5 | ActivityItem 图标 `text-tertiary` 与正文 `text-primary` 对比度在 stone 体系下略低 | §20.3 | `HomePane.tsx:275,292` | P3 |

---

### 4.2 SettingsPane

| # | 违规 | 规则 | 位置 | 严重度 |
|---|------|------|------|--------|
| S1 | 导航项用 `Button variant="ghost"` 而非 `variant="lean"`（G0e） | §21.2 | `SettingsPane.tsx:376` | P1 |
| S2 | 分组标题 `hub-settings-nav-group-label` 用 `text-2xs uppercase tracking-wider`（caption 级），但未显式 `[font:var(--ui-font-caption)]` | §20.2 | `leadero-hub.css:1853` | P2 |
| S3 | 表单标签 `hub-settings-form-label` 13px/常规（meta 应为 12px），且未走 `--ui-font-meta` | §20.2 | `leadero-hub.css:2099-2105` | P2 |
| S4 | 卡片 `.hub-settings-card` 有 border + bg-elev，无 shadow ✅；但 `--hub-bg-page` 与 `--hub-bg-elev` 在浅色下差值为 stone-50 vs 纯白，视觉差异极弱 | §19.2 | `leadero-hub.css:2035-2040` | P3 |
| S5 | 左导航背景 `--hub-bg-elev`（纯白）与主内容区 `--hub-bg-page`（stone-50）同侧相邻，分隔仅靠 1px border，边界感知弱 | §19.2 | `leadero-hub.css:1843` | P2 |

---

### 4.3 FollowingPane

| # | 违规 | 规则 | 位置 | 严重度 |
|---|------|------|------|--------|
| F1 | `hub-following-card-meta` 用 `text-2xs` 而非 `[font:var(--ui-font-meta)]` | §20.2 | `leadero-hub.css:1052-1059` | P2 |
| F2 | Badge tone 出现 neutral + success + warning + info（4 种），超出 3 色预算 | §21.1 | `FollowingPane.tsx:222-235` | P1 |
| F3 | 域名行内 Toggle + Badge + 文本密集排列，无结构性呼吸留白 | §21.3 | `FollowingPane.tsx:236-246` | P2 |
| F4 | `hub-following-card-stale` 用 `--accent-yellow-text`（语义色），合规（语义状态豁免）✓ | — | `leadero-hub.css:1062` | — |
| F5 | 列表行 `min-height: var(--row-height-md)` = 48px ✅；分隔线 `border-top: 1px solid var(--fill-quinary)` ✅ | §18 | `leadero-hub.css:844-845` | — |

---

### 4.4 BrainPane

| # | 违规 | 规则 | 位置 | 严重度 |
|---|------|------|------|--------|
| B1 | TabBar pill 已符合 Flat §19.1 ✅；但 TSX 文本层 `text-sm`/`text-base` 无字体角色（G0b 系统性） | §20.2 | Brain tab 子组件 | P1 |
| B2 | `hub-graph-tooltip-title` 用 `text-base`（body 级），应为 `--ui-font-heading` | §20.2 | `leadero-hub.css:334-340` | P2 |
| B3 | `hub-graph-filter-section-title` 用 `text-2xs uppercase`，应显式 `[font:var(--ui-font-caption)]` | §20.2 | `leadero-hub.css:1743-1751` | P2 |
| B4 | StatCard 同 G0d hover 越权问题 | §19.1 | `leadero-theme.css:454` | P1 |
| B5 | BrainOverview 统计卡若复用 `.leadero-stat-card`，hover 反馈覆盖展示卡 | §19.1 | `BrainOverview` 子组件 | P1 |

---

### 4.5 DiscussionPane

| # | 状态 | 说明 | 位置 |
|---|------|------|------|
| D1 | ✅ 已修正 | 会话列表项标题用 `[font:var(--ui-font-meta)]`，状态/阶段用 `[font:var(--ui-font-caption)]` | `DiscussPane.tsx:594-611` |
| D2 | ✅ 已修正 | 讨论室页标题 `[font:var(--ui-font-heading)]` | `DiscussPane.tsx:642` |
| D3 | ✅ 已修正 | hero 输入框 `[font:var(--ui-font-meta)]` | `DiscussPane.tsx:90` |
| D4 | ✅ 已修正 | ApprovalCountdown `[font:var(--ui-font-caption)]` | `DiscussionPanel.tsx:76` |
| D5 | ⚠️ 待验证 | DiscussionMessageList 内消息气泡/参与者名是否全部走字体 token | `DiscussionMessageList.tsx` |

---

### 4.6 ResearchPane

| # | 违规 | 规则 | 位置 | 严重度 |
|---|------|------|------|--------|
| R1 | MethodCard `is-active` 态同时用品牌红边框 + 品牌红背景，双重信号违反 `border XOR 背景差` | §19.1 | `leadero-hub.css:585-588` | P1 |
| R2 | `hub-research-method-desc` 用 `text-2xs`（caption 级），但未显式 `[font:var(--ui-font-caption)]` | §20.2 | `leadero-hub.css:621-626` | P2 |
| R3 | 截图显示 Citation Style 下拉框为原生 OS 控件，无扁平化定制 | §19 / §21.2 | Research 页面 | P1 |
| R4 | 方法卡图标色使用 `--accent-blue` / `--accent-green` / `--accent-purple`（3 种额外功能色），加上 brand amber 共 4 色 | §21.1 | `MethodSelector.tsx:50,58,66` | P2 |

---

### 4.7 SearchPane

| # | 违规 | 规则 | 位置 | 严重度 |
|---|------|------|------|--------|
| S1 | `LiteratureSearchPage` / `JournalSearchDashboard` 子组件 TSX 文本层同 G0b | §20.2 | 子组件（未逐文件展开） | P1 |
| S2 | `hub-search-seg` TabBar pill 行已符合 Flat ✅；引擎状态 pill `hub-search-engine-pill` 有 bg-elev ✅ | §19.1 | `leadero-hub.css:1094-1136` | — |

---

### 4.8 GraphPane

| # | 违规 | 规则 | 位置 | 严重度 |
|---|------|------|------|--------|
| G1 | tooltip 标题 `hub-graph-tooltip-title` 用 `text-base` 而非 `--ui-font-heading` | §20.2 | `leadero-hub.css:334` | P2 |
| G2 | filter section 标题 `hub-graph-filter-section-title` 用 `text-2xs uppercase` 而非 `--ui-font-caption` | §20.2 | `leadero-hub.css:1743` | P2 |
| G3 | 节点标签 `hub-graph-node-label` 用 `text-3xs` caption 级，合规 ✅ | §20.2 | `leadero-hub.css:297` | — |
| G4 | 图例浮层 `hub-graph-legend` 有 `box-shadow: var(--shadow-sm)`，浮层场景合规 ✅ | §19.1 | `leadero-hub.css:1629` | — |

---

### 4.9 Stats / UsageDashboard

| # | 状态 | 说明 |
|---|------|------|
| U1 | ✅ 已修正 | Profile 标题 `profile-loaded-title` 在 Hub 内 `display:none` |
| U2 | ⚠️ 延续 | StatCard hover 越权（G0d 系统性） |
| U3 | ✅ 已修正 | 热图色阶 token 已迁移 |
| U4 | ⚠️ 待验证 | heatmap 年/月选择器的颜色 picker 圆点是否符合 §21.1 色彩经济 |

---

### 4.10 Workspace

| # | 状态 | 说明 |
|---|------|------|
| W1 | ✅ 合规 | 左右栏 bg 同色（`--fill-primary-bg`），分隔靠 1px border，符合 Flat §19.1 |
| W2 | ✅ 已修正 | Dashboard 标题 `[font:var(--ui-font-heading)]` |
| W3 | ✅ 已修正 | Paper 标题 `[font:var(--ui-font-heading)]`，摘要 `[font:var(--ui-font-body)]` |
| W4 | ✅ 合规 | `hub-dashboard-collapsed-handle` 有 hover 反馈，但属于交互元素，合规 |

---

## 五、修复优先级总表

| 优先级 | 数量 | 核心方向 | 影响面 |
|--------|------|---------|--------|
| **P0** | 2 项 | 侧边栏按钮立体感根因修复 + Active 状态强化 | 全 App 导航 |
| **P1** | 9 项 | 字体标尺 TSX 消费 / Settings lean 变体 / MethodCard active 单一信号 / 色彩收敛 / StatCard hover 限缩 / 原生 Select 定制 | 全页面 / 多页 |
| **P2** | 8 项 | 各页面 caption/meta 字体声明 / 表单标签字号 / Discussion 文本层收编 / 描述文案字体 | 局部页面 |
| **P3** | 3 项 | 全量 TSX `[font:var(--ui-font-*)]` 迁移 / 对比度微调 / 色彩 picker 审计 | 全页面 |

---

## 六、P0 修复建议（立即可实施）

### 6.1 侧边栏按钮立体感（G0a）——【根因结论已推翻，见 deep-sweep §一】

**三次复核结论**：Base UI 的 `getStateAttributesProps` 将 `state.slot` 动态发射为 `data-slot`（`data-${key}` 模板拼接，字面 grep 不可见）——SidebarMenuButton 等 useRender 组件**从未被 XUL reset 命中**，lean 工具类在 HEAD 始终生效。真实缺口是两处纯 JSX 裸标签（combobox 清除按钮、DetailPanel 关闭按钮），已补 `data-slot`。

**截图异常（凸起边框/原生 select）在 HEAD 无已知代码解释，指向旧构建**——部署链验证（build → 重启 Zotero → 哈希比对 → 重截图）是唯一裁决手段。注意 `npm run build` 当前会被并行会话在 `DiscussionOrchestrator.ts` 的 2 个 tsc 错误阻断。

### 6.2 Active 状态强化

在 `HubShellV2.tsx:169` 的 `SidebarMenuButton` 已传 `isActive={isActive}`，CSS 侧 `data-active:bg-transparent data-active:text-[color:var(--leadero-brand-text)]` 已定义。若截图显示 active 不可识别，需检查：
1. Zotero XUL 环境是否覆盖了 `data-active` 属性选择器
2. 是否需要增加左侧强调条（`border-left: 2px solid var(--leadero-brand)`）

---

## 七、附录：Token 合规状态速查

| Token | 立法值 | 当前值 | 状态 |
|-------|--------|--------|------|
| `--hub-bg-page` | stone-50 `oklch(0.985 0.001 106.423)` | 同上 | ✅ 合规 |
| `--hub-bg-elev` | 纯白 `oklch(1 0 0)` | 同上 | ✅ 合规 |
| `--hub-bg-hover` | `rgba(0,0,0,0.05)` | 同上 | ✅ 合规 |
| `--hub-border-card` | `var(--fill-quarternary)` | 同上 | ✅ 合规 |
| `--radius-md` (导航项) | 8px | `rounded-md` (8px) | ✅ 合规 |
| `--radius-lg` (卡片) | 10px | `rounded-lg` (10px) | ✅ 合规 |

---

## 八、附录：逐页合规评分

| 页面 | Flat §19 | Swiss §20 | Minimalism §21 | 整体 |
|------|----------|-----------|----------------|------|
| Home | ⚠️ (G0d) | ⚠️ (H1/G0b) | ⚠️ (G0c) | ⚠️ |
| Settings | ✅ | ⚠️ (S1/S2/S3) | ⚠️ (G0c) | ⚠️ |
| Following | ✅ | ⚠️ (F1/G0b) | ❌ (F2/F3) | ⚠️ |
| Brain | ✅ | ⚠️ (B1/B2/G0b) | ⚠️ (G0c) | ⚠️ |
| Discussion | ✅ | ✅ (D1-D4 已修) | ✅ | ✅ |
| Research | ⚠️ (R1/V-1) | ⚠️ (R2/G0b) | ⚠️ (R4) | ⚠️ |
| Search | ✅ | ⚠️ (S1/G0b) | ⚠️ (G0c) | ⚠️ |
| Graph | ✅ | ⚠️ (G1/G2/G0b) | ⚠️ (G0c) | ⚠️ |
| Stats | ⚠️ (G0d) | ⚠️ (G0b) | ⚠️ (G0c) | ⚠️ |
| Workspace | ✅ | ✅ (W2/W3) | ✅ | ✅ |

> 评分标准：✅ 基本合规 / ⚠️ 存在违规但非根因 / ❌ 系统性偏离

---

*本报告为静态代码审计 + 截图视觉取证结果，不涉及运行时行为验证。P0 项建议优先修复后重新截图比对。*
