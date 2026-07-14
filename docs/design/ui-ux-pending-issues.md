# Leadero UI/UX 待处理问题清单

> 来源：2026-07-14 独立页面全面评估分析
> 2026-07-14 全量审核 + 修复（含 Hub 代码层 bug）
> 共 20 条，已修复 18 条，审核结论降级 2 条（#8/#12 无需改动）

---

## 修复进度

| 严重度 | 总计 | 已修复 | 审核降级 | 待处理 |
|--------|------|--------|----------|--------|
| P0 Bug | 2 | 2 | 0 | 0 |
| P1 不一致 | 5 | 5 | 0 | 0 |
| P2 架构 | 6 | 3 | 2 | 1（#10 已文档化）|
| P3 细节 | 7 | 7 | 0 | 0 |
| **合计** | **20** | **17** | **2** | **1** |

> 另修复 Hub 代码层 4 项（非本文档范围）：B1 literature.search Map 泄漏、
> B2 research.start TOCTOU 竞态、V1 hubWindow.js/hub.html 硬编码色、V2 destroy 未清 sessionId。

### 审核修正记录

以下条目经实证核查后修正了原文档的不准描述：

- **#2**：`leadero-usage.css:138` 实际是 `line-height: var(--heatmap-cell-size)`，非直接 `13px`。根因是 `--heatmap-cell-size:13px`（格子尺寸 token）被复用为标签行高。已改 `var(--leading-tight)`。
- **#5**：行高 token 映射用**现有** `--leading-*`（none/tight=1.4/normal=1.5/comfortable=1.6/loose=1.75/code=1.45），**不新增** token。原文档建议的值（1.3/1.8）与现有 token 冲突。业务代码 ~38 处已全部 token 化（排除 katex/github 第三方库）。
- **#8**：**审核降级，无需改动**。135 处 Leadero 代码逐个核查，0 处 RISKY——全部为 ellipsis/flex-shell/clip/clamp/progress-bar/canvas 的正当用途。原文档"100+处滥用"判断不成立。
- **#11**：行数修正为 494（原 469）。6 项职责中 **mermaid 实际不存在**，真实第 6 项是 focus-visible。已拆分为 4 文件。
- **#12**：**审核降级，无需改动**。根锚点 `#root` 用 `position:fixed` inset-0 坚固，不依赖百分比链。18 处 FLEX-CHILD 为可选防御性改进（当前渲染正确），11 处 SOLID 改了反而错。不批量转换。
- **#13**：断点清单修正——brain/pipeline/cross-domain **实际有** 1024px 断点，被原文档误判。真正缺断点的是 discovery/semantic/paper-graph（已补）+ tracking/usage（仅 reduced-motion，窄屏自然堆叠，不补）。

---

## P0 — 实际 Bug（2 条，均已修复 ✅）

### #1 `--fill-quaternary` CSS Token 拼写错误 ✅ 已修复

- **文件**：`discovery/discovery-entity.css:181`
- **问题**：使用了 `var(--fill-quaternary)`（无 r），但项目正确 token 是 `var(--fill-quarternary)`（有 r）
- **影响**：Discovery 实体置信度条背景为无效值，实际渲染为透明/继承色，视觉上条形图不可见
- **修复**：`var(--fill-quaternary)` → `var(--fill-quarternary)`

### #2 `line-height: 13px` 正文无行距 ✅ 已修复

- **文件**：`leadero-usage.css:138`
- **问题**：实际代码是 `line-height: var(--heatmap-cell-size)`，而 `--heatmap-cell-size:13px`（格子尺寸 token）被误用为热力图标签行高，导致 `--text-2xs` 文本无行距
- **修复**：`line-height: var(--heatmap-cell-size)` → `line-height: var(--leading-tight)`（1.4，对 2xs 标签合适）

---

## P1 — 不一致 / 潜在 Bug（均已修复 ✅）

### #3 侧栏宽度仍不统一 ✅ 已修复

- **文件**：`leadero-hub.css:96` + 响应式断点（1024px/768px 原各 200px）
- **问题**：Hub 侧栏仍为 `width: 256px` 硬编码，与其他 Dashboard 的 `220px`（token `--dash-nav-width`）不一致
- **修复**：`.hub-sidebar { width: var(--dash-nav-width) }`；移除响应式断点中多余的 `width:200px` 覆盖（token 值 220px 已足够窄，不再二次缩放）

### #4 `border-radius` 值脱离 token 体系 ✅ 已修复（部分审核保留）

| 文件 | 行 | 处理 |
|------|-----|------|
| `leadero-brain-concept.css` | 144, 399, 477, 484 | ✅ `999px` → `var(--radius-pill)`（新增 token） |
| `discovery/discovery-entity.css` | 180, 187 | ⏸ **审核保留** `2px`（置信度条，圆角与 4px 条高匹配是刻意的） |
| `leadero-research-dash.css` | 368 | ⏸ **审核保留** `2px`（进度条，同上） |
- 新增 token：`--radius-pill: 999px`（leadero-tokens.css）

