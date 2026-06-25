# Usage / Reading Tab 布局统一设计

日期：2026-06-26
状态：已确认

## 背景

独立 usage 窗口的两个 tab（tokens 用量 / 阅读时间）内容相近，但布局样式存在两套独立实现，导致：

1. `.reading-stats-grid` 与 `.usage-stats-grid` CSS 定义一字不差，重复维护
2. `.reading-bar-segment` / `.reading-bar-segment-full` 与 `.usage-bar-segment[data-key]` 是两套独立机制
3. reading tab 根 div 无 className，不是 flex 容器 → **Heatmap 与下方 range 按钮组紧贴**（视觉 bug）
4. reading tab 缺 content-header 描述段落
5. ReadingBreakdown 多一层无样式 `.usage-breakdown` 裸包裹 div

## 目标

两个 tab 共享同一套 CSS class 骨架 + flex gap 容器策略，reading tab 补 header 描述、修复 Heatmap 间距 bug；bar 段统一走 `data-key` 机制（tokens 多色 / reading 单色）。**不抽 React 组件**，Dashboard 组件结构基本不变。

## 设计决策

| 决策点 | 选择 | 理由 |
|---|---|---|
| reading 根 div class | 新建 `.usage-tab-panel` | 避免复用 `.usage-dashboard` 导致 padding 嵌套重复 |
| 单色 bar 段 | `data-key="reading"` 复用 data-key 机制 | 与 tokens 模式一致，颜色变量 `--usage-reading-bar` 已存在 |
| 裸 `.usage-breakdown` div | 移除 | CSS 无定义，纯结构冗余 |
| reading-desc 文案 | "追踪你的阅读时长和阅读习惯" | 与 usage-desc 句式对齐 |

## 改动清单

### ① `addon/content/chat/react/leadero-usage.css`

**删除**：
- `.reading-stats-grid`（与 `.usage-stats-grid` 完全重复）
- `.reading-bar-segment`
- `.reading-bar-segment-full`

**新增**：
```css
.leadero-root .usage-tab-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.leadero-root .usage-bar-segment[data-key="reading"] {
  background: var(--usage-reading-bar);
}
```

### ② `src/react/components/Usage/ReadingTimeDashboard.tsx`

- 根 div：`<div style={...}>` → `<div className="usage-tab-panel" style={...}>`
- content-header 补描述段落：
  ```jsx
  <div className="usage-content-header">
    <h2>{getString('usage-tab-reading')}</h2>
    <p>{getString('reading-desc')}</p>
  </div>
  ```
- ReadingStatsCards：`className="reading-stats-grid"` → `className="usage-stats-grid"`
- ReadingBreakdown：
  - 移除外层 `<div className="usage-breakdown">` 包裹（toolbar + 数据直接作为组件根）
  - bar 段：
    ```jsx
    // 旧
    <div className="reading-bar-segment reading-bar-segment-full" />
    // 新
    <div className="usage-bar-segment" data-key="reading" style={{ width: '100%' }} />
    ```

### ③ `src/react/components/Usage/UsageDashboard.tsx`（tokens tab）

- **不变**（class 本就是 `usage-*`，bar-segment 多色机制不动）

### ④ i18n 三层同步（新增 reading-desc）

**FTL 三 locale**：
- `addon/locale/zh-CN/addon.ftl`：
  ```
  reading-desc = 追踪你的阅读时长和阅读习惯
  ```
- `addon/locale/zh-TW/addon.ftl`：
  ```
  reading-desc = 追蹤你的閱讀時長和閱讀習慣
  ```
- `addon/locale/en-US/addon.ftl`：
  ```
  reading-desc = Track your reading time and habits
  ```

**`typings/i10n.d.ts`**：新增 `| 'reading-desc'`

**`src/locale-keys.generated.ts`**：由 i10n.d.ts 自动生成（commit `80c390f1` 引入机制），改完 i10n.d.ts 跑生成脚本

**Bridge `LOCALE_KEYS`**：reading-desc 仅在 iframe React 组件用 `getString()`，不经过 Zotero main window 通信，**无需同步 Bridge 层**（实施时复核）

## 验证方法

1. `npx tsc --noEmit` 确认类型
2. 切到 reading tab：
   - Heatmap 与 range 按钮组之间有 var(--space-6) 间距（修复点）
   - stats cards 正常渲染
   - bar 保持绿色（`var(--usage-reading-bar)`）
3. 切到 tokens tab：无回归
4. 三语言切换：reading-desc 正常显示，无裸 id

## 风险评估

- **风险等级**：低（仅 class 名 + 少量结构变动，CSS 视觉可控）
- **回归点**：reading bar 颜色依赖新增的 `[data-key="reading"]` 规则——必须确认 CSS 已添加
- **i18n 遗漏**：三层同步任一遗漏会显示裸 id 或 fallback，需逐层检查

## 不在范围内

- 不抽 React 共享组件（`<StatsGrid>` / `<BarRow>` 等）
- reading tab 不补 summary bar / legend（单色段无意义）
- 不重构父级 `.usage-dashboard` 结构（tab bar + 内容区保持现状）
