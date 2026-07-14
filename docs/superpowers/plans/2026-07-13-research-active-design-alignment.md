# Research Active 视图对齐设计稿 — 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 deep research 运行态（`ActiveResearchView`）从"裸 stepper 单栏流"对齐到设计稿 `page-pipeline` 的"双栏卡片仪表盘"形态，内容沿用实际 5-phase 方法论（不照搬设计稿的废弃流水线步骤）。

**Architecture:** UI 按组件拆分到 `src/react/components/Research/active/`（FlowCard / StageCard / ConfigCard / DetailPanel），`ActiveResearchView` 退化为编排。两个后端改动：`PipelineEngine` 补 per-phase duration + model 快照。所有卡片用 `--card-*` tokens，i18n 新增 phase desc 只改三语 FTL（bridge 不动）。

**Tech Stack:** TypeScript + React + CSS（design tokens，无样式框架）/ vitest 单测 / `npm run update` 构建 React。

---

## 关键决策（已与用户确认）

1. **per-phase duration**：后端补（`PipelineEngine.emitPhase` 记开始时间，`onPhaseComplete` 算 duration）。per-subtask duration 已有，只需前端接线。
2. **配置卡字段**：后端补 `modelId` 快照，卡内显示 模型/scope/field/collection（session 真实字段），**不**照搬设计稿的 文献数/深度/格式（产品无此概念）。
3. **概念红线**：阶段卡内容用实际 5-phase（exploration/investigation/outline/writing/review）的 desc 与产出指标，**不**用设计稿的"检索文献/提取概念/生成综述"流水线文案。

## 依赖图

```
Task 0 (i18n desc)  ──┐
Task 1 (phase dur)  ──┼──→ Task 6 (StageCard 用 desc + duration)
Task 2 (model 快照) ──┼──→ Task 8 (ConfigCard 用 model)
Task 3 (CSS 卡片)   ──┼──→ Task 4 (双栏骨架) ──→ {Task 5,6,7,8,9 并行}
                      └──────────────────────────→ Task 10 (验证)
```

执行顺序：0/1/2 并行 → 3 → 4 → 5/6/7/8/9 并行 → 10。

## File Structure

**新建（UI 组件拆分）：**
- `src/react/components/Research/active/FlowCard.tsx` — 执行流程卡（横向时间线 + 总进度）
- `src/react/components/Research/active/StageCard.tsx` — 单阶段卡（desc + duration + 子任务 + 产出 tag）
- `src/react/components/Research/active/StageWall.tsx` — 阶段卡墙编排（5 张卡）
- `src/react/components/Research/active/ConfigCard.tsx` — 管道配置卡
- `src/react/components/Research/active/DetailPanel.tsx` — 右侧详情面板
- `src/react/components/Research/active/index.ts` — barrel re-export

**修改：**
- `src/react/components/Research/ActiveResearchView.tsx` — 退化为双栏编排
- `src/react/components/Research/SubtaskList.tsx` — 无需改（已支持 durations）
- `addon/content/chat/react/leadero-research-dash.css` — 双栏 + 卡片壳 + 大圆 + pulse
- `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl` — 5 个 phase desc key
- `src/core/pipeline/PipelineEngine.ts` — emitPhase 记 duration；startPipeline 捕获 model
- `src/core/pipeline/types.ts` — PipelineConfig 加 modelId；phase 事件加 duration
- `src/core/pipeline/sessionAdapters.ts` — toResearchSessionSummary 映射 modelId
- `src/react/atoms/researchWindow.ts` — ResearchSessionSummary 加 modelId
- `src/react/atoms/research.ts` — progress 类型加 phaseDurations
- `src/react/hooks/useProgressEvents.ts` — 透传 phaseDurations

---

## Task 0: i18n — 新增 5 个 phase desc key

