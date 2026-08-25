# Hub 各页原型对齐实施方案

> **目标读者**：接手此任务的开发者。不要求事前了解 Hub 代码库全貌。
> **背景**：用户反馈 Hub 各页真机样式与 `docs/redesign-prototype.html` 差异明显，本方案逐页给出从真机向原型靠拢的具体改动。
> **前提**：不考虑移动端适配；色彩精简限于各页作用域，不动全局 token。

---

## 0. 为什么要做原型对齐

### 0.1 原型的定位

`docs/redesign-prototype.html` 不是随手画的草图，而是 **Hub 视觉设计的「立法基准」**：

- 所有 token 值由 `scripts/gen-prototype-tokens.cjs` 从真实链 `leadero-tokens.css` 生成，改真 token 后跑 `npm run gen:proto-tokens` 即可同步
- 原型内部的间距、字号、圆角、色彩全部映射到真机已有 token（`--space-*`、`--text-*`、`--radius-*`、`--border-*`）
- 各页 HTML 注释里大量记录了「真机对应关系」和「回写批」历史

换句话说，**原型和真机本来应该长成一个样子**，差异是工程实现过程中的漂移，不是设计迭代。

### 0.2 漂移产生的原因

真机是活系统，漂移在以下环节不可避免：

- **组件库抽象**：Base UI/shadcn 组件自带微观行为（focus ring、hover 过渡、内部 padding），与手写样式不完全一致
- **响应式折中**：真机需要响应式断点，原型是固定宽度单稿，断点升降带来布局跳动
- **动态数据**：真机有 loading/error/empty 态、keep-alive slot、动态内容高度，原型是静态满数据
- **多人多批**：不同批次的开发者在不同时间对不同组件做了局部优化，缺乏全局排版视角

### 0.3 对齐的目标

不是把真机改成「另一个静态原型」，而是：

1. **回收排版主权**：让真机的间距、网格、行高、字体、最大宽度重新服从同一套设计意志
2. **减少认知负荷**：用户不需要在「原型审美」和「真机实际」之间做心理转换
3. **为后续页面建立模板**：Home 页对齐后，其他页面可以直接复用相同的 CSS 架构

### 0.4 页面覆盖范围

原型详细绘制了 5 个页面，本方案覆盖其中 4 个（排除组件库页，见 2.5）：

| 原型页面 | 真机对应 | 方案覆盖 |
|---|---|---|
| `home` | `HomePane` | ✅ 第 1 章 |
| `search` | `SearchPane` | ✅ 第 2 章 |
| `following` | `FollowingPane` | ✅ 第 3 章 |
| `settings` | `SettingsPane` | ✅ 第 4 章 |
| `kit`（组件库） | `HubGalleryPane` | ❌ 不覆盖（定位不同，见 2.5） |

原型未绘制、本方案不覆盖的页面：`brain` / `stats` / `graph` / `research` / `workspace` / `discuss` / `tokens`。这些页面没有原型对照物，后续需要单独立法。

### 0.5 裁决记录（2026-08-25，用户已拍板）

| # | 裁决项 | 裁决 | 影响与登记 |
|---|---|---|---|
| 1 | 内容区 max-width | **980px 照原型**（放弃方案初稿的 960px） | 与原型 diff 归零；与独立聊天窗 960px（`--chat-window-max-width`，阅读场景）并存但语境不同，不视为冲突 |
| 2 | 页面水平留白 | **新增 `--space-10: 40px`**，页面级 padding 采用 | spacing 刻度真源从「止于 space-8」扩到 space-10；`--page-content-padding` 的定义随之评估是否改指 space-10（见 5.1）；check-spacing-conventions 若引用刻度上限需同步 |
| 3 | Settings Select 高度 | **28px 照原型**（不与对话框 32px 统一） | 两套高度合法并存，分界规则：**对话框/表单输入 = 32px（h-8 输入基线）；页面行内紧凑控件（Select/mini input）= 28px**。新控件按此分界选档，不再个案讨论 |
| 4 | 窄窗口网格 | **固定 4 列，去响应式**（接受挤压） | 半屏 Hub（约 600px）每列约 140px 的挤压为已知接受项，不另设断点；若未来窄窗投诉再现，重开此项 |

另两项 P2 已按评审建议定案：组件过渡保留 **80-100ms 极短过渡**（不照抄 `transition: none`，见 1.2⑥）；1.3 防御性色彩覆盖**仅在 Home 页确有 type badge 消费时落地**，否则走构建期守卫路线（本仓库惯例，见 token deny-list 先例）。