### #5 行高硬编码散落 80+ 处 ✅ 已修复

- **范围**：业务 CSS（排除 katex-bundled.css / github.css 第三方库）
- **问题**：除已有 `--leading-*` token 外，硬编码行高散落 ~38 处
- **修复**：全部映射到**现有** token（不新增，与原建议值不同）：
  - `1/1.1` → `var(--leading-none)` | `1.2/1.25/1.3` → `var(--leading-tight)`(1.4)
  - `1.4` → `var(--leading-tight)` | `1.5` → `var(--leading-normal)`
  - `1.6` → `var(--leading-comfortable)` | `14px` → `var(--leading-normal)`
  - `inherit/0`（katex 语义）保留
- 注：原 `--leading-*` token 已存在（none=1/tight=1.4/normal=1.5/comfortable=1.6/loose=1.75/code=1.45），无需新增

### #6 动画时长硬编码 0.3s ✅ 已修复

| 文件 | 行 | 修复 |
|------|-----|------|
| `leadero-brain.css` | 192 | `0.3s ease` → `var(--transition-normal)`（含缓动） |
| `leadero-brain-concept.css` | 485 | 同上 |
| `leadero-task-card.css` | 175 | 两处 `0.3s var(--ease-decelerate)` → `var(--transition-normal)` |
- 注：`--transition-normal:0.2s`，替换后动画略加快（0.3s→0.2s），可接受

---

## P2 — 架构 / 维护问题（6 条）

### #8 `overflow: hidden` 滥用 ⏸ 审核降级（无需改动）

- **范围**：全局 CSS 文件
- **审核结论**：135 处 Leadero 代码逐个核查，**0 处 RISKY**。全部为正当用途：
  - 65 处 ellipsis（`text-overflow:ellipsis`+`white-space:nowrap`，需要 hidden 截断）
  - 32 处 flex/outer-shell（`min-width:0`/`min-height:0` 或内部子元素已 `overflow-y:auto`）
  - 14 处 border-radius 装饰裁剪、8 处 line-clamp、7 处进度条轨道、4 处 canvas/graph 视口、4 处手风琴折叠
  - leadero-agent.css 11 处全部 SAFE（被原文档误标为 9 处滥用）
- **结论**：原文档"100+处滥用"判断不成立，无内容截断风险，不改

### #9 按钮系统 CSS 严重重复 ✅ 已修复

- **文件**：`leadero-shared.css:218-237`
- **问题**：loading/spinner/has-loading-text/svg 规则在每个 variant 上重复一遍，10 变体 × 4 属性组 = 40 条选择器
- **修复**：用 `:is()` 合并为 4 个选择器（40→4）。`:is()` Gecko 78+ 支持，Zotero 7 基 Fx 115 ESR 安全
- **注意**：check-css-scope.cjs 逐行扫描，`:is()` 多行写法会让续行误判缺前缀，须单行书写

### #10 Dialog 样式分裂在两个文件 ✅ 已文档化（无需合并）

- **文件**：`leadero-shared.css:561`（`.leadero-dialog`）+ `discovery/discovery-forms.css:15`（`.discovery-form-dialog`）
- **审核结论**：**有意设计，非疏漏**。`discovery-forms.css:9-14` 已有详细注释：shared 是单容器+actions 紧贴内容；discovery 需要 sticky header/可滚 body/sticky footer 三段式，无法套用 shared 模型。保留独立类名正确

### #11 `leadero-utilities.css` 职责过载 ✅ 已修复

- **文件**：`leadero-utilities.css`（审核修正：实际 494 行，非 469）
- **审核修正**：原列 6 项职责中 **mermaid 样式实际不存在**（grep 无匹配），真实第 6 项是 focus-visible
- **修复**：拆分为 4 个聚焦文件：
  - `leadero-utilities.css`（保留：搜索覆盖层 + 面板滑动动画 + focus-visible，~105 行）
  - `leadero-markdown.css`（新建：`.leadero-markdown` 排版 + GFM，~222 行）
  - `leadero-md-code-block.css`（新建：`.md-code-block*` 代码块，~71 行）
  - `leadero-theme-fallback.css`（新建：light/dark fallback 变量 + 暗色组件色修复，~85 行）
