# LeaDero Hub — P4c 搜索 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Checkbox (`- [ ]`) tracking.

**Goal:** Hub search 实装——SearchPane（Semantic/Literature 模式 toggle）+ HubWindowBridge 聚合 `semantic.*` + `literature.*`。

**Architecture:** SearchPane 模式 toggle（复用 SemanticDashboard + LiteratureSearchDashboard，`sidebar=null` 主窗全宽）。Bridge 聚合 13 method + 3 字段 + sendNotifyToIframe override 合并 + destroy 合并 + module-level import。

**Tech Stack:** TypeScript + React + SemanticSearch + academicSearch + leadero design tokens。

**Spec:** `docs/superpowers/specs/2026-07-09-leadero-hub-p4c-search-design.md`
**P4a/P4b:** 已 merge master `604b2692`（P4c 基线）
**复制源:** SemanticWindowBridge (`src/ui/semantic/SemanticWindowBridge.ts:1-338`) + LiteratureSearchWindowBridge (`src/ui/literature-search/LiteratureSearchWindowBridge.ts:1-213`)

---

## 范围（P4c = search，HubFunc 最后一块）

P4a stats + P4b tracking done。P4c search 完成后 HubFunc 5 个（graph/search/research/tracking/stats）**全部实装**。

## 关键技术事实（探索已确认）

1. `semanticRequest` = `bridgeRequest`（`src/react/utils/semanticBridge.ts`）——通用 `window.__bridge`，两 dashboard 都用。
2. 两 dashboard 无 props 自包含：`SemanticDashboard()` / `LiteratureSearchDashboard()`。
3. 两 dashboard 根 CSS `height:100%`，**无 `width:100%`**——同 P4b，需 wrapper flex:1 撑满宽度。
4. SemanticWindowBridge 有 `buildGeneration`/`cancelGeneration` + `sendNotifyToIframe` override（throttle semantic.buildProgress/scanProgress）+ 3 fire-and-forget + 6 notify + `getString`/`FluentMessageId`。
5. LiteratureSearchWindowBridge 有 `_searchAbortSignal` + module-level `academicSearch` + `ImportResult` type。
6. SemanticDashboard 订阅 6 notify via `__bridge.on`（通用 PostMessageBridge 链路，research/tracking 已验证）。

## File Structure

### 新建
| 文件 | 责任 |
|---|---|
| `src/react/components/Hub/SearchPane.tsx` | search 主窗：mode toggle + 渲染 SemanticDashboard/LiteratureSearchDashboard |

### 修改
| 文件 | 改动 |
|---|---|
| `src/ui/hub/HubWindowBridge.ts` | 聚合 semantic.* (9) + literature.* (4) + 3 字段 + override 合并 + destroy 合并 + module-level import |
| `src/react/components/Hub/HubMainArea.tsx` | search 分支渲染 `<SearchPane/>`（五元全实装） |
| `addon/content/chat/react/leadero-hub.css` | hub-search-pane + mode toggle + 两 dashboard flex:1 |
| `addon/locale/en-US/addon.ftl` + `addon/locale/zh-CN/addon.ftl` | hub-search-mode-semantic / hub-search-mode-literature |

---

## Task 1: HubWindowBridge 聚合 semantic.* + literature.*

**Files:** Modify `src/ui/hub/HubWindowBridge.ts`

- [ ] **Step 1: 加 module-level import（顶部）**

现有 import 区（`import type { TrackedItem }...` 后）加：
```typescript
import { getString } from '../../utils/locale';
import type { FluentMessageId } from '../../../typings/i10n';
import academicSearch from '../../core/tool/builtin/handlers/academic-search/index';
import type { ImportResult } from '../../types/literatureSearch';

const { callSearchAPI, deduplicateArticles, importArticle: doImportArticle } = academicSearch;
```
> `getString`/`FluentMessageId`（semantic.findSimilar 用）；`academicSearch` + 解构 + `ImportResult`（literature module-level，复制自 LiteratureSearchWindowBridge:12-16）。

