# 流式叙事流 UI 设计

日期：2026-06-27
状态：草案（待用户审阅）

## 背景

对话窗口（iframe 聊天）在 AI 回复过程中的 UI 有两个核心问题：

1. **流式期间看不到过程**：`StreamingMessage.tsx:18` 只渲染单一字符串 `streamingContentAtom` + 闪烁光标。agent 多轮迭代时（特别是 reader-copilot 频繁调工具），用户盯着空白等十几秒不知道 AI 在干嘛
2. **完成后结构割裂**：`ModelResponse` 把 timeline（思考+工具调用）放上方、正文放下方，两块独立。`buildTimeline`（`sendMessage.ts:18-47`）虽然按时间顺序交叉排列，但与正文分离，破坏"思考→工具→正文"的因果链

**关键发现**——架构已为叙事流打好大部分基础：
- 流式期间：`progressStepsAtom`（`atoms/chat.ts:41`）已是按时间顺序的实时步骤数组；`RunStatusIndicator.tsx:18-22` 已经在同时消费 `progressStepsAtom` + `streamingContentAtom` + `isStreamingAtom`——**三个 atom 都接上了**
- **LiveProgress 组件已经支持 thinking/tool/system 三类 step**（`LiveProgress.tsx:118-165`），已完成工具用 `LiveToolCard`（复用 InlineToolCall 样式 + ArgumentDisplay + ResultDisplay），pending 工具有 spinner——**已完成工具的展开卡片完全工作**
- 流式通道齐：`onStream`（`sendMessage.ts:168`）、`onIteration`（`:165`）等已在实时推送
- 完成后：`buildTimeline` 输出的 `metadata.timeline` 与 `progressStepsAtom` 内容等价但字段名略有差异

**LiveProgress 当前问题**（要解决的）：
1. thinking 步骤是 60 字 truncate + shimmer-text（不可读），应改为可展开（前 2 行 + "展开更多"）
2. 有"运行中/完成"header（叙事流不需要）
3. LiveProgress 和 StreamingMessage 是两个独立容器（视觉割裂）

核心改动 = **演化 LiveProgress 成叙事流 + 统一完成后渲染到同一组件**。复用现有 `LiveToolCard` / `ArgumentDisplay` / `ResultDisplay` / `ToolIconMap`，不重造轮子。

## 目标

把"推理过程"和"最终回复"融合成一条按时间顺序排列的叙事流：
- 流式期间实时追加显示（思考 → 工具 → 思考 → 工具 → 正文），不再只显示光标
- 完成后保持原样，无需切换视图
- 过程与结果一体，因果链清晰

## 设计决策

| 决策点 | 选择 | 理由 |
|---|---|---|
| 流式期数据源 | `progressStepsAtom` + `streamingContentAtom` 组合，由演化后的 LiveProgress 统一渲染 | RunStatusIndicator 已在消费三个 atom；LiveProgress 已支持 thinking/tool/system |
| 完成后数据统一 | `buildTimeline` 输出对齐 `ProgressStep` 字段名 | 流式期与完成后用同一组件（LiveProgress），避免双轨 |
| 主组件策略 | **演化 LiveProgress**（不新建 NarrativeStream） | LiveProgress 已实现 80%，复用 LiveToolCard / ArgumentDisplay / ResultDisplay / ToolIconMap；遵循 CLAUDE.md 反对过度工程 |
| 思考片段默认展开 | 前 2 行 + "展开更多" | 学术场景思考很长，全展开会推挤正文；替换当前 60 字 truncate shimmer |
| LiveProgress header（"运行中/完成"） | 去掉 | 叙事流不需要状态标签，让步骤本身说话 |
| 多轮迭代分隔符 | 不加 | 让流自然过渡，分隔符破坏"流"感 |
| 正文前"最终回复"标记 | 不加，留 `var(--space-4)` 间距 | 减少视觉噪音 |
| 流式期 streaming 文本 | 由 LiveProgress 末尾子段接管（替换 StreamingMessage 职责） | 一条流，不再双容器 |
| Legacy 模式（无 timeline 的普通对话） | 保留现有单正文渲染 | 不强行套叙事流，YAGNI |
| 老消息兼容 | 懒迁移（读取时转换为 `progressSteps`） | 不批量改 DB，安全可回滚 |

## 改动清单

### ① 数据结构统一：`ProgressStep` 加字段

