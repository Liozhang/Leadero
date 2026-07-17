# 独立页面清理计划

> 背景：`ef658c8b` 引入 `windowFactory.js` 后，10 个独立页面全部空白。
> Hub 已覆盖全部功能，独立页面为死代码。本计划彻底清理。

> **✅ 执行结果（分支 `cleanup/standalone-pages`）**：清理已完成，9 个提交，
> 删除 85 个文件（-11480 行），新增 1 个文件（literatureSearchHelpers.ts）。
> `tsc --noEmit`（两个配置）+ `webpack build` + 65 个单元测试全部通过。
>
> 实际执行中 tsc 兜底捕获了文档审核仍遗漏的 1 处错误：
> - **`Semantic/types.ts` 不能删**：保留的 SearchTab/SimilarTab/DuplicatesTab/
>   useSemanticSearchState 全部 `import './types'`。已恢复。（文档第 5c 节遗漏）
>
> 另发现文档第 1/3 节遗漏了 `addon/content/research/`（与 brain 对称，
> researchWindow.js 引用 windowFactory），执行时一并删除。
> 第 1/3 节还遗漏了 `addon/content/shared/` 删除后变空目录，已清理。

---

> **修订说明**：已根据代码库审核修正了若干错误：
> - 文件名 `LiteratureSearchBridge` → `LiteratureSearchWindowBridge`（实际文件名含 Window）
> - `researchRequest.ts` 实际路径在 `src/react/components/Research/`，非 `src/ui/research/`
> - `Brain/ForceGraph.tsx` 和 `Brain/lens/` 是 Hub 活跃依赖，**从删除清单移除**
> - 各注册点的删除计数已校正（window.ts 11 case / index.tsx 10 组件 import）
> - 补充了 menuManager ctx 菜单 `build-graph` 的连带删除
> - 第 9 节落实为"新增 HubWindowBridge.setActiveTab"方案（v2.1 确认难度=低，改 2 文件）
> - 测试文件 window-reopen-race.spec.js 保留 Chat 测试块
> - 第 5b 节 `EvidenceMapTab` 移入保留清单（CompletedResearchView 硬依赖）（v2.1）
> - 第 8a 节 `discoveryFormsCss` 必须保留（Hub GraphFilterDialog 依赖）（v2.1）
> - v2 原第 13 节（useLeaderoAPI.getBridge）**经核查为误报，已改写为澄清**：Hub iframe 走 mountDashboard（设置 `__bridge`），且 Hub 组件不使用 useLeaderoAPI
> - **v2.2 穷举核查修正**：`Research/active/`（ActiveResearchView→Hub 依赖）、`LiteratureSearch/`（Hub SearchPane 依赖）移入保留清单；`literatureSearchCss` 同步保留；i18n-flow.spec.js 的 SpiderMonkey 测试（L153-172）不依赖 brain

---

## 0. 前置提取：`enrichJournalMetrics`

`LiteratureSearchWindowBridge.ts:33` 导出 `enrichJournalMetrics`，被 `servicesInit.ts:195`（动态 import）和 `servicesInit.ts:259`（test accessor `getEnrichJournalMetrics`）使用。测试文件 `test/lit-search-metrics.spec.js` 通过 `Zotero.Leadero.testAccess.getEnrichJournalMetrics()` 间接访问，**无直接静态 import**。

**动作**：
1. 新建 `src/core/search/literatureSearchHelpers.ts`，放入 `enrichJournalMetrics` 函数（从 `src/ui/literature-search/LiteratureSearchWindowBridge.ts:33-77` 完整复制，含函数内动态 import）
2. **注意调整动态 import 路径**（文件位置变了）：
   - 原（相对 `src/ui/literature-search/`）：`../../core/data/JCRStore` / `../../core/data/CASSStore` / `../../core/data/WarningListStore`
   - 新（相对 `src/core/search/`）：`../data/JCRStore` / `../data/CASSStore` / `../data/WarningListStore`
3. 更新 `src/hooks/servicesInit.ts:195` 的 import 路径 → `"../core/search/literatureSearchHelpers"`
4. `servicesInit.ts:259` 的 test accessor 无需改动（仍从 `litSearchBridgeMod` 取）
5. `test/lit-search-metrics.spec.js` 无需改动（走 testAccess 间接访问）

> **安全性**：全仓库 grep 确认，`enrichJournalMetrics` 的源码引用点仅上述 3 处（定义 + 内部调用 L143 + servicesInit import/accessor）。无遗漏引用。

---

## 1. 删除完整目录（9 个）

```bash
rm -rf addon/content/paperGraph/
rm -rf addon/content/semantic/
rm -rf addon/content/literature-search/
rm -rf addon/content/usage/
rm -rf addon/content/discovery/
rm -rf addon/content/tracking/
rm -rf addon/content/cross-domain/
rm -rf addon/content/pipeline/
rm -rf addon/content/research/   # ⚠️ v2.3 执行补充：researchWindow.js 引用 windowFactory
```

