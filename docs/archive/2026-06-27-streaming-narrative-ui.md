# 流式叙事流 UI 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把对话窗口 AI 回复过程中的 UI 改造为"流式叙事流"——流式期间实时显示思考+工具调用+正文一条流；完成后无缝衔接，无需切换视图。

**Architecture:** 演化现有 `LiveProgress` 成叙事流组件（不新建 NarrativeStream），复用 `LiveToolCard` / `ArgumentDisplay` / `ResultDisplay` / `ToolIconMap`；统一流式期间（`RunStatusIndicator`）和完成后（`ModelResponse`）的渲染路径到同一组件；懒迁移老消息的 `metadata.timeline` / `thinkingSteps` 到 `ProgressStep[]`。

**Tech Stack:** TypeScript + React + Jotai + XUL/HTML iframe 双模式 + Vercel AI SDK（已就绪）

**Spec:** `docs/superpowers/specs/2026-06-27-streaming-narrative-ui-design.md`

---

## 验证策略

Leadero 项目**无 React 组件单元测试框架**（仅 Zotero 集成测试 + i18n flow 测试）。强行引入 jest+testing-library 是过度工程。每个 task 用：

- **类型检查**：`npx tsc --noEmit`
- **构建**：`npm run build:react`（仅 React 部分，最快）
- **完整验证**：`npm run update`（构建 + 重启 Zotero 加载插件）
- **手动测试**：在 Zotero 内发消息触发 agent 多轮迭代，观察流式 UI

---

## File Structure

**修改**：
- `src/react/atoms/chat.ts` — `ProgressStep` 加 `status` / `iteration`
- `src/bridge/handlers/sendMessage.ts` — `buildTimeline` 输出对齐；`addMessage` 写 `metadata.progressSteps`
- `src/react/components/Agent/LiveProgress.tsx` — thinking 可展开；去 header；新增 `streamingText` 子段
- `src/react/components/AgentRun/RunStatusIndicator.tsx` — 单一 LiveProgress 容器
- `src/react/components/AgentRun/ModelResponse.tsx` — 懒迁移 + 统一渲染路径
- `addon/content/chat/react/leadero-agent.css` — 精简 streaming-message / live-progress-v2-header
- `addon/content/chat/react/leadero-timeline.css` — 删除废弃 class

**删除**（零引用确认后）：
- `src/react/components/AgentRun/StreamingMessage.tsx`
- `src/react/components/AgentRun/Timeline.tsx`（TimelineView 部分）
- `src/react/components/AgentRun/Thinking.tsx`（ThinkingPartView；ThinkingChip 视 LiveProgress 需要保留）
- `src/react/components/AgentRun/ToolCallDisplay/ToolCallDisplay.tsx`

**保留**（LiveProgress 在用）：
- `ToolCallDisplay/ArgumentDisplay.tsx`
- `ToolCallDisplay/ResultDisplay.tsx`
- `ToolCallDisplay/ToolIconMap.ts`
- `ToolCallDisplay/ToolCallItem.tsx`（如他处仍引用）

**不动**：
- `src/react/hooks/useProgressEvents.ts`（数据通道齐）
- agent 引擎 / Vercel AI SDK 流式协议
- `pendingAssistantAtom` 桥接逻辑

---

## Task 1: 数据层对齐

**Files:**
- Modify: `src/react/atoms/chat.ts:33-40`
- Modify: `src/bridge/handlers/sendMessage.ts:18-47`（buildTimeline）
- Modify: `src/bridge/handlers/sendMessage.ts:409-421`、`540-553`（addMessage）

- [ ] **Step 1.1: `ProgressStep` 加字段**

`src/react/atoms/chat.ts:33-40` 改为：
```ts
export interface ProgressStep {
  type: 'thinking' | 'tool' | 'system';
  content: string;
  name?: string;
  success?: boolean;
  args?: string;
  result?: string;
  status?: 'running' | 'done' | 'error';   // 新增
  iteration?: number;                       // 新增
}
```

