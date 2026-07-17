# Brain 整合到 Hub 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 Academic Brain 的 4 个 tab 整合为 Hub 的新顶层 tab，保留独立窗口兼容。

**Architecture:** Brain 作为 Hub 的第 6 个 slot（`brain`），内部用子 tab 切换 4 个视图。HubWindowBridge 将 `brain.*`/`lens.*` 请求委托给从 BrainWindowBridge 提取的共享处理函数。Brain tab 组件通过已有的 `getBridge()` 自动获取 `__hubBridge`，无需修改。

**Tech Stack:** TypeScript + React + XUL + postMessage bridge

**Spec:** `docs/superpowers/specs/2026-07-10-brain-hub-integration-design.md`

---

## 文件结构

| 文件 | 职责 |
|------|------|
| `src/react/components/Hub/hubTypes.ts` | Hub 函数类型 + 配置 |
| `src/react/components/Hub/HubTopTabs.tsx` | 顶部 tab 导航 |
| `src/react/components/Hub/HubMainArea.tsx` | Pane slot 容器 |
| `src/react/components/Hub/BrainPane.tsx` | **新增** — Hub 内 Brain 容器 |
| `src/ui/brain/brainHandlers.ts` | **新增** — 从 BrainWindowBridge 提取的共享处理函数 |
| `src/ui/brain/BrainWindowBridge.ts` | 改为调用共享处理函数 |
| `src/ui/hub/HubWindowBridge.ts` | 新增 brain/lens 路由委托 |
| `src/react/components/Brain/shared.ts` | 暴露 `bridge()` 和事件订阅工具 |
| `addon/content/chat/react/leadero-hub.css` | Hub 样式（含 Brain pane 子 tab） |
| `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl` | i18n 字符串 |
| `src/locale-keys.generated.ts` + `typings/i10n.d.ts` | locale 类型声明 |

---

### Task 1: 扩展 Hub 类型系统

**Files:**
- Modify: `src/react/components/Hub/hubTypes.ts`

- [ ] **Step 1: 在 HubFunc 类型和配置中新增 brain**

在 `hubTypes.ts` 中：

```typescript
// 修改 HubFunc 类型，在末尾添加 'brain'
export type HubFunc =
  | 'graph' | 'search' | 'research' | 'tracking' | 'stats' | 'brain';

// 修改 HUB_FUNCS，添加 brain 配置
export const HUB_FUNCS: Record<HubFunc, FuncConfig> = {
  graph:    { sidebar: 'topic'  },
  research: { sidebar: 'task'   },
  tracking: { sidebar: null     },
  search:   { sidebar: null     },
  stats:    { sidebar: null     },
  brain:    { sidebar: null     },
};

// 修改 HUB_TAB_ORDER，brain 放在最后
/** 顶部 tab 顺序（6 个：图谱/搜索/研究/追踪/统计/学术脑） */
export const HUB_TAB_ORDER: HubFunc[] = ['graph', 'search', 'research', 'tracking', 'stats', 'brain'];
```

- [ ] **Step 2: 在 HubTopTabs.tsx 的 TAB_LABELS 中添加 brain**

在 `HubTopTabs.tsx` 中添加 `brain` 到 `TAB_LABELS`：

```typescript
const TAB_LABELS: Record<HubFunc, string> = {
  graph: 'hub-tab-graph', search: 'hub-tab-search', research: 'hub-tab-research',
  tracking: 'hub-tab-tracking', stats: 'hub-tab-stats', brain: 'hub-tab-brain',
};
```

- [ ] **Step 3: 添加 i18n 字符串**

在 3 个 FTL 文件中各添加一行：

`addon/locale/en-US/addon.ftl` — 在 `hub-tab-stats` 附近添加：
```
hub-tab-brain = Academic Brain
```

`addon/locale/zh-CN/addon.ftl` — 在 `hub-tab-stats` 附近添加：
```
hub-tab-brain = 学术脑
```

`addon/locale/zh-TW/addon.ftl` — 在 `hub-tab-stats` 附近添加：
```
hub-tab-brain = 學術腦
```