> 注：这些 addon/content 目录对应 `src/ui/` 下被删的 Bridge/Manager，删除 addon 侧的 xhtml/js/html 窗口文件。`research/` 原文档遗漏，执行时发现 researchWindow.js 也引用 windowFactory（与 brain 对称），一并删除。

---

## 2. 删除共享基础设施

```bash
rm addon/content/shared/windowFactory.js
rmdir addon/content/shared/   # ⚠️ v2.3 执行补充：删 windowFactory 后目录变空
```

> `windowFactory.js` 是所有独立窗口的引导工厂（injectThemeVars + iframe 生命周期 + bridge 路由）。Hub 和 Chat 不走它（有自定义实现），删除安全。删除后 shared/ 目录变空，一并清理。

---

## 3. 删除 `addon/content/brain/`（整目录）

`brainWindow.js` 通过 `loadSubScript` 加载 windowFactory，`brainWindow.xhtml` 用 `<script src>` 加载 `brainWindow.js`，`brain.html` 是 iframe 内容。加载链完整（`window.ts` → `BrainWindowManager.openBrain()` → `openDialog(brainWindow.xhtml)` → `brainWindow.js` → `brain.html`）。

```bash
rm -rf addon/content/brain/
```

---

## 4. 删除 `src/ui/` — Bridge + Manager

### 4a. 整目录删除

```
src/ui/paperGraph/         （Bridge + Manager + .d.ts）
src/ui/semantic/           （Bridge + Manager + .d.ts）
src/ui/literature-search/  （Bridge + Manager + .d.ts）
src/ui/usage/              （Bridge + Manager + .d.ts）
src/ui/discovery/          （Bridge + Manager + .d.ts）
src/ui/tracking/           （Bridge + Manager + .d.ts）
src/ui/cross-domain/       （Bridge + Manager + .d.ts）
src/ui/pipeline/           （Bridge + Manager + .d.ts）
```

### 4b. 选择性删除（保留共享代码）

`src/ui/brain/`：
- 删除：`BrainWindowBridge.ts`、`.d.ts`、`BrainWindowManager.ts`、`.d.ts`
- **保留**：`brainHandlers.ts`（`HubWindowBridge.ts:21` 引用 `handleBrainMethod`）

`src/ui/research/`：
- 删除：`ResearchWindowBridge.ts`、`.d.ts`、`ResearchWindowManager.ts`、`.d.ts`
- 该目录只有这 4 个文件，**无 `researchRequest.ts`**（`researchRequest.ts` 实际在 `src/react/components/Research/`，见第 5b 节保留清单）

> **保留 `src/ui/brain/brainHandlers.ts` 的原因**：`HubWindowBridge.ts:21` 有 `import { handleBrainMethod } from '../brain/brainHandlers'`。注意 `src/core/tool/builtin/handlers/brain` 是另一个同名文件，与此无关。

---

## 5. 删除 `src/react/components/` — React 组件

### 5a. Brain/（保留 shared + tabs + hooks + panels + PaperGraph + ForceGraph + lens）

```
删除：
Brain/BrainDashboard.tsx    Brain/BrainDashboard.d.ts
```

**保留**：
- `shared.ts` + `tabs/BrainOverview.tsx` + `tabs/BrainConceptsTab.tsx` + `tabs/BrainInsightsTab.tsx` + `tabs/BrainLensTab.tsx` → Hub `BrainPane.tsx:15-18` 全部使用
- `panels/ExtractionPanel.tsx` → `BrainOverview.tsx:14` 使用
- `PaperGraph.tsx` → `Graph/PaperGraphSection.tsx:12` 使用（原生 section）
- **`ForceGraph.tsx`** → `tabs/BrainInsightsTab.tsx:4` 使用（BrainInsightsTab 被 BrainPane 使用）⚠️ **v1 误判为死代码，v2 修正保留**
- **`lens/` 整目录**（LensAggregatesBar / LensContradictionView / LensInquirySelector）→ `tabs/BrainLensTab.tsx:3-5` 使用（BrainLensTab 被 BrainPane 使用）⚠️ **v2 决定保留**

> **`BrainDashboard.tsx` 是独立页面入口**，仅被 `src/react/index.tsx:9` import（对应 `leadero-brain-init` case，第 8c 节删除）。它引用的 tabs/shared 等不受影响，因为这些文件还被 Hub/BrainPane 直接引用。

### 5b. Research/（保留共享子组件 + researchRequest.ts）

```
删除：
Research/ResearchDashboard.tsx    Research/ResearchDashboard.d.ts
```