**Files:**
- Modify: `addon/locale/en-US/addon.ftl`（在 `research-phase-review` 行附近插入）
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`

phase 职责来源：`src/core/research/prompts.ts` FALLBACK_*_PROMPT（:90-423）。

- [ ] **Step 1: 在三个 FTL 文件现有 `research-phase-*` 行之后，各追加 5 个 desc key**

zh-CN 文案（紧贴 `research-phase-review = 审校` 之后）：
```
research-phase-exploration-desc = 广泛调研，识别需要深入的关键维度
research-phase-deep-dive-desc = 逐维度深挖，阅读全文并交叉验证证据
research-phase-outline-desc = 汇总发现，生成结构化报告大纲
research-phase-writing-desc = 按大纲分节撰写，引用证据支持论点
research-phase-review-desc = 批判性审校，检查逻辑、证据与术语一致性
```

en-US 文案：
```
research-phase-exploration-desc = Broad survey to identify key dimensions worth investigating
research-phase-deep-dive-desc = Investigate each dimension in depth with cross-verified evidence
research-phase-outline-desc = Synthesize findings into a structured report outline
research-phase-writing-desc = Write section by section with evidence-backed citations
research-phase-review-desc = Critical review of logic, evidence strength, and terminology
```

zh-TW 文案：
```
research-phase-exploration-desc = 廣泛調研，識別需要iest深的關鍵維度
research-phase-deep-dive-desc = 逐維度深挖，閱讀全文並交叉驗證證據
research-phase-outline-desc = 彙總發現，產生結構化報告大綱
research-phase-writing-desc = 按大綱分節撰寫，引用證據支持論點
research-phase-review-desc = 批判性審校，檢查邏輯、證據與術語一致性
```
（执行者：zh-TW 用正体，按 zh-TW 文件既有风格微调用词；上面是初稿。）

- [ ] **Step 2: 触发生成**

Run: `npm run update:xul`（FTL/类型改动用此命令；watcher 若在跑会自动生成，否则手动）
Expected: `src/locale-keys.generated.ts` 和 `typings/i10n.d.ts` 自动出现 5 个新 key（**不可手改 generated 文件**）。

- [ ] **Step 3: 验证 key 已生成**

Run: `npx tsc --noEmit`
Expected: 无报错（若报 `research-phase-*-desc` 未定义，说明生成未触发，重跑 Step 2）。

- [ ] **Step 4: Commit**

```bash
git add addon/locale/ src/locale-keys.generated.ts typings/i10n.d.ts
git commit -m "✨ feat(research-i18n): add 5 phase description keys (en/zh-CN/zh-TW)"
```

---

## Task 1: 后端 — per-phase duration

**Files:**
- Modify: `src/core/pipeline/PipelineEngine.ts`（emitPhase 定义 :1461-1489；phase 开始调用 :549；onPhaseComplete :769-770）
- Modify: `src/core/pipeline/types.ts`（phase 事件类型）
- Modify: `src/react/atoms/research.ts`（progress 类型 :28-40）
- Modify: `src/react/hooks/useProgressEvents.ts`（:339-396 透传）
- Test: `tests/unit/pipeline/PipelineEngine.phase-duration.test.ts`（若目录不存在则新建）

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/pipeline/PipelineEngine.phase-duration.test.ts
import { describe, it, expect } from 'vitest';

describe('PipelineEngine per-phase duration', () => {
  it('emits phase event with phaseStartTime, and a completion event with duration', async () => {
    // 用最小 mock preset 跑一个 2-phase pipeline，收集 onProgress 事件
    // 断言：第一个 phase 事件含 phaseStartTime；phase 完成后的事件含 duration（ms，>0）
    // 参考 tests/unit/pipeline/ 下既有 PipelineEngine 测试的 mock 模式
    const events = await runMinimalPipeline(); // helper：见既有测试
    const phaseStart = events.find(e => e.type === 'phase' && e.phase.index === 1);
    const phaseDone = events.find(e => e.type === 'phase-complete' && e.phase.index === 1);
    expect(phaseStart?.phase.phaseStartTime).toBeTypeOf('number');
    expect(phaseDone?.phase.duration).toBeTypeOf('number');
    expect(phaseDone!.phase.duration).toBeGreaterThanOrEqual(0);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/unit/pipeline/PipelineEngine.phase-duration.test.ts`
Expected: FAIL（`phaseStartTime` / `duration` 不存在）

- [ ] **Step 3: PipelineEngine — 记录 phase 开始时间 + emit 完成事件**

在 `emitPhase`（:1461）的 `phase` 对象增加 `phaseStartTime`：
```typescript
private emitPhase(state, phase, index, total, subIndex?, subTotal?) {
  // ... 现有逻辑
  state.onProgress?.({
    // ... 现有字段
    phase: {
      id: phase.id,
      name: PHASE_DISPLAY_NAMES[phase.id] || phase.id,
      label: phase.label,
      index: index + 1,
      total,
      subIndex, subTotal,
      phaseStartTime: state.mutable._phaseStartTimes?.[phase.id] ?? Date.now(), // 新增
    },
    sessionId: state.sessionId,
  });
}
```

在 phase 开始处（:549 附近，`this.emitPhase(state, phase, i, ...)` **之前**）记录开始时间：
```typescript
(state.mutable as any)._phaseStartTimes ??= {};
(state.mutable as any)._phaseStartTimes[phase.id] = Date.now();
this.emitPhase(state, phase, i, definition.phases.length);
```

在 `onPhaseComplete` 钩子执行后（:769-770 附近），emit 一个带 duration 的完成事件：
```typescript
await phaseHooks.onPhaseComplete?.(...);
// 新增：emit phase 完成事件（带 duration）
const start = (state.mutable as any)._phaseStartTimes?.[phase.id];
if (start != null) {
  state.onProgress?.({
    pipelineType: state.definition.type,
    stage: 'executing',
    type: 'phase-complete',
    detail: '',
    phase: { id: phase.id, name: PHASE_DISPLAY_NAMES[phase.id] || phase.id, index: i + 1, total: definition.phases.length, duration: Date.now() - start },
    sessionId: state.sessionId,
  });
}
```

- [ ] **Step 4: 类型同步**

`src/core/pipeline/types.ts` 的 phase 事件类型加可选字段：
```typescript
phase: {
  // ... 现有
  phaseStartTime?: number;
  duration?: number;
};
```

`src/react/atoms/research.ts`（progress 类型 :28-40 附近）加：
```typescript
phaseDurations?: Record<string, number>; // phaseId → ms，累积自 phase-complete 事件
```

