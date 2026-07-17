# LeaDero Hub — P3 研究合并 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Checkbox (`- [ ]`) tracking.

**Goal:** 把 Hub 研究功能区从 HubPlaceholder 占位改为 UnifiedTaskDashboard——复用 PipelineEngine + research-task preset，左栏任务列表 + 主窗任务详情（Active/Completed View）+ 方法选择器。

**Architecture:** `ResearchHubProvider`（React Context，状态常驻 = keep-alive 友好）+ `useResearchHub` hook（复用 ResearchDashboard 的状态/订阅/handlers 逻辑）包裹在 HubRoot。HubSidebar `task` pane 渲染 `ResearchTaskList`（TaskCard + filter + 新建），HubMainArea `func==='research'` 渲染 `ResearchPane`（view 路由 ActiveResearchView/CompletedResearchView/MethodSelector/Empty）。HubWindowBridge 聚合 `research.*` 11 method + 4 notify（start/resume 是 fire-and-forget）。**直接复用**现有 ActiveResearchView/CompletedResearchView/NewResearchForm/TaskCard/PipelineEngine/PipelineSession（不修改其业务逻辑），只改 TaskCard 加 method-badge。

**Tech Stack:** TypeScript + React + PipelineEngine/PipelineSession + leadero design tokens。

**Spec:** `docs/superpowers/specs/2026-07-07-leadero-hub-design.md` §7.2（研究）、§17 P3
**P2:** 已完成（图谱合并，`eecb7094`）
**Explore 报告基础:** ResearchDashboard (`src/react/components/Research/ResearchDashboard.tsx:1-491`) + ResearchWindowBridge (`src/ui/research/ResearchWindowBridge.ts:1-368`) + NewResearchForm (`src/react/components/Research/NewResearchForm.tsx:1-175`)

---

## 范围说明（P3 聚焦）

spec §7.2 方法选择器列了 4 preset（research-task / literature-scan / citation-trace / gap-analysis）。但 Explore 确认：现有 UI 只 research-task 有完整 ActiveView/CompletedView，其他 3 preset 有定义但无专属 UI 且 semantic metrics 不同（research 是 dimensions/sections，literature 是 paper 计数）。**P3 聚焦 research-task 任务台**（直接复用 ActiveResearchView/CompletedResearchView），方法选择器 UI 展示 4 preset 但**仅 research-task 生效**（其他 3 标 P3b 禁用）。literature-scan/citation-trace/gap-analysis 的 ActiveView metrics 适配留 P3b；PipelineDashboard 配置入设置留 P5（spec §17）。

---

## File Structure

### 新增
| 文件 | 职责 |
|---|---|
| `src/react/components/Hub/research/useResearchHub.ts` | hook：研究功能区状态（sessions/selectedId/progress/view/filter）+ bridge 订阅（research.progress/completed/paused/error）+ handlers（start/cancel/resume/delete/retry/copy/export）。复用 ResearchDashboard 逻辑 |
| `src/react/components/Hub/research/ResearchHubContext.tsx` | React Context + Provider + `useResearchHubContext` 消费 hook |
| `src/react/components/Hub/research/ResearchTaskList.tsx` | 任务列表（消费 Context：TaskCard + filter tabs + 「+新建」触发 MethodSelector） |
| `src/react/components/Hub/research/ResearchPane.tsx` | 主窗详情壳（消费 Context：view 路由 ActiveResearchView/CompletedResearchView/MethodSelector/EmptyResearchState） |
| `src/react/components/Hub/research/MethodSelector.tsx` | 方法选择器 Dialog（2×2 preset 卡片 + 复用 NewResearchForm 表单字段；research-task 生效，其他 P3b 禁用） |
| `src/react/components/Hub/research/methodBadge.ts` | method-badge 映射 util（pipelineType → badge class + i18n key） |

