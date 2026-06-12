# Leadero 插件 UI/UX 全面评价

> 基于对 18 个 CSS 文件及核心 React 组件的深入代码分析
> 日期：2026-06-11

---

## 一、设计系统评估

### 优点

- **Token 体系完整**：`leadero-tokens.css` 定义了 7 级字号 (10px→28px)、4px 间距网格（`--space-0-5` 到 `--space-8`）、6 级圆角、5 级图标尺寸、4 级阴影层级、语义色（accent-blue/red/green/yellow）、过渡时长（0.05s/0.12s/0.2s）
- **CSS 作用域隔离**：所有选择器以 `.leadero-root` 为根，配合 `all: revert` 重置，有效应对 Zotero XUL 环境 CSS 冲突
- **过渡动画克制**：`--transition-fast: 0.12s ease` 统一缓动，按钮/卡片/面板都有一致的悬停和出现反馈
- **`color-mix()` 高阶用法**：气泡背景使用 `color-mix(in srgb, var(--fill-senary) 40%, transparent)` 实现自动暗色适配

### 问题

- **CSS 文件间职责重叠**：`leadero-shared.css` 和 `leadero-brain.css` 都定义了 `brain-btn` 系统（Ghost/Accent/Danger 三态），Discovery 又各自重新实现了相似变体——形成"每新增一个 Dashboard 就复制一套组件样式"的模式
- **硬编码值残留**：虽然 token 定义了完整的间距和字号变量，但实际 CSS 中仍有 `border-radius: 6px`、`font-size: 9px` 等硬编码值

---

## 二、CSS 架构评估

### 核心发现：Intentional Duplication

`leadero-shared.css` 的注释（第 6-7 行）明确写道：

> "These classes are duplicated here for cross-interface reuse. The originals remain in leadero-brain.css for backward compatibility."

实际重复清单：

| 组件/样式 | brain.css 位置 | shared.css 位置 | 重复度 |
|---|---|---|---|
| `.brain-btn` + Ghost/Accent/Danger | 541–605 | 14–77 | 几乎逐行相同 |
| `.brain-stat-card` | 131–170 | 144–179 | 结构相同 |
| `.brain-pagination` | 660–699 | 182–221 | 完全相同 |
| `.brain-error-banner` | 1111–1125 | 126–141 | 相同 |
| `.brain-empty` + icon/title/desc | 702–728 | 97–123 | 相同 |
| `.brain-spinner` | 1086–1094 | 86–94 | 相同 |
| `.brain-dialog-overlay` + `.brain-dialog` | 832–850 | 224–247 | 相同 |

### 影响

1. 改按钮样式需要同时修改两个文件
2. `injectStyles()` 中 shared.css（第 15 个）在 brain.css（第 16 个）**之前**注入，CSS 级联下 brain.css 的副本实际生效，shared.css 的副本是死代码——注释中的"backward compatibility"基于错误前提
3. 新增 Dashboard 时开发者倾向于从 brain.css 复制而非引用 shared.css（因为 shared.css 的 `.brain-btn-sm` 从未生效，自然无人知晓其存在）

---

## 三、暗色模式评估（修正后）

### 实际机制

Zotero 9 运行时自动注入 CSS 变量（`--fill-primary`、`--material-sidepane` 等），所有使用 `var(--fill-primary, #1a1a1a)` 的选择器自动适配暗色。

`leadero-utilities.css` 的 `@media (prefers-color-scheme: dark)` 只修复**不通过 Zotero 变量、硬编码了颜色**的选择器（如 dialog-backdrop、force-graph tooltip）。

`leadero-utilities.css` 还提供了 `.leadero-root:not(.theme-injected)` fallback，用于 standalone 窗口或 Zotero 变量不可用的场景。

### 结论

暗色系统是 **Zotero 变量注入 + CSS fallback 双层机制**，覆盖面比最初评估的更完整。但没有用户可切换的手动开关。

---

## 四、交互设计评估

### 优点