- [ ] **Step 2: 加 3 字段（class 内，现有 `_profileAbortController` 后）**
```typescript
private buildGeneration = 0;
private cancelGeneration = -1;
private _searchAbortSignal: { aborted: boolean } | null = null;
```

- [ ] **Step 3: 合并 sendNotifyToIframe override（改现有 override）**

现有 override（throttle research.progress）改为合并 research + semantic：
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

- [ ] **Step 4: 合并 destroy（改现有 destroy）**

现有 destroy（profile abort + destroyThrottle）改为加 search abort + buildGeneration cancel：
```typescript
destroy(): void {
  if (this._profileAbortController) {
    this._profileAbortController.aborted = true;
    this._profileAbortController = null;
  }
  if (this._searchAbortSignal) {
    this._searchAbortSignal.aborted = true;
    this._searchAbortSignal = null;
  }
  this.cancelGeneration = this.buildGeneration;
  this.destroyThrottle();
  super.destroy();
}
```

- [ ] **Step 5: 加 13 case（tracking case 后、default 前）**

加分组注释 `// === 搜索（P4c：聚合 SemanticWindowBridge + LiteratureSearchWindowBridge） ===`，逐字复制：
- **semantic 9 case**（SemanticWindowBridge:52-308，**跳过 locale :311-319**）：`semantic.search`(:52) / `findSimilar`(:71) / `scanDuplicates`(:98, fire-and-forget) / `buildIndex`(:134, fire-and-forget) / `cancelBuild`(:190) / `rebuildIndex`(:199, fire-and-forget) / `getModelInfo`(:270) / `getIndexStatus`(:284) / `openItem`(:298)
- **literature 4 case**（LiteratureSearchWindowBridge:38-184，**跳过 locale :186-194**）：`literature.search`(:38) / `searchCancel`(:96) / `import`(:105) / `translate`(:166)

> **关键 1（fire-and-forget 逐字保留）**：semantic.scanDuplicates/buildIndex/rebuildIndex 的 sendResponse 立即 + async IIFE + sendNotifyToIframe(semantic.*Progress/Complete/Error) + return。逐字保留（含 buildGeneration/cancelGeneration 逻辑）。
> **关键 2（this 字段）**：semantic 用 `this.buildGeneration`/`this.cancelGeneration`/`this.sendNotifyToIframe`；literature 用 `this._searchAbortSignal`。逐字保留（Hub 继承 BaseWindowBridge + Step 2 新字段）。
> **关键 3（module-level）**：semantic.findSimilar 用 `getString(...)` + `FluentMessageId`；literature 用 `callSearchAPI`/`deduplicateArticles`/`doImportArticle`（Step 1 解构）。逐字保留。
> **关键 4（import 路径）**：HubWindowBridge 与两源 bridge 同在 `src/ui/<dir>/`，到 `src/core/...` 都是 `../../core/...`，路径一致。`getString` from `../../utils/locale`、`FluentMessageId` from `../../../typings/i10n`、`academicSearch` from `../../core/tool/builtin/handlers/academic-search/index`、`ImportResult` from `../../types/literatureSearch`——同级深度，逐字复制无需改路径。
> **关键 5（locale 跳过）**：locale.getString/getAll（Hub 已有 :83/:432）不复制。
> **注意**：SemanticWindowBridge:214 有 `Zotero.debug(...)`（rebuildIndex cleanup failed）——**这是 Zotero.debug，CLAUDE.md 禁令**。复制时**删掉这行 debug**（或保留？CLAUDE.md「禁止新增 Zotero.debug」）。**决策：删掉该 debug 行**（catch 内只保留空块或注释），避免新增 debug。

- [ ] **Step 6: 验证 tsc**
Run: `npx tsc --noEmit` → PASS

- [ ] **Step 7: Commit**
```bash
git add src/ui/hub/HubWindowBridge.ts
git commit -m "✨ feat(hub): P4c Task 1 — HubWindowBridge 聚合 semantic.* + literature.* handler"
```