- [ ] **Step 1.2: 类型检查**

Run: `npx tsc --noEmit`
Expected: PASS（仅新增可选字段，不破坏现有代码）

- [ ] **Step 1.3: `buildTimeline` 输出对齐字段名**

`src/bridge/handlers/sendMessage.ts:18-47` —— 把 tool 分支的 `arguments` 改为 `args`，并加 `status`：
```ts
for (const a of actionsByIter.get(sortedIters[i])!) {
  timeline.push({
    type: 'tool',
    id: a.toolCallId,
    name: a.toolName,
    args: a.arguments,                  // was: arguments
    result: a.result,
    success: a.success,
    status: a.success ? 'done' : 'error',   // 新增
    _preState: a._preState,
  });
}
```
注意：`_preState` 保留不动（其他逻辑可能依赖）。

- [ ] **Step 1.4: 类型检查 + 构建验证**

Run: `npx tsc --noEmit`
Expected: PASS。如果 `ChatMessageMetadata.timeline` 类型定义里是 `arguments`，同步改成 `args`（`src/types/chat.ts`）。

- [ ] **Step 1.5: sendMessage 写 `metadata.progressSteps`**

`src/bridge/handlers/sendMessage.ts:408-421`（handleSendMessage）和 `:539-553`（handleRegenerateMessage）—— `addMessage` 的 metadata 加 `progressSteps`：

在 `const timeline = buildTimeline(...)` 之后加：
```ts
const progressSteps: ProgressStep[] = timeline.map((t: any) => ({
  type: t.type,
  content: t.content || '',
  name: t.name,
  args: t.args,
  result: t.result,
  success: t.success,
  status: t.status,
}));
```
然后 `addMessage(...)` 的 metadata 加 `progressSteps`：
```ts
await api.chat.addMessage(activeSid, ctx.getState().soulId, 'assistant', saveContent, {
  model: result!.modelId || undefined,
  tokens: ...,
  timeline,           // 保留（兼容）
  progressSteps,      // 新增
});
```
记得 import：`import type { ProgressStep } from '../../react/atoms/chat';`

- [ ] **Step 1.6: 类型检查 + 构建**

Run: `npx tsc --noEmit && npm run build:react`
Expected: PASS

- [ ] **Step 1.7: 提交**

```bash
git add src/react/atoms/chat.ts src/bridge/handlers/sendMessage.ts src/types/chat.ts
git commit -m "feat(chat): unify ProgressStep data structure with timeline"
```

---

## Task 2: LiveProgress 演化 — thinking 可展开

**Files:**
- Modify: `src/react/components/Agent/LiveProgress.tsx:118-129`（thinking 分支）
- Modify: `addon/content/chat/react/leadero-agent.css`（thinking 样式）

- [ ] **Step 2.1: 改 thinking 分支为可展开**

`LiveProgress.tsx:118-129` 当前：
```tsx
if (step.type === 'thinking') {
  const isLast = i === lastStepIndex;
  const text = truncate(step.content, 60, { tail: true });
  return (
    <div key={i} className="live-progress-v2-step thinking">
      <span className="lpv2-icon thinking-icon">&#x1F9E0;</span>
      <span className="lpv2-text shimmer-text">{escapeHtml(text)}</span>
      {isLast && <span className="live-progress-v2-spinner lpv2-inline-spinner" />}
    </div>
  );
}
```

改为（新增 `ThinkingBlock` 子组件，2 行折叠 + 展开更多）：