### 修改
| 文件 | 改动 |
|---|---|
| `src/ui/hub/HubWindowBridge.ts` | 聚合 `research.*` 11 method handler（复制 ResearchWindowBridge 逻辑，含 fire-and-forget start/resume + 4 notify）+ override `sendNotifyToIframe`（throttle research.progress 200ms）+ destroy |
| `src/react/components/Research/TaskCard.tsx` | 加 method-badge（从 session.pipelineType 经 methodBadge util 映射） |
| `src/react/components/Hub/HubSidebar.tsx` | `pane==='task'` → 渲染 `<ResearchTaskList/>`（其他 pane 保持占位） |
| `src/react/components/Hub/HubMainArea.tsx` | `func==='research'` → 渲染 `<ResearchPane/>` |
| `src/react/components/Hub/HubRoot.tsx` | `ResearchHubProvider` 包裹 hub-body |
| `typings/i10n.d.ts` + `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl` | 研究 i18n key（方法名/描述/筛选/badge/Dialog） |
| `addon/content/chat/react/leadero-hub.css` | 任务列表 + Dialog + badge CSS（用 token） |

---

## Task 1: HubWindowBridge 聚合 research.* handler

**Files:**
- Modify: `src/ui/hub/HubWindowBridge.ts`

- [ ] **Step 1: 加 research.* handler + notify throttle + destroy**

读 `src/ui/research/ResearchWindowBridge.ts:1-368`（复制源）。HubWindowBridge 继承 BaseWindowBridge（已确认），需补：

1. 顶部 import + helper（从 ResearchWindowBridge 复制）：
```typescript
import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';
import {
  extractSessionReport,
  toResearchSessionSummary,
} from '../../core/pipeline/sessionAdapters';

function getEngine(): Promise<any> {
  return import('../../core/pipeline/PipelineEngine').then(m => m.default.getInstance());
}
function adaptProgressEvent(event: any): any {
  if (event.stage === 'executing') return { ...event, stage: 'researching' };
  return event;
}
function extractReport(result: any): any {
  const report = result?.data?.report || null;
  if (report && result?.warnings?.length) report.warnings = result.warnings;
  return report;
}
```

2. 类内加字段 + override（复制 ResearchWindowBridge:52-64）：
```typescript
private activeResearchSessionId: string | null = null;

/** Override: throttle 非 phase 的 research.progress 200ms（同 ResearchWindowBridge） */
override sendNotifyToIframe(event: string, payload: any): void {
  if (this.destroyed) return;
  const isThrottleable = event === 'research.progress' && payload?.type !== 'phase';
  this.throttleNotify(event, payload, isThrottleable);
}

destroy(): void {
  this.destroyThrottle();
  super.destroy();
}
```

3. handleRequest switch 的 `default` 前加 research.* case（**完整复制 ResearchWindowBridge:77-344** 的 11 个 case：research.listSessions / getSession / start / cancel / resume / deleteSession / reconnect / getReport / getCollections / getSelectedItems / openCollection / openItem / addToFollowing）。

> **关键**：`research.start` 与 `research.resume` 是 **fire-and-forget**（sendResponse 提前 + 后台 startPipeline/resumePipeline + notify progress/completed/paused/error + `return` 跳过统一 sendResponse）。必须逐字复制 ResearchWindowBridge:91-209 的逻辑（activeResearchSessionId 管理 + .then/.catch notify + C2 失败检测 + I2 pauseAfter 检测），不可简化。保留 `locale.getString`/`locale.getAll` case（已有 locale.getAll，加 locale.getString）。

- [ ] **Step 2: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 3: Commit**

```bash
git add src/ui/hub/HubWindowBridge.ts
git commit -m "✨ feat(hub): P3 Task 1 — HubWindowBridge 聚合 research.* handler（含 fire-and-forget + notify）"
```

---

## Task 2: ResearchHub store（hook + Context + Provider）+ HubRoot 包裹

**Files:**
- Create: `src/react/components/Hub/research/useResearchHub.ts`
- Create: `src/react/components/Hub/research/ResearchHubContext.tsx`
- Modify: `src/react/components/Hub/HubRoot.tsx`

- [ ] **Step 1: 创建 `useResearchHub.ts`（复用 ResearchDashboard:65-491 状态逻辑）**

