# 子 agent 目的显示与轨迹回看 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 主 agent 调用 `agent` 工具派发子 agent 时,在对话窗工具卡片收起态显示一句话目的(`description`),展开态可回看子 agent 内部的完整工具调用时间线 + 最终返回,且历史消息可持久化回看。

**Architecture:** 复用已有的 `_preState` UI-only meta 透传通道,新增 `_subTimeline` 走完全相同路径(`ToolExecutionResult → toolResult r → AgentAction → buildTimeline → ProgressStep → metadata → 前端`)。后端在 `AgentOrchestrator` 保留被丢弃的 `output.actions` 并构建子 timeline;前端单点改 `LiveProgress.tsx`(实时与历史都汇聚于此)。`buildTimeline` 从 `sendMessage.ts` 移到 `src/core/agent/buildTimeline.ts` 以消除 core→bridge 循环依赖。

**Tech Stack:** TypeScript + React + 原生 CSS(design tokens)+ Vercel AI SDK。Zotero 7/8/9 插件。

**验证策略(重要):** 项目**无 vitest 单测**,只有 Mocha 集成(`test/*.spec.js`,主会话跑真实 Zotero,subagent 文件锁跑不了)。本计划以 `npx tsc --noEmit` 类型检查 + 手动验证为准,不写自动测试(遵循记忆 `leadero-no-vitest`)。

**Commit 策略:** 遵循 CLAUDE.md「Commit or push only when the user asks」。计划含 commit 步骤作为检查点,但仅在用户要求时执行;否则累积。commit message 用项目 emoji 风格(见 recent commits)。

**Spec:** `docs/superpowers/specs/2026-07-14-subagent-purpose-display-design.md`

---

## File Structure

**新建**
- `src/core/agent/buildTimeline.ts` — 从 sendMessage.ts 移入的 `buildTimeline` 纯函数(action+thinking → timeline),加 `_subTimeline` 透传

**后端修改**
- `src/types/tool.ts` — `ToolExecutionResult` 加 `_subTimeline`
- `src/types/agent.ts` — `AgentAction` 加 `_subTimeline`
- `src/types/chat.ts` — `ProgressStep` 加 `subTimeline`;timeline tool item 加 `_subTimeline`
- `src/core/agent/AgentOrchestrator.ts` — 保留 `output.actions`,构建 subTimeline,放进 `DispatchResult`
- `src/core/tool/builtin/handlers/agent.ts` — `executeAgentTool` 透传 `_subTimeline`
- `src/core/tool/ToolManager.ts` — executionResult 映射透传 `_subTimeline`
- `src/core/agent/toolExecutor.ts` — `r`(toolResult)透传 `_subTimeline`
- `src/core/agent/AgentEngine.ts` — `actions.push` 透传 `_subTimeline`
- `src/bridge/handlers/sendMessage.ts` — 改 import buildTimeline;`progressSteps.map` 透传 `subTimeline`

**前端修改**
- `src/react/components/AgentRun/ModelResponse.tsx` — `normalizeSteps` timeline 路径透传 `subTimeline`
- `src/react/components/AgentRun/ToolCallDisplay/ToolIconMap.tsx` — agent 工具本地化 label + 图标 + category
- `src/react/components/Agent/LiveProgress.tsx` — header 两行 + 嵌套渲染 + autoExpand 控制
- `addon/content/chat/react/leadero-agent.css` — header 两行、description 行、嵌套区样式
- `addon/content/chat/react/leadero-tokens.css` — `--nested-timeline-*` 语义 token

**i18n**
- `addon/locale/zh-CN/addon.ftl`、`addon/locale/zh-TW/addon.ftl`、`addon/locale/en-US/addon.ftl` — 加 `tool-label-subtask`
- `scripts/gen-locale-keys.cjs` 跑一次(若 locale watcher 未运行)生成 `locale-keys.generated.ts` + `typings/i10n.d.ts`

---

## Task 1: 移动 buildTimeline 到 core 并加 _subTimeline 透传

**Files:**
- Create: `src/core/agent/buildTimeline.ts`
- Modify: `src/bridge/handlers/sendMessage.ts:17-48`

- [ ] **Step 1: 新建 `src/core/agent/buildTimeline.ts`**

把 `sendMessage.ts:18-48` 的 `buildTimeline` 移过来,并在 timeline item 透传 `_subTimeline`(照搬第 40 行 `_preState` 旁):