在文件顶部加：
```tsx
const ThinkingBlock = React.memo(function ThinkingBlock({
  content,
  isLast,
}: {
  content: string;
  isLast: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className={`live-progress-v2-step thinking${expanded ? ' expanded' : ''}`}>
      <span className="lpv2-icon thinking-icon">&#x1F9E0;</span>
      <div className="lpv2-thinking-content">
        <MarkdownRenderer content={content} />
        {isLast && <span className="live-progress-v2-spinner lpv2-inline-spinner" />}
      </div>
      <button
        type="button"
        className="lpv2-thinking-toggle"
        onClick={() => setExpanded((p) => !p)}
        aria-expanded={expanded}
      >
        {expanded ? getString('live-thinking-collapse') : getString('live-thinking-expand')}
      </button>
    </div>
  );
});
```

imports 需要加：
```ts
import { MarkdownRenderer } from '../AgentRun/MarkdownRenderer';  // 确认路径
```

把 thinking 分支替换为：
```tsx
if (step.type === 'thinking') {
  return (
    <ThinkingBlock
      key={i}
      content={step.content}
      isLast={i === lastStepIndex}
    />
  );
}
```

- [ ] **Step 2.2: i18n 三层同步（新增 2 个 key）**

`addon/locale/zh-CN/addon.ftl` 加：
```
live-thinking-expand = 展开更多
live-thinking-collapse = 收起
```
`addon/locale/zh-TW/addon.ftl` 加：
```
live-thinking-expand = 展開更多
live-thinking-collapse = 收起
```
`addon/locale/en-US/addon.ftl` 加：
```
live-thinking-expand = Show more
live-thinking-collapse = Show less
```

`typings/i10n.d.ts` 加：`| 'live-thinking-expand' | 'live-thinking-collapse'`

跑生成脚本：`npm run gen-locale-keys` 或确认 `src/locale-keys.generated.ts` 自动更新（package.json build 流程里有 `gen-locale-keys.cjs`）。

**Bridge `LOCALE_KEYS` 复核**：如果新 key 仅在 iframe React 组件用 `getString()`，不经过 main window 通信，无需同步 Bridge 层（实施时确认）。

- [ ] **Step 2.3: CSS 加 thinking 折叠样式**

`addon/content/chat/react/leadero-agent.css` 找到 `.live-progress-v2-step.thinking` 修改：

```css
.leadero-root .live-progress-v2-step.thinking {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-1) 0;
}

.leadero-root .live-progress-v2-step.thinking .lpv2-thinking-content {
  flex: 1;
  color: var(--fill-tertiary);
  font-size: var(--text-xs);
  line-height: var(--leading-relaxed);
  max-height: calc(2 * var(--text-xs) * var(--leading-relaxed));   /* 默认 2 行 */
  overflow: hidden;
  position: relative;
  transition: max-height var(--transition-normal);
}

.leadero-root .live-progress-v2-step.thinking.expanded .lpv2-thinking-content {
  max-height: none;
}

.leadero-root .live-progress-v2-step.thinking .lpv2-thinking-toggle {
  background: none;
  border: none;
  color: var(--fill-secondary);
  font-size: var(--text-xs);
  cursor: pointer;
  padding: var(--space-1) 0;
}
```

**禁止**：硬编码颜色 / 字号 / `var(--xxx, fallback)`（遵循 CLAUDE.md）。所有变量必须在 tokens 文件已定义；如果 `--leading-relaxed` / `--transition-normal` 未定义，先在 tokens 文件加。

- [ ] **Step 2.4: 类型检查 + 构建**

Run: `npx tsc --noEmit && npm run build:react`
Expected: PASS

- [ ] **Step 2.5: 手动验证**

Run: `npm run update`
Expected:
- 在 Zotero 内发"总结当前 PDF"类提问触发 reader-copilot 多轮迭代
- thinking 步骤显示完整内容前 2 行（不再是 60 字 shimmer）
- 点击"展开更多"显示完整思考；点击"收起"折叠
- 切换 zh-CN / zh-TW / en-US 三语言，新文案正常显示，无裸 id

- [ ] **Step 2.6: 提交**