读 `src/react/components/Research/ResearchDashboard.tsx:65-491`（状态 + subscribe + handlers 的逻辑源）。提炼为 hook（不含 JSX）：

```typescript
import { useState, useEffect, useCallback, useRef } from 'react';
import { getString } from '../../../utils/locale';
import { researchRequest } from '../../Research/researchRequest';
import type { ResearchDashView, ResearchDashFilter, ResearchSessionSummary } from '../../../atoms/researchWindow';
import type { ResearchConfig, ResearchReport } from '../../../../core/research/types';

const bridge = (): any => (window as any).__hubBridge;  // Hub 用 __hubBridge（HubWindowBridge.initialize）

export function useResearchHub() {
  const [view, setView] = useState<ResearchDashView>('empty');
  const [filter, setFilter] = useState<ResearchDashFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ResearchSessionSummary[]>([]);
  const [progress, setProgress] = useState({ /* 复用 ResearchDashboard:77-101 的 progress 初始值 */ });
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState<{type:'success'|'error';message:string}|null>(null);
  const sessionFirstLoadDoneRef = useRef<Set<string>>(new Set());
  // ... 复用 ResearchDashboard 的 loadSessions / mergeProgress subscribe / 8 个 handlers
  //   (handleTaskClick/handleNewResearch/handleStartResearch/handleCancel/handleResume/
  //    handleDelete/handleRetry/handleCopy/handleExport)
  // 注意：subscribe 用 bridge().on('research.progress'/...) —— Hub 是 __hubBridge，已聚合 research.*
  return { view, filter, selectedId, sessions, progress, loading, notification,
           selectedSession, filteredSessions,
           setFilter, handleTaskClick, handleNewResearch, handleStartResearch,
           handleCancel, handleResume, handleDelete, handleRetry, handleCopy, handleExport,
           dismissNotification };
}
```

> **完整复制 ResearchDashboard 的逻辑**：loadSessions (133-143)、subscribe useEffect (150-255，含 mergeProgress + sessionFirstLoadDoneRef + 4 notify 订阅)、handlers (265-383)。只把 JSX 部分去掉，状态/handlers 原样提炼。`researchRequest` 走 Hub bridge（researchRequest 内部用 window.__bridge —— **需确认 researchRequest 是否硬编码 __bridge，若是需改 __hubBridge 或 hubRequest**，见 Step 1 核对）。

> **核对**：读 `src/react/components/Research/researchRequest.ts` 确认它用哪个 bridge（window.__bridge vs 参数）。Hub 用 __hubBridge。若 researchRequest 硬编码 __bridge，需在 useResearchHub 内用 `hubRequest`（src/react/utils/hubBridge.ts，P2 已用）替代 researchRequest，或在 Hub 复制 researchRequest 用 __hubBridge。

- [ ] **Step 2: 创建 `ResearchHubContext.tsx`**

```tsx
import { createContext, useContext } from 'react';
import { useResearchHub } from './useResearchHub';

type ResearchHubValue = ReturnType<typeof useResearchHub>;
const ResearchHubContext = createContext<ResearchHubValue | null>(null);

export function ResearchHubProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const hub = useResearchHub();
  return <ResearchHubContext.Provider value={hub}>{children}</ResearchHubContext.Provider>;
}

export function useResearchHubContext(): ResearchHubValue {
  const ctx = useContext(ResearchHubContext);
  if (!ctx) throw new Error('useResearchHubContext must be used within ResearchHubProvider');
  return ctx;
}
```

- [ ] **Step 3: HubRoot 包裹 Provider**

读 `src/react/components/Hub/HubRoot.tsx`（已 P1/P2 改过）。在 hub-body 外包 ResearchHubProvider（状态常驻，跨 func 不卸载 = keep-alive 友好）：
```tsx
import { ResearchHubProvider } from './research/ResearchHubContext';
// ...
return (
  <ResearchHubProvider>
    <div className="hub-window leadero-root">
      {/* titlebar / HubTopTabs / hub-body 不变 */}
    </div>
  </ResearchHubProvider>
);
```