同时在 `src/locale-keys.generated.ts` 的 `hub-tab-*` 组中添加 `"hub-tab-brain"`。

- [ ] **Step 4: 运行类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误

- [ ] **Step 5: Commit**

```bash
git add src/react/components/Hub/hubTypes.ts src/react/components/Hub/HubTopTabs.tsx addon/locale/en-US/addon.ftl addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl src/locale-keys.generated.ts typings/i10n.d.ts
git commit -m "✨ feat(hub): 新增 brain 函数类型 + i18n 标签"
```

---

### Task 2: 创建 BrainPane 容器组件

**Files:**
- Create: `src/react/components/Hub/BrainPane.tsx`

- [ ] **Step 1: 创建 BrainPane.tsx**

```typescript
import React, { useCallback, useEffect, useState } from 'react';
import { getString } from '../../utils/locale';
import { bridgeRequest } from '../../utils/bridge';
import {
  NAV_ITEMS,
  type ViewType,
  type BrainStats,
  type ExtractionProgress,
  type ExtractionResult,
  type ExtractionStatus,
} from '../Brain/shared';
import { BrainOverview } from '../Brain/tabs/BrainOverview';
import { BrainConceptsTab } from '../Brain/tabs/BrainConceptsTab';
import { BrainInsightsTab } from '../Brain/tabs/BrainInsightsTab';
import { BrainLensTab } from '../Brain/tabs/BrainLensTab';
import EmptyState from '../ui/EmptyState';
import ErrorBoundary from '../ui/ErrorBoundary';

/**
 * BrainPane — Hub 内的 Brain 容器。
 *
 * 复用 BrainDashboard 的状态管理（stats + extraction state lifted）
 * 和 4 个 tab 组件。区别在于：
 * - 使用 Hub 风格的子 tab 栏（水平排列）代替独立窗口的侧边导航
 * - 通过 getBridge() 自动获取 __hubBridge（已在 Hub iframe 中设置）
 */
export function BrainPane(): React.ReactElement {
  const [view, setView] = useState<ViewType>('overview');
  const [stats, setStats] = useState<BrainStats | null>(null);
  const [loading, setLoading] = useState(true);

  const [extractionStatus, setExtractionStatus] = useState<ExtractionStatus>('idle');
  const [extractionProgress, setExtractionProgress] = useState<ExtractionProgress>({ done: 0, total: 0 });
  const [extractionResult, setExtractionResult] = useState<ExtractionResult | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      const result = await bridgeRequest<BrainStats>('brain.getStats');
      if (result) setStats(result);
    } catch { /* bridge error */ }
    setLoading(false);
  }, []);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  // 订阅提取进度事件 — 通过 Hub bridge 的 PostMessageBridge
  useEffect(() => {
    const { getBridge } = require('../../utils/bridge');
    const br = getBridge();
    if (!br) return;

    const unsubProgress = br.on('brain.extractionProgress', (payload: any) => {
      setExtractionProgress({ done: payload.done, total: payload.total });
    });
    const unsubComplete = br.on('brain.extractionComplete', (payload: any) => {
      setExtractionStatus('complete');
      setExtractionResult(payload);
      fetchStats();
    });

    return () => { unsubProgress(); unsubComplete(); };
  }, [fetchStats]);

  return (
    <ErrorBoundary>
      <div className="hub-brain-pane">
        {/* 子 tab 栏 */}
        <div className="hub-brain-tabs" role="tablist">
          {NAV_ITEMS.map(item => (
            <button
              key={item.id}
              className={`hub-brain-tab${view === item.id ? ' active' : ''}`}
              role="tab"
              aria-selected={view === item.id}
              onClick={() => setView(item.id)}
            >
              {getString(item.labelKey)}
            </button>
          ))}
          <div className="hub-brain-tabs-spacer" />
          {stats && (
            <span className="hub-brain-tabs-stats">
              {stats.totalKnowledge} {getString('brain-stats-concepts')} · {stats.totalRelations} {getString('brain-stats-relations')}
            </span>
          )}
          {extractionStatus === 'running' && (
            <span className="hub-brain-tabs-extraction-badge">
              <div className="leadero-spinner leadero-spinner-sm" />
              {extractionProgress.done}/{extractionProgress.total}
            </span>
          )}
        </div>

        {/* 内容区 */}
        <div className="hub-brain-content">
          {loading ? (
            <EmptyState icon={<div className="leadero-spinner" />}>
              <div>{getString('common-loading')}</div>
            </EmptyState>
          ) : (
            <>
              {view === 'overview' && (
                <BrainOverview
                  stats={stats}
                  onNavigate={setView}
                  onRefresh={fetchStats}
                  extractionStatus={extractionStatus}
                  extractionProgress={extractionProgress}
                  extractionResult={extractionResult}
                  onSetExtractionStatus={setExtractionStatus}
                  onSetExtractionProgress={setExtractionProgress}
                  onSetExtractionResult={setExtractionResult}
                />
              )}
              {view === 'concepts' && <BrainConceptsTab />}
              {view === 'insights' && <BrainInsightsTab />}
              {view === 'lens' && <BrainLensTab />}
            </>
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}
```