`src/react/hooks/useProgressEvents.ts`：在处理 `phase-complete` 事件时累积到 `phaseDurations`（参考它处理 `phase` 事件的模式 :339-396）。

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run tests/unit/pipeline/PipelineEngine.phase-duration.test.ts`
Expected: PASS

- [ ] **Step 6: tsc 全量检查**

Run: `npx tsc --noEmit`
Expected: 无报错

- [ ] **Step 7: Commit**

```bash
git add src/core/pipeline/ src/react/atoms/research.ts src/react/hooks/useProgressEvents.ts tests/unit/pipeline/
git commit -m "✨ feat(pipeline): emit per-phase duration via phase-complete events"
```

---

## Task 2: 后端 — model 快照

**Files:**
- Modify: `src/core/pipeline/types.ts`（PipelineConfig :192-209）
- Modify: `src/core/pipeline/PipelineEngine.ts`（startPipeline :130-220，捕获 model）
- Modify: `src/core/pipeline/sessionAdapters.ts`（toResearchSessionSummary :18-34）
- Modify: `src/react/atoms/researchWindow.ts`（ResearchSessionSummary :15-44）
- Test: `tests/unit/pipeline/sessionAdapters.model.test.ts`

- [ ] **Step 1: 写失败测试**

```typescript
// tests/unit/pipeline/sessionAdapters.model.test.ts
import { describe, it, expect } from 'vitest';
import { toResearchSessionSummary } from '../../../src/core/pipeline/sessionAdapters';