```ts
/**
 * buildTimeline — 把 AgentAction[] + thinkingSteps 交叉排列成 timeline。
 *
 * 从 bridge/handlers/sendMessage.ts 移入 core,以便 AgentOrchestrator
 * (core 层)也能复用,避免 core→bridge 循环依赖。
 *
 * timeline item 的 `_preState`/`_subTimeline` 为 UI-only meta
 * (不进 LLM 上下文),照搬同款透传通道。
 */

/** Build interleaved timeline from actions and thinking steps */
export function buildTimeline(actions: any[], thinkingSteps: string[]): any[] {
  const timeline: any[] = [];
  const actionsByIter = new Map<number, any[]>();
  for (const a of actions) {
    const iter = a.iteration ?? 1;
    if (!actionsByIter.has(iter)) actionsByIter.set(iter, []);
    actionsByIter.get(iter)!.push(a);
  }
  const sortedIters = [...actionsByIter.keys()].sort((a, b) => a - b);
  for (let i = 0; i < sortedIters.length; i++) {
    if (i < thinkingSteps.length) {
      timeline.push({ type: 'thinking', content: thinkingSteps[i] });
    }
    for (const a of actionsByIter.get(sortedIters[i])!) {
      timeline.push({
        type: 'tool',
        id: a.toolCallId,
        name: a.toolName,
        args: a.arguments,
        result: a.result,
        success: a.success,
        status: a.success ? 'done' : 'error',
        _preState: a._preState,
        _subTimeline: a._subTimeline,
      });
    }
  }
  for (let i = sortedIters.length; i < thinkingSteps.length; i++) {
    timeline.push({ type: 'thinking', content: thinkingSteps[i] });
  }
  return timeline;
}
```

- [ ] **Step 2: 改 `sendMessage.ts` 删除本地定义,改为 import**

在 `src/bridge/handlers/sendMessage.ts` 顶部 import 区(第 13-15 行附近)加:

```ts
import { buildTimeline } from '../../core/agent/buildTimeline';
```

删除第 17-48 行的 `/** Build interleaved timeline from actions and thinking steps */ export function buildTimeline(...) { ... }` 整段(已移到新文件)。

注意:sendMessage.ts 顶部注释 `* sendMessage handler — attachment parsing, agent execution, buildTimeline.` 可保留(buildTimeline 仍在此文件被调用)。

- [ ] **Step 3: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误(可能有既存错误,只确认未引入新错误,且 `buildTimeline` import 解析正常)。

- [ ] **Step 4: Commit**

```bash
git add src/core/agent/buildTimeline.ts src/bridge/handlers/sendMessage.ts
git commit -m "♻️ refactor(agent): 移动 buildTimeline 到 core 并透传 _subTimeline meta"
```

---

## Task 2: 后端类型字段(ToolExecutionResult / AgentAction / ProgressStep)

**Files:**
- Modify: `src/types/tool.ts:52-65`
- Modify: `src/types/agent.ts:103-113`
- Modify: `src/types/chat.ts:3-11, 43-46`

- [ ] **Step 1: `ToolExecutionResult` 加 `_subTimeline`**

`src/types/tool.ts`,在 `_preState` 字段后(第 64 行后)加:

```ts
  /** Sub-agent tool call timeline for nested display (not sent to AI context) */
  _subTimeline?: any;
```

- [ ] **Step 2: `AgentAction` 加 `_subTimeline`**

`src/types/agent.ts`,在 `_preState` 字段后(第 112 行后)加:

```ts
  /** Sub-agent tool call timeline (metadata channel, not sent to AI) */
  _subTimeline?: any;
```

- [ ] **Step 3: `ProgressStep` 加 `subTimeline`,timeline item 加 `_subTimeline`**

`src/types/chat.ts` 第 3-11 行 `ProgressStep`,在 `status?` 后加:

```ts
export interface ProgressStep {
  type: 'thinking' | 'tool' | 'system';
  content: string;
  name?: string;
  success?: boolean;
  args?: string;
  result?: string;
  status?: 'running' | 'done' | 'error';
  /** Sub-agent internal tool timeline (only present on agent-tool steps) */
  subTimeline?: any[];
}
```

第 43-46 行 `timeline` 的 tool item,在 `_preState?: any` 后加 `_subTimeline?: any`:

```ts
  timeline?: Array<
    | { type: "thinking"; content: string }
    | { type: "tool"; id: string; name: string; args: any; result?: any; success?: boolean; status?: 'running' | 'done' | 'error'; _preState?: any; _subTimeline?: any }
  >;
```

- [ ] **Step 4: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 5: Commit**

```bash
git add src/types/tool.ts src/types/agent.ts src/types/chat.ts
git commit -m "🏷️ feat(types): ProgressStep/AgentAction/ToolExecutionResult 加 subTimeline 字段"
```

---

## Task 3: AgentOrchestrator 保留 output.actions 并构建 subTimeline

**Files:**
- Modify: `src/core/agent/AgentOrchestrator.ts:30-46, 87-192`

- [ ] **Step 1: `DispatchResult` 加 `subTimeline` 字段**

`src/core/agent/AgentOrchestrator.ts` 第 40-46 行 `DispatchResult`,加字段:

```ts
export interface DispatchResult {
  taskId: string;
  status: 'completed' | 'failed' | 'cancelled';
  content: string;
  iterations: number;
  error?: string;
  /** 子 agent 内部工具调用时间线(供 UI 嵌套回看,不进 LLM) */
  subTimeline?: any[];
}
```

- [ ] **Step 2: import buildTimeline**

在 `src/core/agent/AgentOrchestrator.ts` 顶部 import 区(第 18-28 行附近)加:

```ts
import { buildTimeline } from './buildTimeline';
```