**保留**：
- `EmptyResearchState.tsx` → Hub `research/ResearchPane.tsx` 使用
- `TaskCard.tsx` → Hub `research/ResearchTaskList.tsx` + Agent `TaskCard.tsx` + Agent `TaskListPanel.tsx` 使用
- `ActiveResearchView.tsx` → Hub `research/ResearchPane.tsx:16` 使用
- `CompletedResearchView.tsx` → Hub `research/ResearchPane.tsx` 使用
- `EvidenceMapTab.tsx` → **必须保留**（见下方 ⚠️）
- `NewResearchForm.tsx` → Hub `research/MethodSelector.tsx` 使用
- `SubtaskList.tsx` → Agent `ResearchProgressView.tsx` 使用
- `researchRequest.ts` → Hub `research/useResearchHub.ts:16` 使用（实际路径 `src/react/components/Research/researchRequest.ts`，内容仅 `export { bridgeRequest as researchRequest } from '../../utils/bridge'`）
- **`active/` 整目录**（FlowCard / StageCard / StageWall / index）→ **必须保留**（见下方 ⚠️⚠️ v2.2）

> ⚠️ **`EvidenceMapTab.tsx` 不能删（v2.1 修正）**：`CompletedResearchView.tsx:19` 硬依赖它（`import { EvidenceMapTab, type EvidenceMapEntry } from './EvidenceMapTab'`），并在 L30 tab 类型、L153 JSX 分支、L287-303 `renderEvidenceMapTab` 函数中使用。删除 EvidenceMapTab 会导致保留文件 CompletedResearchView 编译失败。全仓库穷举 grep 确认唯一代码依赖方是 CompletedResearchView（BeliefRevisor 中仅注释提及，不影响）。

> ⚠️⚠️ **`active/` 不能删（v2.2 修正）**：v1/v2.1 均误将 `active/` 列入删除清单。实际依赖链：`ActiveResearchView.tsx:10` `import { FlowCard, StageWall } from './active'`，而 ActiveResearchView 是**保留文件**（被 `Hub/research/ResearchPane.tsx:16` import，L65 渲染）。删除 active/ 会导致 Hub ResearchPane 编译失败。全仓库 grep 确认 active/ 的唯一外部引用方就是 ActiveResearchView。

> **Discovery 跨引用澄清（v2.1 修正）**：v2 原称 Discovery/TaskOverviewView 引用 SubtaskList/ActiveResearchView/CompletedResearchView。实际核查 TaskOverviewView.tsx **只 import `SubtaskList`**（L19），ActiveResearchView/CompletedResearchView 的逻辑被内联重写为本地 `TaskProgressView`/`TaskReportView`，未引用这两个组件。Discovery 整目录删除（第 5d 节）时，唯一的 SubtaskList 跨引用会随目录消失，无阻塞。

### 5c. Semantic/（保留 Hub 使用的子组件）

```
删除：
Semantic/SemanticDashboard.tsx    Semantic/SemanticDashboard.d.ts
```

**保留**：
- `SearchTab.tsx` → Hub `SearchPane.tsx` 使用
- `SimilarTab.tsx` → Hub `SearchPane.tsx` 使用
- `DuplicatesTab.tsx` → Hub `SearchPane.tsx` 使用
- `useSemanticSearchState.ts` → Hub `SearchPane.tsx` 使用
- **`types.ts`** → **必须保留**（执行时 tsc 兜底发现：上述 4 个保留文件全部 `import './types'`）⚠️ v2.3

### 5d. Discovery/（只保留 constants.ts）

```
删除：
Discovery/DiscoveryDashboard.tsx    Discovery/DiscoveryDashboard.d.ts
Discovery/ActivityFeed.tsx          Discovery/ActivityFeed.d.ts
Discovery/DomainCreateWizard.tsx    Discovery/DomainCreateWizard.d.ts
Discovery/DomainDetail.tsx          Discovery/DomainDetail.d.ts
Discovery/DomainList.tsx            Discovery/DomainList.d.ts
Discovery/DomainMap.tsx             Discovery/DomainMap.d.ts
Discovery/EntityCard.tsx            Discovery/EntityCard.d.ts
Discovery/EntityDetailView.tsx      Discovery/EntityDetailView.d.ts
Discovery/EvidenceList.tsx          Discovery/EvidenceList.d.ts
Discovery/ManualEntityForm.tsx      Discovery/ManualEntityForm.d.ts
Discovery/MiningConfigModal.tsx     Discovery/MiningConfigModal.d.ts
Discovery/TaskOverviewView.tsx      Discovery/TaskOverviewView.d.ts
Discovery/useDomainData.ts          Discovery/useDomainData.d.ts
Discovery/useEntityActions.ts       Discovery/useEntityActions.d.ts
```

**保留**：
- `constants.ts` → Hub `graph/GraphFilterDialog.tsx:19` 使用（`getEntityTypeLabel`）

### 5e. 整目录删除

```
PaperGraph/   （PaperGraphWindow, DetailPanel, RelatedPanel — Hub 不用）✓ 穷举确认无 Hub import
CrossDomain/  （CrossDomainPane, AnalysisReportView, CandidateCard 等 — Hub 不用）✓ 穷举确认
Pipeline/     （PipelineDashboard, PipelineEditor, ProtocolEditor 等 — Hub 不用）✓ 穷举确认
```

