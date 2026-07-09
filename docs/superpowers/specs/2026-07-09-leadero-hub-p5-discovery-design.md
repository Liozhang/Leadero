# LeaDero Hub — P5 Discovery 并入图谱左栏 Design Spec

> **状态**：自主 design（用户授权"自主决策直至完成 hub" + 防过度工程 + 重视 UI）。
> **前置**：P4a/b/c + UI 统一已 merge master（`f4dbbc8e`）。
> **执行方式**：subagent-driven，同 P4a/b/c。
> **分支**：`feature/leadero-hub-p5`（从 master `f4dbbc8e` 开）。

## Goal

图谱左栏接入 Discovery 主题：选 domain → GraphPane cross 层展示该 domain 实体图（Hub 图谱区直接选 Discovery 主题看图谱，UI 整合，不必开独立 Discovery 窗口）。这是 P2 plan 标注的「P2b 接入左栏 domain 选取」的完成。

## Architecture

- **HubRoot** 加 `selectedDomainId` 状态（graph 功能区状态，切功能区保留）
- **HubSidebar** `pane='topic'` → 新建 **DomainSidebar**（Hub 左栏风格 domain 列表 + select）
- **HubMainArea** GraphPane `domainId={selectedDomainId ?? ''}`（cross 层 `discovery.getEntityGraph(domainId)` 联动，已聚合）
- **HubWindowBridge** 聚合 `discovery.listDomains`（左栏拉列表）

## 范围（最小 viable，防过度工程）

- ✅ 左栏 domain select + 图谱 cross 层联动（核心 UI 整合价值）
- ❌ domain 完整管理（create/detail/config/实体 CRUD/挖掘/任务）**保留独立 Discovery 窗口**（用户深入管理时开独立窗口，Hub 不接管）
- ❌ Pipeline 配置**不做**（spec §6 明确「Hub 不含 settings（归 Zotero prefs）」，§17 P5「Pipeline 入设置」此项过时——同 P4 §17 描述被 P4a plan 修正）

## 为什么不全改 Discovery（防过度工程）

- DiscoveryDashboard 是**完整独立功能**（list/create/detail/config + 实体 CRUD + 挖掘 + 任务，~20 method，多组件：DomainList/DomainDetail/DomainMap/EntityDetailView/EvidenceList/MiningConfigModal/TaskOverviewView 等），全并入 Hub 是巨大改造（10+ task）+ 高风险（改既有可工作功能）
- DomainList 为**独立窗口设计**（`discovery-header`/`discovery-title` + `discovery-dashboard` 容器 + create/refresh/config/delete 按钮），直接放 Hub 左栏会 header 重复 + 样式不合（窄列）
- Hub 主要目的 = UI 迁移 + 风格统一。P5 核心 = 「图谱区选主题看图谱」（UI 整合），**不是重写 Discovery**
- 独立 Discovery 窗口保留完整管理（功能不损失，用户深入管理时用）

## File Structure

### 新建
| 文件 | 责任 |
|---|---|
| `src/react/components/Hub/DomainSidebar.tsx` | 图谱左栏 domain 列表 + select（Hub 左栏风格，参考 ResearchTaskList） |

### 修改
| 文件 | 改动 |
|---|---|
| `src/ui/hub/HubWindowBridge.ts` | 聚合 `discovery.listDomains`（复制 DiscoveryWindowBridge 对应 case） |
| `src/react/components/Hub/HubRoot.tsx` | 加 `selectedDomainId` 状态 + 传 HubSidebar（onSelect）+ HubMainArea（domainId） |
| `src/react/components/Hub/HubSidebar.tsx` | `pane='topic'` → `<DomainSidebar selectedDomainId onSelect />`（替代占位） |
| `src/react/components/Hub/HubMainArea.tsx` | GraphPane `domainId={selectedDomainId ?? ''}`（接 prop） |
| `addon/content/chat/react/leadero-hub.css` | DomainSidebar 左栏样式（参考 sb-list/ResearchTaskList） |

### 不改（YAGNI）
- DiscoveryDashboard / DomainList / DomainDetail 等独立窗口组件（保留完整管理）
- DiscoveryWindowBridge（独立窗口仍用）

## Task 分解（3 task）

### Task 1: HubWindowBridge 聚合 discovery.listDomains
- 复制 DiscoveryWindowBridge 的 `discovery.listDomains` case（读复制源确认精确代码）
- 加 case（tracking/search 后、default 前）
- 验证 tsc + commit

### Task 2: DomainSidebar + HubRoot 状态 + Sidebar/MainArea 联动
- 新建 DomainSidebar.tsx（拉 listDomains + 渲染 domain 列表 + select 回调，Hub 左栏风格参考 ResearchTaskList）
- HubRoot 加 selectedDomainId 状态 + 传 HubSidebar（onSelect/selectedDomainId）+ HubMainArea（selectedDomainId）
- HubSidebar pane='topic' → DomainSidebar
- HubMainArea GraphPane domainId={selectedDomainId ?? ''}
- 验证 tsc + commit

### Task 3: CSS + i18n + 验证
- leadero-hub.css DomainSidebar 左栏样式（参考 sb-list/sb-head/ResearchTaskList，Hub 左栏风格）
- i18n（DomainSidebar 标题复用 hub-sidebar-topic，domain 项用 discovery-* 既有 key，空态/新建引导）
- build + npm test + commit

## 子决策

1. **DomainSidebar 新建（不复用 DomainList）**：DomainList 为独立窗口设计（header + 容器 + 操作按钮），左栏需 Hub 风格（窄列 + select 职责单一）。新建简化组件 = YAGNI（左栏只 select，管理独立窗口）。
2. **selectedDomainId 状态在 HubRoot**：graph 功能区状态，HubRoot 顶层（切功能区保留，与 func 状态同级）。
3. **domain 管理保留独立窗口**：Hub 不接管 create/detail/config（防过度工程）。DomainSidebar 只 select（看图谱）。用户需管理时开独立 Discovery 窗口。

## 风险 / 验证点

1. **HubRoot 状态改造**：加 selectedDomainId（不破坏现有 func 状态 + ResearchHubProvider）。verify：graph 功能区选 domain → GraphPane cross 层重拉。
2. **DomainSidebar 拉 listDomains**：loading/empty/error 状态（参考 ResearchTaskList）。
3. **GraphPane domainId 联动**：GraphPane 已支持 domainId effect（fetchData 依赖 domainId，:143），传 selectedDomainId 后 cross 层 getEntityGraph 重拉。
4. **HubWindowBridge 文件大小**：P4c 后 ~1073 行，P5 加 ~10 行（listDomains case）→ ~1083，进一步超 1000（用户决策暂不拆，见 [[hub-ui-priority]]）。
5. **i18n**：DomainSidebar 用既有 key（hub-sidebar-topic + discovery-* + 新建引导可能需 1-2 新 key）。

## 与 P6/P7 关系

- P5 加 selectedDomainId（graph 状态）。P6 keep-alive（切 func 不卸载 pane）是不同架构改造，P5 不阻塞 P6。
- P7 暗色：DomainSidebar 用 design tokens（自动暗色支持）。

## Self-Review

- **Placeholder 扫描**：Task 给行号引用 + 关键点（同 P4 风格）。
- **内部一致**：Architecture（左栏 select + 图谱联动）与 Task 一致。
- **范围**：P5 单一改造（图谱左栏 domain 接入），适合单 plan。
- **歧义**：「管理保留独立窗口」明确（Hub 不接管 create/detail/config）。