> **注意**：BrainPane 中订阅事件使用了 `getBridge()`（动态 import 的 bridge 工具），这确保在 Hub iframe 中获取的是 `__hubBridge`。Brain 的 4 个 tab 组件内部通过 `brainRequest`（即 `bridgeRequest`）发请求，同样自动走 `__hubBridge`。无需修改任何 tab 组件。

- [ ] **Step 2: 运行类型检查**

Run: `npx tsc --noEmit`
Expected: 可能因为 BrainPane 引用的组件路径报错（如果 import 路径不对需微调）

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Hub/BrainPane.tsx
git commit -m "✨ feat(hub): 新增 BrainPane 容器组件"
```

---

### Task 3: 将 BrainPane 集成到 HubMainArea

**Files:**
- Modify: `src/react/components/Hub/HubMainArea.tsx`

- [ ] **Step 1: 在 HubMainArea 中添加 BrainPane slot**

在 `HubMainArea.tsx` 中：

1. 添加 import：
```typescript
import { BrainPane } from './BrainPane';
```

2. 在 JSX 中，`tracking` slot 之后添加：
```typescript
{mounted.has('brain') && slot(func === 'brain', <BrainPane />)}
```

- [ ] **Step 2: 运行类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Hub/HubMainArea.tsx
git commit -m "✨ feat(hub): HubMainArea 新增 BrainPane slot"
```

---

### Task 4: 提取 Brain 共享处理函数

**Files:**
- Create: `src/ui/brain/brainHandlers.ts`

这一步将 BrainWindowBridge 中 `handleRequest` 的全部 switch case 提取为独立函数，以便 HubWindowBridge 和 BrainWindowBridge 共享。

- [ ] **Step 1: 创建 brainHandlers.ts**