- **悬停揭示操作**（Hover-to-reveal）：消息的复制/再生/存笔记按钮仅在 hover 时出现，保持界面干净；配合 `transition` 实现淡入淡出
- **可折叠区块**：Timeline 的 ThinkingChip、ToolCall 都支持展开/收起，Chevron 图标带旋转动画
- **Toast 反馈**：操作成功/失败有 toast 提示，含 4 种语义色（info/success/warning/error）
- **Shimmer 加载态**：Agent 执行中有脉冲式 shimmer 占位
- **实时进度**：LiveProgress v2 用步骤条（thinking → tool → system）展示 Agent 内部执行阶段
- **发送按钮三态系统完善**：
  - 蓝色 `#2ea8e5` = 发送（含 glow 动画 `leadero-send-glow`）
  - 红色 `#e5534b` = 停止（Agent 执行中）
  - 橙色 `#d29922` = 引导/纠偏（含独立 glow 动画 `leadero-send-glow-steer`）
  - `.disabled` / `.ready` 子状态均有处理

### 问题

- **触屏设备无 hover fallback**：悬停揭示操作在移动端不可用，代码中未见长按显示等替代方案
- **搜索高亮 DOM 膨胀**：使用 `<mark>` 标签做搜索高亮，长消息密集匹配时 DOM 节点数量可能急剧膨胀

---

## 五、可访问性评估

### 优点

- **全局 focus-visible**：`leadero-utilities.css` line 985 定义了 `:focus-visible { outline: 2px solid var(--accent-blue); outline-offset: 2px; }`，覆盖所有元素
- **输入框 focus 处理合理**：`chat-input`、`textarea`、`input` 的 focus-visible 被移除（自有 ring 样式），避免双重轮廓
- **ARIA 属性较完整**：toolbar 有 `role="toolbar"` + `aria-label`，折叠按钮有 `aria-expanded`，源查看有 `aria-pressed`

### 问题

- **div-as-button 模式**：`AgentRunView.tsx` 第 205/320/335/338 行全部使用 `<div role="button" tabIndex={0} onClick={...} onKeyDown={...}>` 而非原生 `<button>`。虽然 ARIA + 键盘处理到位，但缺少原生 button 的 Enter/Space 自动处理、表单语义等
- **Tooltip 系统不完整**（见第六节）

---

## 六、Tooltip 系统 — 两套实现，一套死代码

### 实际状态

Leadero 存在两套独立的 Tooltip 实现：

| 系统 | 位置 | 机制 | 状态 |
|------|------|------|------|
| System A: `.leadero-tooltip` | `leadero-header.css` 262–321 | CSS 类 + wrapper + 箭头 + `@keyframes leadero-tooltip-in` | **死代码** — React 代码中 0 处引用 |
| System B: `data-tooltip` | `leadero-timeline.css` 242–262 | 纯 CSS `::after { content: attr(data-tooltip); }` + `:hover` 显示 | **功能完整** — `AgentRunView.tsx` 4 处使用 |

### System B 工作原理

```css
.leadero-action-btn::after {
  content: attr(data-tooltip);   /* CSS attr() 读取 data 属性 */
  opacity: 0;
  transition: opacity var(--transition-fast);
}
.leadero-action-btn:hover::after {
  opacity: 1;                    /* hover 时显示 tooltip */
}
```

### 结论

System B（`data-tooltip`）通过 CSS `attr()` 函数消费 `data-tooltip` 属性，操作按钮（复制/查看源码/再生/存笔记）的 tooltip **功能正常**。System A（`.leadero-tooltip`）是真正的死代码，可安全删除。

---

## 七、综合评分

| 维度 | 评分 | 说明 |
|------|------|------|
| 设计 Token | ⭐⭐⭐⭐ | 体系完善，命名清晰，`color-mix` 用法优雅 |
| CSS 架构 | ⭐⭐⭐ | Intentional duplication 可维护性差，按页面拆分导致组件重复 |
| 暗色模式 | ⭐⭐⭐ | Zotero 变量注入 + CSS fallback 双层机制完善，但无手动切换 |
| 交互反馈 | ⭐⭐⭐⭐ | 动画、过渡、toast 齐全，发送按钮三态设计优秀 |
| 可访问性 | ⭐⭐⭐ | 有全局 focus-visible，div-as-button 有完整 ARIA+键盘处理，`.leadero-tooltip` CSS 是死代码 |
| 一致性 | ⭐⭐⭐ | 各 Dashboard 样式有偏差（各自的按钮/卡片实现） |

