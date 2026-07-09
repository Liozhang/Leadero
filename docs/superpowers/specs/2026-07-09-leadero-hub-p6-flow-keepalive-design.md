# LeaDero Hub — P6 流转 + 状态保持 Design Spec

> **状态**：自主 design（用户授权"全做"+ 不做 GUI 手动验证，用 zotero-plugin-scaffold 即 npm test 自动化验证）。
> **前置**：P4a/b/c + UI 统一 + P5 已 merge master（`8b7b1cbf`）。
> **分支**：`feature/leadero-hub-p6`（从 master `8b7b1cbf` 开）。

## Goal

1. **状态保持（keep-alive）**：切功能区不丢 pane 状态（图层/选中/查询/任务进度等），spec §19 验收项。
2. **图谱节点流转菜单**：选中图谱节点 → 详情面板 → 操作菜单（复制/切图层/加入追踪/在研究中打开/发起对话）跨功能区流转，spec §8。

## Architecture

### keep-alive（lazy + display）
- HubMainArea 改 **lazy mount + display 切换**：首次访问的 pane 才挂载（`Set<HubFunc> mounted` 追踪），挂载后不卸载，用 `display:none/flex` 切换可见性。
- 性能：避免首次 5 pane 全 init；挂载后状态全保留（含 GraphPane simulation，display:none 时 simulation 仍跑但 Zotero 桌面可接受）。

### 节点选中
- UnifiedGraphCanvas 加 `onNodeClick` prop（读 useForceGraphInteraction 确认 onNodeClick 机制，探索说支持防 drag-vs-click 冲突）。
- GraphPane 加 `selectedNodeId` state，传 UnifiedGraphCanvas onNodeClick。

### 详情面板 + 流转菜单
- GraphPane 详情面板（原占位 hub-graph-detail-pending）改为：选中节点信息（label/type/confidence/layer）+ 操作菜单。
- 操作菜单（spec §8，5 操作，按 API 可用性）：
  - **复制**（label）→ `navigator.clipboard.writeText`
  - **查看相关论文**（paper 节点）/ **查看跨域实体**（cross 节点）→ 切 activeLayers（GraphPane 内）+ 高亮选中
  - **加入追踪** → `research.addToFollowing`（已聚合 HubWindowBridge:389，discovery 域；tracking.addTarget 不存在，用此替代）
  - **在研究中打开** → 切 research 功能区 + `research.start`（传节点 label 作 query，需 HubRoot setFunc 提升）
  - **发起对话** → 开独立 chat 窗口（Hub 不含 chat，调 openChat 入口）

### API 补齐
- `discovery.startDeepResearch` 聚合到 HubWindowBridge（在 DiscoveryWindowBridge:390，Hub 未聚合）——如「在研究中打开」需用，或直接用 research.start。

## 范围（防过度工程）

- ✅ keep-alive（lazy + display，spec §19）
- ✅ 节点选中 + 详情面板（补 P2b）+ 流转菜单 5 操作
- ❌ tracking.addTarget（不存在）→ 用 research.addToFollowing（discovery 域）替代
- ❌ GUI 交互验证（用户后续手动；本次用 npm test scaffold 验证加载 + 自动化）

## File Structure

### 修改
| 文件 | 改动 |
|---|---|
| `src/react/components/Hub/HubMainArea.tsx` | lazy mount + display 路由（keep-alive） |
| `src/react/components/Hub/graph/UnifiedGraphCanvas.tsx` | 加 onNodeClick prop + useForceGraphInteraction 配置 |
| `src/react/components/Hub/GraphPane.tsx` | selectedNodeId state + 详情面板（节点信息 + 流转菜单）+ 切图层/高亮 |
| `src/react/components/Hub/HubRoot.tsx` | setFunc 提升传 HubMainArea（「在研究中打开」切 research） |
| `src/ui/hub/HubWindowBridge.ts` | 聚合 discovery.startDeepResearch（如需） |
| `addon/content/chat/react/leadero-hub.css` | 详情面板 + 菜单 + keep-alive slot 样式 |

## Task 分解（3 task）

### Task 1: keep-alive（HubMainArea lazy + display）
- HubMainArea 加 mounted: Set<HubFunc> + lazy mount + display 路由
- CSS（hub-pane-slot display 容器）
- npm test 验证

### Task 2: 节点选中 + 详情面板 + 流转菜单
- UnifiedGraphCanvas onNodeClick（读 useForceGraphInteraction）
- GraphPane selectedNodeId + 详情面板（节点信息 + 菜单）
- 流转操作（复制/切图层/加入追踪/在研究中打开/发起对话）
- HubRoot setFunc 提升（「在研究中打开」）
- discovery.startDeepResearch 聚合（如需）
- npm test 验证

### Task 3: CSS（详情面板 + 菜单 + slot）+ 最终验证
- 详情面板 + 菜单样式（design tokens）
- build + npm test（scaffold）验证

## 子决策

1. **keep-alive 用 lazy + display**（非全常驻）：首次访问才挂载（避免 5 pane 同时 init），挂载后 display 切换（状态全保留）。
2. **流转菜单 5 操作**：复制/切图层（前端）/加入追踪（research.addToFollowing 已聚合）/在研究中打开（research.start + 切功能区）/发起对话（开 chat 窗口）。tracking.addTarget 不存在用 addToFollowing 替代。
3. **setFunc 提升到 HubRoot**：「在研究中打开」需切 research 功能区，HubRoot setFunc 传 HubMainArea（或 GraphPane via props 链）。
4. **不做 GUI 验证**：npm test（scaffold）验证加载 + 自动化。GUI 交互用户后续手动。

## 风险

1. **UnifiedGraphCanvas onNodeClick**：需读 useForceGraphInteraction 确认 onNodeClick 机制（防 drag-vs-click）。implementer 读 UnifiedGraphCanvas import 路径。
2. **keep-alive lazy mount**：mounted Set 追踪 + display 切换。注意 GraphPane simulation 在 display:none 时仍跑（性能，可接受）。
3. **流转菜单 API**：research.addToFollowing（discovery 域，已聚合）。research.start（已聚合，传 label）。chat 窗口（openChat 入口，读现有 chat 窗口管理）。
4. **HubWindowBridge 文件大小**：P5 后 ~1091 行，P6 加 discovery.startDeepResearch ~20 行 → ~1111，超 1000（用户决策暂不拆）。
5. **setFunc 提升**：「在研究中打开」切 research。HubRoot setFunc 传 HubMainArea。但 HubMainArea lazy mount——切 research 时 research pane 挂载（如未挂）。

## Self-Review

- **Placeholder 扫描**：Task 2 让 implementer 读 useForceGraphInteraction/chat 窗口确认细节。
- **范围**：P6 完整（keep-alive + 流转菜单），代码层面，npm test 验证。
- **歧义**：「在研究中打开」传 label 作 query（简化 context 传递）。
