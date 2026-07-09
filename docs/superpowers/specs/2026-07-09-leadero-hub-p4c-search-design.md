# LeaDero Hub — P4c 搜索 Design Spec

> **状态**：设计已自主定（用户授权"自主决策直至完成 hub 搭建"），待 writing-plans 转实施计划。
> **前置**：P4a stats（`8b00d592`）+ P4b tracking（`604b2692`）已 merge master。
> **执行方式**：subagent-driven（每 task implementer + 两阶段 review），同 P4a/P4b。
> **分支**：`feature/leadero-hub-p4c`（从 master `604b2692` 开）。

## Goal

把 Hub 的 search 功能区从 HubPlaceholder 占位改为实装。search 是 **Semantic + Literature 两模式并列**（spec §7.1「Literature + Semantic（并列）· 搜索框 + 模式 toggle + 结果」）。整体复用既有 `SemanticDashboard` + `LiteratureSearchDashboard`，新建 `SearchPane`（模式 toggle 容器），聚合 `semantic.*` + `literature.*` handler 到 HubWindowBridge。

## Architecture

**SearchPane 模式 toggle**：Hub search 主窗 = `<SearchPane/>`（sidebar=null，主窗全宽）。SearchPane 内部 mode state（`'semantic' | 'literature'`）+ 顶部 segmented toggle + 渲染对应 dashboard（`<SemanticDashboard/>` 或 `<LiteratureSearchDashboard/>`）。两 dashboard 都无 props、自包含、用通用 `semanticRequest`（= `bridgeRequest`，走 `window.__bridge`）。

**为什么新建 SearchPane 而非直接复用单组件**：search 是两模式并列（spec §7.1），需顶层 toggle 切换。两 dashboard 各自独立（SemanticDashboard 3 tab：search/similar/duplicates；LiteratureSearchDashboard 单页面），不能直接合并。SearchPane 是薄容器（mode toggle + 渲染），不重写两 dashboard。

**聚合 bridge**：HubWindowBridge 聚合 `semantic.*`（9）+ `literature.*`（4）= 13 method，跳过 locale（Hub 已有）。

## 范围（P4c = search，HubFunc 最后一块）

P4 = tracking + search + stats。P4a stats（done）、P4b tracking（done）、**P4c search（本 spec）**。完成后 HubFunc 5 个（graph/search/research/tracking/stats）**全部实装**。

## 关键技术事实（探索已确认）

1. **`semanticRequest` = `bridgeRequest`**（`src/react/utils/semanticBridge.ts` `export { bridgeRequest as semanticRequest }`）——通用 `window.__bridge`，非专属句柄。两 dashboard 都用它。聚合后直接工作。
2. **两 dashboard 无 props 自包含**：`SemanticDashboard(): React.ReactElement`（3 tab）、`LiteratureSearchDashboard(): React.ReactElement`（单页）。
3. **两 dashboard 根 CSS `height:100%`**（leadero-semantic.css / leadero-literature-search.css），**无 `width:100%`**——同 P4b tracking，需 wrapper 给 `flex:1` 撑满宽度。
4. **SemanticWindowBridge 有状态**：`buildGeneration`/`cancelGeneration`（build 生命周期防 race）+ `sendNotifyToIframe` override（throttle semantic.buildProgress/scanProgress）+ 3 fire-and-forget（scanDuplicates/buildIndex/rebuildIndex）+ 6 notify（scanProgress/Complete/Error + buildProgress/Complete/Error）+ 用 `getString`/`FluentMessageId`。
5. **LiteratureSearchWindowBridge 有状态**：`_searchAbortSignal`（search abort）+ module-level `academicSearch`（callSearchAPI/deduplicateArticles/importArticle）+ `ImportResult` type。无 fire-and-forget（同步）。
6. **SemanticDashboard 订阅 6 notify** via `(window as any).__bridge.on(...)`（通用 PostMessageBridge 订阅，research/tracking 同链路）。LiteratureSearchDashboard 无订阅。

## File Structure

### 新建
| 文件 | 责任 |
|---|---|
| `src/react/components/Hub/SearchPane.tsx` | search 主窗容器：mode toggle（Semantic/Literature）+ 渲染对应 dashboard |