> ⚠️⚠️ **`LiteratureSearch/` 不能整目录删除（v2.2 修正）**：v2.1 依据 `index.tsx:20` 的 import 称此目录对应 `leadero-literature-search-init` case，可随 case 删除。但穷举核查发现 **`Hub/SearchPane.tsx:14` import 了 `LiteratureSearchDashboard` 并在 L111 渲染**（作为 literature 标签页，L21 tab 定义）。依赖链：Hub SearchPane（保留）→ LiteratureSearchDashboard。整删会导致 Hub 编译失败。
>
> **正确处理**：
> - 删除 `index.tsx:20` 的 import + L311-315 的 `leadero-literature-search-init` case（这是独立窗口入口，可删）
> - **保留 `LiteratureSearch/` 目录**（至少 `LiteratureSearchDashboard.tsx` + 其依赖的子组件）
>
> 因此 `LiteratureSearch/` 应从"整目录删除"清单移出，归入"不删除的目录"（见 5f）。

### 5f. 不删除的目录

```
Tracking/         （TrackingDashboard + 子组件 — Hub FollowingPane 使用）
Usage/            （UsageDashboard + 子组件 — Hub MainArea 直接使用）
LiteratureSearch/ （LiteratureSearchDashboard — Hub SearchPane.tsx:14 使用，作 literature 标签）⚠️ v2.2
```

---

## 6. 修改 `src/shortcuts/window.ts`

删除 **10 个 import（L2-11）** + **11 个 handler case**（v1 误计为 10）：

```ts
// 删除的 imports（L2-11）
import brainWindowManager from "../ui/brain/BrainWindowManager";
import researchWindowManager from "../ui/research/ResearchWindowManager";
import usageWindowManager from "../ui/usage/UsageWindowManager";
import discoveryWindowManager from "../ui/discovery/DiscoveryWindowManager";
import trackingWindowManager from "../ui/tracking/TrackingWindowManager";
import semanticSearchWindowManager from "../ui/semantic/SemanticSearchWindowManager";
import literatureSearchWindowManager from "../ui/literature-search/LiteratureSearchWindowManager";
import CrossDomainWindowManager from '../ui/cross-domain/CrossDomainWindowManager';
import pipelineWindowManager from '../ui/pipeline/PipelineWindowManager';
import paperGraphWindowManager from '../ui/paperGraph/PaperGraphWindowManager';
```

```ts
// 删除的 11 个 handler cases（注意 openProfile 和 openTokenUsage 都用 usageWindowManager，算 2 个 case）
openCrossDomainDiscovery  (L19)  → CrossDomainWindowManager.openCrossDomain()
semanticSearch            (L23)  → semanticSearchWindowManager.openSearch()
openSearchLiterature      (L27)  → literatureSearchWindowManager.openSearchLiterature()
openProfile               (L31)  → usageWindowManager.openUsage({ tab: 'profile' })
openBrainDashboard        (L35)  → brainWindowManager.openBrain()
openPaperGraph            (L39)  → paperGraphWindowManager.openPaperGraph()
openResearchDashboard     (L43)  → researchWindowManager.openResearch()
openTokenUsage            (L47)  → usageWindowManager.openUsage()
openDiscoveryDashboard    (L56)  → discoveryWindowManager.openDiscovery()
openTrackingDashboard     (L60)  → trackingWindowManager.openTracking()
openPipelineManager       (L64)  → pipelineWindowManager.openPipeline()
```

**保留**：`openChat`（L15）、`openCronManager`（L51，动态 import 无顶层 import）、`openHub`（L68）

---

## 7. 修改 `src/modules/menuManager.ts`

### 7a. 上下文菜单 `MENU_ITEMS`（L24-44）

删除 `build-graph` 项（**v1 遗漏**）：
```ts
{ id: "build-graph", l10n: "menuitem-build-graph", action: "openPaperGraph", group: "analysis" },  // L34
```
此项的 `oncommand` 调用 `onShortcuts("openPaperGraph")`，而 `openPaperGraph` handler 在第 6 节被删。必须一并删除，否则菜单项点击无效。

### 7b. 工具菜单 `items`（L132-155）

删除 10 个菜单项 + 3 个分隔符 + 1 个分组标题（`Knowledge` / `Research & Search` / `Usage` 分组）：

```ts
// 删除的条目
{ id: "open-brain", l10n: "tools-open-brain", action: "openBrainDashboard" },           // L137
{ id: "open-paper-graph", l10n: "tools-open-paper-graph", action: "openPaperGraph" },    // L138
{ id: "open-cross-domain", l10n: "tools-open-cross-domain", action: "openCrossDomainDiscovery" }, // L139
{ id: "sep-2", type: "separator" },                                                      // L140
{ id: "open-research", l10n: "tools-open-research", action: "openResearchDashboard" },   // L142
{ id: "open-discovery", l10n: "tools-open-discovery", action: "openDiscoveryDashboard" },// L143
{ id: "open-tracking", l10n: "tools-open-tracking", action: "openTrackingDashboard" },   // L144
{ id: "open-semantic-search", l10n: "tools-open-semantic-search", action: "semanticSearch" }, // L145
{ id: "open-search-literature", l10n: "tools-open-search-literature", action: "openSearchLiterature" }, // L146
{ id: "sep-3", type: "separator" },                                                      // L147
{ id: "open-usage", l10n: "tools-open-usage", action: "openTokenUsage" },                // L149
{ id: "sep-4", type: "separator" },                                                      // L150
{ id: "open-pipeline-manager", l10n: "tools-open-pipeline-manager", action: "openPipelineManager" }, // L153
```