**勘误（评审发现）**：原方案 1.2② 步骤 B 删 `py` 且 `first:pt-0` 会让首节贴顶（`.hub-content`/`.hub-pane-slot` 均无 padding，原型首节上方有 32+24=56px）。下文步骤 A/B 已修正为：body 保留 `py-[var(--space-8)]`，SECTION_STYLE 不豁免首节 pt。

---

## 1. Home 页（`HomePane`）

### 1.1 关键文件

| 文件 | 角色 |
|---|---|
| `src/react/components/Hub/HomePane.tsx` | Home 页 React 组件（**主要改动点**） |
| `addon/content/chat/react/leadero-hub.css` | Hub 域 CSS，含 `.hub-content`、`.hub-home-*` 规则 |
| `addon/content/chat/react/leadero-tokens.css` | 全局 token（`--space-*`、`--hub-*`、`--border-*`、`--ui-font-*`） |

### 1.2 差异项与改动

#### ① 内容区 max-width

**现状**：`.hub-content` 和 `.hub-home-body` 均无 `max-width`，内容随窗口无限拉伸。

**原型**：`.page { max-width: 980px; padding: var(--s8) var(--s10); }`

**改动**：在 `leadero-hub.css` 的 `.hub-content` 规则内追加（980px = 裁决 #1，照原型；水平 padding 见裁决 #2 的 `--space-10`）：

```css
.leadero-root .hub-content {
  max-width: 980px;
  margin-inline: auto;
}
```

> 如果 Graph/Search 等其他页面需要全宽，在其各自 pane 上加 `max-w-none` 覆盖。

---

#### ② 节间距与分割线节奏

**现状**：
```tsx
const HAIRLINE =
  "not-first:border-t not-first:border-[var(--hub-hairline)] not-first:pt-[var(--space-4)]";
```
配合 `flex flex-col gap-[var(--space-4)]`，节间实际空隙 ≈ 16px（gap）+ 1px（线）= 17px，首节无上内距。

**原型**：
```css
.section { padding-block: var(--s6); }           /* --s6: 24px */
.section + .section { border-top: 1px solid var(--line-strong); }
```

**改动**：

**步骤 A**：替换 `HAIRLINE` 常量（HomePane.tsx 行 103–106）。
```tsx
// 删除
const HAIRLINE =
  "not-first:border-t not-first:border-[var(--hub-hairline)] not-first:pt-[var(--space-4)]";

// 替换为（评审修正：不豁免首节 pt——原型首节上方 = page pt 32px + section pt 24px = 56px，
// 首节 pt 由 body 的 pt-[space-8] 32px + 本处 24px 共同构成）
const SECTION_STYLE =
  "border-t border-[var(--hub-hairline)] py-[var(--space-6)] first:border-t-0";
```

**步骤 B**：修改最外层容器 className（HomePane.tsx 行 418）。
```tsx
// 删除
<div className="hub-home-body flex-1 min-w-0 py-[var(--space-4)] px-[var(--page-content-padding)] overflow-y-auto [scrollbar-width:thin] flex flex-col gap-[var(--space-4)]">

// 替换为（评审修正：py 从 16px 提到 32px 照原型 .page padding-block s8；
// 删 gap，节间节奏交给 SECTION_STYLE 的 py-6 + border-t；
// 水平 padding 待裁决 #2 落地 --space-10 后评估是否改指）
<div className="hub-home-body flex-1 min-w-0 py-[var(--space-8)] px-[var(--page-content-padding)] overflow-y-auto [scrollbar-width:thin] flex flex-col">
```

> 修正后的节奏与原型完全一致：首节上方 32+24=56px，节间 24+1+24=49px，页底 24+32=56px。

**步骤 C**：将所有 `<section>` 元素的 `className` 加上 `SECTION_STYLE`。
（行号已按 2026-08-25 工作区校准；执行时以内容锚点为准——并行会话可能在动此文件。）

| 行号 | 原 className | 替换为 |
|:---:|---|---|
| 429 | `className="flex flex-col gap-[var(--space-4)]"` | `className="flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}"` |
| 496 | `className="flex flex-col gap-[var(--space-4)]"` | `className="flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}"` |
| 493 | ``className={`grid grid-cols-1 lg:grid-cols-[repeat(2,minmax(0,1fr))] gap-[var(--space-8)] items-start ${HAIRLINE}`}`` | ``className={`grid grid-cols-[repeat(2,minmax(0,1fr))] gap-[var(--space-6)] items-start ${SECTION_STYLE}`}`` |
| 554 | ``className={`flex flex-col gap-[var(--space-4)] ${HAIRLINE}`}`` | ``className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}`` |
| 560 | ``className={`flex flex-col gap-[var(--space-4)] ${HAIRLINE}`}`` | ``className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}`` |
| 566 | ``className={`flex flex-col gap-[var(--space-4)] ${HAIRLINE}`}`` | ``className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}`` |
| 595 | ``className={`flex flex-col gap-[var(--space-4)] ${HAIRLINE}`}`` | ``className={`flex flex-col gap-[var(--space-4)] ${SECTION_STYLE}`}`` |