**`src/react/atoms/chat.ts:33-40`** —— `ProgressStep` 补充字段：

```ts
export interface ProgressStep {
  type: 'thinking' | 'tool' | 'system';
  content: string;
  name?: string;
  success?: boolean;
  args?: string;
  result?: string;
  status?: 'running' | 'done' | 'error';   // 新增：流式期间状态
  iteration?: number;                       // 新增：第几轮迭代（可选展示）
}
```

**`src/bridge/handlers/sendMessage.ts:18-47`** —— `buildTimeline` 输出对齐字段名：
- `{ type: 'tool', arguments, ... }` → `{ type: 'tool', args, status: success ? 'done' : 'error', ... }`

### ② 演化 LiveProgress（核心改动）

**修改**：`src/react/components/Agent/LiveProgress.tsx`

LiveProgress 接收新 props：
```ts
export interface LiveProgressProps {
  steps: ProgressStep[];
  streamingText?: string;     // 新增：流式正文（替换 StreamingMessage 职责）
  isStreaming?: boolean;      // 新增
  showHeader?: boolean;       // 新增：默认 false（叙事流模式无 header）
}
```

改动点：
- **thinking 步骤**：从 60 字 truncate + shimmer 改为完整 content 显示，CSS 控制默认折叠 2 行 + "展开更多"按钮
- **header**：默认不渲染（保留 prop 兼容未来需要）
- **末尾新增 streamingText 段**：当 `isStreaming || streamingText` 时，渲染 markdown + 闪烁光标（沿用 StreamingMessage 的 MarkdownRenderer 逻辑）

### ③ RunStatusIndicator 改为单容器

**修改**：`src/react/components/AgentRun/RunStatusIndicator.tsx:24-46`

从双容器（LiveProgress + StreamingMessage 独立）改为单一 LiveProgress：
```tsx
{hasProgress && (
  <LiveProgress
    steps={progressSteps}
    streamingText={streamingContent}
    isStreaming={isStreaming}
  />
)}
{hasStream && !hasProgress && <StreamingMessage />}  {/* 兼容：纯文本流无 progress */}
{!hasProgress && !hasStream && <ShimmerFallback />}
```

实际实施时考虑：纯文本流（无工具调用）场景下仍需渲染 streamingText——所以 LiveProgress 应支持 `steps=[]` 时只渲染 streamingText 段。

### ④ 删除 StreamingMessage

**删除**：`src/react/components/AgentRun/StreamingMessage.tsx`

前提：RunStatusIndicator 改为统一通过 LiveProgress 渲染 streamingText。删除前确认零引用。

### ⑤ ModelResponse 统一渲染

**修改**：`src/react/components/AgentRun/ModelResponse.tsx`

从三路径（timeline+content / 仅 timeline / legacy）改为**统一路径**：
- 取 `message.metadata.progressSteps`（懒迁移 from `timeline` / `thinkingSteps`）
- 取 `message.content` 作为正文
- 渲染：
  ```tsx
  <div className="leadero-model-response">
    <LiveProgress
      steps={normalizedSteps}
      streamingText={message.content}
      isStreaming={false}
    />
    {renderTokenFooter(message, sessionId)}
  </div>
  ```
- 复用现有 token / actions 行

**懒迁移函数**：
```ts
function normalizeSteps(message: ChatMessage): ProgressStep[] {
  if (message.metadata?.progressSteps) return message.metadata.progressSteps;
  if (message.metadata?.timeline) {
    return message.metadata.timeline.map((t: any) => ({
      type: t.type,
      content: t.content || '',
      name: t.name,
      args: t.arguments,
      result: t.result,
      success: t.success,
      status: t.success ? 'done' : 'error',
    }));
  }
  // 更老的消息（thinkingSteps + toolCalls 数组）
  if (message.metadata?.thinkingSteps || message.metadata?.toolCalls) {
    const steps: ProgressStep[] = [];
    for (const t of message.metadata.thinkingSteps ?? []) {
      steps.push({ type: 'thinking', content: t });
    }
    for (const c of message.metadata.toolCalls ?? []) {
      steps.push({
        type: 'tool', content: c.name, name: c.name,
        args: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments),
        result: c.result, success: c.success,
        status: c.success ? 'done' : 'error',
      });
    }
    return steps;
  }
  return [];
}
```

