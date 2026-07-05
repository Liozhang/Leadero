# Leadero 设计迁移第一波 — Token 基础设施 + 纯 CSS 速赢 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **本任务为纯 CSS/视觉迁移,无单元测试** — TDD 步骤适配为"改 CSS → `npm run build:react` 验证构建(含 check-css-scope)→ commit";视觉验证集中在 Task 7 一次性 GUI 核对。

**Goal:** 把融合后的 design-preview 参考稿的"学术文雅"基调迁移到 leadero 实际插件代码——引入系统衬线 display 字体 + 克制学术红品牌色 + 关键页面卡片化/视觉精致度,全程零组件结构改动、零后端依赖。

**Architecture:** 结构迁移 + 色相映射。布局/字号直接用 design-preview;颜色映射到 Zotero 变量 + `--accent-blue` alpha 体系 + 新 `--leadero-brand`;字体用系统衬线栈(不引入 webfont)。所有改动 scoped 在 `.leadero-root`,自动适配 Zotero 明暗主题。品牌色 B 方案:`--leadero-brand` 仅用于标题/品牌/强调,交互仍走 `--accent-blue`。

**Tech Stack:** CSS(leadero React UI tokens)+ webpack(`npm run build:react` 打包进 reactBundle.js)+ Zotero 7/8/9(明暗主题适配)。

---

## Context

`design-preview/design-preview-all.html` 已作为目标参考稿(前序工作)。本轮起迁移到 leadero 实际代码。整体迁移分 4 阶段,本 plan 只覆盖**第一波(阶段 0 token 基础设施 + 阶段 1 纯 CSS 速赢)** —— 低风险速赢,立即让 leadero 长出学术基调。后续波次(组件小调 / 后端依赖项)另写 plan。

**品牌色决策(用户已选 B)**:引入 `--leadero-brand: #a83a3f`(克制学术红),仅用于"身份锚点"(一级标题/品牌/强调数字),交互按钮/链接继续 `--accent-blue`。

**关键事实(已 Explore 核对)**:
- leadero-tokens.css 主块 21-297,暗色块 302-346;无 `--font-display`、无 `--leadero-brand`;`--font-sans` 在行 31
- `.leadero-form-input:focus` **已存在**(shared.css:586-589,带 ring),本波跳过 focus ring 项
- `.leadero-stat-card`(shared.css:431-475)是 shared,影响 Brain/Usage/ReadingTime **3 dashboard 12 处**
- `.leadero-user-row` 用 `align-items: flex-end`(agent.css:30-36),user 气泡**右对齐**,右上角收窄语义正确
- `.lit-search-input` 双 class `leadero-form-input lit-search-input`(LiteratureSearchDashboard.tsx:327),focus 已继承
- `.lit-result-card` 无 box-sizing(leadero 无全局规则),border 占位需先加 `box-sizing: border-box`
- assistant 无 bubble 容器(model-response:177-178 空规则),Chat 气泡只改 user
- semantic-result-similarity 被 SearchTab(249)+ SimilarTab(66)共用,一处改覆盖两 tab
- **明暗主题决策**:leadero 现有暗色机制是 `@media (prefers-color-scheme: dark)`(tokens.css:302,JS 完全不监听 Zotero 主题)。本波 `--leadero-brand` 暗色 override **沿用此机制**(与 `--accent-*` 暗色完全一致),**不引入新机制、不改 JS/接口** —— 严守"仅迁移视觉、不改核心功能/接口"。Zotero 设独立主题(非跟随系统)时自定义 token 不跟随,是 leadero **现有**限制,本波不修复(超出纯 CSS 范围)
- **页面覆盖**:全 9 个 React 页面(Chat/Brain/Discovery/Research/Usage/Tracking/Semantic/Literature/Pipeline)的标题都迁移,Preferences 除外(XUL,不在本波)

## File Structure