> 双列分节（行 491）同时修改了网格列数和 gap：去响应式 `grid-cols-1 lg:...` → 固定 `grid-cols-[repeat(2,minmax(0,1fr))]`，gap 从 `space-8`（32px）降到 `space-6`（24px）。

---

#### ③ 网格去响应式

**现状**：
```tsx
// 统计卡（行 438）
grid-cols-2 md:grid-cols-[repeat(4,minmax(0,1fr))]

// 双列分节（行 491）
grid-cols-1 lg:grid-cols-[repeat(2,minmax(0,1fr))]
```

**原型**：
```css
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--s4); }
.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s10); }
```

**改动**（统计卡，行 438）：
```tsx
// 删除
<div className="grid grid-cols-2 md:grid-cols-[repeat(4,minmax(0,1fr))] gap-[var(--space-4)]">

// 替换为
<div className="grid grid-cols-[repeat(4,minmax(0,1fr))] gap-[var(--space-4)]">
```

> 双列分节的网格改动已包含在任务 ② 步骤 C 中。

---

#### ④ 行高统一

**现状**：
| 区域 | 行高 | 行号 |
|---|---|---|
| 需要关注行 | `row-height-md`（48px） | 506 |
| 讨论室入口 | `row-height-lg`（56px） | 571 |
| 最近动态 | `row-height-md`（48px） | 310 |
| 写作助手 chip | 无固定行高 | 605 |

**原型**：`.row { min-height: 48px; }` 全页统一。

**改动**：

**讨论室入口**（行 571）：
```tsx
// 删除
className="flex items-center gap-[var(--space-3)] w-full min-h-[var(--row-height-lg)] px-0 text-left min-w-0"

// 替换为
className="flex items-center gap-[var(--space-3)] w-full min-h-[var(--row-height-md)] px-0 text-left min-w-0"
```

**写作助手 chip**（行 605）：
```tsx
// 删除
className="flex items-center gap-[var(--space-1-5)] py-[var(--space-1-5)] px-[var(--space-2-5)] [font:var(--ui-font-meta)] text-[color:var(--fill-secondary)] text-left min-w-0"

// 替换为
className="flex items-center gap-[var(--space-1-5)] py-[var(--space-1-5)] px-[var(--space-2-5)] [font:var(--ui-font-meta)] text-[color:var(--fill-secondary)] text-left min-w-0 min-h-[var(--row-height-md)]"
```

---

#### ⑤ 字体：Home 页正文启用 Newsreader

**现状**：HomePane 所有文本统一用 `--ui-font-meta` 或 `--ui-font-caption`（无衬线）。

**原型**：正文用 Newsreader 衬线体，UI 标签用系统无衬线。

**改动**：

**步骤 A**：在 `leadero-hub.css` 末尾追加：
```css
/* Home 页衬线正文作用域 */
.leadero-root .hub-home-prose {
  font: var(--ui-font-body);
}
.leadero-root .hub-home-prose .hub-status,
.leadero-root .hub-home-prose .hub-section-count,
.leadero-root .hub-home-prose button {
  font: var(--ui-font-meta);
}
```

**步骤 B**：在 HomePane.tsx 给以下区域套 `<div className="hub-home-prose">`：

> ⚠️ **评审警示（行高预算）**：`--ui-font-body` 为 15px/1.6（行高 24px），与任务 ④ 的 48px 行高相互作用——行内描述限 **≤2 行**（2×24=48px 恰满），超出必须 ellipsis；且 15px 衬线与 12px meta 混排时以衬线基线为准对齐（`items-baseline`），落地时逐行核对撑行。

| 行号 | 区域 | 操作 |
|:---:|---|---|
| 502 | 需要关注行容器 `<div>` | 加 className |
| 307 | 最近动态行容器 `<div>`（HomeActivity 组件） | 加 className |
| 171 | ReadinessCard 文本区 | 在 section 或文本 span 上加 className |
| 578 | 讨论室入口描述 span | 加 className |

**最小改法示例（需要关注行，行 502）**：
```tsx
// 删除
<div>
  {focusItems.map((it, idx) => (

// 替换为
<div className="hub-home-prose">
  {focusItems.map((it, idx) => (
```

---

#### ⑥ 组件微观手感（CSS 覆盖先行）

**现状**：Base UI/shadcn 组件自带 focus ring、hover 过渡、内部 padding，与原型手写元素有「库拼感」。