---

## Task 2: SearchPane + HubMainArea + i18n

**Files:**
- Create: `src/react/components/Hub/SearchPane.tsx`
- Modify: `src/react/components/Hub/HubMainArea.tsx`
- Modify: `addon/locale/en-US/addon.ftl` + `addon/locale/zh-CN/addon.ftl`

- [ ] **Step 1: 新建 SearchPane.tsx**
```tsx
/**
 * SearchPane — Hub 搜索功能区主窗。
 * Semantic / Literature 两模式 toggle（spec §7.1），复用既有 dashboard。
 */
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
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'semantic'}
          className={`hub-search-mode-btn${mode === 'semantic' ? ' active' : ''}`}
          onClick={() => setMode('semantic')}
        >
          {getString('hub-search-mode-semantic')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'literature'}
          className={`hub-search-mode-btn${mode === 'literature' ? ' active' : ''}`}
          onClick={() => setMode('literature')}
        >
          {getString('hub-search-mode-literature')}
        </button>
      </div>
      <div className="hub-search-mode-content">
        {mode === 'semantic' ? <SemanticDashboard /> : <LiteratureSearchDashboard />}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: HubMainArea 加 search 分支**

import SearchPane + search 分支（graph 后、research 前，或 research 后——switch 顺序不影响，放 graph 后符合 HUB_TAB_ORDER 顺序 graph/search/research/tracking/stats）：
```tsx
import { SearchPane } from './SearchPane';
// hub-content 五元全实装：
{func === 'graph' ? (
  <GraphPane domainId="" />
) : func === 'search' ? (
  <SearchPane />
) : func === 'research' ? (
  <ResearchPane />
) : func === 'stats' ? (
  <div className="hub-stats-pane"><UsageDashboard /></div>
) : func === 'tracking' ? (
  <div className="hub-tracking-pane"><TrackingDashboard /></div>
) : (
  <HubPlaceholder func={func} />
)}
```
> search 分支渲染 `<SearchPane/>`（SearchPane 内部含 hub-search-pane wrapper，故 HubMainArea 不再包 wrapper）。fallback 保留（防御 future HubFunc）。

- [ ] **Step 3: i18n FTL keys**

`addon/locale/en-US/addon.ftl`（hub-tab-* 附近）加：
```
hub-search-mode-semantic = Semantic Search
hub-search-mode-literature = Literature
```
`addon/locale/zh-CN/addon.ftl` 对应加：
```
hub-search-mode-semantic = 语义检索
hub-search-mode-literature = 文献搜索
```

- [ ] **Step 4: 验证 tsc + Commit**
Run: `npx tsc --noEmit` → PASS
```bash
git add src/react/components/Hub/SearchPane.tsx src/react/components/Hub/HubMainArea.tsx addon/locale/en-US/addon.ftl addon/locale/zh-CN/addon.ftl
git commit -m "✨ feat(hub): P4c Task 2 — SearchPane（Semantic/Literature toggle）+ search 分支 + i18n"
```

---

## Task 3: CSS + 验证

**Files:** Modify `addon/content/chat/react/leadero-hub.css`

- [ ] **Step 1: 加 hub-search CSS**

在 `.hub-tracking-pane` 规则后、Responsive 前：
```css
/* ==================== Search Pane（P4c：Semantic/Literature 模式 toggle） ==================== */
.leadero-root .hub-search-pane {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* 模式 toggle（segmented，参考 hub-functab 文雅风格） */
.leadero-root .hub-search-mode-toggle {
  display: flex;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--fill-quinary);
  flex-shrink: 0;
}
.leadero-root .hub-search-mode-btn {
  padding: var(--space-1) var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--fill-secondary);
  font-size: var(--text-base);
  font-weight: 500;
  cursor: pointer;
  transition: color var(--transition-fast), background var(--transition-fast);
}
.leadero-root .hub-search-mode-btn:hover {
  color: var(--fill-primary);
  background: var(--fill-senary);
}
.leadero-root .hub-search-mode-btn.active {
  color: var(--leadero-brand);
  background: var(--fill-quinary);
  font-weight: 600;
}