- [ ] **Step 4: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 5: Commit**

```bash
git add src/react/components/Hub/research/useResearchHub.ts src/react/components/Hub/research/ResearchHubContext.tsx src/react/components/Hub/HubRoot.tsx
git commit -m "✨ feat(hub): P3 Task 2 — ResearchHub store（hook+Context+Provider，复用 ResearchDashboard 逻辑）"
```

---

## Task 3: method-badge util + TaskCard 改造

**Files:**
- Create: `src/react/components/Hub/research/methodBadge.ts`
- Modify: `src/react/components/Research/TaskCard.tsx`

- [ ] **Step 1: 创建 `methodBadge.ts`**

spec §10 method-badge 颜色对应：research=brand / scan=blue / cite=neutral / gap=caramel。
```typescript
export type ResearchMethod = 'research-task' | 'literature-scan' | 'citation-trace' | 'gap-analysis';

/** pipelineType → leadero-badge class（spec §10） */
export function methodBadgeClass(pipelineType: string | undefined): string {
  switch (pipelineType) {
    case 'research-task': return 'leadero-badge--brand';
    case 'literature-scan': return 'leadero-badge--blue';
    case 'citation-trace': return 'leadero-badge--neutral';
    case 'gap-analysis': return 'leadero-badge--caramel';
    default: return 'leadero-badge--neutral';
  }
}

/** pipelineType → i18n key（方法短名） */
export function methodLabelKey(pipelineType: string | undefined): string {
  switch (pipelineType) {
    case 'research-task': return 'hub-research-method-research';
    case 'literature-scan': return 'hub-research-method-scan';
    case 'citation-trace': return 'hub-research-method-cite';
    case 'gap-analysis': return 'hub-research-method-gap';
    default: return 'hub-research-method-research';
  }
}
```

- [ ] **Step 2: TaskCard 加 method-badge**

读 `src/react/components/Research/TaskCard.tsx:1-107`。在问题文本旁加 method-badge。ResearchSessionSummary 需有 pipelineType 字段——**核对** `src/react/atoms/researchWindow.ts:15-42` 的 ResearchSessionSummary 是否含 pipelineType（Explore 报告未确认该字段，若无需从 session 其他字段推断或扩展 toResearchSessionSummary）。

```tsx
import { methodBadgeClass, methodLabelKey } from '../Hub/research/methodBadge';
import { getString } from '../../utils/locale';
// 在 TaskCard 渲染中，问题文本前加：
{(session as any).pipelineType && (
  <span className={`leadero-badge ${methodBadgeClass((session as any).pipelineType)}`}>
    {getString(methodLabelKey((session as any).pipelineType) as any)}
  </span>
)}
```

> 若 ResearchSessionSummary 无 pipelineType 字段，需在 `src/core/pipeline/sessionAdapters.ts` 的 toResearchSessionSummary 加 pipelineType（从 PipelineSession.pipelineType 映射）——这是必要的小扩展，在 Step 2 一并改。

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Hub/research/methodBadge.ts src/react/components/Research/TaskCard.tsx src/core/pipeline/sessionAdapters.ts
git commit -m "✨ feat(hub): P3 Task 3 — method-badge util + TaskCard 加 method-badge"
```

---

## Task 4: ResearchTaskList + HubSidebar task pane 实装

**Files:**
- Create: `src/react/components/Hub/research/ResearchTaskList.tsx`
- Modify: `src/react/components/Hub/HubSidebar.tsx`

- [ ] **Step 1: 创建 `ResearchTaskList.tsx`（消费 Context）**

复用 ResearchDashboard:405-445 的左栏 nav 结构（header + filter + TaskCard 列表），但消费 useResearchHubContext：

```tsx
import { getString } from '../../../utils/locale';
import { useResearchHubContext } from './ResearchHubContext';
import { TaskCard } from '../../Research/TaskCard';
import EmptyState from '../../ui/EmptyState';
import Button from '../../ui/Button';