---

## 八、优先改进建议

1. **提取通用组件 CSS**：将 `brain-btn` / `.brain-stat-card` / `.brain-pagination` / `.brain-error-banner` / `.brain-empty` / `.brain-spinner` / `.brain-dialog` 从 brain.css 中移除（shared.css 已有一份，但需先补全 shared.css 缺失项并交换加载顺序），改为单源维护
2. **清理死代码 `.leadero-tooltip`**：移除 `leadero-header.css` 262–321 行未使用的 `.leadero-tooltip` 系列 CSS（`data-tooltip` 系统功能正常，不需修改）
3. **div→button 渐进替换**：将 `role="button"` 的 div 替换为原生 `<button>`，保留现有样式
4. **扫描硬编码值**：找出所有硬编码的 `border-radius: 6px`、`font-size: 9px` 等，替换为 CSS 变量引用
5. **CSS 文件重构方向**：从"按页面拆分"改为"按组件拆分"——`leadero-buttons.css`、`leadero-cards.css`、`leadero-dialogs.css`、`leadero-forms.css` 等，各 Dashboard CSS 只做布局和主题变体

---

## 九、各界面逐一评价

### 9.1 Chat 主界面（HomePage + Header + ChatInput）

**组件**: `HomePage.tsx`、`Header.tsx`、`ChatInput.tsx`、`Toolbar.tsx`

**优点**：
- **首屏体验出色**：GlobeSpinner 动画 + tagline + 横向 action pills 布局干净，视觉焦点明确
- **输入区设计成熟**：Toolbar 与 ChatInput 合并为统一输入区域，浮动按钮（发送/停止/纠偏三态）位置直觉化
- **键盘快捷键完善**：Cmd+N 新建会话、Cmd+K 搜索，Header 组件内 `useEffect` 注册全局快捷键
- **导出功能贴心**：Header 右侧 FileDown 按钮支持 Markdown 导出，带 toast 反馈

**问题与建议**：
1. **Action card 用 `div role="button"` 而非 `<button>`**（HomePage.tsx:112）——同全局问题，建议渐进替换
2. **Reader 模式 GlobeSpinner 尺寸硬编码**（100/180）——建议用 CSS 变量或 prop 配置
3. **Header 的 div-as-button 模式**（Header.tsx:65-132）——所有按钮都是 `<div role="button">`，建议统一换成原生 `<button>` 以获得原生语义和表单行为

---

### 9.2 Brain Dashboard

**组件**: `BrainDashboard.tsx` (1225 行)，CSS `leadero-brain.css` (1333 行)

**优点**：
- **三 Tab 结构清晰**：Overview / Concepts / Insights 导航简洁，左侧 220px 侧栏布局经典
- **概念浏览器功能丰富**：卡片+表格双视图、搜索+多维筛选（domain/item/collection）、分页、批量选择/删除/导出
- **知识提取面板设计合理**：三种模式（全部/未处理/集合）+ 进度条 + 实时更新，radio 切换直观
- **网络图谱交互完整**：种子概念选择 → 生成图谱 → 节点可点击，ForceGraph 组件集成
- **详情弹窗层级清晰**：overlay → dialog → 内部关系列表可递归打开

**问题与建议**：
1. **组件过于庞大**（1225 行）：`BrainConceptsTab` 和 `BrainInsightsTab` 作为内部函数，建议提取为独立文件。当前状态难以维护和测试
2. **搜索栏控件过多横向排列**（search + domain select + item select + collection select + view toggle + checkbox）——窄窗口下会溢出。建议用响应式换行或折叠面板
3. **Insight 模式切换用按钮组而非 Tab**（brain-digest-options），与顶部 nav tab 风格不一致——建议统一为 tab 组件
4. **Card view 的 checkbox 位置**（brain-concept-card 内 .brain-insights-close 容器）——类名暗示这是"关闭"按钮的容器，实际放的是 checkbox，语义混乱
5. **分页组件与 shared.css 重复**——如前述 CSS 架构问题