**保留**：`open-chat`（L134）、`sep-1`（L135）、`open-cron`（L152）、`open-hub`（L154）

**精简后菜单结构**：Chat → sep-1 → Cron → Hub（3 项 + 1 分隔符）。`sep-4` 已删，Cron 和 Hub 之间不再有分隔符。如需视觉分组可保留 `sep-1` 或调整。

---

## 8. 修改 `src/react/index.tsx`

### 8a. 删除 CSS imports（按可删性分类）

**可安全删除**（对应目录整删，无共享组件引用）：
```ts
// Pipeline / CrossDomain / PaperGraph 整目录删除（3 个）
import leaderoPipelineCss from '...leadero-pipeline.css';                    // L54
import leaderoCrossDomainCss from '...leadero-cross-domain.css';             // L74
import paperGraphWindowCss from '...leadero-paper-graph-window.css';         // L73

// Discovery dashboard 专属样式（8 个，见下方 forms.css 例外）
import discoveryTokensCss from '...discovery/discovery-tokens.css';          // L59
import discoveryDashboardCss from '...discovery/discovery-dashboard.css';    // L60
import discoveryDomainCardCss from '...discovery/discovery-domain-card.css'; // L61
import discoverySidebarCss from '...discovery/discovery-sidebar.css';        // L62
import discoveryEntityCss from '...discovery/discovery-entity.css';          // L63
import discoveryTimelineCss from '...discovery/discovery-timeline.css';      // L64
import discoveryGraphCss from '...discovery/discovery-graph.css';            // L66
import discoveryStatesCss from '...discovery/discovery-states.css';          // L67
```
> ⚠️ **`literatureSearchCss`（L70）必须保留**（v2.2 修正）：`LiteratureSearch/` 目录保留（Hub SearchPane 使用），其 CSS 须同步保留。v2.1 曾将其列入删除，现更正。
> v2.1 核查确认：Hub graph 组件（`UnifiedGraphCanvas.tsx`、`GraphFilterDialog.tsx`）使用的是 `hub-graph-*` 前缀类（定义在 `leadero-hub.css`），不引用 `discovery-graph.css` 的 force/layout/legend/edge 类。故 `discoveryGraphCss`（L66）可删。
>
> ⚠️ **`discoveryFormsCss`（L65）必须保留**（v2.1 修正）：Hub 的 `GraphFilterDialog.tsx:181/187/188/191/200` 引用了 `discovery-form-dialog`/`discovery-form-header`/`discovery-form-title`/`discovery-form-close`/`discovery-form-body` 类，这些定义在 `discovery-forms.css` 中。删除会破坏 Hub 图谱筛选对话框样式。

**必须保留**（共享组件仍在使用）：
```ts
leaderoBrainCss / leaderoBrainConceptCss / leaderoBrainGraphCss  // L49-51 — Brain 共享组件（含 Hub BrainPane）
leaderoUsageCss                                                  // L52  — Usage 整目录保留
leaderoResearchDashCss                                           // L53  — Research 共享组件
discoveryFormsCss                                                // L65  — Hub GraphFilterDialog 依赖 ⚠️ v2.1
trackingDashboardCss                                             // L68  — Tracking 整目录保留
semanticDashboardCss                                             // L69  — Semantic 共享组件
literatureSearchCss                                              // L70  — LiteratureSearch 保留（Hub SearchPane）⚠️ v2.2
taskCardCss / taskListPanelCss                                   // L71-72 — Agent/Research TaskCard 等
leaderoHubCss                                                    // L75  — Hub
```

### 8b. 删除组件 imports（10 个，v1 误计为 8）

```ts
import { BrainDashboard } from './components/Brain/BrainDashboard';               // L9
import { UsageDashboard } from './components/Usage/UsageDashboard';               // L10
import { ResearchDashboard } from './components/Research/ResearchDashboard';      // L11
import { PaperGraphWindow } from './components/PaperGraph/PaperGraphWindow';      // L15
import { DiscoveryDashboard } from './components/Discovery/DiscoveryDashboard';   // L16
import { TrackingDashboard } from './components/Tracking/TrackingDashboard';      // L17
import { SemanticDashboard } from './components/Semantic/SemanticDashboard';      // L19
import { LiteratureSearchDashboard } from './components/LiteratureSearch/LiteratureSearchDashboard'; // L20
import PipelineDashboard from './components/Pipeline/PipelineDashboard';          // L21
import { CrossDomainPane } from './components/CrossDomain/CrossDomainPane';       // L22
```

