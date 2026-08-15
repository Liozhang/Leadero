# CSS/样式级联审计 — 2026-08-15

三路并行审计（孤儿 TSX 类 / 死 CSS 规则 / ThemeScope·data-slot·级联冲突）+ Base UI 属性核对。
**已修复项见 git log（data-slot 缺失、token 桥接挤压、focus 双指示器、portal token 失联、孤儿类补齐等）。**

## 1. 死 CSS 规则（~75 个类族，15 个文件）— ✅ 已于同日清理

全部删除（含 companion `:hover`/modifier 规则与专属注释），共 17 个文件、-586 行。
复核记录：
- 删除后对 src/ 全量 grep：0 残留消费者；
- 多选择器规则仅摘除死选择器（`.lens-loading/.lens-placeholder` 存活、`.lens-empty` 摘除；
  markdown 的 `input[type="checkbox"]` 存活、`.leadero-checkbox` 摘除）；
- 纠正了执行 agent 的一处反向误删：`.font-color-red`（活，RunErrorDisplay 使用）被删、
  `.font-color-primary`（死）被留——已对调；
- `leadero-theme-fallback.css` 暗色块中 `leadero-brain-force-tooltip/-toolbar`（PaperGraph 使用）保留。

| 文件 | 已删类族 |
| --- | --- |
| leadero-brain-concept.css | brain-seed-count/chip-row/digest-options、extraction-progress-fill、detail-no-relations |
| leadero-brain-graph.css | brain-graph-toolbar、force-legend(-item/-dot)、seed-section/row/search-input |
| leadero-brain.css | progress-fill、cta-area、section-label、network-list(-item/-label)、error-banner-custom、lens-empty、lens-load-error、action-error(-dismiss) |
| leadero-homepage.css | header-divider、homepage-footer、recent-chats* 整族（8 条） |
| leadero-hub.css | tracking-dashboard/header(-title)、semantic-dashboard、leadero-slider |
| leadero-input.css | custom-instructions-chip(-label/-remove)/editor/input、slash-menu-group-label |
| leadero-layout.css | pb-2、font-color-primary/secondary/tertiary/green/orange、line-through、content-transition |
| leadero-markdown.css | leadero-checkbox |
| leadero-research-dash.css | badge-compact、stage-progress-fill、report-empty/error、status-badge(-completed/-failed/-other)、hypothesis* 整族（~15 条） |
| leadero-shared.css | stat-value/brand/blue/green/purple/label/change(+positive/negative/neutral)、btn-size-icon |
| leadero-sidebar.css | translate-panel-retry/copy、recommend-category-empty、variant-ghost |
| leadero-theme-fallback.css | discovery-force-* 整族（5 条） |
| leadero-thread.css | thread-search-icon、thread-list-item(-actions) |
| leadero-timeline.css | system-error |
| leadero-tool-display.css | tool-result-image-card(-badge/-info/-name/-meta)、image-loading |
| leadero-usage.css | mom-up/down/flat |
| leadero-utilities.css | settings-overlay-panel、thread-overlay-panel、thread-view:focus-visible |

另：shadcn-style.css 约 325/421 条 `cn-*` 规则无消费者（未采纳的库表面，vendored，可不清理）。
死规则中的 `--accent-red-strong` 等引用如被删除，check-tokens 的 "never referenced" 列表会相应变化。

## 2. 手写 input/textarea 皮肤被 cn-input/cn-textarea 压制（Tier 4）

tw.css 中 cn-* 规则无层且注入顺序在后，同特异性 (0,2,0) 时后者胜。以下规则的
padding/border/background/font-size/color 声明全部无效（仅 cn-* 未声明的属性存活）：

- leadero-cards.css `.search-bar-input`（SearchBar.tsx:96）
- leadero-sidebar.css `.sidebar-search-input`（SessionSearch.tsx:45）、`.sidebar-jump-input`（SessionPane.tsx:511）、`.translate-panel-lang-input`
- leadero-hub-home.css `.hub-taskcontext-input`（+ :focus 与 cn-input ring 冲突）
- leadero-brain.css `.leadero-brain-search-input`
- leadero-input.css `.chat-input`（Textarea：border/padding 死）
- leadero-hub.css `.hub-cron-input`（font-size/background/color 死）、`.hub-graph-filter-keyword`
- leadero-cards.css `.grill-card-textarea`（background 死）

修复方向（三选一）：皮肤类加 `.leadero-root ` 前缀已存在，可提升为
`.leadero-root .cn-input.xxx` 复合选择器；或把皮肤声明移入 `@layer`；或用 TSX `!` 修饰符。

## 3. 中低优先级遗留

- ConfirmButton `danger` 类无规则（BrainConceptsTab.tsx:377；仅 batch-action-btn.danger 存在）→ 建议 variant="destructive"
- `.discovery-form-dialog`（3 个消费点）无 CSS 规则，注释引用已过时
- `cn-rtl-flip`（breadcrumb/sidebar）零规则，RTL 镜像意图未实现
- SessionPane `.batch-action-btn.small`、DragDropOverlay `.drag-drop-count`、
  Semantic `.semantic-duplicate-confidence`/`-id-sep`、CrossLink `.common-no-results` 等中等孤儿类未补样式
- shadcn-style.css `.cn-checkbox-aria`(data-selected) / `.cn-combobox-item-aria`(data-focused) 属性名过期（无害，兄弟规则已覆盖）
- Tooltip 有意 portal 到 document.body（文档化的取舍，Hub 内为灰色）

## 4. 约定沉淀（防止复发）

1. 任何渲染 `<button>/<input>/<textarea>/<select>` 的组件**必须**设 `data-slot`，
   否则 leadero-layout.css XUL reset（无层，0,2,1）剥掉 padding/border/background，
   且恒胜 @layer utilities 中的变体类。
2. 手写 CSS 全部无层，**恒胜** Tailwind 工具类；给原语传 className 时如需覆盖
   cn-*/手写皮肤，用 `!` 修饰符（如 `w-auto!`、`max-w-lg!`）。
3. `@theme inline` 下覆盖 `--color-*` 语义名无效，必须覆盖底层变量；浮层在
   `.leadero-portal-layer`（子树兄弟），需波及浮层时用类选择器双路覆盖
   （见 HubShellV2 `hub-surface-scope`）。
4. Base UI 状态属性以 node_modules 实际发射为准（Tabs→data-active，
   Menu/Select/Combobox Item→data-highlighted，Combobox 另有 data-selected）。