```bash
git add src/react/components/Agent/LiveProgress.tsx addon/locale typings/i10n.d.ts src/locale-keys.generated.ts addon/content/chat/react/leadero-agent.css
git commit -m "feat(chat): LiveProgress thinking expandable with i18n"
```

---

## Task 3: LiveProgress 去 header + 接管 streamingText

**Files:**
- Modify: `src/react/components/Agent/LiveProgress.tsx:18-20`（props）、`:107-117`（header）、末尾追加 streamingText 段
- Modify: `addon/content/chat/react/leadero-agent.css`（header 废弃、streaming 样式）

- [ ] **Step 3.1: 扩展 LiveProgress props**

`LiveProgress.tsx:18-20` 改为：
```ts
export interface LiveProgressProps {
  steps: ProgressStep[];
  streamingText?: string;
  isStreaming?: boolean;
  showHeader?: boolean;       // 默认 false
}
```

`LiveProgress` 函数签名改为：
```tsx
export function LiveProgress({
  steps,
  streamingText = '',
  isStreaming = false,
  showHeader = false,
}: LiveProgressProps) {
  const hasSteps = steps.length > 0;
  const hasStream = (isStreaming || streamingText) && streamingText.length > 0;
  if (!hasSteps && !hasStream) return null;
  ...
}
```

- [ ] **Step 3.2: header 改为可选**

`:107-117` 原 header div 包裹到 `{showHeader && (...)}` 内：
```tsx
return (
  <div className="live-progress-v2">
    {showHeader && (
      <div className="live-progress-v2-header">
        {!isLastStepDone && <span className="live-progress-v2-spinner" />}
        <span className="live-progress-v2-label">
          {isLastStepDone ? getString('live-progress-done') : getString('live-progress-running')}
        </span>
      </div>
    )}
    <div className="live-progress-v2-steps" aria-live="polite" aria-label={getString('live-progress-running')}>
      {/* steps map */}
    </div>
    {hasStream && (
      <div className="live-progress-v2-streaming">
        <MarkdownRenderer content={streamingText} streaming={isStreaming} />
        {isStreaming && <span className="streaming-cursor" />}
      </div>
    )}
  </div>
);
```

imports 需要加 `MarkdownRenderer`（确认路径，同 Step 2.1）。

- [ ] **Step 3.3: CSS 调整**

`leadero-agent.css` 加：
```css
.leadero-root .live-progress-v2-streaming {
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-secondary);
}

.leadero-root .live-progress-v2-streaming .streaming-cursor {
  display: inline-block;
  width: 2px;
  height: 1em;
  background: var(--fill-primary);
  margin-left: var(--space-1);
  vertical-align: text-bottom;
  animation: leadero-streaming-blink 1s infinite;
}

@keyframes leadero-streaming-blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0; }
}
```

**注意**：原 `.streaming-cursor` 和 `@keyframes` 在 StreamingMessage 相关 CSS 里——Step 5 删除 StreamingMessage 时同步迁移到这里（避免 keyframes 重复定义）。

- [ ] **Step 3.4: 类型检查 + 构建**

Run: `npx tsc --noEmit && npm run build:react`
Expected: PASS

- [ ] **Step 3.5: 手动验证（暂保留 StreamingMessage 双轨）**

Run: `npm run update`
Expected:
- 触发 agent，确认 LiveProgress 默认无 header
- 此时 RunStatusIndicator 还没改，streamingText 仍由 StreamingMessage 渲染——LiveProgress 的 streaming 段暂时为空（正常）

- [ ] **Step 3.6: 提交**

```bash
git add src/react/components/Agent/LiveProgress.tsx addon/content/chat/react/leadero-agent.css
git commit -m "feat(chat): LiveProgress accepts streamingText, header optional"
```

---

## Task 4: RunStatusIndicator 单容器

**Files:**
- Modify: `src/react/components/AgentRun/RunStatusIndicator.tsx:14-48`