- [ ] **Step 3: 加 buildSubTimeline 辅助函数**

在 `AgentOrchestrator` 类外(或作为私有方法)加辅助函数。在文件中 `export class AgentOrchestrator` 之前插入:

```ts
/**
 * 从子 agent 执行输出构建 sub timeline(供 UI 嵌套回看)。
 * output 不可用(执行前抛异常)时返回 undefined。
 */
function buildSubTimeline(output: any): any[] | undefined {
  if (!output) return undefined;
  const actions = output.actions;
  const thinkingSteps = output.thinkingSteps;
  if (!Array.isArray(actions) && !Array.isArray(thinkingSteps)) return undefined;
  const tl = buildTimeline(actions ?? [], thinkingSteps ?? []);
  return tl.length > 0 ? tl : undefined;
}
```

- [ ] **Step 4: 成功分支带 subTimeline**

`runSubAgent` 成功分支(第 174-191 行),改为:

```ts
    const result = (output.content ?? '').slice(0, MAX_TASK_RESULT_CHARS);
    const subTimeline = buildSubTimeline(output);

    this.registry.update(taskId, {
      status: 'completed',
      result,
      notified: false,
      progress: {
        iteration: output.iterations,
        toolUseCount: 0,
        tokenCount: output.usage?.totalTokens ?? 0,
        startedAt: Date.now(),
      },
    });

    emitTaskCompleted(taskId, input.parentSessionId, result);
    agentEngineFactory.destroy(childSessionId);

    return { taskId, status: 'completed', content: result, iterations: output.iterations, subTimeline };
```

- [ ] **Step 5: 失败/取消分支带 subTimeline(output 可用时)**

第 160-172 行(cancelled 与 output.error 分支),改为:

```ts
    if (output.cancelled) {
      const subTimeline = buildSubTimeline(output);
      this.registry.update(taskId, { status: 'cancelled', userCancelled: true, notified: false });
      emitTaskFailed(taskId, input.parentSessionId, 'Task cancelled');
      agentEngineFactory.destroy(childSessionId);
      return { taskId, status: 'cancelled', content: '', iterations: output.iterations, subTimeline };
    }

    if (output.error) {
      const subTimeline = buildSubTimeline(output);
      this.registry.update(taskId, { status: 'failed', error: output.error, notified: false });
      emitTaskFailed(taskId, input.parentSessionId, output.error);
      agentEngineFactory.destroy(childSessionId);
      return { taskId, status: 'failed', content: '', iterations: output.iterations, error: output.error, subTimeline };
    }
```

第 151-158 行(engine.execute 抛异常分支,无 output)保持不变(无 subTimeline):

```ts
    } catch (e: unknown) {
      // engine.execute 抛出(非 AgentEngine 内部捕获的错误)
      const errorMsg = toErrorMessage(e);
      this.registry.update(taskId, { status: 'failed', error: errorMsg });
      emitTaskFailed(taskId, input.parentSessionId, errorMsg);
      agentEngineFactory.destroy(childSessionId);
      return { taskId, status: 'failed', content: '', iterations: 0, error: errorMsg };
    }
```

- [ ] **Step 6: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 7: Commit**

```bash
git add src/core/agent/AgentOrchestrator.ts
git commit -m "✨ feat(agent): AgentOrchestrator 保留子 agent actions 构建 subTimeline"
```

---

## Task 4: executeAgentTool 透传 _subTimeline

**Files:**
- Modify: `src/core/tool/builtin/handlers/agent.ts:116-134`

- [ ] **Step 1: 成功返回带 `_subTimeline`**

`src/core/tool/builtin/handlers/agent.ts` 第 116-118 行,改为:

```ts
  if (result.status === 'completed') {
    return { success: true, data: queueNotice + result.content, _subTimeline: result.subTimeline };
  }
```

- [ ] **Step 2: 失败返回带 `_subTimeline`(失败/取消时也可能有部分轨迹)**

第 120-134 行,改为:

```ts
  if (result.status === 'cancelled') {
    return {
      success: false,
      data: '',
      error: '[sub_agent_cancelled] task was cancelled',
      _errorType: 'execution_failed',
      _subTimeline: result.subTimeline,
    };
  }

  return {
    success: false,
    data: '',
    error: `[sub_agent_failed] ${result.error ?? 'unknown error'}`,
    _errorType: 'execution_failed',
    _subTimeline: result.subTimeline,
  };
```

- [ ] **Step 3: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误(`ToolExecutionResult._subTimeline` 已在 Task 2 加)。

- [ ] **Step 4: Commit**

```bash
git add src/core/tool/builtin/handlers/agent.ts
git commit -m "✨ feat(agent): executeAgentTool 透传子 agent subTimeline 到 ToolExecutionResult"
```

---

## Task 5: ToolManager 映射透传 _subTimeline

**Files:**
- Modify: `src/core/tool/ToolManager.ts:723-728`

- [ ] **Step 1: executionResult 成功分支透传 `_subTimeline`**

`src/core/tool/ToolManager.ts` 第 723-728 行,改为:

```ts
            : {
              success: true,
              data: result,
              // Attach preState for diff display (consumed by AgentEngine, not sent to AI)
              _preState: isWrite && preState ? this.sanitizePreState(toolName, preState) : undefined,
              // Sub-agent timeline (consumed by AgentEngine for nested UI, not sent to AI)
              _subTimeline: (result as any)?._subTimeline,
            };
```

说明:handler 成功返回时,`result` 可能是裸 data 或带 `_subTimeline` 的对象(如 agent handler 返回 `{success, data, _subTimeline}`)。这里用 `(result as any)?._subTimeline` 安全提取,无则 undefined。

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 3: Commit**

```bash
git add src/core/tool/ToolManager.ts
git commit -m "✨ feat(tool): ToolManager.executeToolCall 透传 _subTimeline meta"
```

---

## Task 6: toolExecutor 的 r(toolResult)透传 _subTimeline

**Files:**
- Modify: `src/core/agent/toolExecutor.ts:46, 49-50, 158-173`

- [ ] **Step 1: `execute` 参数返回类型加 `_subTimeline`**

`src/core/agent/toolExecutor.ts` 第 46 行,改为:

```ts
  execute: (tc: { id: string; name: string; arguments: string }) => Promise<{ success: boolean; data?: any; error?: string; _preState?: any; _subTimeline?: any }>,
```

- [ ] **Step 2: 返回类型与 results 类型加 `_subTimeline`**

第 49-50 行,改为:

```ts
): Promise<Array<{ id: string; name: string; arguments: any; result: string; success: boolean; _preState?: any; _subTimeline?: any }>> {
  const results: Array<{ id: string; name: string; arguments: any; result: string; success: boolean; _preState?: any; _subTimeline?: any }> = [];
```

- [ ] **Step 3: `toolResult` 构建处透传**

第 158-173 行 `toolResult` 对象,在 `_preState: result._preState,` 后加一行:

```ts
          const toolResult = {
            id: tc.id,
            name: tc.name,
            arguments: parsedArgs,
            result: result.success
              ? truncateToolResult(
                  typeof result.data === "string" ? result.data : JSON.stringify(result.data),
                  tc.name,
                )
              : truncateToolResult(
                  result.error || `Tool "${tc.name}" failed with no error message`,
                  tc.name,
                ),
            success: result.success,
            _preState: result._preState,
            _subTimeline: result._subTimeline,
          };
```

- [ ] **Step 4: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 5: Commit**

```bash
git add src/core/agent/toolExecutor.ts
git commit -m "✨ feat(agent): toolExecutor 透传 _subTimeline 到 toolResult"
```

---

## Task 7: AgentEngine actions.push 透传 _subTimeline

**Files:**
- Modify: `src/core/agent/AgentEngine.ts:670-678`

- [ ] **Step 1: actions.push 加 `_subTimeline`**

`src/core/agent/AgentEngine.ts` 第 670-678 行,改为:

```ts
          actions.push({
            toolCallId: r.id,
            toolName: r.name,
            arguments: r.arguments,
            result: r.result,
            success: r.success,
            iteration: currentIteration,
            _preState: r._preState,
            _subTimeline: r._subTimeline,
          });
```

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误(`AgentAction._subTimeline` 已在 Task 2 加)。

- [ ] **Step 3: Commit**

```bash
git add src/core/agent/AgentEngine.ts
git commit -m "✨ feat(agent): AgentEngine actions.push 透传 _subTimeline"
```

---

## Task 8: sendMessage progressSteps.map 透传 subTimeline

**Files:**
- Modify: `src/bridge/handlers/sendMessage.ts:431-439, 572-580`

- [ ] **Step 1: 主路径 progressSteps.map 加 `subTimeline`**

`src/bridge/handlers/sendMessage.ts` 第 431-439 行(主 sendMessage 路径),改为:

```ts
      const progressSteps: ProgressStep[] = timeline.map((t: any) => ({
        type: t.type,
        content: t.content ?? '',
        name: t.name,
        args: t.args,
        result: t.result,
        success: t.success,
        status: t.status,
        subTimeline: t._subTimeline,
      }));
```

- [ ] **Step 2: regenerate 路径 progressSteps.map 加 `subTimeline`**

第 572-580 行(handleRegenerateMessage 路径),同样在 map 里加 `subTimeline: t._subTimeline,`:

```ts
      const progressSteps: ProgressStep[] = timeline.map((t: any) => ({
        type: t.type,
        content: t.content ?? '',
        name: t.name,
        args: t.args,
        result: t.result,
        success: t.success,
        status: t.status,
        subTimeline: t._subTimeline,
      }));
```

- [ ] **Step 3: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 4: Commit**

```bash
git add src/bridge/handlers/sendMessage.ts
git commit -m "✨ feat(chat): progressSteps 透传 subTimeline 到消息 metadata"
```

---

## Task 9: normalizeSteps 历史路径透传 subTimeline

**Files:**
- Modify: `src/react/components/AgentRun/ModelResponse.tsx:39-49`

- [ ] **Step 1: timeline 路径补 `subTimeline`**