```typescript
/**
 * Brain 共享处理函数 — 从 BrainWindowBridge.handleRequest() 提取。
 *
 * HubWindowBridge 和 BrainWindowBridge 都通过此模块路由 brain.* / lens.* 请求，
 * 避免重复代码。每个函数返回 { result, error } 供调用方组装 response。
 */

import { getPref } from '../../utils/prefs';

export interface HandlerResult {
  result: any;
  error: string | null;
}

/**
 * 处理单个 brain.* / lens.* 请求。
 * 调用方需传入 notifier 回调（用于 fire-and-forget 的提取进度推送），
 * 以及 sendResponse 回调（用于提前响应的场景如 brain.startExtraction）。
 */
export async function handleBrainMethod(
  method: string,
  payload: any,
  notifier: (event: string, payload: any) => void,
  sendEarlyResponse?: (id: string | number, result: any, error: string | null) => void,
  requestId?: string | number,
): Promise<HandlerResult> {
  let result: any = null;
  let error: string | null = null;

  try {
    switch (method) {
      case 'brain.getStats': {
        const { default: store } = await import('../../core/brain/AcademicBrainStore');
        result = await store.getStats();
        break;
      }
      case 'brain.searchKnowledge': {
        const { default: store } = await import('../../core/brain/AcademicBrainStore');
        result = await store.searchKnowledge(
          payload?.query || '',
          payload?.filters || {},
          payload?.page || 1,
          payload?.pageSize || 20,
        );
        break;
      }
      case 'brain.getConcept': {
        const { default: store } = await import('../../core/brain/AcademicBrainStore');
        result = await store.getKnowledge(payload?.id);
        break;
      }
      case 'brain.getConceptDetail': {
        const { default: store } = await import('../../core/brain/AcademicBrainStore');
        const concept = await store.getKnowledge(payload?.id);
        const relations = await store.getRelationsForConcept(payload?.id);
        const enriched = [];
        for (const r of relations) {
          const otherId = r.sourceId === payload?.id ? r.targetId : r.sourceId;
          const other = await store.getKnowledge(otherId);
          enriched.push({ ...r, conceptName: other?.concept || `#${otherId}`, conceptLevel: other?.level || null });
        }
        result = { concept, relations: enriched };
        break;
      }
      case 'brain.deleteKnowledge': {
        const { default: store } = await import('../../core/brain/AcademicBrainStore');
        await store.deleteKnowledge(payload?.ids || []);
        result = { success: true };
        break;
      }
      case 'brain.setHidden': {
        const { default: store } = await import('../../core/brain/AcademicBrainStore');
        await store.setHidden(payload?.id, !!payload?.hidden);
        result = { success: true };
        break;
      }
      case 'brain.getNetwork': {
        const { default: relationBuilder } = await import('../../core/brain/RelationBuilder');
        result = await relationBuilder.expandNetwork(
          payload?.seedConcepts || [],
          payload?.depth ?? 2,
          payload?.maxNodes ?? 30,
        );
        break;
      }
      case 'brain.exportKnowledge': {
        const { default: store } = await import('../../core/brain/AcademicBrainStore');
        result = await store.exportKnowledge(payload?.ids, payload?.format || 'json');
        break;
      }
      case 'brain.getAllDomains': {
        const { default: store } = await import('../../core/brain/AcademicBrainStore');
        result = await store.getAllDomains();
        break;
      }
      case 'brain.getTopConcepts': {
        const { default: store } = await import('../../core/brain/AcademicBrainStore');
        result = await store.getTopConcepts(payload?.limit || 20);
        break;
      }
      case 'brain.generateDigest': {
        const { default: brainHandlers } = await import('../../core/tool/builtin/handlers/brain');
        result = await brainHandlers.brainGenerateDigest({
          type: payload?.type,
          domain: payload?.domain,
          since: payload?.since,
          page: payload?.page,
          pageSize: payload?.pageSize,
        });
        break;
      }
      case 'brain.getCollections': {
        const cols = await (Zotero as any).Collections.getByLibrary(
          (Zotero as any).Libraries.userLibraryID,
        );
        result = (cols || []).map((c: any) => ({
          id: c.id,
          name: c.name,
          itemCount: c.getChildItems?.()?.length ?? 0,
          parentId: c.parentID ?? null,
        }));
        break;
      }
      case 'brain.getProcessedItems': {
        const { default: storePI } = await import('../../core/brain/AcademicBrainStore');
        const itemIds = await storePI.getAllProcessedItemIds();
        const items: Array<{ id: number; title: string }> = [];
        for (const id of itemIds) {
          try {
            const item = await Zotero.Items.getAsync(id);
            if (item) items.push({ id, title: item.getField('title') || `#${id}` });
          } catch { /* skip */ }
        }
        items.sort((a, b) => a.title.localeCompare(b.title));
        result = items;
        break;
      }
      case 'brain.getCollectionStats': {
        if (!payload?.collectionId) {
          error = 'collectionId is required';
          break;
        }
        const { default: storeCS } = await import('../../core/brain/AcademicBrainStore');
        result = await storeCS.getCollectionStats(payload.collectionId);
        break;
      }
      case 'brain.getBatchCollectionStats': {
        if (!Array.isArray(payload?.collections)) {
          error = 'collections array is required';
          break;
        }
        const { default: storeBatch } = await import('../../core/brain/AcademicBrainStore');
        const batchMap = await storeBatch.getBatchCollectionStats(payload.collections);
        result = Object.fromEntries(batchMap);
        break;
      }
      case 'brain.startExtraction': {
        if (!getPref('brain.enabled')) {
          error = 'brain.notEnabled';
          break;
        }
        const { default: brainTriggers } = await import('../../core/brain/BrainTriggers');
        if (brainTriggers.isExtracting) {
          error = 'brain.alreadyExtracting';
          break;
        }
        if (brainTriggers.isAutoProcessing) {
          error = 'brain.queueBusy';
          break;
        }
        const { default: modelRouter } = await import('../../core/ai/ModelRouter');
        if (!modelRouter.resolve('agent.agent')) {
          error = 'brain.noAgentModel';
          break;
        }

        let itemIds: number[] = payload?.itemIds || [];
        const collectionIds: number[] = payload?.collectionIds || (payload?.collectionId ? [payload.collectionId] : []);
        if (collectionIds.length > 0) {
          const { default: storeSE } = await import('../../core/brain/AcademicBrainStore');
          for (const cid of collectionIds) {
            const colIds = await storeSE.getCollectionPaperIds(cid);
            itemIds = itemIds.length > 0 ? [...new Set([...itemIds, ...colIds])] : colIds;
          }
        } else if (itemIds.length === 0) {
          const { default: storeSE2 } = await import('../../core/brain/AcademicBrainStore');
          itemIds = await storeSE2.getAllLibraryPaperIds();
        }
        if (itemIds.length === 0) {
          result = { jobStarted: false, totalItems: 0 };
          break;
        }

        const totalItems = itemIds.length;

        // 提前响应
        if (sendEarlyResponse && requestId != null) {
          sendEarlyResponse(requestId, { jobStarted: true, totalItems }, null);
        }

        setTimeout(() => {
          brainTriggers.extractItems(itemIds, {
            skipProcessed: payload?.skipProcessed !== false,
            force: payload?.force === true,
            onProgress: (done: number, total: number) => {
              notifier('brain.extractionProgress', { done, total });
            },
          }).then((res) => {
            notifier('brain.extractionComplete', res);
          }).catch((err: any) => {
            notifier('brain.extractionComplete', {
              processed: 0, failed: 0, newConcepts: 0,
              error: err?.message || 'unknown',
            });
          });
        }, 0);

        // 如果已提前响应，返回特殊标记让调用方跳过 sendResponse
        return { result: { _earlyResponse: true }, error: null };
      }
      case 'brain.cancelExtraction': {
        const { default: brainTriggers2 } = await import('../../core/brain/BrainTriggers');
        result = { success: brainTriggers2.cancelExtraction() };
        break;
      }
      case 'lens.createInquiry': {
        if (!payload?.question || typeof payload.question !== 'string') {
          error = 'question (string) is required';
          break;
        }
        const { default: lensStore } = await import('../../core/brain/domainLens/DomainLensStore');
        const id = await lensStore.createInquiry({
          question: payload.question,
          scopeType: payload?.scopeType,
          scope: payload?.scope ?? {},
        });
        result = { id };
        break;
      }
      case 'lens.listInquiries': {
        const { default: lensStore } = await import('../../core/brain/domainLens/DomainLensStore');
        result = { items: await lensStore.listInquiries() };
        break;
      }
      case 'lens.getInquiry': {
        if (payload?.id == null) { error = 'id is required'; break; }
        const { default: lensStore } = await import('../../core/brain/domainLens/DomainLensStore');
        result = await lensStore.getInquiry(payload.id);
        break;
      }
      case 'lens.deleteInquiry': {
        if (payload?.id == null) { error = 'id is required'; break; }
        const { default: lensStore } = await import('../../core/brain/domainLens/DomainLensStore');
        await lensStore.deleteInquiry(payload.id);
        result = { ok: true };
        break;
      }
      case 'lens.updateInquiryStatus': {
        if (payload?.id == null || !payload?.status) {
          error = 'id and status are required';
          break;
        }
        const { default: lensStore } = await import('../../core/brain/domainLens/DomainLensStore');
        await lensStore.updateInquiryStatus(payload.id, payload.status);
        result = { ok: true };
        break;
      }
      case 'lens.addExternalSource': {
        const { default: lensStore } = await import('../../core/brain/domainLens/DomainLensStore');
        const id = await lensStore.addExternalSource({
          sourceKind: payload?.sourceKind,
          ref: payload?.ref,
          title: payload?.title,
          rawText: payload?.rawText ?? '',
        });
        result = { id };
        break;
      }
      case 'lens.ingestExternalSource': {
        const { default: adapter } = await import('../../core/brain/domainLens/LensExternalSourceAdapter');
        result = await adapter.ingest(payload?.id);
        break;
      }
      case 'lens.getAggregateCounts': {
        const { default: aggregator } = await import('../../core/brain/domainLens/LensAggregator');
        result = await aggregator.getAggregateCounts(payload?.inquiryId);
        break;
      }
      case 'lens.getContradictions': {
        const { default: aggregator } = await import('../../core/brain/domainLens/LensAggregator');
        result = { items: await aggregator.getContradictions(payload?.inquiryId) };
        break;
      }
      case 'lens.getConsensus': {
        const { default: aggregator } = await import('../../core/brain/domainLens/LensAggregator');
        result = { items: await aggregator.getConsensus(payload?.inquiryId) };
        break;
      }
      case 'lens.getOpenIssues': {
        const { default: aggregator } = await import('../../core/brain/domainLens/LensAggregator');
        result = { items: await aggregator.getOpenIssues(payload?.inquiryId) };
        break;
      }
      case 'lens.getCrossDomain': {
        const { default: aggregator } = await import('../../core/brain/domainLens/LensAggregator');
        result = { items: await aggregator.getCrossDomain(payload?.inquiryId) };
        break;
      }
      default:
        error = `Unknown brain method: ${method}`;
    }
  } catch (e: any) {
    error = e.message || String(e);
  }

  return { result, error };
}
```

- [ ] **Step 2: Commit**

```bash
git add src/ui/brain/brainHandlers.ts
git commit -m "♻️ refactor(brain): 提取共享处理函数到 brainHandlers.ts"
```

---

### Task 5: BrainWindowBridge 改用共享处理函数

**Files:**
- Modify: `src/ui/brain/BrainWindowBridge.ts`

- [ ] **Step 1: 简化 BrainWindowBridge.handleRequest**

将 BrainWindowBridge 的 `handleRequest` 方法简化为调用共享处理函数：

```typescript
import { BaseWindowBridge, restoreUndefined } from '../../bridge/BaseWindowBridge';
import { handleBrainMethod } from './brainHandlers';