const FILTER_TABS = [
  { id: 'all', labelKey: 'common-all' },
  { id: 'running', labelKey: 'research-filter-running' },
  { id: 'paused', labelKey: 'status-paused' },
  { id: 'completed', labelKey: 'status-completed' },
] as const;

export function ResearchTaskList(): React.ReactElement {
  const { sessions, filteredSessions, filter, setFilter, selectedId,
          handleTaskClick, handleDelete, handleNewResearch, loading } = useResearchHubContext();
  return (
    <>
      <div className="sb-head">
        <h3>{getString('hub-sidebar-task')}</h3>
        <Button variant="solid" size="md" onClick={handleNewResearch} title={getString('research-start-new')}>+</Button>
      </div>
      <div className="hub-research-filters">
        {FILTER_TABS.map(tab => (
          <button key={tab.id} className={`hub-research-filter${filter === tab.id ? ' active' : ''}`}
            onClick={() => setFilter(tab.id)}>{getString(tab.labelKey)}</button>
        ))}
      </div>
      <div className="sb-list hub-research-tasks">
        {loading ? <div className="leadero-spinner" style={{ margin: 'var(--space-4) auto' }} />
          : filteredSessions.length === 0 ? <EmptyState desc={getString('research-no-sessions')} />
          : filteredSessions.map(s => (
            <TaskCard key={s.sessionId} session={s} isSelected={selectedId === s.sessionId}
              onClick={() => handleTaskClick(s)} onDelete={() => handleDelete(s.sessionId)} />
          ))}
      </div>
    </>
  );
}
```

- [ ] **Step 2: HubSidebar task pane 实装**

读 `src/react/components/Hub/HubSidebar.tsx:1-21`（当前全 pane 通用占位）。改：`pane==='task'` 渲染 `<ResearchTaskList/>`，其他 pane 保持现有占位逻辑：
```tsx
import { ResearchTaskList } from './research/ResearchTaskList';
// ...
if (pane === 'task') {
  return <aside className="hub-sidebar hub-sidebar-pane-task"><ResearchTaskList /></aside>;
}
// 其他 pane（topic/track）保持现有 titleKey + placeholder 逻辑
```

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Hub/research/ResearchTaskList.tsx src/react/components/Hub/HubSidebar.tsx
git commit -m "✨ feat(hub): P3 Task 4 — ResearchTaskList + HubSidebar task pane 实装"
```

---

## Task 5: ResearchPane + HubMainArea 接入

**Files:**
- Create: `src/react/components/Hub/research/ResearchPane.tsx`
- Modify: `src/react/components/Hub/HubMainArea.tsx`

- [ ] **Step 1: 创建 `ResearchPane.tsx`（消费 Context，view 路由）**

复用 ResearchDashboard:447-487 的 content 路由（empty/new/active/completed），但消费 useResearchHubContext + 用 MethodSelector 替代 NewResearchForm（view==='new' 时）：

```tsx
import { useResearchHubContext } from './ResearchHubContext';
import { ActiveResearchView } from '../../Research/ActiveResearchView';
import { CompletedResearchView } from '../../Research/CompletedResearchView';
import { EmptyResearchState } from '../../Research/EmptyResearchState';
import { MethodSelector } from './MethodSelector';

export function ResearchPane(): React.ReactElement {
  const { view, selectedSession, progress, loading, notification,
          handleCancel, handleResume, handleDelete, handleRetry,
          handleCopy, handleExport, handleNewResearch, sessions, dismissNotification } = useResearchHubContext();
  if (loading) return <main className="hub-main"><div className="leadero-spinner" style={{ margin: 'auto' }} /></main>;
  return (
    <main className="hub-main hub-research-pane">
      {notification && (
        <div className={`hub-research-notification hub-research-notification-${notification.type}`}>
          <span>{notification.message}</span>
          <button className="hub-research-notification-close" onClick={dismissNotification}>{'✕'}</button>
        </div>
      )}
      <div className="hub-content">
        {view === 'empty' ? <EmptyResearchState onStartNew={handleNewResearch} />
          : view === 'new' ? <MethodSelector />
          : view === 'active' && selectedSession ? (
            <ActiveResearchView key={selectedSession.sessionId} session={selectedSession}
              isPaused={selectedSession.status === 'paused'} progress={progress}
              warnings={progress.warnings} onCancel={handleCancel} onResume={handleResume} />
          ) : view === 'completed' && selectedSession ? (
            <CompletedResearchView session={selectedSession} onCopy={handleCopy}
              onExport={handleExport} onDelete={() => handleDelete(selectedSession.sessionId)} onRetry={handleRetry} />
          ) : <EmptyResearchState onStartNew={handleNewResearch} />}
      </div>
    </main>
  );
}
```

