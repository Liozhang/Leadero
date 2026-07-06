# Leadero 设计迁移第二波 — TintedIcon 组件 + 图标视觉统一 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **本任务涉及 .tsx 组件改动 + CSS**(比第一波纯 CSS 复杂)。每个 task:Read 组件确认 → Edit(组件 + CSS)→ commit。视觉验证集中在 Task 5。

**Goal:** 抽象 TintedIcon 共享组件(32×32 tinted 方块 + icon),统一 Research 状态 / Tracking 类型 / Discovery 实体 三处的图标视觉;盘活 leadero 已有但闲置的 12 个 `--discovery-*` 实体色 token(补 `-bg` alpha + 暗色 override)。零后端依赖。

**Architecture:** TintedIcon 是纯展示组件(span 容器 + variant class 决定色 + children 是 icon)。各应用传 `variant` + icon children。色由各页 CSS 用既有 token 定义(`--discovery-*` / `--accent-*`)。沿用 leadero 现有 SVG icon 模式(Svg wrapper + ICON 常量)+ TintedIcon 方块外壳。

**Tech Stack:** React + TypeScript + CSS(leadero React UI)+ Svg wrapper(`src/react/utils/icons.tsx`)+ ICON 常量(`src/react/utils/iconSizes.ts`)。

---

## Context

第一波(纯 CSS:tokens + stat-card + 标题衬线 + brand 色 + 气泡 + 结果卡片化)已完成并部署。第二波推进**组件级视觉统一**——把 design-preview 的"32×32 tinted 图标方块"模式落地到 leadero 三个最缺图标的页面:

- **Research TaskCard**:四态(running/completed/failed/pending)图标不统一(spinner/SVG/纯文本),扫描效率低
- **Tracking TargetList**:**完全无 type 图标**(只有 title/url/meta),追踪列表无视觉锚点
- **Discovery EntityCard/View**:用文本 badge(无 36×36 图标方块)+ 百分比 dot(无 48×4 置信度 bar),12 个 `--discovery-*` 实体色 token 只用于 graph 节点,列表闲置

**关键事实(已 Explore 核对)**:
- `src/react/components/ui/` 14 个组件,命名导出 + Svg wrapper 模式;TintedIcon 参照 StatusBadge/Button 风格
- Research TaskCard(`Research/TaskCard.tsx:34-79`):running 用 `leadero-spinner`,failed 用 `XIconSvg`,paused/pending 纯文本,completed 无图标
- Tracking TargetList(`Tracking/TargetList.tsx:131-201`):无 type 图标;t.itemType 是 Zotero itemType(**无 item/collection/author 分类**,故 Tracking 统一"item"图标,不照搬 design-preview 三类)
- Discovery EntityCard(`Discovery/EntityCard.tsx:47-94`)+ EntityDetailView(`EntityDetailView.tsx:165-175`):文本 badge + dot;entity.entity_type(12 类枚举)+ entity.confidence(0-1)可用
- `--discovery-*` 12 色在 `leadero-tokens.css:165-180`,**只有实色,无 `-bg` alpha,无暗色 override**(Brain graph 用,列表/卡片闲置)
- icon 模式:主流 SVG 组件(`<XIconSvg size={ICON.xs} />`),少部分 emoji(EvidenceList)
- **Pipeline DetailPanel 已是上下分排**(`DetailPanel.tsx:99-112`,第一波分析误判)——本波跳过

## 不在第二波范围(留第三波)

- **Chat 输入区容器整合 / soul footer**(组件结构改动较大,需单独 Read ChatInput/SessionPane 详细设计 + soul 数据扩展无 avatar)
- **Usage 模型明细表**(新组件,byModel 数据已有但需表格化重构)
- **阶段 3 后端依赖项**(全部需后端先加字段,本波纯前端不做):
  - Discovery domain stats 三联(ResearchDomain 缺 entityCount/relationCount/paperCount)
  - Research subtask duration(TaskProgress 缺 completedAt/durationMs)
  - Usage 环比(缺 month-over-month)
  - Tracking weeklyChange(缺周统计)
  - Semantic query 高亮(缺 queryTokens)
- **Pipeline DetailPanel**(已上下分排,无需改)

## File Structure