describe('toResearchSessionSummary model snapshot', () => {
  it('maps modelId from config', () => {
    const summary = toResearchSessionSummary({
      // ... 最小 PipelineSession mock
      config: { question: 'q', modelId: 'claude-sonnet-4-5' },
    } as any);
    expect(summary.modelId).toBe('claude-sonnet-4-5');
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run tests/unit/pipeline/sessionAdapters.model.test.ts`
Expected: FAIL

- [ ] **Step 3: 类型 + 映射**

`src/core/pipeline/types.ts` PipelineConfig 加：
```typescript
/** Snapshot of AI model used for this session (captured at start) */
modelId?: string;
```

`src/core/pipeline/sessionAdapters.ts` toResearchSessionSummary 返回对象加：
```typescript
modelId: session.config?.modelId,
```

`src/react/atoms/researchWindow.ts` ResearchSessionSummary 加：
```typescript
/** AI model used for this session */
modelId?: string;
```

- [ ] **Step 4: startPipeline 捕获 model**

`src/core/pipeline/PipelineEngine.ts` startPipeline（:130-220）开头，构造 config 后、buildRunState 前：
```typescript
const { ConfigManager } = await import('../../utils/config/ConfigManager');
const modelId = ConfigManager.getModelForFeature('agent'); // 与 AgentEngine.ts:229 同源
const configWithModel = modelId ? { ...config, modelId } : config;
// 后续 buildRunState / saveSession 用 configWithModel
```
注意：参考 `src/core/agent/AgentEngine.ts:229-236` 的解析方式，保持一致；若该处用同步 API 则这里也同步。

- [ ] **Step 5: 运行测试通过**

Run: `npx vitest run tests/unit/pipeline/sessionAdapters.model.test.ts`
Expected: PASS

- [ ] **Step 6: tsc 检查**

Run: `npx tsc --noEmit`
Expected: 无报错

- [ ] **Step 7: Commit**

```bash
git add src/core/pipeline/ src/react/atoms/researchWindow.ts tests/unit/pipeline/
git commit -m "✨ feat(pipeline): snapshot modelId into session config at start"
```

---

## Task 3: CSS — 卡片壳 + 双栏 + 大圆 + pulse

**Files:**
- Modify: `addon/content/chat/react/leadero-research-dash.css`（:227 research-dash-active 起追加新规则）

设计稿参考：`design-preview/design-preview-all.html:1794-1879`（flow/stage 样式）。token 映射：surface-card→`--card-bg`、border-subtle→`--card-border`、interactive-primary→`--accent-caramel`、success→`--accent-green`。

- [ ] **Step 1: 改 research-dash-active 为双栏容器**

```css
/* 替换 :227-229 的 max-width:800px */
.leadero-root .research-dash-active {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: var(--space-4);
  align-items: flex-start;
}
.leadero-root .research-dash-active-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.leadero-root .research-dash-active-aside {
  flex: 0 0 240px;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  position: sticky;
  top: 0;
}
@media (max-width: 900px) {
  .leadero-root .research-dash-active { flex-direction: column; }
  .leadero-root .research-dash-active-aside { flex-basis: auto; position: static; }
}
```

- [ ] **Step 2: 通用卡片壳 + flow 卡**

```css
.leadero-root .research-flow-card,
.leadero-root .research-stage-card,
.leadero-root .research-config-card,
.leadero-root .research-detail-card {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--card-radius);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}
.leadero-root .research-flow-header,
.leadero-root .research-stage-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--card-border);
}
.leadero-root .research-flow-title { font-family: var(--font-display); font-size: var(--text-md); font-weight: 700; }
.leadero-root .research-flow-percent { font-family: var(--font-display); font-size: var(--text-md); font-weight: 700; color: var(--accent-caramel); }
.leadero-root .research-flow-body {
  padding: var(--space-4);
  display: flex; align-items: center; justify-content: center; gap: 0;
  overflow-x: auto;
}
```

- [ ] **Step 3: 大圆节点 + pulse（替换原 20px 小点）**

```css
.leadero-root .research-phase-node {
  display: flex; flex-direction: column; align-items: center; gap: var(--space-1-5);
  min-width: 64px; flex-shrink: 0;
}
.leadero-root .research-phase-circle {
  width: 36px; height: 36px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-size: var(--text-xs); font-weight: 700;
}
.leadero-root .research-phase-circle.completed { background: var(--accent-green); color: var(--text-on-accent); }
.leadero-root .research-phase-circle.active {
  background: var(--accent-caramel); color: var(--text-on-accent);
  box-shadow: 0 0 0 4px var(--accent-caramel-bg, color-mix(in srgb, var(--accent-caramel) 20%, transparent));
  animation: research-phase-pulse 2s ease-in-out infinite;
}
.leadero-root .research-phase-circle.pending { background: var(--fill-quarternary); color: var(--fill-tertiary); }
@keyframes research-phase-pulse {
  0%, 100% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent-caramel) 25%, transparent); }
  50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--accent-caramel) 0%, transparent); }
}
.leadero-root .research-phase-label-sm { font-size: var(--text-2xs); color: var(--fill-secondary); text-align: center; max-width: 64px; line-height: 1.3; }
.leadero-root .research-phase-connector { width: 32px; height: 2px; margin-bottom: var(--space-5); border-radius: 1px; flex-shrink: 0; }
.leadero-root .research-phase-connector.completed { background: var(--accent-green); }
.leadero-root .research-phase-connector.active { background: linear-gradient(90deg, var(--accent-green) 50%, var(--fill-quarternary) 50%); }
.leadero-root .research-phase-connector.pending { background: var(--fill-quarternary); }
```

- [ ] **Step 4: stage 卡墙样式**

```css
.leadero-root .research-stage-wall { display: flex; flex-direction: column; gap: var(--space-3); }
.leadero-root .research-stage-left { display: flex; align-items: flex-start; gap: var(--space-2-5); }
.leadero-root .research-stage-number {
  width: 26px; height: 26px; border-radius: 50%; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  font-size: var(--text-2xs); font-weight: 700;
}
.leadero-root .research-stage-number.completed { background: var(--accent-green); color: var(--text-on-accent); }
.leadero-root .research-stage-number.active { background: var(--accent-caramel); color: var(--text-on-accent); }
.leadero-root .research-stage-number.pending { background: var(--fill-quarternary); color: var(--fill-tertiary); }
.leadero-root .research-stage-name { font-size: var(--text-sm); font-weight: 600; color: var(--fill-primary); }
.leadero-root .research-stage-desc { font-size: var(--text-xs); color: var(--fill-tertiary); margin-top: 1px; }
.leadero-root .research-stage-meta { display: flex; align-items: center; gap: var(--space-1-5); }
.leadero-root .research-stage-duration { font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--fill-tertiary); }
.leadero-root .research-stage-body { padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); }
.leadero-root .research-stage-tags { display: flex; flex-wrap: wrap; gap: var(--space-1-5); }
.leadero-root .research-stage-tag { font-size: var(--text-2xs); padding: var(--space-0-5) var(--space-1-5); border-radius: var(--radius-sm); background: var(--fill-quinary); color: var(--fill-secondary); }
.leadero-root .research-stage-progress { height: 3px; border-radius: 2px; background: var(--fill-quarternary); overflow: hidden; }
.leadero-root .research-stage-progress-fill { height: 100%; background: var(--accent-caramel); }
```

- [ ] **Step 5: config / detail 卡样式**

```css
.leadero-root .research-config-grid { padding: var(--space-4); display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); }
.leadero-root .research-config-label { font-size: var(--text-2xs); color: var(--fill-tertiary); margin-bottom: var(--space-1); }
.leadero-root .research-config-value { font-size: var(--text-sm); color: var(--fill-primary); font-weight: 500; }
.leadero-root .research-detail-field { margin-bottom: var(--space-2-5); }
.leadero-root .research-detail-label { font-size: var(--text-2xs); color: var(--fill-tertiary); margin-bottom: 1px; }
.leadero-root .research-detail-value { font-size: var(--text-sm); color: var(--fill-primary); }
.leadero-root .research-detail-card { padding: var(--space-3); }
```

- [ ] **Step 6: 构建并验证 CSS 进产物**

Run: `npm run update`（React/CSS 改动）
Expected: 构建成功。`grep "research-flow-card" addon/content/chat/react/*.css`（或 build 产物路径）确认规则进了产物。

- [ ] **Step 7: Commit**

```bash
git add addon/content/chat/react/leadero-research-dash.css
git commit -m "🎨 style(research): add flow/stage/config/detail card shells + pulse phase nodes"
```

---

## Task 4: ActiveResearchView 退化为双栏编排

**Files:**
- Modify: `src/react/components/Research/ActiveResearchView.tsx:84-212`

- [ ] **Step 1: 重构 JSX 为双栏**

把现有 `research-dash-active` 内的元素重组到 `research-dash-active-main`（左）+ `research-dash-active-aside`（右）。左栏放 FlowCard + StageWall（Task 5/6 替换占位）+ 现有的 paused-banner/detail/semantic/warnings/actions；右栏放 DetailPanel（Task 9）+ ConfigCard（Task 8）。

骨架（此 task 先放占位，后续 task 填实组件）：
```tsx
return (
  <div className="research-dash-active">
    <div className="research-dash-active-main">
      <div className="research-dash-active-question">{session.topicName || session.question}</div>
      {session.topicName && session.question !== session.topicName && (
        <div className="research-dash-active-subtitle">{session.question}</div>
      )}
      <div className="research-dash-elapsed" role="timer"><span aria-hidden>⏱</span> {formatElapsed(elapsedMs)}</div>
      {/* Task 5: <FlowCard ... /> */}
      {/* Task 6: <StageWall ... /> */}
      {isPaused && (/* 现有 paused-banner */)}
      {progress.latestDetail && (/* 现有 detail */)}
      {progress.directionHint && (/* 现有 SemanticProgressBar */)}
      {warnings?.length ? (/* 现有 warnings */) : null}
      <div className="research-dash-active-actions">{/* 现有 actions */}</div>
      <div className="research-dash-close-hint">{getString('research-close-hint')}</div>
    </div>
    <aside className="research-dash-active-aside">
      {/* Task 9: <DetailPanel ... /> */}
      {/* Task 8: <ConfigCard ... /> */}
    </aside>
  </div>
);
```
注意：保留现有的 `phaseState` useMemo、`SemanticProgressBar`、`formatElapsed` 等逻辑不动，只是移动 JSX 位置 + 嵌套到 main/aside。question/subtitle/elapsed 暂留在 main 顶部（Task 9 可考虑移部分元信息到 DetailPanel）。

- [ ] **Step 2: 验证不破坏现有渲染**

Run: `npm run update && npx tsc --noEmit`
Expected: 构建成功，tsc 无错。此步只是容器重组，视觉上应仍是单栏堆叠（因组件占位未填）。

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Research/ActiveResearchView.tsx
git commit -m "♻️ refactor(research): split active view into main/aside two-column shell"
```