> **核对**：ActiveResearchView/CompletedResearchView 的 Props（Explore 报告已确认：ActiveResearchView 接 session/isPaused/progress/warnings/onCancel/onResume；CompletedResearchView 接 session/onCopy/onExport/onDelete/onRetry）。逐字匹配。

- [ ] **Step 2: HubMainArea func research → ResearchPane**

读 `src/react/components/Hub/HubMainArea.tsx`（P2 已改 graph→GraphPane）。加 research 路由：
```tsx
import { ResearchPane } from './research/ResearchPane';
// hub-content 内：
{func === 'graph' ? <GraphPane domainId="" />
  : func === 'research' ? <ResearchPane />
  : <HubPlaceholder func={func} />}
```
> ResearchPane 自己渲染 `<main className="hub-main">`，注意 HubMainArea 现有 `<main className="hub-main">` 包裹——ResearchPane 应在 hub-content 内（不重复 main），调整 ResearchPane 不含 main 包裹（让 HubMainArea 的 main 包），或在 research 分支不渲染 HubMainArea 的 main。**核对 HubMainArea 现有结构**决定（P2 GraphPane 在 hub-content 内，GraphPane 自管布局；ResearchPane 同样在 hub-content 内）。

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Hub/research/ResearchPane.tsx src/react/components/Hub/HubMainArea.tsx
git commit -m "✨ feat(hub): P3 Task 5 — ResearchPane（view 路由）+ HubMainArea 接入"
```

---

## Task 6: 方法选择器 Dialog（MethodSelector）

**Files:**
- Create: `src/react/components/Hub/research/MethodSelector.tsx`

- [ ] **Step 1: 创建 `MethodSelector.tsx`**

spec §9：新建研究任务弹窗 = 方法选择器（2×2 preset）+ 表单。P3 复用 NewResearchForm 表单字段（topicName/question/keywords/field/scope/collection）+ 加 2×2 preset 卡片选择（research-task 生效，其他 P3b 禁用）。

```tsx
import { useState } from 'react';
import { getString } from '../../../utils/locale';
import { useResearchHubContext } from './ResearchHubContext';
import { NewResearchForm } from '../../Research/NewResearchForm';
import type { ResearchMethod } from './methodBadge';

const METHODS: { id: ResearchMethod; labelKey: string; descKey: string; enabled: boolean }[] = [
  { id: 'research-task', labelKey: 'hub-research-method-research', descKey: 'hub-research-method-research-desc', enabled: true },
  { id: 'literature-scan', labelKey: 'hub-research-method-scan', descKey: 'hub-research-method-scan-desc', enabled: false },
  { id: 'citation-trace', labelKey: 'hub-research-method-cite', descKey: 'hub-research-method-cite-desc', enabled: false },
  { id: 'gap-analysis', labelKey: 'hub-research-method-gap', descKey: 'hub-research-method-gap-desc', enabled: false },
];