**保留**：`PaperGraphSection`（L14，原生 section `renderPaperGraphSection` 使用）、`HubRoot`（L18）

> **关于 L20 的 `LiteratureSearchDashboard`（v2.2 澄清）**：index.tsx L20 这个 import **应该删除**——它仅供 L311-315 的 `leadero-literature-search-init` 独立窗口 case 使用，删 case 后该 import 变为未使用。但 **`LiteratureSearch/` 目录本身不删**（第 5f 节），因为 Hub 的 `SearchPane.tsx:14` 有自己独立的 import，与 index.tsx 的 L20 无关。即：删 index.tsx 的 import ≠ 删目录。

> **注意**：`PaperGraphSection`（L14）import 自 `./components/Graph/PaperGraphSection`，用于原生 Zotero section 渲染（`renderPaperGraphSection` 函数 L236），**不在删除范围**。它与 `PaperGraphWindow`（L15，删）是不同组件。

### 8c. 删除 init message handlers（10 个 case，L275-333）

```
leadero-brain-init          (L275) → BrainDashboard
leadero-usage-init          (L281) → UsageDashboard
leadero-research-init       (L287) → ResearchDashboard
leadero-discovery-init      (L293) → DiscoveryDashboard
leadero-tracking-init       (L299) → TrackingDashboard
leadero-semantic-init       (L305) → SemanticDashboard
leadero-literature-search-init (L311) → LiteratureSearchDashboard
leadero-pipeline-init       (L317) → PipelineDashboard
leadero-cross-domain-init   (L323) → CrossDomainPane
leadero-paper-graph-init    (L329) → PaperGraphWindow
```

**保留**：`leadero-hub-init`（L335 → HubRoot）、`leadero-init`（L342 → ChatPane）

> 同时删除 `injectStyles(...)` 调用（L89-104）中对应被删 CSS 的变量引用。

---

## 9. 修改 `src/hooks/prefsEventHandler.ts`

### 9a. 新增 HubWindowBridge.setActiveTab 方法（前置条件，难度=低）

审核确认 `HubWindowBridge` 目前**没有 `setActiveTab` 方法**。为支持从 preferences 面板直接跳转到指定标签，需新增此方法。**v2.1 核查确认实现难度=低，只需改 2 个文件**：

**现有基础设施已就绪**：
- `HubWindowBridge` 继承 `BaseWindowBridge`，后者提供 `sendNotifyToIframe(event, payload)`（`BaseWindowBridge.ts:127-138`，通过 `iframeWindow.postMessage` 推送）
- Hub 标签状态是顶层 state：`HubRoot.tsx:10` `const [func, setFunc] = useState<HubFunc>('graph')`，`HubFunc` 类型含 graph/brain/search/research/following/stats 6 值（`hubTypes.ts:8-9`）

**改动文件清单**：

1. **`src/ui/hub/HubWindowBridge.ts`**（host 侧，约 5-10 行）：
   新增公共方法：
   ```ts
   /** 通知 Hub iframe 切换激活标签 */
   async setActiveTab(tab: string): Promise<void> {
     await this.sendNotifyToIframe('hub.setActiveTab', { tab });
   }
   ```

2. **`src/react/components/Hub/HubRoot.tsx`**（iframe 侧，约 10-15 行）：
   注册 notify listener，收到后调 `setFunc`：
   ```tsx
   useEffect(() => {
     const br = getBridge();
     if (!br) return;
     const unsub = br.on('hub.setActiveTab', (payload: { tab: HubFunc }) => {
       setFunc(payload.tab);
     });
     return unsub;
   }, []);
   ```
   > `getBridge` 来自 `utils/bridge.ts`（检测 `__hubBridge` / `__bridge`，见第 13 节核查结论）。

无需改 `HubMainArea`、`HubTopTabs`、`hubTypes.ts`。

### 9b. `openBrainDashboard` case（L119-128）

```ts
case "openBrainDashboard": {
  try {
    const { default: hubWindowManager } = await import("../ui/hub/HubWindowManager");
    await hubWindowManager.openHub();
    await hubWindowManager.setActiveTab('brain');  // 需要 9a 前置
  } catch (e) {
    Zotero.debug(`[Leadero] openBrainDashboard failed: ${e}`);
    Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-brain-dashboard-failed", { args: { error: String(e) } }));
  }
  break;
}
```

### 9c. `openTokenUsage` case（L130-134）

原实现**无 try/catch**，改造时一并补上：
```ts
case "openTokenUsage": {
  try {
    const { default: hubWindowManager } = await import("../ui/hub/HubWindowManager");
    await hubWindowManager.openHub();
    await hubWindowManager.setActiveTab('stats');  // 需要 9a 前置
  } catch (e) {
    Zotero.debug(`[Leadero] openTokenUsage failed: ${e}`);
  }
  break;
}
```

> **降级方案**：如果 9a 的 `setActiveTab` 暂未实现，可先简化为仅 `openHub()`（不切标签），用户打开 Hub 后手动选择。