`src/react/components/AgentRun/ModelResponse.tsx` 第 39-49 行 `normalizeSteps` 的 timeline 分支,改为:

```ts
  // Phase 4 timeline (DB may store legacy `arguments` or new `args`)
  if (metadata.timeline?.length) {
    return metadata.timeline.map((t: any) => ({
      type: t.type,
      content: t.content || '',
      name: t.name,
      args: t.args ?? t.arguments,
      result: t.result,
      success: t.success,
      status: t.success ? 'done' : 'error',
      subTimeline: t._subTimeline,
    }));
  }
```

说明:`progressSteps` 分支(第 36 行)直接返回 `metadata.progressSteps`,已含 `subTimeline` 字段(持久化时存入),无需改。legacy `toolCalls` 分支无 subTimeline,保持不变。

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 3: Commit**

```bash
git add src/react/components/AgentRun/ModelResponse.tsx
git commit -m "✨ feat(chat): normalizeSteps 历史路径透传 subTimeline"
```

---

## Task 10: ToolIconMap 给 agent 工具加本地化 label + 图标 + category

**Files:**
- Modify: `src/react/components/AgentRun/ToolCallDisplay/ToolIconMap.tsx:16-32, 35-130, 133-151`

- [ ] **Step 1: CATEGORY_ICONS 加 `agent` category**

`src/react/components/AgentRun/ToolCallDisplay/ToolIconMap.tsx` 第 16-32 行,加 `agent` category。`BrainIcon` 已在第 11 行 import。在 `task: CheckIcon,` 后加:

```ts
const CATEGORY_ICONS: Record<string, React.FC<{ size?: number; className?: string }>> = {
  search: SearchIcon,
  read: FileTextIcon,
  write: PlusIcon,
  update: EditIcon,
  delete: TrashIcon,
  analysis: BrainIcon,
  batch: RefreshIcon,
  export: DownloadIcon,
  collection: BookIcon,
  annotation: NoteIcon,
  maintenance: TerminalIcon,
  memory: BookIcon,
  task: CheckIcon,
  agent: BrainIcon,
  feed: RssIcon,
  tool: CodeIcon,
};
```

- [ ] **Step 2: TOOL_LABEL_KEYS 加 `'agent'`**

第 35-130 行 `TOOL_LABEL_KEYS`,在 Memory 区块或末尾加一条(放在 Maintenance 之后、Memory 之前亦可,保持字母序不重要,放末尾即可):

```ts
  // Sub-agent
  'agent': 'tool-label-subtask',
```

- [ ] **Step 3: detectCategory 加 `agent` 分支**

第 133-151 行 `detectCategory`,在所有正则前加 agent 分支(优先匹配,避免被 `read` fallback 吞掉):

```ts
function detectCategory(toolName: string): string {
  const lower = toolName.toLowerCase();
  if (/^agent$/.test(lower)) return 'agent';
  if (/^(search|find|sort|list missing)/.test(lower)) return 'search';
  // ... 其余不变
```

- [ ] **Step 4: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 5: Commit**

```bash
git add src/react/components/AgentRun/ToolCallDisplay/ToolIconMap.tsx
git commit -m "✨ feat(chat): agent 工具加本地化 label 与 BrainIcon 图标"
```

---

## Task 11: i18n — FTL 三语加 tool-label-subtask

**Files:**
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`
- Modify: `addon/locale/en-US/addon.ftl`
- Regenerate: `src/locale-keys.generated.ts`、`typings/i10n.d.ts`

- [ ] **Step 1: 三语 FTL 加 key**

在三个 `addon.ftl` 文件中(就近其他 `tool-label-*` 条目),各加一行:

`addon/locale/zh-CN/addon.ftl`:
```
tool-label-subtask = 子任务
```

`addon/locale/zh-TW/addon.ftl`:
```
tool-label-subtask = 子任務
```

`addon/locale/en-US/addon.ftl`:
```
tool-label-subtask = Subtask
```

- [ ] **Step 2: 重新生成 locale keys**

若 locale watcher 正在运行(改 FTL 会自动重新生成 `locale-keys.generated.ts` + `i10n.d.ts`),跳过此步。否则手动跑:

Run: `node scripts/gen-locale-keys.cjs`
Expected: 生成成功,`src/locale-keys.generated.ts` 的 `ALL_LOCALE_KEYS` 数组与 `typings/i10n.d.ts` 的类型联合中出现 `tool-label-subtask`。

验证:在 `typings/i10n.d.ts` 搜 `tool-label-subtask`,确认存在。

- [ ] **Step 3: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误(`getString('tool-label-subtask')` 的 key 类型可解析)。

- [ ] **Step 4: Commit**

```bash
git add addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl addon/locale/en-US/addon.ftl src/locale-keys.generated.ts typings/i10n.d.ts
git commit -m "🌐 feat(i18n): 加 tool-label-subtask 三语"
```

---

## Task 12: design tokens 加 --nested-timeline-*

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css`

- [ ] **Step 1: 加语义 token**

在 `addon/content/chat/react/leadero-tokens.css` 的语义 token 区(就近 `--indent-tool-icon` 或 `--timeline-tool-*` 附近),加:

```css
  /* Nested sub-agent timeline (子 agent 工具时间线嵌套) */
  --nested-timeline-indent: var(--indent-tool-icon);
  --nested-timeline-border: var(--stroke-secondary);
  --nested-timeline-padding-block: var(--space-1);
  --nested-timeline-max-height: 300px;
```

说明:全部引用现有 primitive token,不硬编码值,符合 CLAUDE.md「变量必须在 tokens 文件中定义」「禁止 `var(--xxx, fallback)` 写法」。

- [ ] **Step 2: 类型检查(无需,纯 CSS)**

跳过 tsc。确认 CSS 语法正确(可在 Task 15 构建时验证)。

- [ ] **Step 3: Commit**

```bash
git add addon/content/chat/react/leadero-tokens.css
git commit -m "🎨 feat(tokens): 加 --nested-timeline-* 语义 token"
```

---

## Task 13: LiveProgress 前端渲染(header 两行 + 嵌套 + autoExpand)

**Files:**
- Modify: `src/react/components/Agent/LiveProgress.tsx`

这是核心前端改动。分多步。

- [ ] **Step 1: LiveProgressProps 加 `defaultAutoExpand`**

`src/react/components/Agent/LiveProgress.tsx` 第 49-54 行,改为:

```ts
export interface LiveProgressProps {
  steps: ProgressStep[];
  streamingText?: string;
  isStreaming?: boolean;
  showHeader?: boolean;
  /** 子时间线嵌套渲染时禁用 autoExpand(子工具卡片默认收起)。默认 false(顶层正常 autoExpand)。 */
  defaultAutoExpand?: boolean;
}
```

- [ ] **Step 2: 加 description 提取辅助函数**

在 `parseArgs` 函数(第 57-62 行)后加:

```ts
/** 从 tool step 的 args 提取 description(agent 工具的目的)。 */
function extractDescription(step: ProgressStep): string | undefined {
  const args = parseArgs(step.args);
  const desc = args?.description;
  return typeof desc === 'string' && desc.trim() ? desc.trim() : undefined;
}
```

- [ ] **Step 3: LiveToolCard header 改两行结构**

`LiveToolCard`(第 69-121 行)改为:接收 `defaultAutoExpand` prop;header 内部两行(工具名行 + description 行);展开体加嵌套 subTimeline。完整替换:

```tsx
const LiveToolCard = React.memo(function LiveToolCard({
  step,
  autoExpand,
  defaultAutoExpand,
}: {
  step: ProgressStep;
  autoExpand: boolean;
  defaultAutoExpand?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  // Auto-expand when becoming the latest completed tool (除非 defaultAutoExpand=false)
  useEffect(() => {
    if (autoExpand && defaultAutoExpand !== false) setExpanded(true);
  }, [autoExpand, defaultAutoExpand]);

  const { icon: ToolIcon, label } = getToolInfo(step.name || '');
  const failed = step.success === false;
  const args = useMemo(() => parseArgs(step.args), [step.args]);
  const description = extractDescription(step);
  const subTimeline = Array.isArray(step.subTimeline) ? step.subTimeline : undefined;
  // 50 步软上限
  const cappedSub = subTimeline
    ? subTimeline.length > 50
      ? subTimeline.slice(-50)
      : subTimeline
    : undefined;
  const hiddenCount = subTimeline && subTimeline.length > 50 ? subTimeline.length - 50 : 0;

  return (
    <div className={`inline-tool-call${failed ? ' failed' : ''}`}>
      <button
        className="inline-tool-call-header"
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <span className="inline-tool-call-header-row">
          <ToolIcon size={ICON.sm} />
          <span className="inline-tool-call-name">{label}</span>
          <span className="inline-tool-call-status">
            {failed ? <CancelIcon size={ICON.xs} /> : <CheckIcon size={ICON.xs} />}
          </span>
          <ChevronDownIcon
            size={ICON.xs}
            className={`chevron-toggle${expanded ? ' expanded' : ''}`}
          />
        </span>
        {description && (
          <span className="inline-tool-call-desc" title={description}>{description}</span>
        )}
      </button>
      {expanded && (
        <div className="inline-tool-call-body">
          {cappedSub && (
            <div className="inline-tool-call-subtimeline">
              <LiveProgress steps={cappedSub} showHeader={false} defaultAutoExpand={false} />
              {hiddenCount > 0 && (
                <div className="inline-tool-call-subtimeline-more">
                  {getString('arg-badge-more', { count: hiddenCount })}
                </div>
              )}
            </div>
          )}
          <ArgumentDisplay args={args} />
          {step.result !== undefined && (
            <div className="inline-tool-call-result">
              <ResultDisplay
                toolName={step.name || ''}
                result={step.result}
                args={args}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
});
```

- [ ] **Step 4: running tool 分支改两行结构**

`LiveProgress` 主函数第 174-187 行(running tool 分支),改为:

```tsx
            // Pending (running) tool — minimal spinner rendering
            if (step.success === undefined) {
              const { icon: ToolIcon, label } = getToolInfo(step.name || '');
              const description = extractDescription(step);
              return (
                <div key={i} className="live-progress-v2-step tool">
                  <span className="lpv2-icon">
                    <ToolIcon size={ICON.sm} />
                  </span>
                  <span className="lpv2-text">
                    <span className="lpv2-tool-name">{escapeHtml(label)}</span>
                    {description && (
                      <span className="lpv2-tool-desc" title={description}>{escapeHtml(description)}</span>
                    )}
                    <span className="live-progress-v2-spinner lpv2-inline-spinner" />
                  </span>
                </div>
              );
            }
```

- [ ] **Step 5: autoExpand 对 agent 工具强制 false + 透传 defaultAutoExpand**

`LiveProgress` 主函数签名(第 123-128 行)接收 `defaultAutoExpand`,并在第 191-195 行 `LiveToolCard` 调用处,对 agent 工具强制 autoExpand=false:

```tsx
export function LiveProgress({
  steps,
  streamingText = '',
  isStreaming = false,
  showHeader = false,
  defaultAutoExpand,
}: LiveProgressProps) {
```

第 191-195 行(渲染 completed tool 的 LiveToolCard)改为:

```tsx
            // Completed tool — expandable card
            const isAgentTool = step.name === 'agent';
            return (
              <LiveToolCard
                key={i}
                step={step}
                autoExpand={isAgentTool ? false : (i === latestCompletedToolIndex)}
                defaultAutoExpand={defaultAutoExpand}
              />
            );
```

- [ ] **Step 6: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 7: Commit**

```bash
git add src/react/components/Agent/LiveProgress.tsx
git commit -m "✨ feat(chat): LiveToolCard 两行 header 显示目的 + 嵌套子 agent 时间线"
```

---

## Task 14: CSS — header 两行 + description 行 + 嵌套区样式

**Files:**
- Modify: `addon/content/chat/react/leadero-agent.css`(`.inline-tool-call*` 区)

- [ ] **Step 1: 找到 `.inline-tool-call-header` 现有样式**

Run: `grep -n "inline-tool-call-header\|inline-tool-call-name\|inline-tool-call-body" addon/content/chat/react/leadero-agent.css`
确认现有规则行号(约 132-179 行区间,据 ui-ux-pro-max 审核报告)。

- [ ] **Step 2: header 改 column 布局,加 header-row 与 desc 样式**

在 `.inline-tool-call-header` 规则处,改为 `flex-direction: column` 并新增 `.inline-tool-call-header-row` 与 `.inline-tool-call-desc`。用 design tokens,不硬编码:

```css
.inline-tool-call-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-0-5);
  /* 原有的 width、padding、cursor、border-radius、background 等保持不变 */
}

.inline-tool-call-header-row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  width: 100%;
}

.inline-tool-call-name {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  /* 原有 font-size、color 等保持 */
}

.inline-tool-call-desc {
  font-size: var(--text-2xs);
  color: var(--fill-tertiary);
  padding-left: var(--indent-tool-icon);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 400;
}

/* running tool 分支 description */
.lpv2-tool-desc {
  display: block;
  font-size: var(--text-2xs);
  color: var(--fill-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-top: var(--space-0-5);
}
```

注意:保留 `.inline-tool-call-header` 原有的 `padding`、`background`、`border-radius`、`cursor`、`border` 等属性,只把 `display` 改 column 并加 `gap`。若原规则是 `display: flex`(row),改为上述 column + 拆 row。

- [ ] **Step 3: 嵌套区样式**

在 `.inline-tool-call-body` 规则后,加嵌套区样式:

```css
.inline-tool-call-subtimeline {
  margin: var(--space-1) 0;
  padding-left: var(--nested-timeline-indent);
  padding-block: var(--nested-timeline-padding-block);
  border-left: 2px solid var(--nested-timeline-border);
  max-height: var(--nested-timeline-max-height);
  overflow-y: auto;
}

.inline-tool-call-subtimeline .live-progress-v2 {
  /* 嵌套不重复外层卡片的边框/背景 */
  background: transparent;
  border: none;
  padding: 0;
}

.inline-tool-call-subtimeline-more {
  font-size: var(--text-2xs);
  color: var(--fill-tertiary);
  padding: var(--space-0-5) 0;
  text-align: center;
}
```

- [ ] **Step 4: 确认 token 引用存在**

Run: `grep -n "indent-tool-icon\|--stroke-secondary\|--space-1\b\|--space-0-5\|--text-2xs\|--fill-tertiary" addon/content/chat/react/leadero-tokens.css`
Expected: 所有引用的 primitive token 都已定义。若 `--text-2xs` 或 `--fill-tertiary` 不存在,改用 tokens 文件中已存在的最接近的字号/颜色 token(确认后再用,禁止 fallback 写法)。

- [ ] **Step 5: 构建 + 视觉验证**

