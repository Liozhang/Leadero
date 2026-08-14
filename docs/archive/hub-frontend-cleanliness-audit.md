# Leadero Hub 前端整洁化审计报告

> 审计范围：`src/react/components/Hub/` 及 `src/react/components/` 下全部组件  
> 审计时间：2026-08-10  
> 审计方法：逐文件阅读 + 全局 grep（inline style / native element / role=button / hardcoded CSS）

---

## 1. 总览

| 区域 | 文件数 | 内联 style={} | role="button" | 原生 HTML 元素 | 硬编码 CSS |
|------|--------|--------------|--------------|----------------|-----------|
| **Hub/** | 73 | 30 | 10 | 2 range inputs | 1 处 font-size:40px |
| **Input/** | 18 | 6 | 12 | 1 textarea | 0 |
| **Sidebar/** | 14 | 10 | 9 | 0 | 0 |
| **Brain/** | 12 | 8 | 1 | 0 | 0 |
| **AgentRun/** | 8 | 1 | 0 | 0 | 0 |
| **Cards/** | 5 | 1 | 0 | 0 | 0 |
| **CrossLink/** | 3 | 0 | 2 | 0 | 0 |
| **JournalSearch/** | 4 | 3 | 0 | 0 | 0 |
| **Markdown/** | 7 | 2 | 0 | 0 | 0 |
| **MessageList/** | 3 | 0 | 2 | 0 | 0 |
| **Research/** | 10 | 1 | 1 | 0 | 0 |
| **Search/** | 2 | 0 | 2 | 0 | 0 |
| **Semantic/** | 4 | 0 | 1 | 0 | 0 |
| **ThreadListView/** | 1 | 0 | 5 | 0 | 0 |
| **Toast/** | 2 | 0 | 2 | 0 | 0 |
| **Tracking/** | 1 | 0 | 1 | 0 | 0 |
| **Usage/** | 1 | 3 | 0 | 0 | 0 |
| **ui/** | 20+ | 6 | 0 | textarea/select/input | 0 |
| **合计** | **~180** | **~71** | **~48** | **~4** | **1** |

> 说明：Hub/ 区域已在前一阶段完成深度审计，本文档将其纳入总览以便整体规划。

---

## 2. Hub/ 区域问题清单（已审计，可直接执行）

### 2.1 🔴 P0 — 必须修复

| # | 文件 | 行号 | 问题 | 修复建议 |
|---|------|------|------|----------|
| 1 | `HubMainArea.tsx` | 34 | `style={{ display: active ? "flex" : "none" }}` 控制 pane 显隐 | 改为类名切换 `className={...${active ? "" : " hidden"}}`，在 CSS 定义 `.hub-pane-slot { display: flex; }`，与 BrainPane/SearchPane/FollowingPane 的 `.hidden` 模式统一 |
| 2 | `addon/content/chat/react/leadero-hub-home.css` | 256 | `font-size: 40px`，Hub 全部 CSS 中唯一硬编码字号 | 改为 `font-size: var(--text-4xl)` 或新建 token `--home-hero-value-size` |
| 3 | `graph/GraphFilterDialog.tsx` | 573-596 | 两个原生 `<input type="range">` 实现双向滑块，代码有 `TODO` 注释 | 迁移到 Base UI Slider 范围模式（需重构 fillLeft/fillWidth 计算逻辑） |

### 2.2 🟡 P1 — 建议清理

| # | 文件 | 行号 | 当前写法 | 建议 |
|---|------|------|----------|------|
| 4 | `FollowingPane.tsx` | 123 | `style={{ margin: "var(--space-4) auto" }}` | 抽取 `.leadero-spinner--centered { margin: var(--space-4) auto; }` |
| 5 | `ResearchPane.tsx` | 70 | 同上 | 同上 |
| 6 | `GraphFilterDialog.tsx` | 571 | `style={{ left: fillLeft%, width: fillWidth% }}` | 用 CSS 变量 `--fill-left` / `--fill-width` 传递动态值 |
| 7 | `GraphFilterDialog.tsx` | 723 | `style={{ display: "flex", gap: "var(--space-2)" }}` | 用 Tailwind `flex gap-2` 或语义类 |
| 8 | `GraphPane.tsx` | 549 | `style={{ alignSelf: "flex-start" }}` | 用 Tailwind `self-start` |

### 2.3 🟢 P2 — 可接受（保留）

| # | 文件 | 行号 | 说明 |
|---|------|------|------|
| 9 | `UnifiedGraphCanvas.tsx` | 503 | `<g role="button">` — SVG 图谱节点交互，标准模式 |
| 10 | `ApiKeyInput.tsx` | 162 | `div[role="button"]` — 注释说明"HTML 不允许 button 嵌套 button"，有键盘事件 |
| 11 | `UnifiedGraphCanvas.tsx` / `CanvasGraphCanvas.tsx` | 390 / 677 | tooltip 定位内联样式 — 运行时动态计算 |
| 12 | `UnifiedGraphCanvas.tsx` | 512/518/530/543/555 | SVG 节点描边/光标样式 — 动态 per-node，已 memo 优化 |
| 13 | `MethodSelector.tsx` | 54/72 | `style={{ background: iconColor }}` — 4 个方法各有颜色 |
| 14 | `GraphPane.tsx` | 670 | 图例色块 `borderTopColor/borderTopStyle` — 动态 per-edge-type |

---

## 3. 非 Hub 区域详细问题

### 3.1 Input/ — 高密度 role=button（建议 P1）

| 文件 | 行号 | 数量 | 说明 |
|------|------|------|------|
| `Toolbar.tsx` | 218, 237, 263, 279, 312, 345, 382, 415 | 8 | 下拉菜单中 agents/tools/templates 选项全是 div[role="button"] |
| `SlashMenu.tsx` | 133 | 6 | 每个命令选项都是 div[role="button"] |
| `ItemPicker.tsx` | 150, 189 | 2 | backdrop + 每个选项 |
| `ChatInput.tsx` | 428 | 1 | slash hint 关闭按钮 |
| `QuoteChip.tsx` | 57 | 1 | 引用 chip 导航 |

**根因：** 手写 `div[role="button"]` + `tabIndex` + `onKeyDown` 成为复制粘贴模式。

**建议：**
- 提取 `components/Input/MenuItemButton.tsx` 统一封装
- 或评估迁移到 Base UI Menu / Listbox 组件

---

### 3.2 Sidebar/ — 内联样式 + role=button

**内联样式：**

| 文件 | 行号 | 写法 | 建议 |
|------|------|------|------|
| `SessionList.tsx` | 340-344 | `style={{ height, position: "relative", width: "100%" }}` | 虚拟列表容器，可抽 `.session-virtualizer` |
| `SessionList.tsx` | 352-358 / 371-377 | `style={{ position: "absolute", top, left, width, transform }}` | 虚拟行定位，合理但可抽 `.session-virtual-row` |
| `SessionList.tsx` | 123 | `style={{ position: "relative" }}` | 可抽类 |
| `SessionList.tsx` | 140 | `style={{ position: "absolute", left: 0, right: 0, top: "100%" }}` | operation hint |
| `SessionList.tsx` | 63 | `style={{ width: `${60 + (index % 3) * 15}%` }}` | skeleton 宽度 |
| `ChatPane.tsx` | 206 | `style={{ width: "80%" }}` | shimmer 骨架 |
| `ChatPane.tsx` | 210 | `style={{ width: "60%" }}` | shimmer 骨架 |
| `ChatPane.tsx` | 214 | `style={{ width: "70%" }}` | shimmer 骨架 |

**role=button：**

| 文件 | 数量 | 说明 |
|------|------|------|
| `SessionItem.tsx` | 3 | 行本身 + 删除按钮 + pin 图标 |
| `SessionPane.tsx` | 3 | soul dropdown + agent selector |
| `SessionSearch.tsx` | 1 | 清除按钮 |
| `ThreadListView.tsx` | 5 | 会话列表交互 |

---

### 3.3 Brain/ — 旧组件内联样式较多

| 文件 | 行号 | 写法 | 建议 |
|------|------|------|------|
| `ForceGraph.tsx` | 276 | `style={{ cursor: ... }}` | 可抽 `.brain-force-node { cursor: grab; }` + `.is-dragging { cursor: grabbing; }` |
| `ForceGraph.tsx` | 291 | `style={{ pointerEvents, userSelect, fill }}` | 节点标签，可抽 CSS 类 |
| `ForceGraph.tsx` | 304 | `style={{ left, top }}` | tooltip 定位，合理 |
| `ForceGraph.tsx` | 321, 327 | `style={{ background: getTypeColor() }}` | legend 色块，可抽 CSS 变量映射 |
| `PaperGraph.tsx` | 371-373 | `style={{ background: linear-gradient(...) }}` | 年份渐变条 |
| `PaperGraph.tsx` | 379-383 | `style={{ color: accentBlue/Red/Gray() }}` | 边例文字颜色 |
| `Brain/tabs/BrainOverview.tsx` | 123 | `style={{ width: `${pct}%` }}` | 进度条宽度 |
| `Brain/panels/ExtractionPanel.tsx` | 226 | `style={{ width: `${(progress.done / progress.total) * 100}%` }}` | 进度条宽度 |

> 说明：Brain/ 区域整体是 Hub 重构前的旧风格，已有 Hub 新版替代，优先级可降低。

---

### 3.4 其余区域（较轻）

| 区域 | 文件 | 行号 | 问题 | 评价 |
|------|------|------|------|------|
| **AgentRun/** | `ToolCallDisplay/DiffDisplay.tsx` | 159, 161 | `style={{ backgroundColor }}` — diff 色块 | 颜色来自数据，合理 |
| **Cards/** | `GrillCard.tsx` | 169 | `style={{ transform, transition }}` — chevron 旋转 | 可抽 `.grill-card-chevron` CSS |
| **CrossLink/** | `RecommendCategory.tsx` | 37 | div[role="button"] 手风琴 | 有键盘事件，模式一致 |
| **CrossLink/** | `RecommendItem.tsx` | 26 | div[role="button"] 可点击项 | 同上 |
| **JournalSearch/** | `JournalListItem.tsx` | 45, 50 | `style={{ color: getQuartileColor() }}` | 颜色来自数据，可抽 CSS 变量 |
| **JournalSearch/** | `JournalMetricCard.tsx` | 122, 146, 167 | 同上 | 同上 |
| **Markdown/** | `blocks/CollapsibleBlock.tsx` | 38 | `style={expanded ? undefined : { maxHeight }}` | 运行时计算，合理 |
| **Markdown/** | `components.tsx` | 101 | `style={{ cursor: href ? 'pointer' : undefined }}` | 可用 CSS `a:hover` |
| **MessageList/** | `MessageList.tsx` | 233, 333 | role=button | 回底按钮 + 消息操作 |
| **Research/** | `EmptyResearchState.tsx` | 19 | SVG `style={{ opacity: 0.4 }}` | 合理 |
| **Research/** | `TaskCard.tsx` | 81 | role=button | 标准模式 |
| **Search/** | `SearchBar.tsx` | 135 | role=button | 合理 |
| **Search/** | `SearchResults.tsx` | 54 | role=button | 合理 |
| **Semantic/** | `ResultItem.tsx` | 46 | role=button | 合理 |
| **ThreadListView/** | `ThreadListView.tsx` | 172, 196, 228, 231, 268, 284 | role=button | 会话列表交互 |
| **Toast/** | `ToastItem.tsx` | 51, 66 | role=button | 关闭 + 操作 |
| **Tracking/** | `TargetList.tsx` | 162 | role=button | 合理 |
| **Usage/** | `UsageDashboard.tsx` | 590, 578, 660, 787 | 进度条/颜色内联 | 动态数据驱动 |

---

## 4. 共性模式总结

### 4.1 div[role="button"] 蔓延（48 处）

**根因：** 项目早期没有统一的可点击组件封装，手写 `div[role="button"]` + `tabIndex` + `onKeyDown` 成为复制粘贴模式。

**建议统一方案：**
1. 提取 `components/ui/InteractiveDiv.tsx`（或 `Clickable.tsx`）封装：
   - `role="button"`
   - `tabIndex={0}`
   - `onKeyDown` Enter/Space 处理
   - 可选 `disabled` 态
2. 或在 `components/ui/` 下新增 `MenuItemButton` 专门服务菜单场景

### 4.2 内联样式用于动态值（71 处）

**合理场景（约 40 处）：**
- tooltip 定位（Brain、Hub 两套图谱）
- 虚拟列表行定位（SessionList）
- 进度条宽度（BrainOverview, StageCard）
- 动态颜色（diff swatch, journal quartile）

**可优化场景（约 31 处）：**
- ChatPane shimmer 宽度
- GrillCard chevron 旋转
- HubMainArea display 切换
- FollowingPane/ResearchPane spinner margin

---

## 5. 优先级路线图

### Phase 1 — 快速 wins（1-2 天）

| 优先级 | 改造项 | 预计影响 |
|--------|--------|----------|
| P0 | HubMainArea.tsx keep-alive 显隐统一为 `.hidden` | 1 处，消除与子组件模式不一致 |
| P0 | leadero-hub-home.css font-size: 40px → 变量 | 1 处，唯一硬编码字号 |
| P0 | FollowingPane + ResearchPane spinner margin 抽类 | 2 处，复用 `.leadero-spinner--centered` |
| P1 | GraphPane.tsx self-start 抽类 | 1 处 |
| P1 | GraphFilterDialog footer flex 抽类 | 1 处 |

### Phase 2 — Input/Sidebar 统一（2-3 天）

| 优先级 | 改造项 | 预计影响 |
|--------|--------|----------|
| P1 | 提取 `MenuItemButton` 封装 Toolbar/SlashMenu 的 role=button | 减少 14 处重复 |
| P1 | ChatPane shimmer 宽度抽 CSS 变量 | 3 处 |
| P1 | SessionList 虚拟列表包装器抽类 | 5 处内联样式 |
| P1 | GrillCard chevron 抽 CSS | 1 处 |

### Phase 3 — 原生元素迁移（3-5 天）

| 优先级 | 改造项 | 预计影响 |
|--------|--------|----------|
| P0 | GraphFilterDialog 原生 range → Base UI Slider | 已有 TODO，需重构 fill 计算 |
| P1 | 评估 Toolbar/SlashMenu 迁移到 Base UI Menu | 中高风险，需测试 focus trap |

### Phase 4 — Brain 旧组件（可选，收益低）

| 优先级 | 改造项 | 预计影响 |
|--------|--------|----------|
| P2 | Brain/ForceGraph + PaperGraph 内联样式抽类 | 8 处，已有 Hub 新版替代 |
| P2 | BrainOverview + ExtractionPanel 进度条抽类 | 2 处 |

---

## 6. 健康度基线（修复后目标）

| 检查项 | 当前值 | 目标值 |
|--------|--------|--------|
| 内联 style={}（非动态场景） | ~31 | < 10 |
| div[role="button"]（无封装） | ~38 | 0（全部走封装组件） |
| 原生 HTML 表单元素 | ~4 | 0（Hub 已达标） |
| 硬编码 CSS 值 | 1 | 0 |

---

## 7. 附录：已确认无需修复的场景

以下场景在审计中判定为**合理保留**，不纳入改造范围：

1. **tooltip 定位内联样式** — 运行时动态计算，无法预定义 CSS 类
2. **虚拟列表行定位** — 需要动态 top/height，内联样式是标准做法
3. **动态颜色值**（diff swatch、journal quartile）— 颜色来自数据，可后续考虑 CSS 变量映射但非紧急
4. **SVG 节点交互属性** — `<g role="button">` 在 SVG 领域是标准模式
5. **ApiKeyInput div[role="button"]** — 有注释说明"HTML 不允许 button 嵌套 button"的规避原因

---

*文档维护：ZCode*  
*对应代码版本：feat/baseui-reui-tailwind-migration 分支*