---

## 10. 修改 `src/hooks/servicesInit.ts`

L195 的动态 import 路径更新（第 0 步提取后）：

```ts
// 旧（L195）
const litSearchBridgeMod = await import("../ui/literature-search/LiteratureSearchWindowBridge");
// 新
const litSearchBridgeMod = await import("../core/search/literatureSearchHelpers");
```

L259 的 test accessor 无需改动：
```ts
getEnrichJournalMetrics: () => litSearchBridgeMod.enrichJournalMetrics,  // 仍从 litSearchBridgeMod 取
```

---

## 11. 测试文件

### 11a. 修改 `test/window-reopen-race.spec.js`（不能整文件删除）

v1 称"7 个测试对象全部消失，整文件删除"。**实际文件含 3 个 describe 块**：

| 行范围 | describe | 内容 | 处理 |
|--------|----------|------|------|
| L118-168 | WindowManager race | 循环跑 7 个 `WINDOW_TYPES`（Brain/Research/Discovery/Usage/Pipeline/Tracking/Semantic） | **删除**（7 个对象全部消失） |
| L171-239 | Chat 重复打开 | 测 `leadero:chat` / `__chatBridge` | **保留**（Chat 不在删除范围，2 个有效测试） |
| L258-329 | Dashboard focus+return | 循环跑同样 7 个 `WINDOW_TYPES` | **删除**（7 个对象全部消失） |

**动作**：
1. 删除 `WINDOW_TYPES` 数组（L24-67，7 个对象定义）
2. 删除 L118-168 和 L258-329 两个 describe 块
3. **保留 L171-239 的 Chat describe 块**
4. 清理仅被删除块使用的 helper 函数（如 `forceCloseAllOfType`、`waitForBridge` 等，检查 Chat 块是否还引用它们）

### 11b. 修改 `test/i18n-flow.spec.js`

v1 称删"L115-130 + L300+"。**实际 brain 依赖遍布更大范围**，逐块核查如下：

文件含 5 个 describe 块：

| # | 标题 | 行范围 | 依赖 brain？ | 处理 |
|---|------|--------|-------------|------|
| 1 | `Leadero addon 全局状态` | L44-58 | 否 | 保留 |
| 2 | `cacheSnapshot 完整性` | L61-84 | 否 | 保留 |
| 3 | `Localization 实例直接调用` | L87-109 | 否 | 保留 |
| 4 | `nsIWindowMediator 跟踪 leadero 窗口` | L112-147 | 是（2 个 it 都用 brain） | **整块删除** |
| 5 | `bridge 链路端到端` | L150-505 | **部分**（见下方） | **部分删除** |

> ⚠️ **describe #5 不能整块删除（v2.2 修正）**：该块含 10 个 it，其中 **第一个 `SpiderMonkey 类字段初始化验证`（L153-172）不依赖 brain**（纯本地 Mock 类测试，不触及 `brainWin`/`__brainBridge`）。其余 9 个 it（L174-504）全部依赖 brain。
>
> **正确处理**：
> - 删除 L173-504（9 个 brain 依赖 it）+ describe 包装行
> - **保留 L153-172 的 SpiderMonkey 测试**（迁移到独立 describe 或保留为顶层 it）
> - 或者：如不在意丢失这一个诊断测试，整块删除 L150-505 也可接受（这是附带的轻微损失）

**保留**：L44-109 的前 3 个 describe（真正的 i18n 测试，不依赖 brain）+ 可选保留 L153-172。

### 11c. `test/lit-search-metrics.spec.js` — 无需改动

测试通过 `Zotero.Leadero.testAccess.getEnrichJournalMetrics()` 间接访问，不直接 import `enrichJournalMetrics`。只要 `servicesInit.ts:259` 的 accessor 仍能解析到迁移后的新模块（第 0/10 步保证），测试自动生效。

---

## 12. 新建文件

```
src/core/search/literatureSearchHelpers.ts
```

内容：从 `src/ui/literature-search/LiteratureSearchWindowBridge.ts:33-77` 复制 `enrichJournalMetrics` 函数 + 其依赖的动态 import（路径调整见第 0 节）。

---

## 13. `useLeaderoAPI.ts` 与 Hub bridge 路径核查（v2 误报，v2.1 澄清）

> **v2 原文曾担忧 `useLeaderoAPI.ts:115` 的 `getBridge`（仅检测 `__bridge`）会在 Hub 中失效。v2.1 核查证明此担忧不成立，本节澄清机制。**

**核查结论：无阻塞问题。**

1. **Hub iframe 也设置 `__bridge`**：Hub iframe 走 `mountDashboard`（`index.tsx:335-339` 的 `leadero-hub-init` case → `mountDashboard`），而 `mountDashboard` 内部 L124-125 无条件执行 `new PostMessageBridge()` + `(window as any).__bridge = bridge`。**所以 Hub iframe 的 `__bridge` 始终存在**，与"独立页面删除"无关。

