# LeaDero Hub — P5 Discovery 并入图谱左栏 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Checkbox (`- [ ]`) tracking.

**Goal:** 图谱左栏 DomainSidebar 选 domain → GraphPane cross 层联动（discovery.getEntityGraph）。

**Architecture:** HubRoot selectedDomainId 状态 → HubSidebar（DomainSidebar 选 domain）+ HubMainArea（GraphPane domainId）。聚合 discovery.listDomains。

**Tech Stack:** TypeScript + React + DomainEntityStore + leadero design tokens。

**Spec:** `docs/superpowers/specs/2026-07-09-leadero-hub-p5-discovery-design.md`
**前置:** P4a/b/c + UI 统一已 merge `f4dbbc8e`
**复制源:** DiscoveryWindowBridge (`src/ui/discovery/DiscoveryWindowBridge.ts`) 的 `discovery.listDomains` case
**左栏风格参考:** ResearchTaskList (`src/react/components/Hub/research/ResearchTaskList.tsx`)

---

## 范围（最小 viable，防过度工程）

左栏 domain select + 图谱联动。domain 完整管理（create/detail/config/实体）保留独立 Discovery 窗口。Pipeline 不做（过时）。

## 关键技术事实（探索已确认）

1. **discRequest = bridgeRequest（通用）** —— Discovery 走 `window.__bridge`。聚合 discovery.listDomains 后 DomainSidebar 能用。
2. **DiscoveryDashboard 用 discRequest('discovery.listDomains', ...)** 拉 ResearchDomain[]（DiscoveryDashboard.tsx:36）。
3. **HubRoot** 当前 `useState<HubFunc>('graph')` + ResearchHubProvider，**无 selectedDomainId**。
4. **GraphPane** 已支持 `domainId` prop（cross 层 `discovery.getEntityGraph({ domainId })`，:120-128），当前 HubMainArea 传 `domainId=""`。
5. **HubSidebar** `pane='topic'` 当前是占位（hub-sidebar-placeholder）。
6. **discovery.getEntityGraph 已聚合** 到 HubWindowBridge（P2，:173-177）。

---

## File Structure

### 新建
- `src/react/components/Hub/DomainSidebar.tsx`（左栏 domain 列表 + select）

### 修改
- `src/ui/hub/HubWindowBridge.ts`（聚合 discovery.listDomains）
- `src/react/components/Hub/HubRoot.tsx`（selectedDomainId 状态 + 传 Sidebar/MainArea）
- `src/react/components/Hub/HubSidebar.tsx`（pane='topic' → DomainSidebar）
- `src/react/components/Hub/HubMainArea.tsx`（GraphPane domainId）
- `addon/content/chat/react/leadero-hub.css`（DomainSidebar 左栏样式）

---

## Task 1: HubWindowBridge 聚合 discovery.listDomains

**Files:** Modify `src/ui/hub/HubWindowBridge.ts`

- [ ] **Step 1: 读复制源确认 listDomains case**

读 `src/ui/discovery/DiscoveryWindowBridge.ts`，找 `case 'discovery.listDomains'`（确认精确代码：调 DomainEntityStore.listDomains 或类似，返回 ResearchDomain[]）。

- [ ] **Step 2: 加 case（search case 后、default 前）**

加 `case 'discovery.listDomains'`（逐字复制自 DiscoveryWindowBridge），插入 tracking/search case 后、default 前。加分组注释 `// === Discovery（P5：聚合 DiscoveryWindowBridge） ===`。

> **核对**：HubWindowBridge 与 DiscoveryWindowBridge 同在 `src/ui/<dir>/`，到 `src/core/discovery/...` 都是 `../../core/...`，路径一致。逐字复制 case（含 import DomainEntityStore）。

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 4: Commit**

```bash
git add src/ui/hub/HubWindowBridge.ts
git commit -m "✨ feat(hub): P5 Task 1 — HubWindowBridge 聚合 discovery.listDomains"
```

---

## Task 2: DomainSidebar + HubRoot 状态 + Sidebar/MainArea 联动

**Files:**
- Create: `src/react/components/Hub/DomainSidebar.tsx`
- Modify: `src/react/components/Hub/HubRoot.tsx`, `HubSidebar.tsx`, `HubMainArea.tsx`

- [ ] **Step 1: 新建 DomainSidebar.tsx**

参考 `ResearchTaskList`（Hub 左栏风格）+ DomainList（domain 数据结构）。简化：拉 listDomains + 渲染列表 + select。**不含** create/detail/config（管理独立窗口）。