- [ ] **Step 4.1: 改为单一 LiveProgress**

`RunStatusIndicator.tsx` 整体替换为：
```tsx
import React from 'react';
import { useAtomValue } from 'jotai';
import Spinner from '../ui/Spinner';
import { ICON } from '../../utils/iconSizes';
import { getString } from '../../utils/locale';
import { progressStepsAtom, streamingContentAtom, isStreamingAtom } from '../../atoms/chat';
import { LiveProgress } from '../Agent/LiveProgress';

export const RunStatusIndicator: React.FC = () => {
  const progressSteps = useAtomValue(progressStepsAtom);
  const streamingContent = useAtomValue(streamingContentAtom);
  const isStreaming = useAtomValue(isStreamingAtom);
  const hasProgress = progressSteps.length > 0;
  const hasStream = (isStreaming || streamingContent) && streamingContent.length > 0;

  // 主路径：有 progress（含 tool 或 thinking）—— LiveProgress 统一渲染（含 streamingText）
  if (hasProgress) {
    return (
      <div className="leadero-assistant-row execution-panel">
        <LiveProgress
          steps={progressSteps}
          streamingText={streamingContent}
          isStreaming={isStreaming}
        />
      </div>
    );
  }

  // 兜底：纯文本流（无 tool/thinking）—— 也走 LiveProgress，steps 为空
  if (hasStream) {
    return (
      <div className="leadero-assistant-row execution-panel">
        <LiveProgress
          steps={[]}
          streamingText={streamingContent}
          isStreaming={isStreaming}
        />
      </div>
    );
  }

  // shimmer fallback
  return (
    <div className="leadero-assistant-row execution-panel">
      <div className="run-status-indicator">
        <button
          className="variant-ghost-secondary disabled-but-styled"
          disabled
          aria-busy="true"
          aria-live="polite"
        >
          <Spinner size={ICON.lg} />
          <span className="shimmer-text">{getString('chat-status-generating')}</span>
        </button>
      </div>
    </div>
  );
};
```

- [ ] **Step 4.2: 类型检查 + 构建**

Run: `npx tsc --noEmit && npm run build:react`
Expected: PASS（StreamingMessage import 已移除，但文件还在——TypeScript 不报错）

- [ ] **Step 4.3: 手动验证**

Run: `npm run update`
Expected:
- 流式期间看到思考片段 + 工具调用 + 正文一条流（不再是两个独立容器）
- 视觉上 LiveProgress 内部从上到下：思考 → 工具 → 正文（带光标）

- [ ] **Step 4.4: 提交**

```bash
git add src/react/components/AgentRun/RunStatusIndicator.tsx
git commit -m "refactor(chat): RunStatusIndicator single LiveProgress container"
```

---

## Task 5: 删除 StreamingMessage

**Files:**
- Delete: `src/react/components/AgentRun/StreamingMessage.tsx`
- Modify: `addon/content/chat/react/leadero-agent.css`（streaming-message / streaming-cursor 旧规则）

- [ ] **Step 5.1: 确认零引用**

Run: `grep -r "StreamingMessage" D:/github_code/leadero/src D:/github_code/leadero/addon`
Expected: 仅 `StreamingMessage.tsx` 自身定义。如果还有引用，先处理。

- [ ] **Step 5.2: 删除文件**

```bash
rm src/react/components/AgentRun/StreamingMessage.tsx
```

- [ ] **Step 5.3: CSS 清理**

`leadero-agent.css` 删除 `.streaming-message` / 原 `.streaming-cursor` 规则块（`@keyframes leadero-streaming-blink` 在 Step 3.3 已迁移到 LiveProgress，避免重复）。

- [ ] **Step 5.4: 类型检查 + 构建**

Run: `npx tsc --noEmit && npm run build:react`
Expected: PASS

- [ ] **Step 5.5: 手动验证**

Run: `npm run update`
Expected: 流式 UI 与 Step 4.3 一致，无回归