---

### 9.3 Discovery Dashboard

**组件**: `DiscoveryDashboard.tsx`、`DomainList.tsx`、`DomainCreateWizard.tsx`、`DomainDetail.tsx`、`EntityCard.tsx`、`ActivityFeed.tsx`、`DomainMap.tsx`

**优点**：
- **视图路由清晰**：list → create wizard → detail，状态管理简洁（useState + view type）
- **创建向导体验好**：分步引导创建 domain，含种子关键词和种子论文选择
- **实体卡片设计有层次**：置信度指标、状态徽章（active/mining/draft/paused/archived）、脉冲动画提示 mining 状态

**问题与建议**：
1. **错误处理覆盖整个 Dashboard**（DiscoveryDashboard.tsx:107-125）——error 时渲染一个全屏错误视图，丢失了 header。建议错误信息内联显示而非替换整个视图
2. **`discRequest` 超时 8000ms 硬编码**（DiscoveryDashboard.tsx:30）——建议提取为配置常量
3. **DomainDetail 两栏布局**：左侧实体列表 + 右侧详情面板是好的信息架构，但 CSS 中 `.discovery-detail-sidebar` 宽度固定——窄窗口下内容可能被挤压
4. **Wizard 步骤指示器**（wizard-step-indicator CSS）——视觉上是进度条，但没有文字标注当前步骤，用户不知道总共有几步

---

### 9.4 Research Dashboard

**组件**: `ResearchDashboard.tsx` (382 行)、`TaskCard.tsx`、`NewResearchForm.tsx`、`ActiveResearchView.tsx`、`CompletedResearchView.tsx`

**优点**：
- **两栏布局标准**：280px 左侧导航 + flex:1 内容区，与 Brain Dashboard 布局一致
- **过滤 Tab 设计合理**：all/running/paused/completed 四态过滤，状态映射清晰
- **实时进度订阅完善**：监听 `research.progress`、`research.completed`、`research.paused`、`research.error` 四个通道，progress 事件含 phase/dimensions/sections/toolCallCount
- **通知系统有 auto-dismiss**：成功通知 3 秒自动消失，错误通知需手动关闭——区分对待是好的设计决策

**问题与建议**：
1. **`+` 按钮内联样式**（ResearchDashboard.tsx:305 `style={{ padding: '2px 8px', fontSize: 'var(--text-sm)' }}`）——建议提取为 CSS 类，保持组件无内联样式
2. **`bridge()` 函数 `any` 类型**（ResearchDashboard.tsx:28）——`const bridge = (): any => ...`，丢失了类型安全
3. **handleDelete 中冗余条件**（ResearchDashboard.tsx:249 `sessions.length > 1 ? 'empty' : 'empty'`）——三元表达式两个分支相同，是 dead code
4. **TaskCard 组件**——每个 session 卡片应显示：标题、状态、进度条（如执行中）、操作按钮（删除/恢复）。需确认 TaskCard 的信息密度是否足够

---

### 9.5 Usage Dashboard

**组件**: `UsageDashboard.tsx` (489 行)、`ReadingTimeDashboard.tsx`

**优点**：
- **GitHub 风格热力图**：年度视图 + 5 种颜色主题可切换 + 月份/星期标签，`localStorage` 持久化颜色选择
- **统计卡片网格**：4 卡片（input/output/cache/calls）布局清晰，`formatTokens` 函数做 K/M 简写
- **细分维度丰富**：model/feature/soul/item/collection 五维度切换 + 7d/30d/all 时间范围
- **分段条形图设计精巧**：input/output/cache 三色分段，`getSegments` 函数动态计算百分比
- **`React.memo` 优化**：`UsageStatsCards`、`UsageHeatmap`、`UsageBreakdown` 均用 memo 包裹