| 文件 | 改动 | 责任 |
|---|---|---|
| `src/react/components/ui/TintedIcon.tsx` | **新建** | 32×32 tinted 方块组件(variant + children) |
| `addon/content/chat/react/leadero-shared.css` | 加 `.leadero-tinted-icon` 基础样式 | 方块外壳(flex/radius) |
| `addon/content/chat/react/leadero-tokens.css` | 补 `--discovery-*-bg` 12 色 + 暗色 override | 实体色 alpha + 暗色适配 |
| `src/react/components/Discovery/EntityCard.tsx` | 改 badge → TintedIcon + 加置信度 bar | 实体行视觉 |
| `src/react/components/Discovery/EntityDetailView.tsx` | 同上 | 实体详情视觉 |
| `addon/content/chat/react/discovery/discovery-entity.css` | 加 TintedIcon variant 配色 + 置信度 bar CSS | |
| `src/react/components/Research/TaskCard.tsx` | 四态图标 → TintedIcon 统一 | 状态视觉 |
| `addon/content/chat/react/leadero-research-dash.css` | 加状态 variant 配色 | |
| `src/react/components/Tracking/TargetList.tsx` | 加 item TintedIcon + changeCount 右侧 stats | 列表视觉 |
| `addon/content/chat/react/leadero-tracking.css` | 加 item variant + 右侧 stats CSS | |

---

## Task 1: TintedIcon 共享组件

**Files:**
- Create: `src/react/components/ui/TintedIcon.tsx`
- Modify: `addon/content/chat/react/leadero-shared.css`(加基础样式,接 `.leadero-empty-title` 后)

- [ ] **Step 1: 新建 TintedIcon.tsx**

```tsx
import React from 'react';

interface TintedIconProps {
  /** 颜色修饰后缀,拼成 `leadero-tinted-icon-${variant}` class(如 'researcher' / 'completed' / 'item')*/
  variant: string;
  /** 方块边长 px,默认 32 */
  size?: number;
  /** icon 内容(SVG 元素或 emoji 字符串) */
  children: React.ReactNode;
  className?: string;
  title?: string;
}

export const TintedIcon: React.FC<TintedIconProps> = ({ variant, size = 32, children, className, title }) => (
  <span
    className={`leadero-tinted-icon leadero-tinted-icon-${variant}${className ? ` ${className}` : ''}`}
    style={{ width: size, height: size }}
    title={title}
  >
    {children}
  </span>
);
```

- [ ] **Step 2: 加基础样式(leadero-shared.css)**

```css
.leadero-root .leadero-tinted-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  flex-shrink: 0;
  font-size: var(--text-base);
  line-height: 1;
}
```
(variant 配色由各页 CSS 定义,基础只管方块外壳)

- [ ] **Step 3: Commit**

```bash
git add src/react/components/ui/TintedIcon.tsx addon/content/chat/react/leadero-shared.css
git commit -m "✨ feat(ui): 新增 TintedIcon 共享组件(32×32 tinted 方块 + variant 配色)
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 2: Discovery 实体色补全 + Entity 图标方块 + 置信度 bar

**Files:**
- Modify: `leadero-tokens.css`(行 180 后补 12 个 `--discovery-*-bg` + 行 344 后暗色 override)
- Modify: `Discovery/EntityCard.tsx`、`Discovery/EntityDetailView.tsx`(badge → TintedIcon + 加 bar)
- Modify: `discovery/discovery-entity.css`(加 variant 配色 + bar)

- [ ] **Step 1: 补 --discovery-*-bg alpha(leadero-tokens.css 行 180 `--discovery-edge-default` 后)**

为 12 个实体色补 `-bg`(参照 `--accent-blue-bg` 的 rgba 0.08-0.10 模式)。模式:`--discovery-<type>-bg: rgba(<rgb>, 0.10);`(12 行,实色 token 已有 rgb,派生 10% alpha)。

实色 token 值(行 165-180):researcher #3b82f6 / journal #8b5cf6 / technology #10b981 / lab #f59e0b / institution #ef4444 / company #ec4899 / conference #0d9488 / funding-agency #ca8a04 / dataset #f97316 / opensource-project #14b8a6 / key-paper #818cf8 / patent #c026d3 / standard #64748b / regulation #a8a29e / grant #ea580c。

- [ ] **Step 2: 补暗色 override(leadero-tokens.css 行 344 暗色块内)**

`@media (prefers-color-scheme: dark)` 块内,12 个 `--discovery-*-bg` 提亮到 `rgba(<rgb>, 0.20)`(参照 accent-blue-bg 暗色 0.18)。沿用现有 leadero 暗色策略,不引入新机制。

- [ ] **Step 3: EntityCard.tsx 改 badge → TintedIcon + 加置信度 bar**

Read `EntityCard.tsx:47-94` 确认结构。改动模式:
- 把 `<span className="discovery-entity-type-badge">{getEntityTypeLabel(...)}</span>` 改为:
  ```tsx
  <TintedIcon variant={entity.entity_type} size={36} title={getEntityTypeLabel(entity.entity_type)}>
    {getEntityIcon(entity.entity_type)}
  </TintedIcon>
  ```
- 把 `<span className="discovery-entity-confidence ${level}">...{confidencePct}%</span>` 中的 dot 改为 48×4 bar:
  ```tsx
  <div className="discovery-entity-confidence-wrap">
    <div className="discovery-confidence-bar"><div className="discovery-confidence-fill" style={{ width: `${confidencePct}%` }} /></div>
    <span className={`discovery-entity-confidence ${confidenceLevel}`}>{confidencePct}%</span>
  </div>
  ```
- 新增 `getEntityIcon(type)` 辅助:返回 emoji(短期,**与 design-preview EvidenceList 模式一致,leadero 已用 emoji**):researcher 👤 / journal 📰 / technology ⚙️ / lab 🧪 / institution 🏛 / company 🏢 / conference 🎤 / funding-agency 💰 / dataset 🗄 / opensource-project 💻 / key-paper 📄 / patent 📜 / standard 📋 / regulation ⚖ / grant 🎯。(后续可换 SVG,本波用 emoji 占位与 EvidenceList 一致)

- [ ] **Step 4: EntityDetailView.tsx 同样改 badge → TintedIcon + bar**(行 165-175)

- [ ] **Step 5: discovery-entity.css 加 variant 配色 + bar**

```css
.leadero-root .leadero-tinted-icon-researcher { background: var(--discovery-researcher-bg); color: var(--discovery-researcher); }
/* ... 12 类同理,每类 background: var(--discovery-<type>-bg); color: var(--discovery-<type>); */
.leadero-root .leadero-tinted-icon { font-size: var(--text-md); }  /* emoji 居中 */