- [ ] **Step 5.6: 提交**

```bash
git add -A src/react/components/AgentRun/StreamingMessage.tsx addon/content/chat/react/leadero-agent.css
git commit -m "refactor(chat): remove StreamingMessage, merged into LiveProgress"
```

---

## Task 6: ModelResponse 懒迁移 + 统一渲染

**Files:**
- Modify: `src/react/components/AgentRun/ModelResponse.tsx`

- [ ] **Step 6.1: 加 normalizeSteps 函数**

`ModelResponse.tsx` 顶部加：
```ts
import type { ChatMessage, ChatMessageMetadata } from '../../../types/chat';
import type { ProgressStep } from '../../../atoms/chat';

function normalizeSteps(metadata: ChatMessageMetadata | undefined): ProgressStep[] {
  if (!metadata) return [];

  // 新字段优先
  if (metadata.progressSteps?.length) return metadata.progressSteps;

  // Phase 4 timeline
  if (metadata.timeline?.length) {
    return metadata.timeline.map((t: any) => ({
      type: t.type,
      content: t.content || '',
      name: t.name,
      args: t.args ?? t.arguments,    // 兼容老 timeline 用 arguments
      result: t.result,
      success: t.success,
      status: t.success ? 'done' : 'error',
    }));
  }

  // Legacy: thinkingSteps + toolCalls
  const steps: ProgressStep[] = [];
  if (metadata.thinkingSteps?.length) {
    for (const t of metadata.thinkingSteps) {
      steps.push({ type: 'thinking', content: t });
    }
  }
  if (metadata.toolCalls?.length) {
    for (const c of metadata.toolCalls) {
      steps.push({
        type: 'tool',
        content: c.name,
        name: c.name,
        args: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments),
        result: c.result,
        success: c.success,
        status: c.success ? 'done' : 'error',
      });
    }
  }
  return steps;
}
```

- [ ] **Step 6.2: ChatMessageMetadata 加 progressSteps 字段**

`src/types/chat.ts` 的 `ChatMessageMetadata` 接口加：
```ts
progressSteps?: Array<{
  type: 'thinking' | 'tool' | 'system';
  content: string;
  name?: string;
  success?: boolean;
  args?: string;
  result?: string;
  status?: 'running' | 'done' | 'error';
  iteration?: number;
}>;
```

- [ ] **Step 6.3: ModelResponse 统一渲染路径**

`ModelResponse.tsx:29-92` 改为统一用 LiveProgress。核心结构：
```tsx
export const ModelResponse: React.FC<ModelResponseProps> = ({ message, sessionId, showSource, searchQuery }) => {
  const steps = normalizeSteps(message.metadata);
  const hasContent = message.content.trim().length > 0;
  const hasSteps = steps.length > 0;

  // 无 steps 且无 content —— 异常情况，原样返回（防止崩溃）
  if (!hasSteps && !hasContent) return null;

  return (
    <div className="leadero-model-response">
      {hasSteps && (
        <LiveProgress steps={steps} streamingText={hasContent ? message.content : ''} isStreaming={false} />
      )}
      {!hasSteps && hasContent && renderContent(message, showSource, searchQuery)}
      {renderTokenFooter(message, sessionId)}
    </div>
  );
};
```

**注意**：
- 当 `hasSteps && hasContent` 时，LiveProgress 渲染 steps + 末尾 content 段（一条流，符合叙事流目标）
- 当 `!hasSteps && hasContent`（普通对话无工具）时，走原 `renderContent` —— 保持 Legacy 模式行为
- 删除原 import：`TimelineView` / `ThinkingPartView` / `ToolCallDisplay`
- 新增 import：`LiveProgress`

- [ ] **Step 6.4: 类型检查 + 构建**

Run: `npx tsc --noEmit && npm run build:react`
Expected: 报错——`TimelineView` / `ThinkingPartView` / `ToolCallDisplay` 还在被引用？检查 ModelResponse 内部所有引用，确认全部移除。

