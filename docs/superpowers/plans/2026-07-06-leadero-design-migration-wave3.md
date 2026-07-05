# Leadero 设计迁移第三波 — Chat 输入区 / soul footer / Usage 表 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **本任务涉及 .tsx 组件改动 + CSS**。每个 task:Read 组件确认 → Edit(组件 + CSS)→ commit。视觉验证集中在 Task 4。

**Goal:** 推进 Chat + Usage 的组件级前端视觉——Chat 输入区单卡片化(容器 border+shadow)+ soul footer(身份持续可见)+ Usage 模型明细表(bar→table,多维数值更适合表格)。零后端依赖。

**Architecture:** 沿用 leadero 现有数据(无后端改动)。Chat 输入区只加 CSS 卡片化(toolbar 浮动位置不动);soul footer 在 SessionPane 末尾加固定卡片(AgentInfo.name + description,avatar 用 name 首字);Usage 表把 model 维度从条形图改为表格(byModel 数据已有,无 provider/cost,列适配实际)。

**Tech Stack:** React + TypeScript + CSS。

---

## Context

第一波(纯 CSS)+ 第二波(TintedIcon 图标)已完成并部署。第三波推进**组件级前端视觉**到 Chat + Usage 两个最需改的页面:

- **Chat 输入区**:`.chat-input-container`(行 250-254)只有 `flex/column`,无 border/shadow/radius,视觉上不像单卡片。design-preview 是 `radius-xl` 大圆角卡片。
- **Chat soul**:`SessionPane.tsx` **无 footer**(末尾是 jump-to-session input,行 311-327),soul 切换后只在 header 下方 dropdown 看到,**对话过程中当前 soul 不可见**。
- **Usage 模型明细**:现有 `.usage-bar-row`(条形图,行 252-294)展示 model 维度,但多维数值(input/output/cache)用条形图错配——表格更适合横向数值对比(design-preview 用 `<table>`)。

**关键事实(已 Explore 核对)**:
- `.chat-input-container`(leadero-input.css:250-254)无 border/shadow/radius;`.chat-input-float`(行 291-298)`position: absolute; right/bottom`(浮动 toolbar,不动)
- `SessionPane.tsx` sidebar-container(167-330),末尾 sidebar-jump(311-327)后、闭括号(328)前**可插 footer**;`activeAgentInfo`(行 163-164)有 name + description(AgentInfo 字段);**无 avatar 字段**,用 name 首字派生
- `UsageDashboard.tsx` getStats(118-121)+ byModel(行 16 ModelEntry:modelId/calls/tokens/inputTokens/outputTokens/cacheReadTokens/reasoningTokens);**无 provider/cost 字段**;现有 `.usage-bar-row`(条形图)展示
- breakdownView 有 model/feature/soul/item/collection 五种 view,本波**只改 model view 为表格**(其他 view 多为单维,保留条形图)

## 不在第三波范围(留第四波,需后端加字段)

- **Discovery domain stats 三联**(ResearchDomain 行 78-92 缺 entityCount/relationCount/paperCount,需后端加 3 可选字段 + Store 填充,工作量小但跨 types/store/bridge/component)
- **Research subtask duration**(TaskProgress 行 20-31 缺 completedAt/durationMs,需后端加字段 + 完成回调)
- **Usage 环比 / Tracking weeklyChange / Semantic query 高亮**(后端时间范围对比/周统计/queryTokens 逻辑)
- **Chat soul avatar emoji 扩展**(AgentInfo 加 avatar 字段,需数据层 + UI 层)

## File Structure

| 文件 | 改动 | 责任 |
|---|---|---|
| `addon/content/chat/react/leadero-input.css` | `.chat-input-container` 加卡片样式 | 输入区单卡片视觉 |
| `src/react/components/Sidebar/SessionPane.tsx` | 行 327 后插 soul footer JSX | soul 身份持续可见 |
| `addon/content/chat/react/leadero-sidebar.css` | 加 `.sidebar-soul-footer` CSS | footer 卡片样式 |
| `src/react/components/Usage/UsageDashboard.tsx` | model view 改表格 JSX | 多维数值表格化 |
| `addon/content/chat/react/leadero-usage.css` | 加 `.usage-model-table` CSS | 表格样式 |

---

## Task 1: Chat 输入区容器卡片化

**Files:**
- Modify: `addon/content/chat/react/leadero-input.css`(`.chat-input-container` 行 250-254)

- [ ] **Step 1: 加卡片样式**