.leadero-root .discovery-entity-confidence-wrap {
  display: flex; align-items: center; gap: var(--space-1-5);
}
.leadero-root .discovery-confidence-bar {
  width: 48px; height: 4px; border-radius: 2px;
  background: var(--fill-quaternary); overflow: hidden;
}
.leadero-root .discovery-confidence-fill {
  height: 100%; border-radius: 2px; transition: width var(--transition-normal);
}
.leadero-root .discovery-entity-confidence.high .discovery-confidence-fill,
.leadero-root .discovery-entity-confidence-wrap .discovery-confidence-fill {
  background: var(--accent-green);
}
.leadero-root .discovery-entity-confidence.medium ~ .discovery-confidence-fill { background: var(--accent-yellow); }
/* 简化:fill 用 confidence level class 在 fill 元素上控制 */
```
(执行时 Read 现有 `.discovery-entity-confidence.high/medium/low` 的配色,改为 `.discovery-confidence-fill.high/medium/low` 三级)

- [ ] **Step 6: Commit**

```bash
git add addon/content/chat/react/leadero-tokens.css src/react/components/Discovery/EntityCard.tsx src/react/components/Discovery/EntityDetailView.tsx addon/content/chat/react/discovery/discovery-entity.css
git commit -m "✨ feat(discovery): 实体类型 TintedIcon 方块 + 置信度 bar,补全 12 实体色 -bg + 暗色
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 3: Research TaskCard 状态图标统一

**Files:**
- Modify: `Research/TaskCard.tsx`(行 34-79 四态图标 → TintedIcon)
- Modify: `leadero-research-dash.css`(加状态 variant 配色)

- [ ] **Step 1: TaskCard.tsx 四态用 TintedIcon**

Read `TaskCard.tsx:34-79` 确认。改动模式(替换行 62-79 的 status 渲染):
```tsx
<div className="research-dash-task-status">
  {isRunning && (
    <TintedIcon variant="running" size={28}><span className="leadero-spinner leadero-spinner-sm" /></TintedIcon>
  )}
  {isCompleted && (
    <TintedIcon variant="completed" size={28}><CheckIconSvg size={ICON.sm} /></TintedIcon>
  )}
  {isFailed && (
    <TintedIcon variant="failed" size={28}><XIconSvg size={ICON.sm} /></TintedIcon>
  )}
  {isPaused && (
    <TintedIcon variant="paused" size={28} title={getString(statusLabel(status))}>⏸</TintedIcon>
  )}
  {/* 状态文字保留在 TintedIcon 旁,或嵌入 badge —— 执行时按现有 badge 结构决定 */}
</div>
```
(执行时 Read 现有 status badge 渲染,决定是"图标 + 文字 badge"还是"badge 内嵌图标"。design-preview 是 status badge 内嵌 spinner,leadero 可参照)

- [ ] **Step 2: research-dash.css 加状态 variant 配色**