export function MethodSelector(): React.ReactElement {
  const [method, setMethod] = useState<ResearchMethod>('research-task');
  const { handleStartResearch } = useResearchHubContext();
  return (
    <div className="hub-research-method-selector">
      <div className="hub-research-method-grid">
        {METHODS.map(m => (
          <button key={m.id} disabled={!m.enabled}
            className={`hub-research-method-card${method === m.id ? ' active' : ''}${m.enabled ? '' : ' p3b'}`}
            onClick={() => m.enabled && setMethod(m.id)}>
            <span className="hub-research-method-name">{getString(m.labelKey as any)}</span>
            <span className="hub-research-method-desc">{getString(m.descKey as any)}</span>
            {!m.enabled && <span className="hub-research-method-p3b">{getString('hub-research-method-p3b' as any)}</span>}
          </button>
        ))}
      </div>
      {/* research-task 生效 → 显示 NewResearchForm 表单；其他方法禁用不显示表单 */}
      {method === 'research-task' && (
        <NewResearchForm onStart={handleStartResearch} onCancel={() => { /* useResearchHub 的 cancel-new 逻辑，或 setView('empty') */ }} />
      )}
    </div>
  );
}
```

> **核对**：NewResearchForm Props（onStart(config)/onCancel/initialValues）——已确认（NewResearchForm.tsx:14-25）。handleStartResearch 签名匹配（config: ResearchConfig）。onCancel 需从 useResearchHubContext 暴露（Task 2 的 hook 加一个 cancel-new：setView('empty') 当 sessions 非空，参考 ResearchDashboard:455-460）。

- [ ] **Step 2: useResearchHub 暴露 cancel-new（若 Task 2 未含）**

若 Task 2 的 hook 未暴露 cancelNew，补：`const cancelNew = () => { setView(sessions.length > 0 ? 'empty' : 'new'); };` 加到 return。

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Hub/research/MethodSelector.tsx src/react/components/Hub/research/useResearchHub.ts
git commit -m "✨ feat(hub): P3 Task 6 — 方法选择器 MethodSelector（2×2 preset，research-task 生效）"
```

---

## Task 7: i18n + CSS

**Files:**
- Modify: `typings/i10n.d.ts`（build 从 FTL 生成，加 FTL 后 build 自动）
- Modify: `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl`
- Modify: `addon/content/chat/react/leadero-hub.css`

- [ ] **Step 1: FTL 三语言加 key**

key 清单（方法选择器 + badge + Dialog）：
- `hub-research-method-research` / `-scan` / `-cite` / `-gap`（方法短名）
- `hub-research-method-research-desc` / `-scan-desc` / `-cite-desc` / `-gap-desc`（方法描述）
- `hub-research-method-p3b`（P3b 占位标签，如 "P3b"）
- `hub-sidebar-task`（任务左栏标题，P1 已有则跳过）

en-US addon.ftl（参考现有 hub-* key 块）：
```ftl
hub-research-method-research = Deep Research
hub-research-method-scan = Literature Scan
hub-research-method-cite = Citation Trace
hub-research-method-gap = Gap Analysis
hub-research-method-research-desc = Multi-phase deep investigation with semantic progress
hub-research-method-scan-desc = Batch extract & relate papers
hub-research-method-cite-desc = Trace citation chains from seeds
hub-research-method-gap-desc = Identify research gaps via cross-analysis
hub-research-method-p3b = (P3b)
```
zh-CN（简体）/ zh-TW（繁体）对应翻译（方法名：深度研究/文献扫描/引文追踪/Gap 分析）。

- [ ] **Step 2: CSS（leadero-hub.css，用 token）**

从 tmp/hub-mockup.html v7 研究功能区参考 + 按 GraphPane CSS 范式（Task 6 P2）加：
- `.hub-research-pane`（主窗容器）
- `.hub-research-filters` / `.hub-research-filter`(+active)（左栏筛选）
- `.hub-research-tasks`（任务列表容器）
- `.hub-research-method-selector` / `.hub-research-method-grid`（2×2）/ `.hub-research-method-card`(+active/.p3b) / `-name` / `-desc` / `-p3b`
- `.hub-research-notification`(+success/error)/`-close`（通知横幅，复用 research-dash-notification 范式）

**规范**（CLAUDE.md）：所有选择器 `.leadero-root` 起始；全 token；禁硬编码/渐变/毛玻璃/`var(--x, fallback)`；学术文雅风格。

- [ ] **Step 3: 验证**

Run: `npx tsc --noEmit` → PASS
Run: `npm run build` → 成功（check-css-scope 通过；gen-locale-keys 含新 key）