**不批量改 DB**——`api.chat.addMessage` 时按新格式写 `metadata.progressSteps`，老消息自然淘汰。

### ⑥ 删除 Timeline.tsx / Thinking.tsx / ToolCallDisplay.tsx

**删除**（实施时确认零引用后）：
- `src/react/components/AgentRun/Timeline.tsx`（TimelineView 部分）
- `src/react/components/AgentRun/Thinking.tsx` 的 `ThinkingPartView`（ThinkingChip 如果 LiveProgress 不用也删）
- `src/react/components/AgentRun/ToolCallDisplay/ToolCallDisplay.tsx`

**保留**（LiveProgress 在用）：
- `ToolCallDisplay/ArgumentDisplay.tsx`
- `ToolCallDisplay/ResultDisplay.tsx`
- `ToolCallDisplay/ToolIconMap.ts`
- `ToolCallDisplay/ToolCallItem.tsx`（如果还有别处用）

### ⑦ sendMessage：写入新字段

**`src/bridge/handlers/sendMessage.ts:409-421` + `:540-553`** —— `addMessage` 时：
- 用 `result.actions` + `result.thinkingSteps` 构建 `progressSteps`（不再调 `buildTimeline`，或保留 `buildTimeline` 但改返回字段名）
- 写入 `metadata.progressSteps`（同时保留 `timeline` 字段做兼容，下一步 deprecate）

### ⑧ CSS 精简

**`addon/content/chat/react/leadero-agent.css` + `leadero-timeline.css`** —— 精简：
- 删除 `streaming-message` / `streaming-cursor` 旧规则（StreamingMessage 已删）
- 删除 `live-progress-v2-header` / `live-progress-v2-spinner` 相关 header 样式（如果 header 默认不渲染）
- 修改 `.live-progress-v2-step.thinking` 样式：从 shimmer-text 改为正常文本 + 2 行折叠 + fade
- 删除 `leadero-thinking-chip` / `leadero-thinking-part` 旧规则（如果 Thinking.tsx 删除后无用）
- 保留 `inline-tool-call` / `inline-tool-call-header` 等（LiveToolCard 仍在用）
- **全用 design tokens，禁止硬编码颜色**（遵循 CLAUDE.md）

## 验证方法

1. `npx tsc --noEmit` 类型通过
2. 新对话测试（agent 多轮迭代场景）：
   - 发送需要调工具的提问（如"总结当前 PDF"）
   - 流式期间能看到思考片段、工具调用 running 状态
   - 完成后无视觉切换，正文紧接最后一个工具调用
3. 思考片段默认显示 2 行，点击展开看完整
4. 工具调用卡片点击可展开参数 + 结果
5. 历史消息加载：
   - 含 `metadata.timeline` 的老消息正常显示（懒迁移）
   - 含 `metadata.thinkingSteps` 的更老消息正常显示
6. Legacy 模式（普通单轮对话无工具调用）：仅显示正文，无 timeline 区块
7. 三语言切换：UI 文案（"展开更多"、工具状态等）无裸 id
8. iframe + Legacy 双模式都验证

## 风险评估

- **风险等级**：中（UI 重构 + 数据结构变更，但数据通道已就绪）
- **流式性能**：长 agent 任务（20+ 步）下每次 `progressStepsAtom` 更新触发整个流重渲染。缓解：`React.memo` 拆分每个 step 组件，只重渲染变化的步骤
- **历史消息兼容**：懒迁移必须覆盖所有旧数据形态。实施时需要在测试库取样，确认 `metadata.timeline` / `metadata.thinkingSteps` / 裸 `actions` 等都能正确转换
- **i18n**：新组件如引入"展开更多"、"运行中"等文案，必须三层同步（FTL + `i10n.d.ts` + `LOCALE_KEYS`）
- **回归点**：iframe 和 Legacy 双模式都要正常；流式光标动画不丢
- **删除旧组件**：必须先确认零引用，否则构建报错

## 不在范围内

- 不改 `progressStepsAtom` 的事件源（`useProgressEvents` 监听逻辑不动）
- 不改 agent 引擎 / Vercel AI SDK 的流式协议
- 不重构 `pendingAssistantAtom` 的桥接逻辑（避免 execution_end 到 reload 之间的闪屏）
- 不引入虚拟滚动（`React.memo` + 分割渲染足够，YAGNI）
- 不改 Legacy 模式（侧边栏）的非 agent 渲染路径