**策略**：先用 CSS 覆盖验证效果，不够再局部替换 Button。

**改动**：在 `leadero-hub.css` 末尾追加（评审定案：不照抄 `transition: none`——原型是静态稿无过渡不等于真机要零过渡；压到 80ms 保住手感同时消除「库拼感」的拖沓）：
```css
/* Home 页组件微观覆盖 */
.leadero-root .hub-home-scope .btn-ghost,
.leadero-root .hub-home-scope button[data-variant="ghost"] {
  transition-duration: 80ms;
}
```

**如果 CSS 覆盖效果不够**，局部替换 `Button` 为原生 `<button>`（只限 Home 页，仅作为最后手段）。

---

### 1.3 色彩精简（Home 作用域防御性覆盖）

Home 页只用灰度系 + 品牌红 + 状态色。**评审定案（裁决记录 P2）**：以下覆盖仅在 Home 页确有 type badge 消费点时落地；若 Home 页无任何 `--type-*-bg` 消费，不写此块（死代码式防御），改走构建期守卫路线（参照 check-tokens 的 token deny-list 先例，在页面级 lint 中禁 type-* 出现于 Home 作用域）：

```css
/* 仅当 Home 页存在 type badge 消费时保留 */
.leadero-root .hub-home-scope {
  --type-method-bg: transparent;
  --type-theory-bg: transparent;
  --type-fact-bg: transparent;
  --type-metric-bg: transparent;
  --type-problem-bg: transparent;
  --type-tool-bg: transparent;
}
```

---

## 2. Search 页（`SearchPane`）

> ⚠️ **2026-08-25 评审：本章待 rebase**。`LiteratureSearchPage.tsx` 正被并行会话重构（空态居中化），本章基于重构前快照；待该文件收尾后按新结构核对重写。此外 2.3① 经核实**已满足**（搜索栏已是 `SearchInput className="flex-1 min-w-0"` 行 163-164），可划掉。

### 2.1 关键文件

| 文件 | 角色 |
|---|---|
| `src/react/components/Hub/SearchPane.tsx` | Search 页壳层（视图切换 + keep-alive） |
| `src/react/components/Hub/search/LiteratureSearchPage.tsx` | 文献搜索主视图 |
| `src/react/components/Hub/JournalSearchDashboard.tsx` | 期刊搜索视图 |
| `addon/content/chat/react/leadero-hub.css` | Hub 域 CSS |
| `addon/content/chat/react/leadero-tokens.css` | 全局 token |

### 2.2 原型结构

```
搜索栏（输入 + 搜索按钮）
来源 chip 行（库内 / OpenAlex / Semantic Scholar / Crossref / arXiv / PubMed）
  + 右轨「显示高级筛选 ▾」+ 「清空」
高级筛选行内展开面板（注释说明，未绘制展开态）

seg 切换（文献 / 期刊）
结果卡列表：
  - 结果卡 = 标题 + meta 标签行 + 摘要 + 操作按钮
  - 库内 = 描边圆角卡 + 相似度
  - 外部 = 左边框 accent 卡（选中左红 / 已导入左绿）
  - 底部「加载更多（剩余 N 条）」
```

### 2.3 差异项与改动

#### ① 搜索栏布局

**现状**：`SearchPane.tsx` 不直接渲染搜索栏，搜索栏在 `LiteratureSearchPage.tsx` 内部。需要确认其布局是否为输入框 + 按钮同行。

**原型**：
```css
.searchbar { display: flex; gap: var(--s2); margin-bottom: var(--s4); }
.searchbar .input { flex: 1; }
```
输入框弹性伸展，搜索按钮固定宽度 32px。

**改动方向**：确认 `LiteratureSearchPage.tsx` 的搜索栏容器是否为 `flex` 布局，输入框是否 `flex: 1`。如果不是，改为：
```tsx
<div className="flex gap-[var(--space-2)] mb-[var(--space-4)]">
  <SearchInput className="flex-1 min-w-0" ... />
  <Button size="default" className="h-[var(--row-height-md)]">搜索</Button>
</div>
```

---

#### ② 来源 chip 行

**现状**：需要确认 `LiteratureSearchPage.tsx` 是否有来源多选 chip 行。

**原型**：
```css
.filter-row { display: flex; align-items: center; gap: var(--s2); margin-bottom: var(--space-4); flex-wrap: wrap; }
.chip {
  font-size: 12px; color: var(--text-2); padding: 2px 8px;
  min-height: 24px; display: inline-flex; align-items: center;
  border-radius: var(--r-btn); cursor: pointer;
  border: 1px solid var(--line); background: none;
  font-family: inherit;
}
.chip.on { background: var(--fill-primary); color: var(--background); border-color: var(--fill-primary); }
```