export class BrainWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'brainBridge');
  }

  protected async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    const { result, error } = await handleBrainMethod(
      method,
      payload,
      // notifier — 直接用 this.sendNotifyToIframe
      (event: string, payload: any) => this.sendNotifyToIframe(event, payload),
      // sendEarlyResponse — 用于 brain.startExtraction 提前响应
      (reqId: string | number, res: any, err: string | null) =>
        this.sendResponse(reqId, res, err, source),
      id,
    );

    // brain.startExtraction 返回 _earlyResponse 标记时跳过统一 sendResponse
    if (result?._earlyResponse) return;

    this.sendResponse(id, result, error, source);
  }
}
```

- [ ] **Step 2: 运行类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误

- [ ] **Step 3: Commit**

```bash
git add src/ui/brain/BrainWindowBridge.ts
git commit -m "♻️ refactor(brain): BrainWindowBridge 改用共享处理函数"
```

---

### Task 6: HubWindowBridge 新增 brain/lens 路由

**Files:**
- Modify: `src/ui/hub/HubWindowBridge.ts`

- [ ] **Step 1: 在 HubWindowBridge.handleRequest 中添加 brain/lens 委托**

在 `HubWindowBridge.ts` 顶部的 import 区域添加：
```typescript
import { handleBrainMethod } from '../brain/brainHandlers';
```

在 `handleRequest` 的 switch 中，找到 `default: error = ...` 之前，添加 brain/lens 路由：

```typescript
        // === Brain（聚合 BrainWindowBridge） ===
        case 'brain.getNetwork': {
          // brain.getNetwork 已在上面处理（Graph concept 层），此处不重复
          // 但如果走到这里说明是其他参数组合，仍委托给共享函数
          const { result: br, error: be } = await handleBrainMethod(
            method, payload,
            (evt: string, p: any) => this.sendNotifyToIframe(evt, p),
          );
          result = br;
          error = be;
          break;
        }