### 修改
| 文件 | 改动 |
|---|---|
| `src/ui/hub/HubWindowBridge.ts` | 聚合 `semantic.*`(9) + `literature.*`(4) + 字段（buildGeneration/cancelGeneration/_searchAbortSignal）+ sendNotifyToIframe override 合并 + destroy 合并 + module-level import |
| `src/react/components/Hub/HubMainArea.tsx` | `func==='search'` → `<div className="hub-search-pane"><SearchPane/></div>`（五元→含 search）|
| `addon/content/chat/react/leadero-hub.css` | `.hub-search-pane` wrapper + SearchPane mode toggle 样式 + 两 dashboard flex:1 撑满 |
| `addon/locale/en-US/addon.ftl`（+ zh-CN） | 新 i18n key：`hub-search-mode-semantic` / `hub-search-mode-literature` |

### 不改（YAGNI）
- SemanticDashboard / LiteratureSearchDashboard 整体复用（自带 i18n + CSS）
- 不改 SemanticWindowBridge / LiteratureSearchWindowBridge（独立窗口仍用）

## Task 分解（3 task）

### Task 1: HubWindowBridge 聚合 semantic.* + literature.*（最复杂）

**字段**（class 内，现有 `_profileAbortController` 后加）：
```typescript
private buildGeneration = 0;
private cancelGeneration = -1;
private _searchAbortSignal: { aborted: boolean } | null = null;
```

**sendNotifyToIframe override 合并**（现有仅 throttle research.progress，加 semantic.buildProgress/scanProgress）：
```typescript
override sendNotifyToIframe(event: string, payload: any): void {
  if (this.destroyed) return;
  const isThrottleable =
    (event === 'research.progress' && payload?.type !== 'phase') ||
    event === 'semantic.buildProgress' ||
    event === 'semantic.scanProgress';
  this.throttleNotify(event, payload, isThrottleable);
}
```

**destroy 合并**（现有 profile abort + destroyThrottle，加 search abort + buildGeneration cancel）：
```typescript
destroy(): void {
  // Profile abort (P4a)
  if (this._profileAbortController) { this._profileAbortController.aborted = true; this._profileAbortController = null; }
  // Literature search abort (P4c)
  if (this._searchAbortSignal) { this._searchAbortSignal.aborted = true; this._searchAbortSignal = null; }
  // Semantic build cancel (P4c) — mark cancel so in-flight build's shouldCancel closure true
  this.cancelGeneration = this.buildGeneration;
  this.destroyThrottle();
  super.destroy();
}
```

**module-level import**（顶部加）：
- `import { getString } from '../../utils/locale';`（semantic.findSimilar 用）
- `import type { FluentMessageId } from '../../../typings/i10n';`（semantic.findSimilar 用）
- `import academicSearch from '../../core/tool/builtin/handlers/academic-search/index';` + `const { callSearchAPI, deduplicateArticles, importArticle: doImportArticle } = academicSearch;`（literature module-level）
- `import type { ImportResult } from '../../types/literatureSearch';`（literature）

**13 case**（tracking case 后、default 前）：逐字复制 SemanticWindowBridge:52-308（9 semantic case，跳过 locale :311-319）+ LiteratureSearchWindowBridge:38-184（4 literature case，跳过 locale :186-194）。`this.sendNotifyToIframe` / `this.buildGeneration` / `this.cancelGeneration` / `this._searchAbortSignal` 逐字保留（Hub 继承 + 新字段）。

### Task 2: SearchPane + HubMainArea search 分支 + i18n

**SearchPane.tsx**（新）：
```tsx
import { useState } from 'react';
import { getString } from '../../utils/locale';
import { SemanticDashboard } from '../Semantic/SemanticDashboard';
import { LiteratureSearchDashboard } from '../LiteratureSearch/LiteratureSearchDashboard';

type SearchMode = 'semantic' | 'literature';

export function SearchPane(): React.ReactElement {
  const [mode, setMode] = useState<SearchMode>('semantic');
  return (
    <div className="hub-search-pane">
      <div className="hub-search-mode-toggle" role="tablist">
        <button role="tab" aria-selected={mode==='semantic'}
          className={`hub-search-mode-btn${mode==='semantic'?' active':''}`}
          onClick={() => setMode('semantic')}>{getString('hub-search-mode-semantic')}</button>
        <button role="tab" aria-selected={mode==='literature'}
          className={`hub-search-mode-btn${mode==='literature'?' active':''}`}
          onClick={() => setMode('literature')}>{getString('hub-search-mode-literature')}</button>
      </div>
      <div className="hub-search-mode-content">
        {mode === 'semantic' ? <SemanticDashboard /> : <LiteratureSearchDashboard />}
      </div>
    </div>
  );
}
```

**HubMainArea.tsx** search 分支（五元→含 search）：`func === 'search' ? (<SearchPane />) :`（research 前或合适位置）。