**改动方向**：如果真机用 ToggleGroup/Pill 做来源筛选，确认：
- chip 高度是否为 24px（原型 `.chip` min-height）
- 选中态是否为 ink 实底白字（原型 `.chip.on`）
- chip 间距是否为 8px（`var(--s2)`）

---

#### ③ 结果卡结构

**现状**：需要确认 `LiteratureSearchPage.tsx` 的结果卡 JSX 结构。

**原型**：
```css
.result { padding: var(--s3) 0; }
.result + .result { border-top: 1px solid var(--line); }
.result-title { font-size: 14px; font-weight: 500; color: var(--ink-strong); }
.result-meta { font-size: 11px; color: var(--text-3); display: flex; gap: var(--s2); margin-top: 3px; flex-wrap: wrap; }
.result-abs {
  font-family: var(--serif); font-size: 13.5px; color: var(--text-2);
  margin-top: var(--s2); line-height: 1.65; max-width: 68ch;
}
```

**改动方向**：
- 结果卡之间用 `border-t` + `py-[var(--space-3)]` 分隔，不要用卡片容器（原型无盒分节）
- 标题用 `text-sm font-medium`（13px/500），摘要用 Newsreader 衬线 `text-base leading-normal`
- meta 行用 `text-2xs text-tertiary`，tag 之间用 `·` 分隔

---

#### ④ 视图切换 seg

**现状**：`SearchPane.tsx` 行 65 用 `TabBar variant="pill"`。

**原型**：
```css
.seg { display: inline-flex; gap: 2px; background: var(--hover); border-radius: var(--r-btn); padding: 3px; }
.seg-item { font-family: inherit; font-size: 14px; color: var(--text-2); border: none; background: none;
  padding: 5px 12px; border-radius: 6px; cursor: pointer; }
.seg-item.on { background: #fff; color: var(--ink); font-weight: 500; box-shadow: inset 0 0 0 1px var(--line); }
```

**改动方向**：确认 Base UI 的 pill TabBar 是否已经与原型 `.seg` 对齐。如果 Base UI 的 pill 自带背景/圆角/选中态与原型一致，则无需改动；如果有差异（如选中态是品牌色底而非白底+边框），需在 `leadero-hub.css` 加覆盖。

---

## 3. Following 页（`FollowingPane`）

### 3.1 关键文件

| 文件 | 角色 |
|---|---|
| `src/react/components/Hub/FollowingPane.tsx` | Following 页主组件 |
| `src/react/components/Hub/following/TrackingEventsSection.tsx` | 事件流节 |
| `src/react/components/Hub/following/TrackedEntitiesSection.tsx` | 追踪对象节 |
| `src/react/components/Hub/CronManagerPanel.tsx` | 定时检查节 |
| `addon/content/chat/react/leadero-hub.css` | Hub 域 CSS |
| `addon/content/chat/react/leadero-tokens.css` | 全局 token |

### 3.2 原型结构

```
领域节（overline + 计数）
  领域行：avatar 两字母 + 名称 + meta 行（频率·上次挖掘日期·上次运行 N 天前·实体数）
    + 状态（色点 + 文字：已超期/健康/未关注）+ 关注开关
  无盒分节，行间 border-top 分隔

追踪对象节（overline + 计数 + 「+ 添加」按钮）
  子分组 overline（学者 · 3 / 作品 · 9）
  追踪对象行：名称 + meta + 操作按钮（立即检查 / 暂停 / 删除）
  无盒分节

定时检查节（overline + 总开关）
  cron 行：名称 + meta（每天 09:00 · 下次 09:00）+ cron 表达式输入框
    + 立即运行图标钮 + 编辑图标钮

事件流节（overline + 计数 + 筛选 chip 两组 + 全部已读按钮）
  事件行：色点 + 标题 + meta + 操作按钮
  底部「加载更多」
```

### 3.3 差异项与改动

#### ① 领域行 meta 四段式

**现状**：`FollowingPane.tsx` 行 184–221 已经实现了四段式 meta（频率、上次挖掘、运行 ago、实体数），与原型一致。

**原型**：
```html
<div class="row-meta">每日 · 上次挖掘 2026-08-12 · 上次运行 <b>9 天前</b> · 142 个实体</div>
```

**结论**：此节**已对齐**，无需改动。只需确认：
- `formatDate(d.last_mining_at)` 输出格式与原型一致（`YYYY-MM-DD`）
- 超期判断逻辑正确（`daysSince > freqDays`）

---

#### ② 追踪对象分组

**现状**：需要确认 `TrackedEntitiesSection.tsx` 是否有 `学者 · 3`、`作品 · 9` 这样的子分组 overline。