2. **Hub 组件不使用 `useLeaderoAPI`**：grep 确认 `src/react/components/Hub/` 下**无 `useLeaderoAPI` 引用**。Hub 访问 bridge 走的是 `utils/bridge.ts` 的 `getBridge`（经 `useResearchHub.ts:15` import），该函数（L18-38）同时检测 `__hubBridge` 和 `__bridge`。

3. **`__hubBridge` 的设置位置**：`__hubBridge` 挂在 **Hub 的 XUL 父窗口**（`HubWindowBridge.ts:127-129` → `BaseWindowBridge.ts:33-35`），由 `HubWindowManager.ts:39` 调用 `bridge.initialize(hubWin)` 设置，**不在 iframe 内**。iframe 内 React 通过 `__bridge`（mountDashboard 设置）与 host 通信。

**结论：清理对 Hub 的 bridge 通信零影响。无需任何额外动作。**

> 附注（非本计划范围，但值得留意）：`utils/bridge.ts:20` 对 `__hubBridge` 的检测在 iframe 上下文里实际不可达（因为它设在父窗口而非 iframe window），Hub iframe 真正靠的是 L26 的 `__bridge` fallback。该文件 L19 注释与实际行为略有出入，但这是既有现象，不影响本次清理。

---

## 验证

```bash
npx tsc --noEmit
```

**额外检查项**（针对本次修订的易错点）：
1. `grep -r "enrichJournalMetrics" src/` — 确认无遗漏引用
2. `grep -r "from.*ui/brain/Brain\(Window\)" src/` — 确认 BrainWindowBridge/Manager 的引用已全部清除
3. `grep -rn "EvidenceMapTab" src/` — 确认保留的 EvidenceMapTab 无残留删除动作
4. `grep -rn "discoveryFormsCss\|discovery-form-" src/react/components/Hub/` — 确认 discoveryFormsCss 保留后 GraphFilterDialog 样式正常
5. 运行 `test/lit-search-metrics.spec.js` — 确认 enrichJournalMetrics 迁移后仍可通过
6. 运行 `test/window-reopen-race.spec.js` — 确认保留的 Chat 测试块仍通过

---

## Hub 影响确认

| concern | 结论 |
|---------|------|
| HubWindowBridge 是否依赖独立 Bridge？ | 否，自包含所有方法（仅 import `brainHandlers` handler 模块，非 Bridge 类） |
| Hub React 组件是否依赖独立 Dashboard 组件？ | 否，用 Hub 目录下的 Pane 组件 |
| Hub iframe 的 bridge 通信是否受影响？ | 否 — Hub 走 mountDashboard（设置 `__bridge`），与独立页面无关（见第 13 节） |
| Hub 是否使用 useLeaderoAPI？ | 否 — grep 确认 Hub 目录无引用；用 `utils/bridge.ts` 的 getBridge（见第 13 节） |
| `brainHandlers.ts` 是否保留？ | 是，`HubWindowBridge.ts:21` 引用 |
| `Discovery/constants.ts` 是否保留？ | 是，`Hub/graph/GraphFilterDialog.tsx:19` 引用 |
| `Research/researchRequest.ts` 是否保留？ | 是，`Hub/research/useResearchHub.ts:16` 引用（路径在 `src/react/components/Research/`） |
| `Research/EvidenceMapTab.tsx` 是否保留？ | 是，`CompletedResearchView.tsx:19` 硬依赖（→ Hub ResearchPane）⚠️ v2.1 |
| `Research/active/` 是否保留？ | 是，`ActiveResearchView.tsx:10` import FlowCard/StageWall（→ Hub ResearchPane）⚠️ v2.2 |
| `LiteratureSearch/` 是否保留？ | 是，`Hub/SearchPane.tsx:14` import LiteratureSearchDashboard（literature 标签）⚠️ v2.2 |
| `Brain/ForceGraph.tsx` 是否保留？ | 是，`Brain/tabs/BrainInsightsTab.tsx:4` 引用（→ Hub BrainPane） |
| `Brain/lens/` 是否保留？ | 是，`Brain/tabs/BrainLensTab.tsx:3-5` 引用（→ Hub BrainPane） |
| `discoveryFormsCss` 是否保留？ | 是，`Hub/graph/GraphFilterDialog.tsx:181+` 引用 discovery-form-* 类 ⚠️ v2.1 |
| `literatureSearchCss` 是否保留？ | 是，LiteratureSearch 目录保留（Hub SearchPane）⚠️ v2.2 |
| `PostMessageBridge.ts` 是否保留？ | 是 — Hub iframe 经 mountDashboard 强依赖它（iframe↔host RPC 通道）⚠️ v2.1 确认 |
| HubWindowBridge 是否有 setActiveTab？ | 否，需新增（第 9a 节，难度=低，改 2 文件） |

**结论：清理对 Hub 零影响。唯一的前置项是第 9a 节的 `setActiveTab` 新增（难度=低），且仅在需要从 preferences 跳转特定标签时才需要。**
