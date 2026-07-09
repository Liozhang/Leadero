# LeaDero Hub — P6 流转 + 状态保持 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Checkbox tracking.

**Goal:** keep-alive（切功能区不丢状态）+ 图谱节点流转菜单（选中→详情→5 操作）。

**Architecture:** HubMainArea lazy+display keep-alive + UnifiedGraphCanvas onNodeClick + GraphPane selectedNodeId + 详情面板流转菜单。

**Spec:** `docs/superpowers/specs/2026-07-09-leadero-hub-p6-flow-keepalive-design.md`
**前置:** P5 已 merge `8b7b1cbf`
**验证:** npm test（zotero-plugin-scaffold），不做 GUI 手动验证（用户后续）。

---

## 关键技术事实（探索确认）

1. **UnifiedGraphCanvas 无 onNodeClick**（仅拖拽 handleNodeDown :204）。useForceGraphInteraction 支持 onNodeClick（探索说 :51，防 drag-vs-click）。implementer 读 UnifiedGraphCanvas import 确认 useForceGraphInteraction 路径 + onNodeClick 签名。
2. **GraphPane 详情面板占位**（:198-201 hub-graph-detail-pending）。GraphPane 无 selectedNodeId state。
3. **HubMainArea func 三元路由**（切 func 卸载 pane 丢状态）。research 已 ResearchHubProvider keep-alive。
4. **流转 API**：research.addToFollowing ✅（HubWindowBridge:389）/ research.start ✅（:194）/ discovery.startDeepResearch ❌（Hub 未聚合，DiscoveryWindowBridge:390）/ tracking.addTarget ❌（不存在）。
5. **UnifiedGraphNode**：{ id, layer, label, confidence, level?, knowledgeType?, domain?, year?, citationCount?, doi?, entityType? }。

---

## File Structure

### 修改
- `HubMainArea.tsx`（lazy + display keep-alive）
- `graph/UnifiedGraphCanvas.tsx`（onNodeClick prop）
- `GraphPane.tsx`（selectedNodeId + 详情面板 + 流转菜单 + 切图层/高亮）
- `HubRoot.tsx`（setFunc 提升传 HubMainArea，「在研究中打开」）
- `HubWindowBridge.ts`（聚合 discovery.startDeepResearch）
- `leadero-hub.css`（详情面板 + 菜单 + slot 样式）

---

## Task 1: keep-alive（HubMainArea lazy + display）

**Files:** HubMainArea.tsx + leadero-hub.css

- [ ] **Step 1: HubMainArea lazy mount + display 路由**

读 HubMainArea.tsx（func 三元路由）。改为 lazy mount + display：
```tsx
const [mounted, setMounted] = useState<Set<HubFunc>>(() => new Set([func]));
useEffect(() => {
  setMounted(prev => prev.has(func) ? prev : new Set(prev).add(func));
}, [func]);
// hub-content 内渲染所有 mounted panes，display 切换：
{mounted.has('graph') && <div className="hub-pane-slot" data-func="graph" style={{ display: func === 'graph' ? 'flex' : 'none' }}><GraphPane domainId={selectedDomainId ?? ''} /></div>}
{mounted.has('search') && <div className="hub-pane-slot" data-func="search" style={{ display: func === 'search' ? 'flex' : 'none' }}><SearchPane /></div>}
... (research/stats/tracking 同理，stats/tracking 保留 hub-stats-pane/hub-tracking-pane wrapper)
```
> fallback HubPlaceholder：未 mounted 的 func 不显示（func 总在 mounted，因 useEffect add）。但初始只有 graph mounted，切其他 func 时 lazy mount。
> **注意**：hub-pane-slot 需 flex:1 撑满 hub-content（当前 func 的 slot display:flex flex:1，其他 none）。

- [ ] **Step 2: CSS（hub-pane-slot）**

leadero-hub.css 加：
```css
.leadero-root .hub-pane-slot {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
```
> hub-pane-slot 撑满 hub-content。display 由 inline style 控制（flex/none）。注意 hub-stats-pane/hub-tracking-pane wrapper 仍在 slot 内（slot flex column，wrapper flex:1）。