| 文件 | 改动类型 | 责任 |
|---|---|---|
| `addon/content/chat/react/leadero-tokens.css` | 新增 token | `--font-display` + `--leadero-brand` 色族 + 暗色 override |
| `addon/content/chat/react/leadero-shared.css` | 改 stat-card | 卡片容器化 + display 大数字 + primary brand 色 |
| `addon/content/chat/react/leadero-brain.css` | 改标题 + 加 L3 | nav/content 标题衬线+brand;补 L3 level token |
| `addon/content/chat/react/leadero-timeline.css` | 改 user 气泡 | 不对称圆角(右上收窄) |
| `addon/content/chat/react/leadero-semantic.css` | 改结果项 | 卡片化 border + hover shadow + score mono |
| `addon/content/chat/react/leadero-literature-search.css` | 改 result card | box-sizing + selected/imported 左 border accent |
| `addon/content/chat/react/discovery-dashboard.css` | 改标题 | header-title/section-heading 衬线+brand |
| `addon/content/chat/react/leadero-research-dash.css` | 改标题 | nav-header/report-question 衬线+brand |
| `addon/content/chat/react/leadero-usage.css` | 改标题 | content-header h2 衬线 |
| `addon/content/chat/react/leadero-tracking.css` | 改标题 | tracking-header-title 衬线+brand |
| `addon/content/chat/react/leadero-pipeline.css` | 改标题 | editor-title/detail-title 衬线+brand |

**不改任何 .tsx**(BrainOverview.tsx 的 stat 结构已满足,只需 CSS)。

---

## Task 1: Token 基础设施(font-display + leadero-brand + 暗色 override)

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css`(行 32 后 / 行 276 后 / 行 344 后)

- [ ] **Step 1: 加 `--font-display`(行 32 后,紧邻 `--font-mono`)**

定位 anchor:行 31-32 的 `--font-sans` / `--font-mono` 块,在 `--font-mono` 行后插入:

```css
--font-display: Georgia, "Times New Roman", "Songti SC", "Noto Serif CJK SC", serif;
```

- [ ] **Step 2: 加 `--leadero-brand` 色族(行 276 后,紧邻 `--accent-purple-bg`)**

定位 anchor:行 275-276 的 `--accent-purple` / `--accent-purple-bg`,在其后插入:

```css

/* ── Leadero brand (学术识别色,仅用于标题/品牌/强调;交互仍走 accent-blue) ── */
--leadero-brand: #a83a3f;
--leadero-brand-dark: #8a2f33;
--leadero-brand-faint: rgba(168, 58, 63, 0.03);
--leadero-brand-subtle: rgba(168, 58, 63, 0.06);
--leadero-brand-bg: rgba(168, 58, 63, 0.08);
--leadero-brand-light: rgba(168, 58, 63, 0.12);
```

- [ ] **Step 3: 加暗色 brand override(行 344 后,暗色块内、闭括号 `}` 前)**

定位 anchor:行 302-346 的 `@media (prefers-color-scheme: dark) { .leadero-root { ... } }`,在块内最后一个 override(`--accent-blue-dark: #4fc3f7;` 行 344)后、闭括号前插入:

```css

/* ── Brand 暗色:提亮主色、加深 alpha 占比(参照 accent 暗色策略)── */
--leadero-brand: #e8a3a7;
--leadero-brand-bg: rgba(232, 163, 167, 0.18);
--leadero-brand-light: rgba(232, 163, 167, 0.22);
```

- [ ] **Step 4: 验证构建**

Run: `npm run build:react`
Expected: webpack 编译成功,无错误。(`build:react` 不跑 check-css-scope,scope 检查在 Task 7 的 `npm run build` 全流程;此处只验证语法)

- [ ] **Step 5: Commit**

```bash
git add addon/content/chat/react/leadero-tokens.css
git commit -m "🎨 style(tokens): 引入 --font-display 衬线栈 + --leadero-brand 学术红品牌色"
```

---