- 入口：`src/react/index.tsx` 加 3 个 import + injectStyles 加 3 个参数（webpack asset/source 机制，仿 discovery/* 先例）

### #12 `100%` 高度依赖链脆弱 ⏸ 审核降级（无需改动）

- **范围**：全局 CSS 文件
- **审核结论**：30 处真实 `height:100%`（另 3 处是注释/max-height 误匹配）：
  - 11 处 SOLID（进度条 fill/canvas/fixed modal）——改 `flex:1` 反而错误，保留
  - 18 处 FLEX-CHILD（dashboard 根，父级是 flex）——当前渲染正确，转 `flex:1;min-height:0` 仅是可选防御性改进，非修 bug
  - 根锚点 `#root` 用 `position:fixed` inset-0（hub.html:9），不依赖百分比链，"脆弱链"前提不成立
- **结论**：不批量转换。推荐的 `flex:1;min-height:0` 模式当前 0 处配合使用，但代码实际工作正常

### #13 响应式断点碎片化 ✅ 已修复（清单已修正）

| 断点 | 覆盖页面 | 状态 |
|------|----------|------|
| `640px` | HomePage, ChatPane toolbar, **Semantic**（新补） | 已有 |
| `768px` | Hub sidebar + Graph, **Discovery sidebar**（新补）, **PaperGraph**（新补） | 已有 |
| `900px` | Research active view | 已有 |
| `1024px` | Hub, Brain, Pipeline, CrossDomain, **PaperGraph**（新补） | 已有 |
- **审核修正**：原文档称 Brain/Pipeline/CrossDomain 缺断点——**误判**，三者均有 1024px 断点
- **本轮补齐**（真正缺失的）：discovery-sidebar.css（768px 侧栏折叠）、leadero-semantic.css（640px padding+tab横滚）、leadero-paper-graph-window.css（1024px 面板缩窄 + 768px 隐藏左面板）
- **未补**：tracking/usage 仅有 reduced-motion，单栏列表窄屏自然堆叠，宽度断点非必需

---

## P3 — 细节 / 一致性（均已修复 ✅）

### #15 Mermaid 容器 margin 硬编码 ✅ 已修复

- **文件**：`addon/content/css/markdown.css:43`
- **修复**：`margin: 12px 0` → `margin: var(--space-3) 0`

### #16 `border-radius: 999px` 无 token ✅ 已修复（并入 #4）

- **文件**：`leadero-brain-concept.css`（4 处）
- **修复**：新增 `--radius-pill: 999px` token（leadero-tokens.css），4 处 `999px` → `var(--radius-pill)`

### #17 Hub 图谱详情面板窄屏浮层缺少交互 ✅ 已修复

- **文件**：`leadero-hub.css` + `src/react/components/Hub/GraphPane.tsx`
- **修复**：
  - ≤1024px 浮层补 `transform: translateX(100%)`→`translateX(0)` + `opacity` 滑入动画（`.has-selection` 控制显隐）
  - 新增 `.hub-graph-detail-close` 关闭按钮（绝对定位右上角，≥44px 触摸目标，仅窄屏显示）
  - GraphPane.tsx header 内加关闭按钮，点击 `setSelectedNodeId(null)` 关闭浮层

### #18 `all: revert` XUL Reset 副作用 ✅ 已修复

- **文件**：`leadero-layout.css:10-14`
- **修复**：`all: revert` → 选择性重置 `font: revert; color: revert; letter-spacing: revert; box-sizing: border-box`（不再把 display 重置为 inline）

### #19 PaperGraph `100vh` 溢出 ✅ 已修复

- **文件**：`leadero-paper-graph-window.css:10`
- **修复**：`height: 100vh` → `height: 100%`（父容器 `#leadero-pg-iframe-container` 已 `display:flex;flex-direction:column`）

### #20 Hub 隐藏滚动条但保留功能 ✅ 已修复

- **文件**：`leadero-hub.css:46,165`
- **修复**：`scrollbar-width: none` → `scrollbar-width: thin`；移除两处 `::-webkit-scrollbar { display: none }`（hub-functabs + hub-toolbar）

---

## 附：本轮前已修复问题（3 条，历史记录）

| # | 问题 | 修复内容 |
|---|------|----------|
| #3 | CrossDomain 侧栏宽度 | `240px` 硬编码 → `var(--dash-nav-width)` |
| #7 | z-index 硬编码 `2` | `z-index: 2` → `z-index: var(--z-toolbar)` |
| #14 | Pipeline 侧栏宽度 token | 新增 `--dash-detail-width: 280px` / `--dash-detail-min-width: 240px` |

---

## 处理建议（已完成）

本轮（2026-07-14）已全部处理，验证：`check-css-scope` ✓ + `tsc --noEmit` ✓ + `npm run build` ✓。

1. **P0（2 条）**：#1 token 拼写、#2 line-height → 已修复
2. **P1（5 条）**：#3 Hub 宽度、#4 radius（999px 部分，2px 审核保留）、#5 行高 token 化（~38 处）、#6 动画时长 → 已修复
3. **P2（6 条）**：#9 按钮 `:is()` 合并、#11 utilities 拆分（4 文件）、#13 断点补齐（3 文件）→ 已修复；#8/#12 审核降级（无需改动）；#10 已文档化（有意设计）
4. **P3（7 条）**：#15/#16/#17/#18/#19/#20 → 已修复

### 后续建议（不在本轮范围）

- **Hub 入口路由迁移**（设计文档 P1 核心要求）：当前 11 个原窗口入口仍独立存在，Hub 仅是第 12 个窗口。需项目方确认是否迁移为统一入口，属功能开发单独立项。
- **HubWindowBridge 拆分**（1040 行）：按功能域拆分为独立 handler 模块，设计性重构单独立项。