```tsx
/**
 * DomainSidebar — 图谱左栏 Discovery 主题列表（P5）。
 * 选 domain → 联动 GraphPane cross 层展示实体图。
 * 完整 domain 管理（create/detail/config/实体）在独立 Discovery 窗口。
 */
import { useState, useCallback, useEffect } from 'react';
import { getString } from '../../utils/locale';
import { hubRequest } from '../../utils/hubBridge';
import type { ResearchDomain } from '../../../types/discovery';

interface Props {
  selectedDomainId: string | null;
  onSelect: (domainId: string) => void;
}

export function DomainSidebar({ selectedDomainId, onSelect }: Props): React.ReactElement {
  const [domains, setDomains] = useState<ResearchDomain[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDomains = useCallback(async () => {
    setLoading(true);
    try {
      const list = await hubRequest<ResearchDomain[]>('discovery.listDomains', undefined, 8000);
      setDomains(Array.isArray(list) ? list : []);
    } catch {
      setDomains([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchDomains(); }, [fetchDomains]);

  return (
    <>
      <div className="sb-head">
        <h3>{getString('hub-sidebar-topic')}</h3>
        <button className="sb-refresh" title={getString('btn-refresh')} onClick={fetchDomains}>↻</button>
      </div>
      <div className="sb-list hub-domain-list">
        {loading ? (
          <div className="leadero-spinner" />
        ) : domains.length === 0 ? (
          <p className="hub-sidebar-todo">{getString('discovery-empty-title')}</p>
        ) : (
          domains.map(d => (
            <div
              key={d.id}
              className={`hub-domain-item${selectedDomainId === d.id ? ' active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(d.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(d.id); } }}
            >
              <span className="hub-domain-name">{d.name || '(unnamed)'}</span>
              {d.entityCount != null && <span className="hub-domain-count">{d.entityCount}</span>}
            </div>
          ))
        )}
      </div>
    </>
  );
}
```

- [ ] **Step 2: HubRoot 加 selectedDomainId 状态**

```tsx
const [func, setFunc] = useState<HubFunc>('graph');
const [selectedDomainId, setSelectedDomainId] = useState<string | null>(null);
// ...
<HubSidebar pane={cfg.sidebar} selectedDomainId={selectedDomainId} onSelectDomain={setSelectedDomainId} />
<HubMainArea func={func} selectedDomainId={selectedDomainId} />
```

- [ ] **Step 3: HubSidebar 接 selectedDomainId/onSelectDomain**

```tsx
export function HubSidebar({ pane, selectedDomainId, onSelectDomain }: {
  pane: SidebarPane;
  selectedDomainId: string | null;
  onSelectDomain: (id: string) => void;
}): React.ReactElement | null {
  if (pane === null) return null;
  // ...
  {pane === 'task' ? <ResearchTaskList />
   : pane === 'topic' ? <DomainSidebar selectedDomainId={selectedDomainId} onSelect={onSelectDomain} />
   : (/* track 占位 */)}
```

- [ ] **Step 4: HubMainArea 接 selectedDomainId，传 GraphPane**

```tsx
export function HubMainArea({ func, selectedDomainId }: { func: HubFunc; selectedDomainId: string | null }): React.ReactElement {
  // ...
  <GraphPane domainId={selectedDomainId ?? ''} />
```

- [ ] **Step 5: 验证 tsc + Commit**

Run: `npx tsc --noEmit` → PASS
```bash
git add src/react/components/Hub/DomainSidebar.tsx src/react/components/Hub/HubRoot.tsx src/react/components/Hub/HubSidebar.tsx src/react/components/Hub/HubMainArea.tsx
git commit -m "✨ feat(hub): P5 Task 2 — DomainSidebar + selectedDomainId 状态 + 图谱联动"
```

---

## Task 3: CSS + i18n + 验证

**Files:** Modify `addon/content/chat/react/leadero-hub.css`

- [ ] **Step 1: DomainSidebar 左栏 CSS**

参考 sb-list/sb-head/ResearchTaskList 风格（Hub 左栏）。`.leadero-root` 起始 + 全 token + 禁渐变/毛玻璃。

```css
/* DomainSidebar 项（P5：图谱左栏 Discovery 主题） */
.leadero-root .hub-domain-list { /* 复用 sb-list flex/overflow */ }
.leadero-root .hub-domain-item {
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  cursor: pointer;
  color: var(--fill-secondary);
  transition: background var(--transition-fast), color var(--transition-fast);
  display: flex; align-items: center; justify-content: space-between; gap: var(--space-2);
}
.leadero-root .hub-domain-item:hover { background: var(--fill-quinary); color: var(--fill-primary); }
.leadero-root .hub-domain-item.active { background: var(--accent-blue-bg); color: var(--accent-blue); font-weight: 600; }
.leadero-root .hub-domain-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.leadero-root .hub-domain-count { font-size: var(--text-2xs); color: var(--fill-tertiary); flex-shrink: 0; }
```
> implementer 读 ResearchTaskList 的实际 CSS（leadero-hub.css hub-research-* + leadero-research-dash.css）+ sb-list 确认风格，保持 Hub 左栏一致。

- [ ] **Step 2: build + npm test**

- [ ] **Step 3: Commit**

```bash
git add addon/content/chat/react/leadero-hub.css
git commit -m "✨ feat(hub): P5 Task 3 — DomainSidebar 左栏 CSS"
```

---

## Self-Review

**1. Spec 覆盖**
- 左栏 DomainSidebar select → Task 2 ✓
- GraphPane domainId 联动 → Task 2 Step 4 ✓
- discovery.listDomains 聚合 → Task 1 ✓
- CSS → Task 3 ✓

**2. Placeholder 扫描**
- Task 1 case 行号引用（复制源明确）+ Task 2/3 完整代码。无 TBD。

**3. 类型一致**
- ResearchDomain type（types/discovery）→ DomainSidebar domains state ✓
- selectedDomainId: string | null → HubRoot 状态 + GraphPane domainId（string，?? ''）✓
- DomainSidebar props（selectedDomainId, onSelect）→ HubSidebar 传 ✓

---

## Execution Handoff

**执行方式**：subagent-driven（每 task implementer + 两阶段 review）。

> **关键提醒**：
> - Task 1：复制 DiscoveryWindowBridge 的 discovery.listDomains case（读复制源确认）。
> - Task 2：DomainSidebar 新建（Hub 左栏风格，参考 ResearchTaskList）+ HubRoot selectedDomainId 状态 + Sidebar/MainArea 联动。**不含** create/detail/config（管理独立窗口）。
> - Task 3：CSS 左栏风格（参考 sb-list/ResearchTaskList）。
> - P5 最小 viable（防过度工程）：左栏 select + 图谱联动。domain 完整管理保留独立 Discovery 窗口。
> - Pipeline 不做（过时）。