---

## Task 5: FlowCard — 执行流程卡 + 总进度

**Files:**
- Create: `src/react/components/Research/active/FlowCard.tsx`
- Create: `src/react/components/Research/active/index.ts`
- Modify: `src/react/components/Research/ActiveResearchView.tsx`（接入 FlowCard）

- [ ] **Step 1: 实现 FlowCard**

```tsx
// src/react/components/Research/active/FlowCard.tsx
import React from 'react';
import { getString } from '../../../utils/locale';
import { PHASE_ORDER, PHASE_LABELS } from '../SubtaskList';

interface FlowCardProps {
  completedNames: Set<string>;
  activeName: string | undefined;
}
function formatPercent(completed: number, total: number): number {
  return total > 0 ? Math.round((completed / total) * 100) : 0;
}

export function FlowCard({ completedNames, activeName }: FlowCardProps): React.ReactElement {
  const segments = PHASE_ORDER.map((name, i) => {
    const isCompleted = completedNames.has(name);
    const isActive = activeName === name;
    return { name, isCompleted, isActive, isLast: i === PHASE_ORDER.length - 1 };
  });
  const percent = formatPercent(completedNames.size, PHASE_ORDER.length);
  return (
    <div className="research-flow-card">
      <div className="research-flow-header">
        <div className="research-flow-title">{getString('research-flow-title')}</div>
        <div className="research-flow-percent">{percent}%</div>
      </div>
      <div className="research-flow-body">
        {segments.map((seg, i) => (
          <React.Fragment key={seg.name}>
            <div className="research-phase-node">
              <div className={`research-phase-circle ${seg.isCompleted ? 'completed' : seg.isActive ? 'active' : 'pending'}`}>
                {seg.isCompleted ? '✓' : i + 1}
              </div>
              <div className="research-phase-label-sm">{getString(PHASE_LABELS[seg.name] || seg.name)}</div>
            </div>
            {!seg.isLast && (
              <div className={`research-phase-connector ${seg.isCompleted ? 'completed' : seg.isActive ? 'active' : 'pending'}`} />
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: barrel + i18n key**

```ts
// src/react/components/Research/active/index.ts
export { FlowCard } from './FlowCard';
```
在三语 FTL 加 `research-flow-title`（zh-CN「执行流程」/ en「Execution Flow」/ zh-TW「執行流程」），跑 `npm run update:xul` 生成。

- [ ] **Step 3: ActiveResearchView 接入**

在 Task 4 的 `{/* Task 5 */}` 处替换为：
```tsx
<FlowCard completedNames={phaseState.completedNames} activeName={phaseState.latestPhase?.name} />
```
并删除原来的 `research-phase-bar` JSX 块（:95-116）。

- [ ] **Step 4: 验证**

Run: `npm run update && npx tsc --noEmit`
Expected: 成功。运行时：flow 卡显示 5 大圆 + 连接线，active 节点 pulse，header 显示百分比。

- [ ] **Step 5: Commit**

```bash
git add src/react/components/Research/active/ src/react/components/Research/ActiveResearchView.tsx addon/locale/ src/locale-keys.generated.ts typings/i10n.d.ts
git commit -m "✨ feat(research): FlowCard with horizontal timeline, pulse nodes, total percent"
```

---

## Task 6: StageWall + StageCard — 阶段卡墙

**Files:**
- Create: `src/react/components/Research/active/StageCard.tsx`
- Create: `src/react/components/Research/active/StageWall.tsx`
- Modify: `src/react/components/Research/active/index.ts`
- Modify: `src/react/components/Research/ActiveResearchView.tsx`

- [ ] **Step 1: StageCard（单卡）**

```tsx
// src/react/components/Research/active/StageCard.tsx
import React from 'react';
import { getString } from '../../../utils/locale';
import { SubtaskList } from '../SubtaskList';

interface StageCardProps {
  phaseName: string;          // exploration / deep-dive / ...
  index: number;              // 1-based
  labelKey: string;           // research-phase-<name>
  descKey: string;            // research-phase-<name>-desc
  status: 'completed' | 'active' | 'pending';
  durationMs?: number;        // per-phase duration（Task 1）
  // 子任务（investigation/writing 阶段有）
  subtaskTitle?: string;
  subtaskItems?: string[];
  subIndex?: number;
  subtaskDurations?: (number | undefined)[];
  // 产出 tag（semanticProgress 派生）
  tags?: { label: string; value: string }[];
}

function formatDuration(ms?: number): string {
  if (ms == null) return '';
  if (ms < 60000) return `${Math.floor(ms / 1000)}s`;
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return `${m}m ${s}s`;
}