Read `.chat-input-container`(行 250-254)确认。在现有 `flex-shrink: 0; display: flex; flex-direction: column;` 基础上加(border + radius + shadow,不动布局):
```css
.leadero-root .chat-input-container {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--fill-quinary);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  background: var(--material-sidepane);
  overflow: hidden;
}
```
(注:`.chat-input-body` 内 textarea 已有自己的 padding/radius;加容器 border 后 textarea 可能需去自身 border 避免双层——执行时 Read `.chat-input`(textarea class)确认,若有 border 则去掉)

- [ ] **Step 2: 检查 textarea 双层 border**

Read `.chat-input`(textarea)CSS。若 textarea 有 border,改为 `border: none;`(用容器 border)。若已无 border,跳过。

- [ ] **Step 3: Commit**

```bash
git add addon/content/chat/react/leadero-input.css
git commit -m "🎨 style(chat): 输入区容器卡片化(border+shadow+radius),toolbar 浮动位置不变
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 2: Chat soul footer

**Files:**
- Modify: `src/react/components/Sidebar/SessionPane.tsx`(行 327 后插 footer)
- Modify: `addon/content/chat/react/leadero-sidebar.css`(加 footer CSS)

- [ ] **Step 1: SessionPane.tsx 插 footer JSX**

Read 行 311-328(sidebar-jump + sidebar-container 闭括号)确认。在 sidebar-jump `</div>`(行 327)后、sidebar-container `</div>`(行 328)前插:
```tsx
{/* Soul footer — 当前 soul 身份持续可见 */}
{activeAgentInfo && (
  <div className="sidebar-soul-footer" onClick={() => setSoulDropdownOpen(!soulDropdownOpen)}>
    <span className="sidebar-soul-footer-avatar">{(activeSoulName || '?').charAt(0)}</span>
    <div className="sidebar-soul-footer-info">
      <span className="sidebar-soul-footer-name">{activeSoulName}</span>
      {activeAgentInfo.description && (
        <span className="sidebar-soul-footer-desc">{activeAgentInfo.description}</span>
      )}
    </div>
    <ChevronDownIcon size={ICON.sm} className={`sidebar-soul-footer-arrow ${soulDropdownOpen ? 'open' : ''}`} />
  </div>
)}
```
(注:`ChevronDownIcon` + `ICON` + `setSoulDropdownOpen` + `soulDropdownOpen` 已在 SessionPane 现有作用域用,直接复用;`activeAgentInfo` 行 163 已有)

- [ ] **Step 2: leadero-sidebar.css 加 footer CSS**

```css
.leadero-root .sidebar-soul-footer {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  margin: var(--space-2);
  border: 1px solid var(--fill-quinary);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: border-color var(--transition-fast);
  flex-shrink: 0;
}
.leadero-root .sidebar-soul-footer:hover {
  border-color: var(--accent-blue);
}
.leadero-root .sidebar-soul-footer-avatar {
  width: 28px; height: 28px;
  border-radius: 50%;
  background: var(--leadero-brand);
  color: var(--text-on-accent);
  display: flex; align-items: center; justify-content: center;
  font-family: var(--font-display);
  font-size: var(--text-base);
  font-weight: 700;
  flex-shrink: 0;
}
.leadero-root .sidebar-soul-footer-info {
  flex: 1; min-width: 0;
  display: flex; flex-direction: column; gap: var(--space-0-5);
}
.leadero-root .sidebar-soul-footer-name {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--fill-primary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.leadero-root .sidebar-soul-footer-desc {
  font-size: var(--text-xs);
  color: var(--fill-tertiary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.leadero-root .sidebar-soul-footer-arrow {
  color: var(--fill-tertiary);
  transition: transform var(--transition-fast);
  flex-shrink: 0;
}
.leadero-root .sidebar-soul-footer-arrow.open {
  transform: rotate(180deg);
}
```

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Sidebar/SessionPane.tsx addon/content/chat/react/leadero-sidebar.css
git commit -m "✨ feat(chat): SessionPane 加 soul footer,当前 soul 身份持续可见(name+desc+首字 avatar)
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 3: Usage 模型明细表(model view bar→table)

**Files:**
- Modify: `src/react/components/Usage/UsageDashboard.tsx`(model view JSX 改表格)
- Modify: `addon/content/chat/react/leadero-usage.css`(加 table CSS)

- [ ] **Step 1: UsageDashboard.tsx model view 改表格**

Read 行 141-160 + 找到 model view 的渲染处(breakdownView === 'model' 分支)。改动模式:把 byModel 的条形图渲染改为表格:
```tsx
{breakdownView === 'model' && currentRows && currentRows.length > 0 && (
  <div className="usage-model-table">
    <div className="usage-model-thead">
      <span>模型</span>
      <span>调用</span>
      <span className="usage-num">Input</span>
      <span className="usage-num">Output</span>
      <span className="usage-num">Cache</span>
      <span className="usage-num">总量</span>
    </div>
    {currentRows.map((row) => {
      const m = row as ModelEntry;
      const dotColor = getModelDotColor(m.modelId);  // 复用现有 dot 色或新映射
      return (
        <div key={m.modelId} className="usage-model-trow">
          <span className="usage-model-name">
            <span className="usage-model-dot" style={{ background: dotColor }} />
            {m.modelId}
          </span>
          <span className="usage-num">{m.calls}</span>
          <span className="usage-num">{formatTokens(m.inputTokens)}</span>
          <span className="usage-num">{formatTokens(m.outputTokens)}</span>
          <span className="usage-num">{formatTokens(m.cacheReadTokens)}</span>
          <span className="usage-num usage-num-strong">{formatTokens(m.tokens)}</span>
        </div>
      );
    })}
  </div>
)}
```
(执行时 Read 现有 model view 渲染 + 复用现有 `formatTokens`/`getModelDotColor` 工具;若无则内联简单格式化 `k/M` + 哈希色;`ModelEntry` 类型行 16 已有)

- [ ] **Step 2: leadero-usage.css 加 table CSS**

```css
.leadero-root .usage-model-table {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--fill-quinary);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.leadero-root .usage-model-thead,
.leadero-root .usage-model-trow {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr 1fr 1fr 1fr;
  gap: var(--space-2);
  padding: var(--space-1-5) var(--space-3);
  align-items: center;
}
.leadero-root .usage-model-thead {
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--fill-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  background: var(--fill-senary);
  border-bottom: 1px solid var(--fill-quinary);
}
.leadero-root .usage-model-trow {
  font-size: var(--text-sm);
  border-bottom: 1px solid var(--fill-quinary);
}
.leadero-root .usage-model-trow:last-child {
  border-bottom: none;
}
.leadero-root .usage-model-trow:hover {
  background: var(--accent-blue-faint);
}
.leadero-root .usage-model-name {
  display: flex; align-items: center; gap: var(--space-1-5);
  font-weight: 500;
  color: var(--fill-primary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.leadero-root .usage-model-dot {
  width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0;
}
.leadero-root .usage-num {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--fill-secondary);
  text-align: right;
}
.leadero-root .usage-num-strong {
  font-weight: 600;
  color: var(--fill-primary);
}
```

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Usage/UsageDashboard.tsx addon/content/chat/react/leadero-usage.css
git commit -m "✨ feat(usage): model 维度 bar→table(模型/调用/Input/Output/Cache/总量),多维数值表格化
Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 4: 构建 + 部署 + 验证

- [ ] **Step 1: 全量构建**

Run: `npm run build`
Expected: scope check + tsc(类型正确,`ModelEntry` import + footer 变量正确)+ webpack 全绿。

- [ ] **Step 2: 部署**

Run: `npm run restart`
Expected: deploy 成功,Zotero 重启。

- [ ] **Step 3: GUI 验证清单(用户核对)**

| 页面 | 预期 |
|---|---|
| Chat 输入区 | **单卡片视觉**(border + 阴影 + 大圆角),textarea 与 toolbar 在卡片内;浮动 send/stop 按钮位置不变 |
| Chat sidebar 底部 | **soul footer 卡片**(圆形首字 avatar + name + desc + 箭头),点击触发 soul dropdown;切 soul 后 footer 实时更新 |
| Usage(model view) | **表格**(模型/调用/Input/Output/Cache/总量 6 列,thead uppercase,数字 mono);其他 view(feature/soul/item)仍条形图 |
| 暗色 | 输入区卡片边框/soul footer/Usage 表格 在暗色下配色正确 |
| 回归 | feature/soul/item/collection view 不受影响;Chat 其他部分(header/session list)不变 |

- [ ] **Step 4: 回归确认** Brain / Discovery / Research / Tracking / Semantic / Pipeline 不受影响。

---

## Verification(汇总)

- 构建:`npm run build` 全绿
- 部署:`npm run restart` 成功
- 视觉:Task 4 Step 3 清单符合
- 暗色:Task 4 Step 3 暗色行正确
- 回归:Task 4 Step 4 无影响

## Execution Handoff

第三波 plan。批准后第一步:复制保存到 `docs/superpowers/plans/2026-07-05-leadero-design-migration-wave3.md`,再执行(inline 或 subagent-driven 均可,3 个 task 相对独立)。

## 留第四波(后端依赖,需后端 plan)

- Discovery domain stats 三联(ResearchDomain 加 3 可选字段 + Store 填充,工作量小但跨层)
- Research subtask duration(TaskProgress 加 completedAt/durationMs + 完成回调)
- Usage 环比 / Tracking weeklyChange / Semantic 高亮(后端时间范围/周统计/queryTokens 逻辑)