/* dashboard 容器：flex:1 承载，两 dashboard 无 width:100% 需 flex:1 撑满（同 P4b） */
.leadero-root .hub-search-mode-content {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
.leadero-root .hub-search-mode-content .semantic-dashboard,
.leadero-root .hub-search-mode-content .literature-search-dashboard {
  flex: 1;
  min-width: 0;
}
```
> 两 dashboard 已 `height:100%`（正确），不覆盖 height。`flex:1; min-width:0` 撑满 hub-search-mode-content 宽度（同 P4b tracking）。CSS 规范：`.leadero-root` 起始、全 token、禁渐变/毛玻璃。

- [ ] **Step 2: build**
Run: `npm run build` → 成功（check-css-scope + gen-locale-keys 含新 hub-search-mode-* + tsc + webpack）

- [ ] **Step 3: npm test**
Run: `npm test` → 加载无错（既有 pass + flaky 与 P4c 无关）

- [ ] **Step 4: Commit**
```bash
git add addon/content/chat/react/leadero-hub.css
git commit -m "✨ feat(hub): P4c Task 3 — search pane CSS（mode toggle + 两 dashboard flex 撑满）"
```

---

## Self-Review

**1. Spec 覆盖**
- SearchPane 模式 toggle → Task 2 ✓
- Bridge 聚合 semantic + literature → Task 1（13 method + 字段 + override + destroy + import）✓
- CSS → Task 3 ✓
- i18n（hub-search-mode-*）→ Task 2 Step 3 ✓
- 两 dashboard notify 链路 → 通用 onBackendEvent（已验证），Task 1 逐字复制 sendNotifyToIframe ✓

**2. Placeholder 扫描**
- Task 1 override/destroy/字段/import 给完整代码；13 case 行号引用 + 5 关键点（同 P4a/P4b 风格）
- Task 2 SearchPane 完整代码 + HubMainArea 五元 + FTL keys
- Task 3 CSS 完整
- 无 TBD/TODO

**3. 类型一致**
- `FluentMessageId` import → semantic.findSimilar `getString(... as FluentMessageId)` ✓
- `ImportResult` import → literature.import 返回 ImportResult[] ✓
- `buildGeneration`/`cancelGeneration`/`_searchAbortSignal` 字段 → case 内 this 引用 ✓
- SemanticDashboard/LiteratureSearchDashboard 无 props → SearchPane 不传 ✓
- SearchMode type → SearchPane mode state ✓

**4. Zotero.debug 禁令**
- SemanticWindowBridge:214 的 `Zotero.debug(...)`（rebuildIndex cleanup）——Task 1 Step 5 关键 5 明确**删掉**（CLAUDE.md 禁新增 debug）

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-07-09-leadero-hub-p4c-search.md`.

**执行方式**：subagent-driven（每 task implementer + 两阶段 review），同 P4a/P4b。

**分支**：`feature/leadero-hub-p4c`（从 master `604b2692` 开，已建）

> **关键提醒**：
> - Task 1（最复杂）：13 case（semantic 9 + literature 4）+ 3 字段 + override 合并（research + semantic throttle）+ destroy 合并（3 类清理）+ module-level import。**删 SemanticWindowBridge:214 的 Zotero.debug**。skip locale。
> - Task 2：SearchPane（mode toggle）+ HubMainArea 五元 + FTL hub-search-mode-*（en-US + zh-CN）。
> - Task 3：hub-search-pane + toggle + 两 dashboard flex:1（不覆盖 height，同 P4b）。
> - P4c 不实测（同 P4a/P4b，P7 兜底）。
> - **HubWindowBridge P4c 后 ~900 行**，接近 1000「必须拆」。P4c 不拆（机械聚合），**强烈建议 P4c 后立即拆分**（独立 task：提取 hubHandlers/*.ts）。
> - P4c 完成 = HubFunc 5 个全实装。