**原型**：
```html
<div class="overline" style="font-size:10px; margin-bottom:6px;">学者 · 3</div>
<div class="overline" style="font-size:10px; margin:var(--s4) 0 6px;">作品 · 9</div>
```

**改动方向**：如果真机没有子分组，而是把所有追踪对象混在一个列表里，需要：
- 在 `TrackedEntitiesSection.tsx` 里按 `kind` 字段分组
- 每组前面加一个 sub-overline：`<div className="overline" style="font-size:10px; margin-bottom:6px;">{getString(kindLabel)} · {count}</div>`
- 组与组之间加 `mt-[var(--space-4)]`

---

#### ③ 事件流筛选 chip

**现状**：需要确认 `TrackingEventsSection.tsx` 是否有两组筛选 chip（重要度 + 读态）。

**原型**：
```html
<span class="chips" style="display:inline-flex">
  <button class="chip on">全部</button><button class="chip">高</button><button class="chip">中</button><button class="chip">低</button>
</span>
<span style="width:var(--s3)"></span>
<span class="chips" style="display:inline-flex">
  <button class="chip on">全部</button><button class="chip">未读</button><button class="chip">已读</button>
</span>
```

**改动方向**：如果真机用 Dropdown/Select 做筛选，确认是否需要改成 chip 行（与 Home 页 filter chip 同语言）。如果已经是 chip/ToggleGroup，确认：
- chip 高度 24px
- 选中态 ink 实底白字
- 两组 chip 之间间距 12px（`var(--s3)`）

---

#### ④ Cron 行操作按钮

**现状**：`CronManagerPanel.tsx` 渲染的 cron 行需要确认是否有「立即运行」和「编辑」图标按钮。

**原型**：
```html
<div class="cron-row">
  <span class="grow"><span class="row-title">晨间文献速递</span><div class="row-meta">每天 09:00 · 下次 09:00</div></span>
  <input class="input mono" style="width:130px;height:26px;font-size:11px" value="0 9 * * 1-5">
  <button class="icon-btn sm">▶</button>
  <button class="icon-btn sm">✎</button>
</div>
```

**改动方向**：确认真机 cron 行是否有这两个图标按钮。如果没有，需要补上：
- `size="sm"` 的 icon button（28×28）
- 图标用 `PlayIconSvg` / `PencilIconSvg`
- tooltip 用 `data-tip` 或 Base UI 的 tooltip 属性

---

## 4. Settings 页（`SettingsPane`）

### 4.1 关键文件

| 文件 | 角色 |
|---|---|
| `src/react/components/Hub/SettingsPane.tsx` | Settings 页壳层（左导航 + 右内容 keep-alive） |
| `src/react/components/Hub/settings/settingsRegistry.tsx` | 导航分组 + section 渲染器注册表 |
| `addon/content/chat/react/leadero-hub.css` | Hub 域 CSS |
| `addon/content/chat/react/leadero-tokens.css` | 全局 token |

### 4.2 原型结构

```
设置双栏布局（左 rail 172px / 右内容 1fr，gap 32px）

左导航 rail（7 组）：
  模型：AI 模型
  功能：对话 / 翻译·研究·学术脑
  PDF 处理：解析器·下载·Sci-Hub
  自动化：自动分析·扫描·MCP·快捷键
  扩展：Agent·工具·提示词模板
  数据与安全：API Keys·备份·安全
  界面与系统：高级·关于

右内容区（以 ai-models 为例）：
  页面标题「AI 模型」
  ├─ 全局参数 overline
  │   ├─ 视觉分析（开关）
  │   ├─ 工具并发数（输入 3）
  │   └─ 最大迭代次数（输入 100）
  ├─ 模型服务 overline + 「+ 添加模型」按钮
  │   ├─ Provider 折叠卡（ModelScope · openai）
  │   │   ├─ API Key 掩码行（••••••••f4a2 + 显示/复制 + ✓ 已保存）
  │   │   ├─ 「模型 · 3」overline
  │   │   └─ 模型行（deepseek-v3 / qwen-max / glm-4.7）+ caps badge
  │   └─ Provider 折叠卡（本地推理 · 127.0.0.1:8080）
  └─ 功能映射 overline
      ├─ 对话模型（Select）
      ├─ 翻译模型（Select）
      ├─ Agent 模型（Select）
      ├─ 视觉分析模型（Select）
      └─ 嵌入模型（Select）
```

### 4.3 差异项与改动

#### ① 左导航 rail 宽度

**现状**：`SettingsPane.tsx` 用 `SidebarMenuButton variant="lean"` 渲染左导航，宽度由组件内部决定。

**原型**：
```css
.set-rail { display: flex; flex-direction: column; gap: 1px; position: sticky; top: 0; }
.set-rail .set-group { font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-3); padding: var(--s4) var(--s2) var(--s1); }
```