**问题与建议**：
1. **热力图月份标签用 `position: absolute` + `left: m.col * 15`**（UsageDashboard.tsx:310）——`15` 是单元格宽度的硬编码假设，如果 CSS 改变 cell 大小会导致错位。建议用 CSS Grid 或计算实际偏移
2. **SEGMENT_COLORS 硬编码**（`#1a5276`、`#85c1e9`、`#aab7b8`）——不走 CSS 变量，暗色模式下可能对比度不足
3. **SUMMARY_PALETTE 10 色**（`#2c3e50` 等）——如果 breakdown 超过 10 项会循环，且这些颜色不走 CSS 变量，暗色模式适配未知
4. **热力图 legend 的 opacity 方案**（level 1-4 用 opacity 0.25-1.0）——在深色背景上低 opacity 几乎不可见。建议改用不同明度的颜色而非 opacity
5. **ReadingTimeDashboard 缺失评价**——未读到此组件，需单独评估

---

### 9.6 Profile 窗口

**组件**: Profile 独立窗口，CSS `profileWindow.css` (236 行)

**优点**：
- **SVG 雷达图**：320×320 容器，多维度可视化，用 CSS 变量控制颜色（`--radar-data-fill`、`--radar-data-stroke`）
- **暗色模式 fallback 完整**：`@media (prefers-color-scheme: dark)` 覆盖所有自定义变量
- **分数条动画**：`profile-score-fill` 的 `transition: width 0.3s ease` 让分数条有流畅的填充动画
- **错误状态设计得体**：红色背景 + 边框 + 圆角 10px，不突兀但明确

**问题与建议**：
1. **Profile 按钮系统独立于主设计系统**——`.profile-btn` 自己定义了 border-radius:6px、padding:6px 14px，与 leadero-header.css 的按钮系统不共享。建议复用 `.brain-btn` 或统一按钮组件
2. **雷达图容器尺寸固定**（320×320）——不响应窗口大小变化。建议用 `aspect-ratio: 1` + `max-width` 替代固定像素
3. **状态栏信息密度低**——`.profile-status` 只有 `font-size: 11px` + `gap: 16px`，内容来源未明（需看组件代码），建议展示：生成时间、数据来源数量、更新周期

---

### 9.7 Preferences / Settings 窗口

**组件**: XUL + HTML 混合，CSS `preferences.css` (858 行)

**优点**：
- **完全融入 Zotero 原生风格**：用 `richlistbox`/`richlistitem`/`menulist`/`checkbox` 等 XUL 元素，视觉上与 Zotero 原生设置一致
- **可折叠分类**：`.pref-category-header` + `[collapsed]` 实现，chevron 图标指示状态
- **表单网格布局**：`.form-grid` 用 `grid-template-columns: max-content 1fr`，标签右对齐 + 控件左对齐，符合桌面应用惯例
- **Provider 标签色彩区分**：`.adapter-openai`（绿）、`.adapter-anthropic`（橙）、`.adapter-google`（蓝），一眼识别
- **Modal 系统完整**：overlay + backdrop + dialog + header/body/footer，z-index:10000 确保置顶
- **Soul 配置视图**：`.pref-soul-view-prompt` 用 monospace 字体 + pre-wrap 展示 system prompt，可读性好
- **About 卡片精致**：版本号徽章 + 功能网格 + 外部链接，信息层次清晰

**问题与建议**：
1. **XUL/HTML 元素混用风险**：CSS 同时选择 `richlistitem`、`checkbox`、`menulist`（XUL）和 `input[type="text"]`、`textarea`（HTML）。如果 Zotero 改变 XUL 元素行为，样式可能失效。建议逐步迁移到纯 HTML
2. **圆角硬编码残留**：`.list-row-delete` 和 `.pref-about-card` 用 `border-radius: 6px`，不走 `--pref-radius-*` 变量
3. **Modal backdrop 无动画**：`.modal-backdrop` 直接 `background: rgba(0,0,0,0.45)`，无 fade-in 过渡。建议加 `transition: opacity 0.15s`
4. **Feature assignment 行**（`.feature-row`）用 `order` 属性重排 flex 项——功能上可行但增加理解成本，建议按 DOM 顺序排列