- [ ] **Step 3: build + npm test 验证**

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Hub/HubMainArea.tsx addon/content/chat/react/leadero-hub.css
git commit -m "✨ feat(hub): P6 Task 1 — keep-alive（HubMainArea lazy mount + display 切换）"
```

---

## Task 2: 节点选中 + 详情面板 + 流转菜单 + API

**Files:** UnifiedGraphCanvas.tsx + GraphPane.tsx + HubRoot.tsx + HubWindowBridge.ts + leadero-hub.css

- [ ] **Step 1: UnifiedGraphCanvas onNodeClick**

读 UnifiedGraphCanvas.tsx（import useForceGraphInteraction）。加 `onNodeClick?: (node: UnifiedGraphNode) => void` prop + 传 useForceGraphInteraction（读 hook 确认 onNodeClick 签名，防 drag-vs-click）。

- [ ] **Step 2: GraphPane selectedNodeId + 详情面板 + 流转菜单**

GraphPane 加 selectedNodeId state + 传 UnifiedGraphCanvas onNodeClick。详情面板（原占位）改为：
```tsx
{selectedNode ? (
  <div className="hub-graph-detail">
    <div className="hub-graph-detail-header">
      <span className="hub-graph-detail-label">{selectedNode.label}</span>
      <span className="hub-graph-detail-type">{selectedNode.layer}</span>
    </div>
    <div className="hub-graph-detail-actions">
      <button onClick={() => navigator.clipboard.writeText(selectedNode.label)}>{getString('hub-flow-copy')}</button>
      {selectedNode.layer === 'concept' && <button onClick={() => toggleLayer('paper')}>{getString('hub-flow-related-papers')}</button>}
      {selectedNode.layer === 'concept' && <button onClick={() => toggleLayer('cross')}>{getString('hub-flow-cross-entities')}</button>}
      <button onClick={() => onAddToFollowing(selectedNode)}>{getString('hub-flow-add-tracking')}</button>
      <button onClick={() => onOpenInResearch(selectedNode)}>{getString('hub-flow-open-in-research')}</button>
      <button onClick={() => onOpenChat()}>{getString('hub-flow-start-chat')}</button>
    </div>
  </div>
) : (
  <div className="hub-graph-detail"><p className="hub-graph-detail-pending">{getString('hub-graph-detail-pending')}</p></div>
)}
```
> onAddToFollowing: hubRequest('research.addToFollowing', { sessionId?, topicName: label, ... })。读 research.addToFollowing payload 确认。
> onOpenInResearch: onSwitchFunc('research')（HubRoot setFunc）+ 可选 research.start with label。简化：切 research 功能区（用户在 research 手动起任务 with label）。或 research.start with { query: label }。
> onOpenChat: 开 chat 窗口（读现有 chat 窗口入口，如 ChatWindowManager.openChat 或快捷键）。

- [ ] **Step 3: HubRoot setFunc 提升传 HubMainArea/GraphPane**

HubRoot setFunc 已有（func state）。传 HubMainArea（GraphPane 拿到切功能区）。「在研究中打开」需切 research：GraphPane onSwitchFunc('research') → HubRoot setFunc。需 HubRoot 传 onSwitchFunc 到 HubMainArea → GraphPane。

- [ ] **Step 4: HubWindowBridge 聚合 discovery.startDeepResearch（如需）**

读 DiscoveryWindowBridge:390 discovery.startDeepResearch case。聚合到 HubWindowBridge（如「在研究中打开」用它，或直接 research.start）。**简化决策**：「在研究中打开」用 research.start（已聚合）传 label，不聚合 startDeepResearch（避免 scope 蔓延）。如 implementer 判断需 startDeepResearch，聚合。

- [ ] **Step 5: CSS（详情面板 + 菜单）+ i18n**

leadero-hub.css 加详情面板 + 菜单按钮样式（design tokens）。i18n：hub-flow-* 新 key（copy/related-papers/cross-entities/add-tracking/open-in-research/start-chat）加 en-US/zh-CN/zh-TW FTL。

- [ ] **Step 6: build + npm test 验证 + Commit**

---

## Self-Review

- keep-alive（Task 1）+ 流转菜单（Task 2）覆盖 spec。
- 节点选中需 useForceGraphInteraction onNodeClick（implementer 读确认）。
- 流转 API：addToFollowing（已聚合）/ research.start（已聚合）/ chat 窗口（读入口）。tracking.addTarget 不存在用 addToFollowing 替代。
- 不做 GUI 验证，npm test（scaffold）验证加载。

## Execution Handoff

> **关键提醒**：
> - Task 1：keep-alive lazy + display（HubMainArea + hub-pane-slot CSS）。
> - Task 2：节点选中（UnifiedGraphCanvas onNodeClick，读 useForceGraphInteraction）+ 详情面板 + 5 流转操作 + HubRoot setFunc 提升 + i18n。
> - 流转菜单「在研究中打开」用 research.start（已聚合）传 label，不聚合 startDeepResearch（简化）。
> - tracking.addTarget 不存在 → research.addToFollowing 替代。
> - npm test（scaffold）验证，不做 GUI 手动验证。