**改动方向**：
- 确认 `.hub-settings-nav` 的宽度。原型未固定宽度，但内容区是 `172px`（见 `.settings-layout { grid-template-columns: 172px 1fr; gap: var(--s8); }`）
- 如果真机左导航过宽或过窄，在 `leadero-hub.css` 加宽度约束：
```css
.leadero-root .hub-settings-nav {
  width: 172px;
  flex-shrink: 0;
}
```

---

#### ② 右内容区标题

**现状**：需要确认各 section 渲染器内部是否有页面级标题（如「AI 模型」）。

**原型**：
```html
<div class="display-title" style="margin-bottom:var(--s6)">AI 模型</div>
```

**改动方向**：如果各 section 组件没有统一的页面标题，确认是否需要加。标题样式：
```css
.leadero-root .hub-settings-title {
  font: var(--ui-font-display);
  font-size: var(--text-xl);   /* 20px */
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.01em;
  margin-bottom: var(--space-6);
}
```

---

#### ③ 模型服务 Provider 折叠卡

**现状**：需要确认真机 Provider 卡片的 head 序是否与原型一致。

**原型**：
```
chevron（折叠指示）→ 名称·adapter 后缀 → 状态点+文字 → 删除图标钮 → chevron
```

**改动方向**：
- 如果真机 head 顺序不同（如删除钮在状态前面），调整 `settingsRegistry` 或对应 section 渲染器的 JSX 顺序
- 确认 body 内 API Key 行、模型列表、caps badge 的样式与原型一致

---

#### ④ 功能映射 Select

**现状**：需要确认功能映射区的 Select 是否与原型 `.sel` 对齐。

**原型**：
```css
.sel { font-family: inherit; font-size: 14px; color: var(--ink); height: 28px; padding: 0 10px 0 12px;
  border: 1px solid var(--line); border-radius: var(--r-btn); background: transparent; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: space-between; gap: 10px; min-width: 148px; }
```

**改动方向**：~~Base UI Select 高度默认可能是 32px（`h-8`），原型是 28px（`mini-input`）。如果要对齐~~ **已裁决（#3）：取 28px 照原型**。分界规则同步立法：**对话框/表单输入 = 32px（h-8 输入基线，08-24 已裁）；页面行内紧凑控件（Select / mini input）= 28px**——两档并存合法，新控件按场景选档。在 `leadero-hub.css` 加覆盖：
```css
.leadero-root .hub-settings-content .sel,
.leadero-root .hub-settings-content [data-slot="select-trigger"] {
  height: 28px;
  font-size: var(--text-base);
  padding: 0 10px 0 12px;
}
```
- 确认 `「无」` 选项的文字颜色为 `text-tertiary`（占位态）

---

## 5. 跨页共性改动

以下改动对所有页面生效，不局限于某一页。

### 5.1 内容区 max-width（已在 Home 页任务 ① 定义；裁决 #1 = 980px）

```css
.leadero-root .hub-content {
  max-width: 980px;
  margin-inline: auto;
}
```

需要全宽的页面（如图谱页）在各自 pane 上加 `max-w-none`。

### 5.1b 页面水平留白（裁决 #2：新增 `--space-10: 40px`）

- `leadero-tokens.css` spacing 刻度新增 `--space-10: 40px`（刻度真源从「止于 space-8」扩展；注释同步）
- `--page-content-padding` 现值 `var(--space-6)`（24px）是否改指 `var(--space-10)`：**是**——原型 `.page` 水平 padding 即 s10；各 pane 已消费该变量的地方随之获得 40px 留白（改动集中在一个 token 定义，无需逐页改）
- `check-spacing-conventions.cjs` 若有刻度上限断言（§22.1 size clamps），同步把 40px 纳入合法刻度

---

### 5.2 Section 节奏统一（已在 Home 页任务 ② 定义）

建议所有页面统一使用 `SECTION_STYLE`：
```tsx
const SECTION_STYLE =
  "border-t border-[var(--hub-hairline)] py-[var(--space-6)] first:border-t-0 first:pt-0";
```

如果某些页面（如 Search 结果卡）已有独立的节间距体系，可以保留，但建议新建页面专属常量，避免直接裸写 `py-6`。

---

### 5.3 网格去响应式（已在 Home 页任务 ③ 定义；裁决 #4）

原则：所有 Hub 页面网格取消响应式断点，写死列数。这是因为前提已经声明「不考虑移动端」，且**用户已裁决接受窄桌面窗口的挤压**（半屏 Hub 约 600px 宽时 4 列每列约 140px，为已知接受项，不设断点）。

---

