# Graph 节点过滤弹窗 — 实现方案

## Context

Hub 图谱（UnifiedGraphCanvas）当前仅有层级切换（concept/paper/cross），用户需要更细粒度的过滤能力：按节点类型、时间范围、关键词、关系类型筛选节点和边。过滤交互通过**弹窗（Modal）**提供，点击图谱工具栏的漏斗图标触发。

## 架构决策

**过滤不修改数据，只控制视觉透明度。** 被过滤的节点/边保留在 D3 力模拟中（opacity 0.08），避免布局跳动。过滤结果用 `Set<string>` (dimmedNodeIds) 和 `Set<number>` (dimmedEdgeIndices) 传递给 Canvas，与现有 hover dimming 逻辑叠加。

## 新增文件

### 1. `src/react/components/Hub/graph/graphFilter.ts` (~100 行)
纯逻辑模块，无 React 依赖。

- `GraphFilterState` 接口：`knowledgeTypes[]`, `levels[]`, `entityTypes[]`, `yearRange [min,max]|null`, `keyword string`, `edgeTypes[]`
- `DEFAULT_FILTER`：所有字段为空/null = 全部显示
- `applyGraphFilter(data, filter)` → `{ dimmedNodeIds: Set<string>, dimmedEdgeIndices: Set<number> }` — 纯函数，AND 组合
- `getYearRange(data)` → 从 paper 节点提取年份范围，供 slider 使用
- `getActiveEdgeTypes(data)` → 收集当前数据中所有边类型，供 chip 显示

### 2. `src/react/components/Hub/graph/GraphFilterDialog.tsx` (~300 行)
弹窗组件，复用现有 `leadero-dialog-overlay` + `discovery-form-dialog` 模式。

**Props**: `{ open, data, activeLayers, filter, onFilterChange, onClose }`

弹窗布局（从上到下）：

```
┌──────────────────────────────────────────────┐
│ Filter Graph                             ×  │  ← discovery-form-header
├──────────────────────────────────────────────┤
│                                              │
│ Node Type                                    │  ← section title
│ ┌──────────────────────────────────────────┐ │
│ │ Knowledge Type                           │ │  ← (concept 层激活时显示)
│ │ [● Method] [● Theory] [● Fact]         │ │  ← toggle chip + 颜色点
│ │ [● Metric] [● Problem] [● Tool]        │ │
│ │                                          │ │
│ │ Level                                    │ │
│ │ [L1 Instance] [L2 Concept]              │ │
│ │ [L3 Principle] [L4 Paradigm]            │ │
│ │                                          │ │
│ │ Entity Type                              │ │  ← (cross 层激活时显示)
│ │ [researcher] [journal] [technology] ...  │ │
│ └──────────────────────────────────────────┘ │
│                                              │
│ Publication Year                             │  ← (paper 层有数据时显示)
│ 2015 ═══════●════════════════●═════ 2026     │  ← 双端 slider
│                                              │
│ Keyword                                      │
│ ┌──────────────────────────────────────────┐ │
│ │ neural network                           │ │  ← 文本输入, 300ms debounce
│ └──────────────────────────────────────────┘ │
│                                              │
│ Edge Type                                    │
│ [extends] [uses] [contradicts] [cites] ...  │  ← 从数据动态获取
│                                              │
├──────────────────────────────────────────────┤
│ [Reset All]              23 / 48 nodes shown │  ← footer
└──────────────────────────────────────────────┘
```

### 3. CSS 追加到 `addon/content/chat/react/leadero-hub.css`
- `.hub-graph-filter-btn` — 工具栏漏斗按钮（30×30px，与 layer chip 并列）
- `.hub-graph-filter-dialog` — 弹窗容器（560px 宽，复用 `discovery-form-dialog`）
- `.hub-graph-filter-section/title/chips/chip/chip.active/chip-dot`
- `.hub-graph-filter-keyword` — 输入框
- `.hub-graph-filter-range/slider-wrap` — 双端 slider
- `.hub-graph-filter-footer/count`
- 全部使用 design tokens，无硬编码颜色/间距

## 修改文件

### 4. `src/react/components/Hub/GraphPane.tsx`
- 新增 state: `filterDialogOpen`, `filter` (GraphFilterState)
- 计算 `dimmedNodeIds/dimmedEdgeIndices` = `useMemo(() => applyGraphFilter(data, filter), [data, filter])`
- 在 layer chips 行（L221 `</div>` 后）插入漏斗按钮 + GraphFilterDialog
- `toggleLayer` 中重置 filter 为 DEFAULT_FILTER
- UnifiedGraphCanvas 传入 `dimmedNodeIds` + `dimmedEdgeIndices`

### 5. `src/react/components/Hub/graph/UnifiedGraphCanvas.tsx`
- Props 新增 `dimmedNodeIds?: Set<string>`, `dimmedEdgeIndices?: Set<number>`（默认空 Set）
- 边渲染 (L199-221): `strokeOpacity` 三档：filter-dimmed → 0.08, hover-dim → 0.15, 正常 → 0.8
- 节点渲染 (L233-236): `fillOpacity` 三档：filter-dimmed → 0.08, hover-dim → 0.25, 正常 → 1
- dimmed 节点 stroke 也降低 opacity

### 6. i18n 三层同步
- `addon/locale/en-US/addon.ftl`: 新增 ~25 个 `hub-graph-filter-*` 键
- `typings/i10n.d.ts`: FluentMessageId union 新增对应键
- 运行 `scripts/gen-locale-keys.cjs` 重新生成 `src/locale-keys.generated.ts`

## 实现顺序

1. `graphFilter.ts` — 纯逻辑，可独立验证类型
2. i18n — FTL 键 + 类型 + 重新生成
3. CSS — `leadero-hub.css` 追加样式
4. `GraphFilterDialog.tsx` — 弹窗组件
5. `UnifiedGraphCanvas.tsx` — 修改渲染逻辑
6. `GraphPane.tsx` — 集成串联

## 验证

1. `npx tsc --noEmit` 无类型错误
2. 构建产物包含新文件
3. 功能验证：
   - 点击漏斗图标 → 弹窗出现；点 ×/Escape/overlay → 关闭
   - 默认状态：所有节点可见，计数显示 "N / N"
   - 选择 knowledge type → 非选中类型的概念节点变淡
   - 输入关键词 → 非匹配节点变淡，300ms debounce
   - 拖动年份 slider → paper 节点按年份过滤
   - 选择边类型 → 无关边变淡
   - 重置 → 全部恢复
   - 切换 layer → filter 自动重置
   - hover 高亮与 filter dim 共存，互不干扰
   - dimmed 节点仍可点击查看信息
