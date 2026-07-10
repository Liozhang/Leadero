# Brain 整合到 Hub 设计文档

**日期**: 2026-07-10
**状态**: 已批准

## 目标

将 Academic Brain 的全部 4 个 tab（Overview、Concepts、Insights、Lens）整合到 Hub 中，作为 Hub 的一个新的顶层 tab。保留 Brain 独立窗口作为备选入口。

## 关键决策

| 决策 | 选择 |
|------|------|
| 整合范围 | 全部 4 个 tab 都整合 |
| 组织方式 | 单个 Hub tab + 内嵌子 tab（类似 Hub 内嵌套 tab） |
| 独立窗口 | 保留 |
| Graph concept 层数据源 | 复用 Brain 数据源 |
| 提取控制 | 保留完整控制 |
| 架构方案 | 方案 A：子模块（Brain 作为 Hub 新 slot） |

## 架构

### 1. Hub 类型系统扩展

`hubTypes.ts` 新增 `brain` 函数类型：

```typescript
export type HubFunc = 'graph' | 'search' | 'research' | 'tracking' | 'stats' | 'brain';

export const HUB_FUNCS: Record<HubFunc, FuncConfig> = {
  // ... 现有不变
  brain: { sidebar: null },
};

export const HUB_TAB_ORDER: HubFunc[] = ['graph', 'search', 'research', 'tracking', 'stats', 'brain'];
```

`brain` 放在 tab 栏最后一个位置，全宽显示（无 Hub sidebar），因为 Brain 有自己的子 tab 系统。

### 2. HubMainArea 新增 BrainPane Slot

在 `HubMainArea.tsx` 中新增 `BrainPane` 组件，遵循现有的 keep-alive slot 模式：

```
HubMainArea
  ├─ GraphPane      (display: func==='graph' ? 'flex' : 'none')
  ├─ SearchPane     (display: func==='search' ? 'flex' : 'none')
  ├─ ResearchPane   (display: func==='research' ? 'flex' : 'none')
  ├─ TrackingPane   (display: func==='tracking' ? 'flex' : 'none')
  ├─ StatsPane      (display: func==='stats' ? 'flex' : 'none')
  └─ BrainPane      (display: func==='brain' ? 'flex' : 'none')
```

`BrainPane` 是 Hub 专用的 Brain 容器组件，内部渲染 Brain 的 4 个子 tab。

### 3. Bridge 路由委托模式

使用委托模式避免 HubWindowBridge 膨胀：

```
HubWindowBridge.handleRequest(req)
  ├─ brain.* 方法  → 委托给 BrainBridgeAdapter
  ├─ lens.* 方法   → 委托给 BrainBridgeAdapter
  └─ 其他方法     → 原有逻辑不变
```

**实现方式**：
1. 将 BrainWindowBridge 中的 `handleBrainRequest()` 和 `handleLensRequest()` 处理逻辑提取为独立函数，放到 `src/ui/brain/brainHandlers.ts`
2. BrainWindowBridge 和 HubWindowBridge 都调用这些共享函数
3. HubWindowBridge 初始化时创建 BrainBridgeAdapter 实例

这样 HubWindowBridge 不会膨胀，Brain 独立窗口也保持兼容。

### 4. Brain 组件适配

**BrainPane.tsx**（新增）：
- Hub 专用的 Brain 容器组件
- 内部渲染 Brain 的 4 个 tab 内容
- tab 切换使用 Hub 风格的子 tab 栏
- 通过 Hub bridge 实例通信

**BrainDashboard.tsx**（保留不变）：
- 独立窗口入口，仍通过 BrainWindowBridge 通信

**共享策略**：
- 4 个 tab 组件（BrainOverview、BrainConceptsTab、BrainInsightsTab、BrainLensTab）完全复用
- `useBrainRequest` hook 支持从不同 bridge 实例获取请求函数
- BrainDashboard 和 BrainPane 都是薄壳容器，逻辑在 tab 组件中

### 5. Graph concept 层数据源

- 不做额外改动——`brain.getNetwork` 已经是 Brain 数据源
- Graph concept 层继续通过 HubWindowBridge 路由获取
- Brain Insights tab 的网络图使用更多参数，数据源相同
- 两者 UI 展示维度不同（Graph 多 layer 融合 vs Insights Brain 专用深度视图）

### 6. 样式适配

- 新增 `hub-brain-pane` CSS class 作为容器
- Brain 子 tab 导航使用 Hub 的 tab 样式变体
- Brain 组件内部样式（leadero-brain.css、leadero-brain-concept.css、leadero-brain-graph.css）完全复用
- 少量适配样式写在 `leadero-hub.css` 中

## 影响范围

| 变更类型 | 文件 | 变更内容 |
|---------|------|---------|
| 修改 | `src/react/components/Hub/hubTypes.ts` | 新增 `brain` 函数类型 |
| 修改 | `src/react/components/Hub/HubMainArea.tsx` | 新增 BrainPane slot |
| 修改 | `src/ui/hub/HubWindowBridge.ts` | 新增 brain.* 路由委托 |
| 新增 | `src/react/components/Hub/BrainPane.tsx` | Hub 专用 Brain 容器组件 |
| 新增 | `src/ui/brain/brainHandlers.ts` | 从 BrainWindowBridge 提取共享处理函数 |
| 修改 | `src/ui/brain/BrainWindowBridge.ts` | 改为调用共享处理函数 |
| 修改 | `src/react/components/Brain/shared.ts` | useBrainRequest 支持外部 bridge 注入 |
| 修改 | `addon/content/chat/react/leadero-hub.css` | Brain pane + 子 tab 样式 |
| 修改 | locale-keys / FTL 文件 | 新增 Hub Brain tab 标签 |
| **不动** | Brain 4 个 tab 组件 | 完全复用 |
| **不动** | Brain CSS 文件 | 完全复用 |
| **不动** | 独立窗口入口 | 保留 |

## 风险

- HubWindowBridge 新增路由时需注意方法名冲突（brain.* 前缀已隔离）
- Brain 提取进度的 throttled 通知在 Hub 中需要正确路由
- 独立窗口和 Hub 共享组件时，需确保 bridge 注入不会互相干扰