**i18n FTL**（addon.ftl en-US + zh-CN）：加 `hub-search-mode-semantic` / `hub-search-mode-literature`。

### Task 3: CSS + 验证

**leadero-hub.css**：
- `.hub-search-pane`（flex column：toggle + content）
- `.hub-search-mode-toggle`（segmented toggle 容器）+ `.hub-search-mode-btn`（按钮，active 态，用 token，参考 hub-functab 风格）
- `.hub-search-mode-content`（flex:1，承载 dashboard）
- `.hub-search-mode-content .semantic-dashboard` / `.literature-search-dashboard`（flex:1; min-width:0 —— 撑满宽度，同 P4b，因两 dashboard 无 width:100%）

**验证**：build + npm test。

## 子决策

1. **SearchPane 模式 toggle**（vs 并列显示 vs 默认单一）：mode toggle 符合 spec §7.1「模式 toggle」，最简，YAGNI。
2. **CSS wrapper**：hub-search-pane（SearchPane 根，flex column）+ 两 dashboard flex:1 撑满（同 P4b，因无 width:100%）。
3. **HubWindowBridge 不拆**（P4c 后 ~900 行）：机械聚合，拆分留独立 task（见风险 #4）。

## 风险 / 验证点

1. **sendNotifyToIframe override 合并**（关键）：合并 research + semantic throttle 条件，逻辑正确（|| 连接，各 event 独立判断）。verify：semantic.buildProgress/scanProgress 被 throttle，其余直发。
2. **destroy 合并**：3 类清理（profile abort + search abort + buildGeneration cancel）+ destroyThrottle + super.destroy，顺序无依赖。
3. **buildGeneration/cancelGeneration 语义**（semantic build 防 race）：逐字复制，`this.buildGeneration`/`cancelGeneration` 字段 + 3 fire-and-forget（scanDuplicates 不用 generation，buildIndex/rebuildIndex 用）+ cancelBuild + destroy 的 cancel 标记。逐字保留逻辑。
4. **HubWindowBridge 文件大小**：P4b 后 648 行，P4c 加 ~250 行（13 case + 字段 + override + destroy + import）→ **~900 行**，接近 1000「必须拆」。**P4c 不拆**（机械聚合，拆分是独立重构）。**强烈建议 P4c 后立即拆分**（提取 `hubHandlers/{research,stats,tracking,semantic,literature}.ts`，HubWindowBridge → thin dispatcher），作为 P4c 完成后的独立 task。
5. **module-level academicSearch import**：literature 的 module-level `import academicSearch ... const { callSearchAPI, ... }`。复制到 HubWindowBridge 顶部。注意 academicSearch default export 解构。
6. **SearchPane i18n**：hub-search-mode-* 是新 key，加 FTL（en-US + zh-CN），build 自动同步 i10n.d.ts + locale cache。
7. **两 dashboard notify 订阅**：SemanticDashboard 订阅 6 semantic notify via `__bridge.on`（通用）。聚合后 HubWindowBridge.sendNotifyToIframe 发这些 notify → PostMessageBridge → SemanticDashboard 收到。链路同 research/tracking（已验证）。

## 与 P4a/P4b 差异

| 维度 | P4a stats | P4b tracking | P4c search |
|---|---|---|---|
| method 数 | 10 | 8 | 13（semantic 9 + literature 4） |
| 新字段 | usageStore + profileAbort | 无 | buildGeneration + cancelGeneration + searchAbortSignal |
| override 合并 | 无 | 无 | **sendNotifyToIframe（research + semantic throttle）** |
| destroy 合并 | profile abort | 无 | profile + search abort + buildGeneration cancel |
| 组件 | 单（UsageDashboard） | 单（TrackingDashboard） | **新建 SearchPane（toggle）+ 复用两 dashboard** |
| CSS | 覆盖 100vh | flex:1 撑满 | hub-search-pane + toggle 样式 + 两 dashboard flex:1 |
| i18n | 无新 key | 无新 key | **新 key（hub-search-mode-*）** |

## Self-Review

- **Placeholder 扫描**：Task 1 的 override/destroy/字段给了完整代码（非 placeholder）。module-level import 列全。
- **内部一致**：Architecture（SearchPane toggle + 聚合）与 Task 分解一致；字段/override/destroy 在 Task 1 + 风险 #1/#2 一致。
- **范围**：P4c 单一功能区（search），适合单 plan。
- **歧义**：Task 1 的 13 case 用行号引用（复制源明确）+ 合并点给完整代码，与 P4a/P4b plan 风格一致，可执行。