Run: `npm run update` (最快,改 React 用)
Expected: 构建成功。在 Zotero 打开聊天,触发一个会派发子 agent 的主 agent 任务,观察:
- 收起态:工具卡片显示"子任务"label + description(灰字小号,第二行)
- 展开态:左侧边框缩进的子工具时间线(默认收起),下方 ArgumentDisplay + ResultDisplay
- 嵌套区不超 300px 高,超出滚动

- [ ] **Step 6: Commit**

```bash
git add addon/content/chat/react/leadero-agent.css
git commit -m "🎨 fix(chat): agent 工具卡片两行 header 与嵌套子时间线样式"
```

---

## Task 15: 全量构建与端到端验证

**Files:** 无(验证任务)

- [ ] **Step 1: 全量类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误。

- [ ] **Step 2: 全量构建**

Run: `npm run rebuild`
Expected: 构建成功,deploy 自动 stop→start Zotero(无需手动关)。

- [ ] **Step 3: 端到端手动验证清单**

在 Zotero 聊天窗触发一个会派发子 agent 的任务(例如让主 agent 用 `agent` 工具派一个子 agent 去检索/总结)。逐项验证:

1. **运行中**:agent 工具卡片显示本地化 label("子任务")+ BrainIcon + description(第二行灰字)+ spinner。
2. **完成后**:卡片头部仍显示 label + description + ✓;卡片**不自动展开**(需手动点开)。
3. **展开**:看到子 agent 工具时间线(左侧边框缩进,子工具卡片默认收起)+ ArgumentDisplay + ResultDisplay(子 agent 最终返回)。
4. **子工具展开**:点开子时间线里某个工具卡片,能看到其参数/结果。
5. **历史回看**:重开对话(或切换会话再切回),已完成 agent 卡片展开仍可见子轨迹(持久化生效)。
6. **失败场景**:构造子 agent 失败(如给子 agent 一个会失败的子任务),卡片显示 failed 样式,展开可见失败前的工具调用。
7. **多步场景**:子 agent 调 >50 个工具时,嵌套区出现滚动条 + "... 还有 N 步"提示,不撑爆外层卡片。
8. **老数据兼容**:打开一个本特性上线前的旧会话(其 agent 工具无 subTimeline),卡片正常渲染(无 description 行、无嵌套区,不报错)。

- [ ] **Step 4: 记录经验(可选)**

若验证中发现新约束或踩坑,按记忆体系写入 `memory/bug-history.md` 或自动加载层。

- [ ] **Step 5: 最终 Commit(若有未提交改动)**

```bash
git add -A
git commit -m "✅ feat(chat): 子 agent 目的显示与轨迹回看完成"
```

---

## Self-Review

**1. Spec coverage**
- 目标1(收起显示目的)→ Task 13 Step 3-4(header 两行 + description)✓
- 目标2(展开回看轨迹)→ Task 13 Step 3(嵌套 subTimeline)+ Task 14 CSS ✓
- 目标3(历史回看持久化)→ Task 8(progressSteps 持久化)+ Task 9(normalizeSteps 透传)✓
- 目标4(不污染 LLM)→ `_subTimeline` UI-only 通道,`data` 仍文本(Task 4)✓
- 目标5(agent 本地化 label+图标)→ Task 10 + Task 11 ✓
- 决策记录全部覆盖 ✓
- 错误处理(失败/空/过大/老数据)→ Task 3 Step 5(失败带 subTimeline)+ Task 13 Step 3(cappedSub 50 上限)+ Task 15 验证 6/7/8 ✓

**2. Placeholder scan**:无 TBD/TODO。所有步骤含完整代码或精确命令。Task 14 Step 2 注明"保留原有属性"——这是基于现有 CSS 未逐行读,执行时需先 grep 确认现有规则再合并(已在 Step 1 给出 grep 命令)。可接受。

**3. Type consistency**:
- `_subTimeline` 字段名在 `ToolExecutionResult`/`AgentAction`/`r`/`buildTimeline timeline item` 一致(下划线前缀,UI-only meta 惯例)
- `subTimeline`(无下划线)在 `ProgressStep`/`DispatchResult`/`progressSteps.map`/`normalizeSteps` 一致(对外数据结构)
- `_subTimeline`(meta)→ `subTimeline`(ProgressStep)的转换点在 `buildTimeline`(`_subTimeline: a._subTimeline`)和 `progressSteps.map`(`subTimeline: t._subTimeline`)与 `normalizeSteps`(`subTimeline: t._subTimeline`),三处一致 ✓
- `defaultAutoExpand` prop 在 `LiveProgressProps`、`LiveToolCard`、嵌套调用三处一致 ✓
- `buildTimeline` 移到 `src/core/agent/buildTimeline.ts`后,`sendMessage.ts` 和 `AgentOrchestrator.ts` 都 import 同一路径 ✓

**4. 待执行时确认的实现细节**(已在相应 task 标注)
- Task 14 Step 4:`--text-2xs`/`--fill-tertiary` token 是否存在(给了 grep 验证步骤)
- Task 11 Step 2:locale watcher 是否在跑(给了手动 gen 命令兜底)
- Task 5:`(result as any)?._subTimeline` 安全提取(handler 返回形状可能多样)

无阻塞性问题,计划可执行。