### 5.4 行高统一（已在 Home 页任务 ④ 定义）

原则：所有 Hub 页面的行元素统一 `min-h-[var(--row-height-md)]`（48px），除非有特殊理由使用 56px 或 36px。

---

### 5.5 字体：正文启用 Newsreader（已在 Home 页任务 ⑤ 定义）

原则：各页的正文/描述/摘要区域启用 `--ui-font-body`（Newsreader），UI 控件/标签/数值保持 `--ui-font-meta`（无衬线）。

如果某页没有长正文需求（如 Search 结果卡摘要、Following 事件流），可以跳过此项。

---

## 6. 实施顺序与验收

| 顺序 | 任务 | 预期效果 | 改动量 |
|:---:|---|---|---|
| 1 | 跨页共性改动（5.1–5.5） | 所有页面立刻向原型靠拢 60% | CSS ~30 行 + TSX ~20 处 |
| 2 | Home 页专项（1.2） | 细节打磨 | CSS ~15 行 + TSX ~10 处 |
| 3 | Search 页专项（2.3） | 搜索页对齐 | 待确认后估计 |
| 4 | Following 页专项（3.3） | 关注页对齐 | 待确认后估计 |
| 5 | Settings 页专项（4.3） | 设置页对齐 | 待确认后估计 |

**验收方法**：每完成一个页面，打开 `docs/redesign-prototype.html` 对应 `id`，逐项对照：
- 布局容器（max-width、padding）
- 节间距（border + py）
- 网格列数
- 行高
- 字体
- 组件微观行为

---

## 7. 附录：原型关键值速查

| 原型 token | 真机等价 token | 值 |
|---|---|---|
| `--s6` | `--space-6` | 24px |
| `--s8` | `--space-8` | 32px |
| `--s10` | `--space-10`（裁决 #2 新增立法） | 40px |
| `--line-strong` | `--hub-hairline` / `--border-strong` | `oklch(0.869 0.005 56.366)` |
| `--row-height` | `--row-height-md` | 48px |
| `--brand` | `--leadero-brand` | `#b5343a` |
| `--ui-font-body` | 同左 | `400 var(--text-md)/1.6 Newsreader, Georgia, serif` |
| `--ink` / `--ink-strong` | 原型自有（生成自真机 `--primary` / `--text-primary`） | `oklch(0.216…)` / `oklch(0.147…)` |

> 注：真机 token 已于 2026-08-25 脱钩批整体更名（`--fill-*` → `--text-*/--border-*/--surface-*` 等），本文档内引用的 `--fill-*` 均为原型侧 token 或历史名，执行时以真机新名为准（映射见脱钩批记录）。

---

*文档生成时间：2026-08-25*

---

## 8. 实施状态（2026-08-25 当日更新）

| 批次 | 内容 | 状态 |
|---|---|---|
| 批 A | 跨页安全项：max-width 980（1.2①/5.1）、--space-10 立法 + page-content-padding 24→40px（5.1b） | ✅ 已落地（守卫实查无需改——RULE 3 只管 clamp 消费） |
| 批 B | Home 专项 1.2①–⑥ | ✅ 全部落地。⑤ 落法修正：hub-home-prose 作用域类会被行内显式 font 类覆盖（方案原 CSS 无效），改为直接替换四处目标文本的 font 类；1.3 防御覆盖未落地（HomePane 零 type badge 消费，按定案走守卫路线） |
| 批 C | Following 专项（第 3 章） | ✅ 调查后零改动——四项全部已对齐（kind 分组已有；ToggleGroup filter = 原型 chip 的立法形态，24px/黑底白字/wrap；Cron 行立即运行+编辑按钮已有；meta 四段式已有） |
| 批 C | Settings 专项（第 4 章） | ②③零改动（hub-settings-view-title 已升 display 级；Provider head 序一致）；④ Select 28px ✅ 已落地（含分界规则注释）；①导航宽度悬置：保持 208px（08-19 消跳动立法优先），改 172 待用户复核 |
| 批 D | Search 专项（第 2 章） | ⏸ 待 rebase——LiteratureSearchPage 并行重构已收尾，需按新结构重写本章；2.3① 已核实满足（SearchInput 已 flex-1） |
| — | 5.2/5.4/5.5 推广（SECTION_STYLE/行高/衬线正文推广到其他页） | ⏸ 有意悬置——等 Home 页真机验证节奏后再推广 |

验证：vitest 777 全绿；全部守卫绿；完整 build 全链通过；部署产物（.scaffold/build）已核对与源同步（tw.css md5 一致、新 token/规则齐全）。待真机复验：节间 49px 节奏、两侧 40px 留白、980px 限宽、衬线正文、窄窗 4 列、Select 28px、明暗双套。