```

> **等等** — 仔细看 HubWindowBridge 已有 `brain.getNetwork` case（line 156-163）。更好的做法是：在 switch 开头用一个前缀判断统一委托。

**修改后的方案**：在 switch 的第一个 case 之前，添加前缀判断：

```typescript
      // === Brain / Lens 委托（前缀匹配） ===
      if (method.startsWith('brain.') || method.startsWith('lens.')) {
        // brain.getNetwork 已在下方有专门 case，跳过委托
        // 其余 brain.* / lens.* 全部委托给共享处理函数
        if (method !== 'brain.getNetwork') {
          const handled = await handleBrainMethod(
            method, payload,
            (evt: string, p: any) => this.sendNotifyToIframe(evt, p),
            (reqId: string | number, res: any, err: string | null) =>
              this.sendResponse(reqId, res, err, source),
            id,
          );
          if (handled.result?._earlyResponse) return;
          result = handled.result;
          error = handled.error;
          break;
        }
        // brain.getNetwork 落入下方原有 case
      }
```

这段代码应插入在 `switch (method) {` 之后、第一个 case 之前。

- [ ] **Step 2: 添加 Hub LOCALE_KEYS**

在 HubWindowBridge 中找到 `LOCALE_KEYS` 相关配置（或 static locale keys），确保 Brain 相关的 locale keys 被包含。

> **注意**：当前 HubWindowBridge 和 BrainWindowBridge 都没有 `LOCALE_KEYS` 常量（grep 确认无匹配）。locale 是通过 iframe 端的 `initLocaleCache()` 加载的，Brain 相关的 FTL 字符串已存在。无需额外操作。

- [ ] **Step 3: 运行类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误

- [ ] **Step 4: Commit**

```bash
git add src/ui/hub/HubWindowBridge.ts
git commit -m "✨ feat(hub): HubWindowBridge 新增 brain/lens 路由委托"
```

---

### Task 7: Brain 事件订阅适配（shared.ts 导出 bridge 工具）

**Files:**
- Modify: `src/react/components/Brain/shared.ts`

- [ ] **Step 1: 导出 getBridge 供 BrainPane 事件订阅使用**

当前 `shared.ts` 导出的 `bridge()` 直接返回 `window.__bridge`。在 Hub iframe 中，bridge 实例是 `window.__hubBridge`（由 `mountDashboard` 设置的 `window.__bridge` PostMessageBridge 封装）。

查看 `index.tsx` 的 `mountDashboard` 函数：它创建 `new PostMessageBridge()` 并赋给 `window.__bridge`。所以在 Hub 中，`window.__bridge` 已经是可用的 PostMessageBridge。

**关键问题**：Hub 的 `mountDashboard` 调用时设置了 `window.__bridge = new PostMessageBridge()`。这个 PostMessageBridge 的 `on()` 方法能接收到 host 侧 `sendNotifyToIframe` 推送的事件吗？

查看 `PostMessageBridge.ts` 的 `on()` 实现 — 它通过 `window.addEventListener('message', ...)` 监听 host 推送的 `leadero-notify` 消息。**所以 `bridge().on()` 在 Hub 中也能正常工作**。

因此 `shared.ts` 的 `bridge()` 导出在 Hub 中也能正常获取 PostMessageBridge。**无需修改 shared.ts**。

但 BrainPane 需要用 `getBridge()` 而非 `bridge()`（因为 `bridge()` 直接访问 `__bridge`，而 Hub 中 `__bridge` 已被 `mountDashboard` 设置为 PostMessageBridge，两者是同一个）。所以 BrainPane 中直接用 `bridge()` 即可。

**修改 BrainPane.tsx**：将 Task 2 中的 `require('../../utils/bridge')` 改为直接使用 `bridge()` from shared.ts：

```typescript
import { bridge } from '../Brain/shared';
```

然后事件订阅改为：
```typescript
useEffect(() => {
  const br = bridge();
  if (!br) return;

  const unsubProgress = br.on('brain.extractionProgress', (payload: any) => {
    setExtractionProgress({ done: payload.done, total: payload.total });
  });
  const unsubComplete = br.on('brain.extractionComplete', (payload: any) => {
    setExtractionStatus('complete');
    setExtractionResult(payload);
    fetchStats();
  });

  return () => { unsubProgress(); unsubComplete(); };
}, [fetchStats]);
```

- [ ] **Step 2: 运行类型检查**

Run: `npx tsc --noEmit`

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Hub/BrainPane.tsx
git commit -m "🔧 fix(hub): BrainPane 事件订阅使用 bridge() 工具"
```

---

### Task 8: 添加 Brain Pane 样式

**Files:**
- Modify: `addon/content/chat/react/leadero-hub.css`

- [ ] **Step 1: 在 leadero-hub.css 末尾添加 Brain pane + 子 tab 样式**

```css
/* ==================== Brain Pane ==================== */
.leadero-root .hub-brain-pane {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.leadero-root .hub-brain-tabs {
  display: flex;
  align-items: center;
  padding: 0 var(--space-4);
  height: 38px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--fill-quinary);
  gap: var(--space-1);
}

.leadero-root .hub-brain-tab {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--space-3);
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--fill-tertiary);
  font-size: var(--text-sm);
  font-weight: 500;
  border-bottom: 2px solid transparent;
  transition: color var(--transition-fast), border-color var(--transition-fast);
  white-space: nowrap;
}

.leadero-root .hub-brain-tab:hover {
  color: var(--fill-primary);
  background: var(--fill-senary);
}

.leadero-root .hub-brain-tab.active {
  color: var(--fill-primary);
  font-weight: 600;
  border-bottom-color: var(--leadero-brand);
}

.leadero-root .hub-brain-tabs-spacer {
  flex: 1;
}

.leadero-root .hub-brain-tabs-stats {
  font-size: var(--text-xs);
  color: var(--fill-tertiary);
}

.leadero-root .hub-brain-tabs-extraction-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-xs);
  color: var(--accent-blue-600);
}
```

- [ ] **Step 2: Commit**

```bash
git add addon/content/chat/react/leadero-hub.css
git commit -m "🎨 style(hub): Brain pane 子 tab 样式"
```

---

### Task 9: 构建验证

- [ ] **Step 1: 运行完整类型检查**

Run: `npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 2: 运行构建**

Run: `npm run build`
Expected: 构建成功

- [ ] **Step 3: Commit（如有修复）**

```bash
git add -A
git commit -m "🔧 fix: 构建修复"
```

---

## 自检清单

1. **Spec 覆盖**：
   - ✅ 类型系统扩展 → Task 1
   - ✅ BrainPane 容器 → Task 2
   - ✅ HubMainArea 集成 → Task 3
   - ✅ Bridge 共享处理函数 → Task 4
   - ✅ BrainWindowBridge 简化 → Task 5
   - ✅ HubWindowBridge 路由委托 → Task 6
   - ✅ 事件订阅适配 → Task 7
   - ✅ 样式适配 → Task 8
   - ✅ i18n → Task 1 (Step 3)
   - ✅ Graph concept 层数据源统一 → 无需改动（已统一）
   - ✅ 独立窗口保留 → Task 5（BrainWindowBridge 仍存在且简化后功能不变）

2. **占位符扫描**：无 TBD/TODO

3. **类型一致性**：`handleBrainMethod` 返回 `HandlerResult { result, error }`，BrainWindowBridge 和 HubWindowBridge 的消费方式一致