- [ ] **Step 4: Commit**

```bash
git add addon/locale/en-US/addon.ftl addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl addon/content/chat/react/leadero-hub.css typings/i10n.d.ts src/locale-keys.generated.ts
git commit -m "✨ feat(hub): P3 Task 7 — 研究 i18n FTL + CSS"
```

---

## Task 8: Zotero 实测

**Files:** 无（验证）

- [ ] **Step 1: 构建 + 测试**

`npm run build` + `npm test`（zotero-plugin test --exit-on-finish）→ 插件加载成功，研究相关 method 注册无错。

- [ ] **Step 2: 实测场景**

1. Tools → 打开 Hub → 研究 tab → **ResearchPane 渲染**（左栏任务列表 + 主窗 EmptyState）
2. 左栏「+新建」→ **MethodSelector**（2×2 preset，research-task 可选，其他 P3b 禁用）
3. 选 research-task + 填表单 → 开始 → **ActiveResearchView**（5 阶段进度 + semantic-progress 实时面板 + 维度/章节子任务）
4. 任务列表：新建任务出现（method-badge brand）+ 状态点；切换任务 → 主窗切换详情
5. 实时进度：research.progress 事件 → 进度条/证据数/Token/方向提示更新（fire-and-forget + notify）
6. 完成 → CompletedResearchView（三 tab：报告/参考文献/evidence-map）
7. 暂停/恢复/取消/删除/重试/复制/导出 操作
8. 控制台（Ctrl+Shift+J）：无 Uncaught 递增
9. 暗色模式：badge/Dialog/通知 token 化

- [ ] **Step 3: 修复（如有）+ commit**

---

## Self-Review

**1. Spec 覆盖**
- UnifiedTaskDashboard（左栏任务列表 + 主窗详情）→ Task 4/5 ✓
- 方法选择器（4 preset）→ Task 6（research-task 生效，其他 P3b 标注）✓
- 复用 PipelineEngine/PipelineSession → Task 1（Bridge 聚合，底层不动）✓
- Research ActiveView/CompletedView 接入 → Task 5 ✓
- method-badge（spec §10 颜色）→ Task 3 ✓
- 左栏 task pane → Task 4 ✓
- Pipeline 拆分（配置入设置）→ **留 P5**（spec §17）

**2. Placeholder 扫描**
- literature-scan/citation-trace/gap-analysis 的 MethodSelector 占位（P3b 禁用）——标注
- ResearchHub keep-alive 跨 func → P3 Provider 常驻（状态不丢），完整 keep-alive 留 P6
- Task 2 useResearchHub 复用 ResearchDashboard 逻辑——implementer 逐段复制，plan 标 file:line 参考

**3. 类型一致**
- ResearchSessionSummary.pipelineType（Task 3 需扩展 sessionAdapters）→ methodBadge → TaskCard → ResearchTaskList 全链一致
- ResearchConfig（NewResearchForm onStart）→ handleStartResearch → research.start → ResearchWindowBridge handler 一致
- useResearchHub return → ResearchHubContext → ResearchTaskList/ResearchPane/MethodSelector 消费一致

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-07-08-leadero-hub-p3-research.md`.

**执行方式**：subagent-driven（每 task implementer + 两阶段 review），同 P1/P2。

> **关键提醒**：
> - Task 1（research.* 聚合）：fire-and-forget start/resume + 4 notify 逻辑复杂，implementer 必须逐字复制 ResearchWindowBridge:91-209，不可简化。
> - Task 2（useResearchHub）：复用 ResearchDashboard:65-491 状态逻辑，核心是 subscribe research.* 事件（Hub 用 __hubBridge）。需核对 researchRequest vs hubRequest 的 bridge 差异。
> - Task 3：ResearchSessionSummary.pipelineType 可能需扩展 sessionAdapters（Explore 未确认该字段）。
> - 状态联动：ResearchHubProvider 在 HubRoot 顶层（跨 func 常驻），HubSidebar task pane + HubMainArea research pane 消费 Context。