- [ ] **Step 6.5: 手动验证**

Run: `npm run update`
Expected:
- 老消息（含 `metadata.timeline`）：正常显示，思考片段可展开，工具卡片可展开
- 更老的消息（含 `metadata.thinkingSteps` + `toolCalls`）：正常显示
- 新消息（含 `metadata.progressSteps`）：正常显示
- 普通对话（无 timeline）：仅显示正文，无 timeline 区块

- [ ] **Step 6.6: 提交**

```bash
git add src/react/components/AgentRun/ModelResponse.tsx src/types/chat.ts
git commit -m "refactor(chat): ModelResponse unified rendering via LiveProgress + lazy migration"
```

---

## Task 7: 删除废弃组件

**Files:**
- Delete: `src/react/components/AgentRun/Timeline.tsx`（确认零引用）
- Delete: `src/react/components/AgentRun/Thinking.tsx`（ThinkingPartView；ThinkingChip 视情况）
- Delete: `src/react/components/AgentRun/ToolCallDisplay/ToolCallDisplay.tsx`

- [ ] **Step 7.1: 确认零引用**

Run:
```bash
grep -rn "TimelineView\|ThinkingPartView\|ThinkingChip\|ToolCallDisplay\b" D:/github_code/leadero/src D:/github_code/leadero/addon
```
检查每个引用：
- `AgentRunView.tsx:33` 的 re-export → 移除
- `PendingAssistantView.tsx` → 检查是否能改用 LiveProgress
- `LiveProgress.tsx:13-14` 的 import → 检查具体引用什么（ArgumentDisplay / ResultDisplay / ToolIconMap 保留；ToolCallDisplay 主组件如果引用则需处理）

**逐项处理**：
- 如果 `PendingAssistantView` 用 TimelineView，改用 LiveProgress（同 ModelResponse 模式）
- 如果 `LiveProgress` 用 ToolCallDisplay（不是子组件），改为用 LiveToolCard（已有）

- [ ] **Step 7.2: 删除文件**

```bash
rm src/react/components/AgentRun/Timeline.tsx
rm src/react/components/AgentRun/Thinking.tsx
rm src/react/components/AgentRun/ToolCallDisplay/ToolCallDisplay.tsx
```
保留：`ToolCallDisplay/ArgumentDisplay.tsx` / `ResultDisplay.tsx` / `ToolIconMap.ts` / `ToolCallItem.tsx`

- [ ] **Step 7.3: 修复 AgentRunView re-export**

`AgentRunView.tsx:33` 移除 `export { TimelineView } from './Timeline';`（或类似 re-export）。

- [ ] **Step 7.4: 类型检查 + 构建**

Run: `npx tsc --noEmit && npm run build:react`
Expected: PASS。如果报错，根据报错文件继续清理引用。

- [ ] **Step 7.5: 手动验证**

Run: `npm run update`
Expected: 与 Task 6 一致，无回归

- [ ] **Step 7.6: 提交**

```bash
git add -A src/react/components/AgentRun/
git commit -m "refactor(chat): remove deprecated Timeline/Thinking/ToolCallDisplay components"
```

---

## Task 8: CSS 精简

**Files:**
- Modify: `addon/content/chat/react/leadero-timeline.css`
- Modify: `addon/content/chat/react/leadero-agent.css`

- [ ] **Step 8.1: 检查 CSS 引用**

Run:
```bash
grep -rn "leadero-thinking-chip\|leadero-thinking-part\|leadero-timeline\b\|leadero-collapsible" D:/github_code/leadero/src D:/github_code/leadero/addon
```
确认哪些 class 已无引用。

- [ ] **Step 8.2: 删除废弃 class**