## Task 2: stat-card 卡片容器化 + display 大数字(shared,影响 Brain/Usage/ReadingTime)

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css`(行 431-475)

- [ ] **Step 1: 改 `.leadero-stat-card` 基础样式(行 431-440)**

把现有:
```css
.leadero-root .leadero-stat-card {
  background: transparent;
  border: none;
  border-radius: 0;
  padding: var(--space-3) 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  transition: background-color var(--transition-fast);
}
```
改为:
```css
.leadero-root .leadero-stat-card {
  background: var(--fill-senary);
  border: 1px solid var(--fill-quinary);
  border-radius: var(--radius-md);
  padding: var(--space-4);
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  transition: background-color var(--transition-fast), border-color var(--transition-fast);
}
```

- [ ] **Step 2: 改 `.stat-value` 加 display 字体(行 463-470)**

把 `font-weight: 800;` 改为 `font-weight: 700;`,并在 `font-variant-numeric: tabular-nums;` 后加 `font-family: var(--font-display);`。最终:
```css
.leadero-root .leadero-stat-card .stat-value {
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--fill-primary);
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  font-family: var(--font-display);
}
```

- [ ] **Step 3: 改 `.primary` 背景为 brand-bg(行 442-445)**

把 `.leadero-stat-card.primary` 的 `background: var(--accent-blue-bg);` 改为 `background: var(--leadero-brand-bg);`(其余 padding/radius 保留)。

- [ ] **Step 4: 新增 primary stat-value 用 brand 色(行 445 后,`.primary` 规则块内或紧随其后)**

新增规则:
```css
.leadero-root .leadero-stat-card.primary .stat-value {
  color: var(--leadero-brand);
}
```

- [ ] **Step 5: Commit**

```bash
git add addon/content/chat/react/leadero-shared.css
git commit -m "🎨 style(shared): stat-card 卡片容器化 + 衬线大数字 + primary 品牌色"
```

---

## Task 3: 全页面标题衬线 + 品牌色(覆盖全部 9 个 React 页面,Preferences 除外)

**Files:** leadero-homepage.css、leadero-sidebar.css、leadero-brain.css、discovery/discovery-dashboard.css、discovery/discovery-entity.css、discovery/discovery-domain-card.css、leadero-research-dash.css、leadero-usage.css、leadero-tracking.css、leadero-semantic.css、leadero-literature-search.css、leadero-pipeline.css、leadero-shared.css

**规则**:
- **页面主标题 / nav 标题 / onboarding 问候**:加 `font-family: var(--font-display);` + `color: var(--leadero-brand);`
- **次级标题(content/section/card/report h1-h2/empty)**:只加 `font-family: var(--font-display);`(保持原色 fill-primary/secondary 可读)
- 所有 selector 在 `.leadero-root` scope 下,不引入新明暗机制(见 Context)

- [ ] **Step 1: Chat 页面**
- `.leadero-greeting`(leadero-homepage.css:129):font-display + brand 色
- `.sidebar-title`(leadero-sidebar.css:10):font-display + brand 色

- [ ] **Step 2: Brain 页面**
- `.brain-nav-header`(leadero-brain.css:67-74):font-display + brand 色(`color: var(--accent-blue)` → `var(--leadero-brand)`)
- `.brain-content-header h2`(行 144-149):font-display
- `.brain-graph-title-row h2`(行 373):font-display

- [ ] **Step 3: Discovery 页面**
- `.discovery-header-title`(discovery/discovery-dashboard.css:28-35):font-display + brand 色
- `.discovery-section-heading`(同文件:80-85):font-display
- `.discovery-entity-detail-header`(discovery/discovery-entity.css:206):font-display
- `.discovery-evidence-header`(同文件:361):font-display
- `.discovery-domain-card-header`(discovery/discovery-domain-card.css:26):font-display

- [ ] **Step 4: Research 页面**
- `.research-dash-nav-header span`(leadero-research-dash.css:44-49):font-display + brand 色
- `.research-dash-report-question`(行 276-281):font-display
- `.research-dash-report-content h1`(行 335):font-display
- `.research-dash-report-content h2`(行 341):font-display

- [ ] **Step 5: Usage 页面**
- `.usage-content-header h2`(leadero-usage.css:35-40):font-display(Usage 无独立 nav 品牌标题)

- [ ] **Step 6: Tracking 页面**
- `.tracking-header-title`(leadero-tracking.css:36-45):font-display + brand 色

- [ ] **Step 7: Semantic 页面**
- `.semantic-onboarding-title`(leadero-semantic.css:228):font-display + brand 色
- `.semantic-results-header`(行 138):font-display

- [ ] **Step 8: Literature 页面**
- `.lit-results-header`(leadero-literature-search.css:102):font-display
- `.lit-result-title`(行 203):font-display

- [ ] **Step 9: Pipeline 页面**
- `.pipeline-editor-title`(leadero-pipeline.css:308-313):font-display + brand 色
- `.pipeline-detail-title`(行 400-404):font-display

- [ ] **Step 10: 通用 empty state(跨页面复用)**
- `.leadero-empty-title`(leadero-shared.css:397-402):font-display(保持 fill-secondary 色)

- [ ] **Step 11: Commit**

```bash
git add addon/content/chat/react/leadero-homepage.css addon/content/chat/react/leadero-sidebar.css addon/content/chat/react/leadero-brain.css addon/content/chat/react/discovery/discovery-dashboard.css addon/content/chat/react/discovery/discovery-entity.css addon/content/chat/react/discovery/discovery-domain-card.css addon/content/chat/react/leadero-research-dash.css addon/content/chat/react/leadero-usage.css addon/content/chat/react/leadero-tracking.css addon/content/chat/react/leadero-semantic.css addon/content/chat/react/leadero-literature-search.css addon/content/chat/react/leadero-pipeline.css addon/content/chat/react/leadero-shared.css
git commit -m "🎨 style(dashboards): 全 9 页面标题用衬线 display 字体 + nav/onboarding 主标题上学术红品牌色"
```

---

## Task 4: Brain L3 level token + Chat user 气泡不对称圆角

**Files:**
- Modify: `leadero-brain.css`(行 27 后)、`leadero-timeline.css`(行 120-130)

- [ ] **Step 1: 补 Brain L3 token(leadero-brain.css 行 27 后)**

定位 anchor:行 25-27 的 `--brain-level-L1/L2/L4` 块,在 L4 行(行 27)后插入:
```css
--brain-level-L3-bg: var(--accent-blue-medium);  --brain-level-L3-text: var(--accent-blue-intense);
```

- [ ] **Step 2: 改 user 气泡 border-radius(leadero-timeline.css 行 120-130)**

把 `.leadero-user-request` 的 `border-radius: var(--radius-lg);` 改为:
```css
border-radius: var(--radius-lg) var(--radius-sm) var(--radius-lg) var(--radius-lg);
/* 四值:top-left top-right bottom-right bottom-left → 右上角收窄,指向右对齐的用户侧 */
```
(不改动该规则块的其他属性;assistant `.leadero-model-response` 行 177-178 空规则,不动)

- [ ] **Step 3: Commit**

```bash
git add addon/content/chat/react/leadero-brain.css addon/content/chat/react/leadero-timeline.css
git commit -m "🎨 style(brain,chat): 补 L3 level token + user 气泡右上角不对称圆角"
```

---

## Task 5: Semantic 结果卡片化 + score mono

**Files:**
- Modify: `addon/content/chat/react/leadero-semantic.css`(行 150-164, 196-200)

- [ ] **Step 1: 改 `.semantic-result-item`(行 150-160)** 加 border + 浅化背景

在现有规则内:`background: var(--fill-quinary);` → `background: var(--fill-senary);`,并加 `border: 1px solid var(--fill-quinary);`。最终该规则块含:
```css
.leadero-root .semantic-result-item {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-2-5);
  border: 1px solid var(--fill-quinary);
  border-radius: var(--radius-md);
  cursor: pointer;
  background: var(--fill-senary);
  transition: background-color 0.15s ease, box-shadow 0.15s ease;
}
```

- [ ] **Step 2: 改 `:hover`(行 162-164)** 加 shadow

```css
.leadero-root .semantic-result-item:hover {
  background-color: var(--accent-blue-bg);
  box-shadow: var(--shadow-sm);
}
```

- [ ] **Step 3: 改 `.semantic-result-similarity`(行 196-200)** 加 mono

在现有规则内加 `font-family: var(--font-mono);`(覆盖 SearchTab + SimilarTab 两 tab 共用 selector)。

- [ ] **Step 4: Commit**

```bash
git add addon/content/chat/react/leadero-semantic.css
git commit -m "🎨 style(semantic): 结果项卡片化(border+hover shadow) + 相似度 score mono 字体"
```

---

## Task 6: Literature selected/imported 左 border accent + box-sizing

**Files:**
- Modify: `addon/content/chat/react/leadero-literature-search.css`(行 159-176)

- [ ] **Step 1: 改默认 `.lit-result-card`(行 159-164)** 加 box-sizing + 透明左 border 占位

在现有规则内加 `box-sizing: border-box;` 和 `border-left: 3px solid transparent;`:
```css
.leadero-root .lit-result-card {
  box-sizing: border-box;
  background: var(--fill-primary);
  border-radius: var(--radius-md);
  border-left: 3px solid transparent;
  padding: var(--space-3) var(--space-4);
  transition: background 0.15s, border-left-color 0.15s;
}
```

- [ ] **Step 2: 改 `.selected`(行 170-172)** 左 border 上 accent-blue

```css
.leadero-root .lit-result-card.selected {
  background: var(--accent-blue-bg);
  border-left-color: var(--accent-blue);
}
```

- [ ] **Step 3: 改 `.imported`(行 174-176)** 左 border 上 accent-green

```css
.leadero-root .lit-result-card.imported {
  background: var(--accent-green-bg);
  border-left-color: var(--accent-green);
}
```

(lit-search-input focus 已由 `.leadero-form-input:focus` 继承,无需改动)

- [ ] **Step 4: Commit**

```bash
git add addon/content/chat/react/leadero-literature-search.css
git commit -m "🎨 style(literature): result card 加 box-sizing + selected/imported 左 border accent"
```

---

## Task 7: 构建 + 部署 + GUI 验证

**Files:** 无(验证任务)

- [ ] **Step 1: 全量构建(含 check-css-scope + tsc + webpack)**

Run: `npm run build`
Expected: 全流程通过 — `check-css-scope.cjs`(确认新 CSS 都在 `.leadero-root` scope)、`tsc --noEmit`、`build:react` webpack 均无错误。

- [ ] **Step 2: 部署到 Zotero profile**

Run: `npm run restart`(= `node scripts/deploy.js`)
Expected: 复制 `.scaffold/build/addon → profile/extensions/leadero@leadero.dev/`,无错误。

- [ ] **Step 3: GUI 视觉验证清单(用户重启 Zotero 后核对)**

打开 leadero 各页面,逐项确认:

| 页面 | 预期 |
|---|---|
| Brain / Discovery / Research / Tracking / Pipeline 左侧 nav | 标题**衬线体 + 学术红色** |
| Brain / Discovery / Research / Usage / Pipeline content 标题 | **衬线体**(原色 fill-primary) |
| Brain Overview 4 张 stats 卡 | **有边框 + 阴影 + 衬线大数字**;首张 primary 卡背景**淡红**、大数字**学术红** |
| Usage / ReadingTime stats 卡 | 同样**卡片化 + 衬线数字**(影响范围确认) |
| Semantic 搜索结果(SearchTab + SimilarTab) | 每条**有边框,hover 有阴影**;相似度数字**等宽字体** |
| Chat 用户消息气泡 | **右上角圆角收窄**(其余三角保持大圆角);assistant 气泡无变化 |
| Literature 搜索结果 | 选中**左侧蓝条**,已导入**左侧绿条**(默认态无左条但占位不偏移) |

- [ ] **Step 4: 暗色主题验证**

Zotero 切暗色模式,确认:
- nav 标题学术红变**淡粉红**(`#e8a3a7`,不刺眼)
- stats 卡片/semantic 结果边框 + 阴影可见
- user 气泡不对称圆角不变
- literature 左 border accent 在暗色下可见