export function StageCard(p: StageCardProps): React.ReactElement {
  return (
    <div className="research-stage-card">
      <div className="research-stage-header">
        <div className="research-stage-left">
          <div className={`research-stage-number ${p.status}`}>
            {p.status === 'completed' ? '✓' : p.status === 'active' ? <span className="research-phase-spinner" /> : p.index}
          </div>
          <div>
            <div className="research-stage-name">{p.index}. {getString(p.labelKey)}</div>
            <div className="research-stage-desc">{getString(p.descKey)}</div>
          </div>
        </div>
        <div className="research-stage-meta">
          {p.durationMs != null && <span className="research-stage-duration">{formatDuration(p.durationMs)}</span>}
        </div>
      </div>
      {(p.tags?.length || p.subtaskItems?.length) && (
        <div className="research-stage-body">
          {p.tags?.length ? (
            <div className="research-stage-tags">
              {p.tags.map(t => <span key={t.label} className="research-stage-tag">{t.label}: {t.value}</span>)}
            </div>
          ) : null}
          {p.subtaskItems?.length ? (
            <SubtaskList title={p.subtaskTitle!} items={p.subtaskItems} subIndex={p.subIndex} durations={p.subtaskDurations} />
          ) : null}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: StageWall（编排 5 张卡 + 派生每卡数据）**

```tsx
// src/react/components/Research/active/StageWall.tsx
import React from 'react';
import { getString } from '../../../utils/locale';
import { PHASE_ORDER, PHASE_LABELS } from '../SubtaskList';
import { StageCard } from './StageCard';

const DESC_KEYS: Record<string, string> = {
  exploration: 'research-phase-exploration-desc',
  'deep-dive': 'research-phase-deep-dive-desc',
  outline: 'research-phase-outline-desc',
  writing: 'research-phase-writing-desc',
  review: 'research-phase-review-desc',
};

interface StageWallProps {
  completedNames: Set<string>;
  activeName?: string;
  phaseDurations?: Record<string, number>;      // Task 1
  semantic?: { evidenceCount: number; dimensionsDiscovered: number; dimensionsInvestigated: number; learningsCount: number; sectionsCompleted: number; sectionsTotal: number };
  dimensions: string[];
  sections: string[];
  dimensionsDurations?: (number | undefined)[];
  sectionsDurations?: (number | undefined)[];
  subIndex?: number;
}

export function StageWall(p: StageWallProps): React.ReactElement {
  // 把 active phase index 对齐到 PHASE_ORDER
  const activeIdx = p.activeName ? PHASE_ORDER.indexOf(p.activeName) : -1;
  return (
    <div className="research-stage-wall">
      {PHASE_ORDER.map((name, i) => {
        const status = p.completedNames.has(name) ? 'completed' : name === p.activeName ? 'active' : 'pending';
        const common = {
          phaseName: name, index: i + 1, labelKey: PHASE_LABELS[name] || name, descKey: DESC_KEYS[name] || name,
          status: status as const, durationMs: p.phaseDurations?.[name],
        };
        if (name === 'deep-dive') {
          return <StageCard key={name} {...common}
            subtaskTitle={getString('research-dimensions-title')} subtaskItems={p.dimensions} subIndex={p.subIndex} subtaskDurations={p.dimensionsDurations}
            tags={p.semantic && p.semantic.dimensionsDiscovered > 0 ? [
              { label: getString('research-metric-dimensions'), value: `${p.semantic.dimensionsInvestigated}/${p.semantic.dimensionsDiscovered}` },
            ] : undefined} />;
        }
        if (name === 'writing') {
          return <StageCard key={name} {...common}
            subtaskTitle={getString('research-sections-title')} subtaskItems={p.sections} subIndex={p.subIndex} subtaskDurations={p.sectionsDurations}
            tags={p.semantic && p.semantic.sectionsTotal > 0 ? [
              { label: getString('common-evidence'), value: String(p.semantic.evidenceCount) },
              { label: getString('research-metric-learnings'), value: String(p.semantic.learningsCount) },
            ] : undefined} />;
        }
        // exploration/outline/review：无子任务，按语义给 tag
        const tags = name === 'exploration' && p.semantic ? [{ label: getString('common-evidence'), value: String(p.semantic.evidenceCount) }] : undefined;
        return <StageCard key={name} {...common} tags={tags} />;
      })}
    </div>
  );
}
```

- [ ] **Step 3: barrel + 接入 ActiveResearchView**

`index.ts` 加 `export { StageWall } from './StageWall';`

ActiveResearchView：替换原 `SubtaskList` 条件块（:166-181）为：
```tsx
<StageWall
  completedNames={phaseState.completedNames}
  activeName={phaseState.latestPhase?.name}
  phaseDurations={progress.phaseDurations}
  semantic={progress.semanticProgress}
  dimensions={progress.dimensions}
  sections={progress.sections}
  dimensionsDurations={progress.dimensionsDurations}
  sectionsDurations={progress.sectionsDurations}
  subIndex={subIndex}
/>
```
注意：需确认 `progress.dimensionsDurations/sectionsDurations` 从 useResearchHub 一路透传到 ActiveResearchView 的 progress prop（调查确认 `useProgressEvents.ts:347` 已接收，检查 `research.ts` 类型 + ActiveResearchView 的 progress interface :20-40 是否含这两个字段；若无则补类型 + 透传）。

- [ ] **Step 4: 验证**

Run: `npm run update && npx tsc --noEmit`
Expected: 成功。运行时：5 张阶段卡，每卡含 desc + 状态 + 耗时（completed 阶段有 duration）+ 子任务（deep-dive/writing）+ 产出 tag。

- [ ] **Step 5: Commit**

```bash
git add src/react/components/Research/active/ src/react/components/Research/ActiveResearchView.tsx src/react/atoms/research.ts
git commit -m "✨ feat(research): StageWall with per-phase cards (desc/duration/subtasks/tags)"
```

---

## Task 7: writing phase 章节进度条 + 轨迹

**Files:**
- Modify: `src/react/components/Research/active/StageCard.tsx`（writing 卡 body 加进度条 + 轨迹）

- [ ] **Step 1: writing 卡 body 增加进度可视化**

在 StageCard 的 `research-stage-body` 内，当 `phaseName === 'writing'` 且有 sections 时，在 SubtaskList 之上插入：
```tsx
{p.phaseName === 'writing' && p.subtaskItems?.length ? (
  <>
    <div className="research-stage-progress">
      <div className="research-stage-progress-fill" style={{ width: `${writingPercent}%` }} />
    </div>
    <div className="research-stage-progress-text">{getString('research-writing-progress', { done: doneCount, total: p.subtaskItems.length })}</div>
  </>
) : null}
```
其中 `writingPercent`/`doneCount` 由 `subIndex`/`subtaskItems.length` 计算（doneCount = subIndex > items.length ? items.length : Math.max(0, (subIndex ?? 1) - 1)）。

"轨迹"复用 SubtaskList 已有的 completed/active/pending 渲染（子任务列表本身就是轨迹），不再单独造。如果想要设计稿那种「已生成: 引言→方法论→实验结果」的横向胶囊轨迹，在 StageCard 加：
```tsx
{p.phaseName === 'writing' && doneCount > 0 && (
  <div className="research-stage-trail">{p.subtaskItems.slice(0, doneCount).join(' → ')}</div>
)}
```
CSS：`.research-stage-trail { font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--fill-secondary); padding: var(--space-1) var(--space-2); background: var(--fill-quinary); border-radius: var(--radius-sm); }`

- [ ] **Step 2: i18n key**

三语 FTL 加 `research-writing-progress`（zh-CN「正在撰写第 { $done }/{ $total } 节」/ en「Writing section { $done }/{ $total }」/ zh-TW「正在撰寫第 { $done }/{ $total } 節」）。`npm run update:xul`。

- [ ] **Step 3: 验证 + Commit**

```bash
npm run update && npx tsc --noEmit
git add src/react/components/Research/active/StageCard.tsx addon/locale/ src/locale-keys.generated.ts typings/i10n.d.ts
git commit -m "✨ feat(research): writing-phase section progress bar + trail"
```

---

## Task 8: ConfigCard — 管道配置卡

**Files:**
- Create: `src/react/components/Research/active/ConfigCard.tsx`
- Modify: `index.ts`, ActiveResearchView

- [ ] **Step 1: 实现 ConfigCard**

```tsx
// src/react/components/Research/active/ConfigCard.tsx
import React from 'react';
import { getString } from '../../../utils/locale';
import type { ResearchSessionSummary } from '../../../atoms/researchWindow';

export function ConfigCard({ session }: { session: ResearchSessionSummary }): React.ReactElement | null {
  const rows: { label: string; value: string }[] = [];
  if (session.modelId) rows.push({ label: getString('research-config-model'), value: session.modelId });
  if (session.scope) rows.push({ label: getString('research-config-scope'), value: session.scope });
  if (session.field) rows.push({ label: getString('research-config-field'), value: session.field });
  if (session.collectionId != null) rows.push({ label: getString('research-config-collection'), value: String(session.collectionId) });
  if (session.keywords?.length) rows.push({ label: getString('research-config-keywords'), value: session.keywords.join(', ') });
  if (!rows.length) return null;
  return (
    <div className="research-config-card">
      <div className="research-flow-header"><div className="research-flow-title">{getString('research-config-title')}</div></div>
      <div className="research-config-grid">
        {rows.map(r => (
          <div key={r.label}>
            <div className="research-config-label">{r.label}</div>
            <div className="research-config-value">{r.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: i18n keys**

三语 FTL 加：`research-config-title`（「管道配置」/「Pipeline Config」/「管道設定」）、`research-config-model`（「模型」）、`research-config-scope`（「研究范围」）、`research-config-field`（「领域」）、`research-config-collection`（「来源集合」）、`research-config-keywords`（「关键词」）。`npm run update:xul`。

- [ ] **Step 3: 接入 aside**

ActiveResearchView 的 `<aside>` 内：`<ConfigCard session={session} />`

- [ ] **Step 4: 验证 + Commit**

```bash
npm run update && npx tsc --noEmit
git add src/react/components/Research/active/ src/react/components/Research/ActiveResearchView.tsx addon/locale/ src/locale-keys.generated.ts typings/i10n.d.ts
git commit -m "✨ feat(research): ConfigCard showing model/scope/field/collection/keywords"
```

---

## Task 9: DetailPanel — 右侧元信息

**Files:**
- Create: `src/react/components/Research/active/DetailPanel.tsx`
- Modify: `index.ts`, ActiveResearchView

- [ ] **Step 1: 实现 DetailPanel**

```tsx
// src/react/components/Research/active/DetailPanel.tsx
import React from 'react';
import { getString } from '../../../utils/locale';
import { PHASE_ORDER, PHASE_LABELS } from '../SubtaskList';
import type { ResearchSessionSummary } from '../../../atoms/researchWindow';

export function DetailPanel({ session, elapsedLabel }: { session: ResearchSessionSummary; elapsedLabel: string }): React.ReactElement {
  const currentPhaseName = session.currentPhaseIndex != null ? PHASE_ORDER[session.currentPhaseIndex] : undefined;
  const created = new Date(session.createdAt).toLocaleString();
  return (
    <div className="research-detail-card">
      <div className="research-flow-header"><div className="research-flow-title">{getString('research-detail-title')}</div></div>
      <div style={{ padding: 'var(--space-3)' }}>
        <div className="research-detail-field"><div className="research-detail-label">{getString('research-detail-created')}</div><div className="research-detail-value" style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }}>{created}</div></div>
        <div className="research-detail-field"><div className="research-detail-label">{getString('research-detail-elapsed')}</div><div className="research-detail-value" style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }}>{elapsedLabel}</div></div>
        {currentPhaseName && <div className="research-detail-field"><div className="research-detail-label">{getString('research-detail-current-phase')}</div><div className="research-detail-value">{getString(PHASE_LABELS[currentPhaseName] || currentPhaseName)}</div></div>}
        {session.researchCollectionId != null && <div className="research-detail-field"><div className="research-detail-label">{getString('research-open-collection')}</div></div>}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: i18n keys**

三语 FTL 加：`research-detail-title`（「任务详情」）、`research-detail-created`（「创建时间」）、`research-detail-elapsed`（「已用时间」）、`research-detail-current-phase`（「当前阶段」）。`npm run update:xul`。

- [ ] **Step 3: 接入 aside（在 ConfigCard 之上）**

```tsx
<DetailPanel session={session} elapsedLabel={formatElapsed(elapsedMs)} />
<ConfigCard session={session} />
```

- [ ] **Step 4: 验证 + Commit**

```bash
npm run update && npx tsc --noEmit
git add src/react/components/Research/active/ src/react/components/Research/ActiveResearchView.tsx addon/locale/ src/locale-keys.generated.ts typings/i10n.d.ts
git commit -m "✨ feat(research): DetailPanel with created/elapsed/current-phase"
```

---

## Task 10: 集成验证 + i18n 完整性 + 构建产物核查

**Files:** 无新改动，全量验证。

- [ ] **Step 1: tsc 全量**

Run: `npx tsc --noEmit`
Expected: 无报错。

- [ ] **Step 2: 单测全跑**

Run: `npx vitest run tests/unit/pipeline/`
Expected: Task 1/2 的新测试 + 既有测试全 PASS。

- [ ] **Step 3: 三语 i18n 完整性**

核对每个新增 key（phase ×5 desc、flow-title、writing-progress、config ×6、detail ×4）在三语 FTL 都有。Run: `grep -c "research-phase-.*-desc" addon/locale/*/addon.ftl`（每个 locale 应为 5）。

- [ ] **Step 4: 全量构建 + 产物核查（CLAUDE.md 要求）**

Run: `npm run rebuild`
Expected: 成功，deploy 自动 stop→start Zotero。核查产物含改动：
- `grep "research-flow-card" addon/content/chat/react/leadero-research-dash.css`（或 build 输出路径）
- 确认 `active/FlowCard.tsx` 等进了 reactBundle

- [ ] **Step 5: 运行时人工核查（在 Zotero 里启动一个 deep research）**

逐项对照设计稿：
- [ ] 双栏布局（窄屏自动转单栏）
- [ ] flow 卡：5 大圆 + 连接线 + 总进度百分比 + active 节点 pulse
- [ ] 5 张 stage 卡：desc + 状态 + 已完成阶段显示 duration + deep-dive/writing 含子任务（带 per-subtask 耗时）+ 产出 tag
- [ ] writing 卡：进度条 + 「正在撰写第 X/N 节」+ 轨迹
- [ ] 右栏：DetailPanel（创建/已用/当前阶段）+ ConfigCard（模型/范围/领域/集合/关键词）
- [ ] 暂停/警告/semantic 方向/操作区仍正常

- [ ] **Step 6: 最终 Commit（如有微调）**

```bash
git add -A
git commit -m "✅ test(research): verify active-view design alignment against page-pipeline"
```

---

## Self-Review 结论

**Spec coverage**：10 项决策（1,3,4,5,6,7,8,9,10,11）→ Task 4(1)/5(3,4)/6(5,6,7,8)/7(9)/8(10)/9(11)，全覆盖。明确不补的 2（保存模板按钮）、12（输出文件列表）未含。✅

**Placeholder 风险**：
- Task 1 Step 3 的 `runMinimalPipeline()` 测试 helper 标注"参考既有测试 mock 模式"——执行者需对照 `tests/unit/pipeline/` 现有 fixture；若不存在需先建最小 preset mock。
- Task 6 Step 3 的 `dimensionsDurations/sectionsDurations` 透传需确认 ActiveResearchView progress interface 含此字段（调查确认 useProgressEvents 已接收，但 ActiveResearchView.tsx:20-44 的 interface 可能未声明，执行时补）。
- zh-TW desc 文案标注"初稿，按既有风格微调"——执行者需对照 zh-TW 文件用词习惯。

**类型一致性**：`phaseDurations: Record<string,number>` 在 Task 1(research.ts)→Task 6(StageWall props) 一致；`modelId?: string` 在 Task 2(types/sessionAdapters/researchWindow)→Task 8(ConfigCard) 一致；`StageCard` props 在 Task 6 定义、Task 7 复用 `phaseName/subtaskItems` 字段名一致。✅