---

## 十、跨界面一致性问题

| 维度 | Chat | Brain | Discovery | Research | Usage | Profile | Prefs |
|------|------|-------|-----------|----------|-------|---------|-------|
| 按钮系统 | `.leadero-header-btn` | `.brain-btn` | `.brain-btn` (复用) | `.brain-btn` (复用) | `.brain-btn` (复用) | `.profile-btn` (独立) | XUL `<button>` |
| 卡片样式 | action-card | brain-stat-card | domain-card | task-card | usage-stat-card | profile-dimension | — |
| 空状态 | — | brain-empty | brain-empty (复用) | research-dash-empty-list | usage-empty | profile-empty | list-empty |
| 加载态 | shimmer | brain-spinner | brain-spinner | brain-spinner | brain-spinner | profile-progress | — |
| 错误态 | toast | brain-error-banner | brain-error-banner | notification banner | usage-empty | profile-error | — |
| 对话框 | — | brain-dialog | discovery-dialog | — | — | — | modal-dialog |

**关键发现**：
1. **Brain 的样式被其他界面"寄生"**：Discovery、Research、Usage 都直接使用 `.brain-btn`、`.brain-spinner`、`.brain-empty` 等类名，但这些名字带有 `brain-` 前缀——语义上不属于它们
2. **Profile 完全独立**：自己定义了一套按钮/卡片/错误样式，与主设计系统无交集
3. **Preferences 用 XUL 元素**：与其他所有界面（React + HTML）的技术栈完全不同

---

## 十一、优先改进建议（更新）

### P0 — 立即可做
1. **清理 `.leadero-tooltip` 死代码**：移除 `leadero-header.css` 262–321 行
2. **修复 ResearchDashboard dead code**：`sessions.length > 1 ? 'empty' : 'empty'` 三元表达式
3. **热力图月份偏移硬编码**：`left: m.col * 15` 改为 CSS 变量或计算

### P1 — 短期重构
4. **重命名 brain-* 为 leadero-***：将 `.brain-btn` → `.leadero-btn`、`.brain-spinner` → `.leadero-spinner` 等，消除跨界面语义混乱
5. **提取 BrainDashboard 子组件**：`BrainConceptsTab` 和 `BrainInsightsTab` 提取为独立文件
6. **Profile 按钮接入主设计系统**：`.profile-btn` 改为复用 `.leadero-btn`
7. **SEGMENT_COLORS / SUMMARY_PALETTE 改用 CSS 变量**：确保暗色模式适配

### P2 — 中期优化
8. **CSS 从"按页面"改为"按组件"拆分**：`leadero-buttons.css`、`leadero-cards.css`、`leadero-dialogs.css`
9. **div→button 全局替换**：Header、HomePage、AgentRunView 中的 `role="button"` div
10. **Wizard 步骤指示器加文字**：DomainCreateWizard 显示 "Step 1/3: 基本信息" 等
11. **Preferences Modal 加 fade 动画**

---

## 十二、总体评价

Leadero 的 UI 系统在**极端受限环境**（Zotero XUL + chrome:// iframe + 不能用 `<link>` 加载 CSS）中保持了一致的视觉语言，完成度值得肯定。

**核心优势**：
- 完整的 token 体系和 Zotero 变量注入的巧思
- Chat 界面的输入区设计成熟（三态发送按钮、toolbar 集成）
- Brain Dashboard 功能完备（概念浏览、知识提取、网络图谱、Digest）
- Usage Dashboard 的 GitHub 风格热力图和五维细分设计精巧
- Preferences 完美融入 Zotero 原生风格

**最大增长空间**：
- **减少重复**：不是在每个 Dashboard 中重新发明按钮，而是在 5 个视图之间共享同一套组件样式
- **语义统一**：将 `brain-*` 前缀的通用组件重命名为 `leadero-*`
- **组件拆分**：1225 行的 BrainDashboard 应拆分为 3-4 个独立文件
- **Profile 接入主设计系统**：消除样式孤岛