- [ ] **Step 5: 回归确认**

未改的页面(Pipeline 编辑器主体 / Preferences XUL)无视觉变化。

---

## Verification(汇总)

- **构建**:`npm run build` 通过(check-css-scope + tsc + webpack 全绿)
- **部署**:`npm run restart` 成功复制到 profile
- **视觉**:Task 7 Step 3 清单 7 项全部符合预期
- **暗色**:Task 7 Step 4 暗色变体正确
- **回归**:Task 7 Step 5 未改页面无变化

## 不在第一波范围

- 涨跌指示 / stats count / subtask duration / usage 环比(阶段 3,需后端字段)
- TintedIcon 共享组件(阶段 2,Research/Tracking 第一次需要时再提)
- Chat 输入区单容器整合 / soul footer(阶段 2,组件结构改动)
- Pipeline parse preview 节点连线 / Discovery 实体图标方块(阶段 2-3)
- brand 色扩展到更多场景(active 态 / logo 等,后续波次按需)
- Crimson Pro webfont / design-preview 暖色 brand 全套(不引入)

## Execution Handoff

Plan 完成后两种执行方式:
1. **Subagent-Driven(推荐)** — 每个 task 派新 subagent,task 间审核,快速迭代(superpowers:subagent-driven-development)
2. **Inline Execution** — 当前 session 按 executing-plans 批量执行 + 检查点

> **注**:本 plan 现暂存于 plan mode 文件。批准后第一步:复制保存到 `docs/superpowers/plans/2026-07-05-leadero-design-migration-wave1.md`(项目既有 spec 路径,符合 writing-plans 规范),再按所选方式执行。