```css
.leadero-root .leadero-tinted-icon-running { background: var(--accent-blue-bg); color: var(--accent-blue); }
.leadero-root .leadero-tinted-icon-completed { background: var(--accent-green-bg); color: var(--accent-green); }
.leadero-root .leadero-tinted-icon-failed { background: var(--accent-red-bg); color: var(--accent-red); }
.leadero-root .leadero-tinted-icon-paused { background: var(--accent-yellow-bg); color: var(--accent-yellow-text); }
```

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Research/TaskCard.tsx addon/content/chat/react/leadero-research-dash.css
git commit -m "✨ feat(research): TaskCard 四态状态图标统一为 TintedIcon(running/completed/failed/paused)
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 4: Tracking TargetList item 图标 + changeCount 右侧 stats

**Files:**
- Modify: `Tracking/TargetList.tsx`(行 131-201 卡片结构)
- Modify: `leadero-tracking.css`(加 item variant + 右侧 stats)

- [ ] **Step 1: TargetList.tsx 加 item TintedIcon + changeCount 右侧**

Read `TargetList.tsx:131-201` 确认。改动模式:
- 卡片 header 左侧加 TintedIcon:
  ```tsx
  <div className="tracking-target-card-header">
    <TintedIcon variant="item" size={36} title={t.itemType}>📄</TintedIcon>
    <span className="tracking-target-name">{t.title || t.url}</span>
    {/* ... actions ... */}
  </div>
  ```
- 卡片右侧加 changeCount stats(从 meta 区移出/复制到右侧):
  ```tsx
  <div className="tracking-target-stats">
    <span className="tracking-target-change">{t.changeCount}</span>
    {t.unreadCount > 0 && <span className="tracking-target-unread">{t.unreadCount}</span>}
  </div>
  ```
  (changeCount/unreadCount 已在 EnrichedTrackedItem 可用)

- [ ] **Step 2: tracking.css 加 item variant + stats CSS**

```css
.leadero-root .leadero-tinted-icon-item {
  background: var(--accent-blue-bg); color: var(--accent-blue);
  font-size: var(--text-md);
}
.leadero-root .tracking-target-stats {
  display: flex; align-items: center; gap: var(--space-2);
  margin-left: var(--space-2);
}
.leadero-root .tracking-target-change {
  font-family: var(--font-mono); font-size: var(--text-sm); font-weight: 600;
  color: var(--fill-secondary);
}
.leadero-root .tracking-target-unread {
  font-size: var(--text-2xs); font-weight: 600;
  color: var(--text-on-accent);
  background: var(--leadero-brand);  /* 用品牌色强调未读 */
  padding: 0 var(--space-1); border-radius: var(--radius-xs);
}
```

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Tracking/TargetList.tsx addon/content/chat/react/leadero-tracking.css
git commit -m "✨ feat(tracking): TargetList 加 item TintedIcon + changeCount/unread 右侧 stats
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 5: 构建 + 部署 + 验证

- [ ] **Step 1: 全量构建**

Run: `npm run build`
Expected: check-css-scope 通过(新 CSS 都在 `.leadero-root`)+ tsc --noEmit 通过(TintedIcon 类型正确,各 import 正确)+ webpack 通过。

- [ ] **Step 2: 部署**

Run: `npm run restart`
Expected: deploy 成功,Zotero 重启。

- [ ] **Step 3: GUI 验证清单(用户核对)**

| 页面 | 预期 |
|---|---|
| Discovery 实体列表 + 详情 | 每实体 **36×36 tinted 图标方块**(12 类配色)+ **48×4 置信度 bar** + 百分比 |
| Discovery graph(已有) | 节点色不变(实色 token 未动,只加 -bg) |
| Research 任务卡 | 四态 **统一 28×28 tinted 图标**(running 蓝 spinner / completed 绿 check / failed 红 x / paused 黄) |
| Tracking 列表 | 每卡片左侧 **item 图标方块** + 右侧 **changeCount 数字 + 未读 badge** |
| 暗色 | Discovery 实体方块 bg / Research 状态 / Tracking 图标 在暗色下配色正确(`--discovery-*-bg` 暗色 override + accent 暗色) |

- [ ] **Step 4: 回归** Brain graph / Semantic / Pipeline / Chat 不受影响(只加了 TintedIcon + 应用,未动其他)。

---

## Verification(汇总)

- 构建:`npm run build` 全绿(scope + tsc + webpack)
- 部署:`npm run restart` 成功
- 视觉:Task 5 Step 3 清单 4 项符合
- 暗色:Task 5 Step 3 暗色行正确
- 回归:Task 5 Step 4 无影响

## Execution Handoff

第二波 plan。批准后第一步:复制保存到 `docs/superpowers/plans/2026-07-05-leadero-design-migration-wave2.md`,再执行(推荐 subagent-driven,因涉及多组件 .tsx 改动,subagent 隔离 + 审核更稳)。