`leadero-timeline.css` 删除：
- `.leadero-thinking-chip`（ThinkingChip 已删）
- `.leadero-thinking-part`（ThinkingPartView 已删）
- `.leadero-timeline`（TimelineView 已删）
- 其他仅被已删组件使用的 class

保留：
- `.inline-tool-call` 系列（LiveToolCard 在用）
- `.leadero-markdown`（MarkdownRenderer 在用）

- [ ] **Step 8.3: 视觉验证**

Run: `npm run update`
Expected: 所有 UI 正常显示，无样式回归

- [ ] **Step 8.4: 提交**

```bash
git add addon/content/chat/react/leadero-timeline.css addon/content/chat/react/leadero-agent.css
git commit -m "chore(css): cleanup deprecated timeline/thinking classes"
```

---

## Task 9: 最终验证

**Files:** 无修改

- [ ] **Step 9.1: 完整构建**

Run: `npm run build`
Expected: PASS（包括 check-css-scope / gen-locale-keys / tsc / build:react 等所有步骤）

- [ ] **Step 9.2: iframe 模式（独立聊天窗口）验证**

在 Zotero 打开独立聊天窗口，发"总结当前 PDF"类提问：
- 流式期间看到思考 + 工具调用 + 正文一条流
- 完成后无视觉切换
- 思考可展开/收起
- 工具卡片可展开看参数/结果
- 老历史消息正常显示

- [ ] **Step 9.3: Legacy 模式（侧边栏）验证**

在 Zotero 侧边栏发同样提问：
- 同 iframe 一致的行为
- 普通对话（无工具）仅显示正文

- [ ] **Step 9.4: 三语言切换验证**

切换 zh-CN / zh-TW / en-US：
- "展开更多" / "收起"文案正常
- 无裸 id（`live-thinking-expand` 等）

- [ ] **Step 9.5: 历史消息兼容验证**

打开包含以下三种历史消息的会话：
- 含 `metadata.progressSteps`（新格式）
- 含 `metadata.timeline`（Phase 4 老格式）
- 含 `metadata.thinkingSteps` + `toolCalls`（更老格式）
预期：三种都能正确显示。

- [ ] **Step 9.6: i18n flow 测试**

Run: `npm test`（如果 Zotero 集成测试包含 i18n flow）
Expected: PASS

---

## Self-Review

**Spec 覆盖检查**：
- ① 数据结构统一 → Task 1 ✓
- ② 演化 LiveProgress（thinking 可展开 / 去 header / streamingText）→ Task 2 + 3 ✓
- ③ RunStatusIndicator 单容器 → Task 4 ✓
- ④ 删除 StreamingMessage → Task 5 ✓
- ⑤ ModelResponse 统一渲染（懒迁移）→ Task 6 ✓
- ⑥ 删除 Timeline/Thinking/ToolCallDisplay → Task 7 ✓
- ⑦ sendMessage 写新字段 → Task 1（含） ✓
- ⑧ CSS 精简 → Task 8 ✓

**Placeholder 检查**：无 TBD/TODO，所有 step 有具体代码或命令。

**类型一致性**：
- `ProgressStep` 在 Task 1 定义的字段（`status` / `iteration` / `args`），Task 6 的 `normalizeSteps` 输出一致 ✓
- `LiveProgressProps` 在 Task 3 定义的 props，Task 4 / 6 调用一致 ✓

**风险点**：
- Task 7 的 PendingAssistantView 引用 TimelineView 可能需要额外迁移——已在 Step 7.1 标注处理
- Task 6 的 `ChatMessageMetadata.progressSteps` 类型与 `ProgressStep` 字段一致 ✓

---

## 执行选择

**Plan complete and saved to `docs/superpowers/plans/2026-06-27-streaming-narrative-ui.md`. Two execution options:**

**1. Subagent-Driven (recommended)** - 每个 task 派 fresh subagent，task 间审核，快速迭代

**2. Inline Execution** - 当前会话内执行，批量执行 + checkpoint 审核
