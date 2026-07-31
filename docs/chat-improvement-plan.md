# Leadero Chat 系统提升实施方案

**生成日期**: 2026-07-30  
**对照基准**: `docs/plugin-dev-requirement.md`（10 条强制性要求）  
**涉及文件**: 18 个核心文件，预计改动 2000+ 行  
**总周期**: 7-10 个工作日

---

## 一、总体评估结论

| 要求条目 | 涉及问题数 | 严重问题 | 状态 |
|----------|-----------|----------|------|
| 1. 生命周期敬畏与资源洁癖 | 3 | 2 | ⚠️ 部分违规 |
| 2. 宿主容错与版本兼容 | 3 | 1 | ⚠️ 部分违规 |
| 3. 性能克制与资源节俭 | 4 | 1 | ⚠️ 部分违规 |
| 5. 权限最小化与数据沙箱 | 1 | 0 | ✅ 未发现明显违规 |
| 6. 视觉融合与主题响应 | 1 | 0 | ✅ 未发现明显违规 |
| 8. 代码清晰与可演进性 | 2 | 2 | ⚠️ 部分违规 |
| 9. 生产可观测性 | 0 | 0 | ✅ 未发现明显违规 |
| 10. 自动化测试覆盖 | 未评估 | - | ⚠️ 需补充验证 |
| 4. 依赖隔离 | 未涉及 | - | ➖ N/A |
| 7. 热插拔与平滑升级 | 未发现明显违规 | 0 | ✅ 待补充验证 |

**总体判断**: 代码在功能层面已较完善，但在**生命周期状态清理**、**宿主容错降级**、**性能节俭**三个方面存在明确违规风险，需要优先修复。

---

## 二、阶段总览

| 阶段 | 主题 | 周期 | 核心目标 | 对应要求 |
|------|------|------|----------|----------|
| 1 | 宿主稳定性加固 | 1-2 天 | 零残留、零竞态、零静默失败 | 第 1、2、5 条 |
| 2 | 性能与容错优化 | 2-3 天 | 滚动流畅、模式统一、确认明确 | 第 2、3、6 条 |
| 3 | 交互体验完善 | 3-5 天 | 功能可发现、操作可预期、反馈及时 | 第 6、8 条 |
| 4 | 代码质量与可演进性 | 持续 | 职责清晰、类型安全、命名自文档化 | 第 8 条 |

---

## 已修复

以下问题已在代码中修复，文档归档保留供追溯。

#### BUG-4 `onOpenFilePathPicker` 静默失败 [已修复]
- **文件**: `src/react/components/Input/ChatInput.tsx:222-250`
- **修复内容**: bridge 未 ready 时不再直接 return，而是弹出 toast 提示"File picker is not available in this mode"。
- **验证方法**: 在 iframe 未初始化完成时点击 + 按钮，应看到 warning toast。

#### IMP-2 Toolbar 手风琴互斥交互别扭 [已修复]
- **文件**: `src/react/components/Input/Toolbar.tsx:151-153`
- **修复内容**: `toggleSection` 已改为可同时展开多个 section（ Agents / Tools / Templates 互不干扰）。
- **验证方法**: 同时展开 Agents + Tools + Templates，确认互不影响。

#### IMP-3 消息操作按钮不对称 + edit 功能未暴露 [已修复]
- **文件**: `src/react/components/AgentRun/UserRequest.tsx`, `ModelResponse.tsx`
- **修复内容**: 用户消息 hover 已显示 edit 按钮，点击后消息变为可编辑文本框，编辑完成后保存到后端。
- **验证方法**: hover 用户消息 → 点击 edit → 修改内容 → 确认保存。

---

## 三、问题 × 要求映射（按优先级排序）

优先级依据要求文档铁律：**宿主稳定 > 资源节俭 > 生命周期干净 > 宿主容错 > 功能正确性 > 代码可读**

### P0 — 宿主稳定性风险（必须立即修复）

#### BUG-1 新建会话残留执行状态
- **文件**: `src/react/hooks/useSessionManager.ts:631-653`
- **违反要求**: 第 1 条（生命周期敬畏）
- **问题**: `handleNewSession` 只清 `messages` + `activeSession`，以下状态全部残留：
  - `progressStepsAtom`
  - `streamingContentAtom`
  - `isStreamingAtom`
  - `pendingAssistantAtom`
  - `executionStateAtom`
  - `researchStateAtom`
  - `approvalStateAtom`
  - `continuationStateAtom`
  - `undoStateAtom`
  - `bypassModeActiveAtom`
- **影响**: 如果上一个会话执行失败/被取消后直接开新会话，残留状态会导致 UI 卡在"生成中"、PendingAssistantView 错误显示、ApprovalCard / ContinuationCard 幽灵弹出
- **验证方法**: 执行中点击 New Session，观察是否出现残留 UI 元素

#### BUG-2 `selectSession` 存在竞态条件
- **文件**: `src/react/hooks/useSessionManager.ts:761-795`
- **违反要求**: 第 1 条 + 第 8 条（依赖倒置/解耦）
- **问题**: 取消执行是 fire-and-forget，后续立即 `loadSession` + `getMessages`，如果后端 cancel 和 loadSession 有时间差，可能取到中间状态
- **验证方法**: 执行中快速切换会话，检查消息列表是否出现脏数据

#### BUG-3 `handleSendMessage` 长函数职责过多
- **文件**: `src/bridge/handlers/sendMessage.ts:187-488`（300+ 行）
- **违反要求**: 第 8 条（单一抽象层级，嵌套不超过 3 层）
- **问题**: 一个函数做了：空消息校验 → 执行状态检查 → session 同步 → 附件解析（6 种类型）→ 上下文解析 → PDF 结构预提取 → agent 路由 → 执行 → 结果保存 → 元数据警告 → 标题生成
- **影响**: 维护困难，新功能（比如新附件类型）需要改动 300 行的同一个函数

---

### P1 — 宿主容错与资源节俭风险（近期修复）

#### BUG-5 `runningInIframe()` 判断不一致
- **文件**: `src/react/components/Input/useInputAttachments.ts`
- **违反要求**: 第 2 条（宿主容错，模式适配）
- **问题**: `handleDropZoteroItems`（line 212）判断 iframe/legacy 走不同路径，但 `handlePaste`（line 309）和图片粘贴逻辑没有这个判断
- **验证方法**: 分别在 sidebar 和 window 模式下粘贴图片，观察行为是否一致

#### BUG-6 `useAutoScroll` 执行中 rAF 轮询
- **文件**: `src/react/hooks/useAutoScroll.ts:121-143`
- **违反要求**: 第 3 条（性能克制，UI 渲染严格 16ms 以内）
- **问题**: 执行中持续 `requestAnimationFrame` 轮询 scrollHeight，即使内容没变化也在跑。低端机器上可能造成卡顿
- **数据**: rAF 约 60fps，每次 poll 触发 layout 计算（scrollHeight）

#### BUG-7 `selectSession` 无执行中确认
- **文件**: `src/react/hooks/useSessionManager.ts:762-768`
- **违反要求**: 第 5 条（数据安全，防止误操作丢数据）
- **问题**: 执行中切换会话时，静默 cancel + 切换。用户可能以为只是"切过去看看"，结果正在跑的任务没了

---

### P2 — 功能正确性与用户体验（中期改善）

#### IMP-1 首页功能引导不足
- **文件**: `src/react/components/HomePage.tsx`
- **违反要求**: 第 6 条（视觉融合，让用户感知完整功能）
- **问题**: 首页只展示 4 个快捷卡片，但 `/` 命令有 10+ 个。slash hint 只显示一次

#### IMP-4 搜索高亮 2 秒闪现太短
- **文件**: `src/react/hooks/useSessionManager.ts:873`
- **违反要求**: 第 6 条（可用性）
- **问题**: `search-highlight` class 在 2 秒后被移除，长消息阅读时不够用

#### IMP-5 消息分页语义不清
- **文件**: `src/react/components/MessageList/MessageList.tsx:194-214`
- **违反要求**: 第 6 条（UI 语义清晰）
- **问题**: "加载更多"通常是从底部加载，但这里是从顶部插入旧消息，用户容易困惑

---

### P3 — 代码可读性与细节调整（持续改进）

#### ADJ-1 `ChatInput` 附件 chip 类型混排
- **文件**: `src/react/components/Input/ChatInput.tsx:193-334`
- **问题**: quotes / images / zotero items / files / collection / prompt template / bypass mode 全部在同一个 `attachment-preview-area`，样式复用，语义不清

#### ADJ-2 `groupMessagesIntoRuns` 孤立消息无时间戳
- **文件**: `src/react/utils/messageGrouping.ts:61-68`
- **问题**: orphaned assistant 消息的 `showTimestamp` 永远是 `false`

#### ADJ-3 `ChatWindowBridge.sendNotifyToIframe` 类型绕过
- **文件**: `src/ui/chat/ChatWindowBridge.ts:786-789`
- **问题**: `(this as any).sendNotification(event as any, payload)` 破坏类型安全

#### ADJ-4 `ChatInputToolbar` disabled 判断重复
- **文件**: `src/react/components/Input/ChatInputToolbar.tsx:98-99`
- **问题**: CSS class 的 disabled 和 HTML disabled 属性重复计算

---

## 四、分阶段实施方案

### 阶段 1：宿主稳定性加固（P0）

**目标**: 消除宿主崩溃风险，确保状态切换干净，杜绝静默失败  
**周期**: 1-2 天  
**负责人建议**: 1 人

#### 任务 1.1 新建会话完整清理执行状态

**文件**: `src/react/hooks/useSessionManager.ts`  
**函数**: `handleNewSession`（当前 line 631-653）

**改动要点**:
```typescript
const handleNewSession = async () => {
  // ... 现有逻辑 ...
  
  // 新增：完整清理所有执行相关状态
  const store = getStore();
  store.set(progressStepsAtom, []);
  store.set(streamingContentAtom, "");
  store.set(isStreamingAtom, false);
  store.set(pendingAssistantAtom, null);
  store.set(executionStateAtom, "idle");
  store.set(researchStateAtom, null);
  store.set(researchProgressAtom, { version: 0, phaseEvents: [], latestDetail: "", stage: "", dimensions: [], sections: [], toolCallCount: 0 });
  store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
  store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
  store.set(undoStateAtom, { depth: 0, description: null });
  store.set(bypassModeActiveAtom, false);
};
```

**验收标准**:
- 执行中点击 New Session → 无残留 UI 元素（ApprovalCard / ContinuationCard / PendingAssistantView 全部消失）
- 新会话创建成功，输入框可用

---

#### 任务 1.2 `selectSession` 竞态条件修复

**文件**: `src/react/hooks/useSessionManager.ts`  
**函数**: `handleSelectSession`（当前 line 761-795）

**方案 A（推荐，稳妥）**:
```typescript
const handleSelectSession = async (id: string) => {
  if (isExecuting) {
    // 先取消，等待确认或超时
    sendToBackend("cancelExecution");
    sendToBackend("researchCancel");
    
    // 等待 execution_cancelled 事件或 500ms 超时
    await new Promise(resolve => setTimeout(resolve, 500));
    
    // 清理本地状态
    const store = getStore();
    store.set(isExecutingAtom, false);
    store.set(executionStateAtom, "idle");
    store.set(progressStepsAtom, []);
    // ... 其他清理
  }
  
  setActiveSession(id);
  sendToBackend("loadSession", { sessionId: id });
  try {
    const msgs = await api.chat.getMessages(id);
    if (getStore().get(activeSessionIdAtom) === id) {
      setMessages(msgs);
    }
  } catch {
    // 错误处理
  }
};
```

**方案 B（更健壮，需要后端配合）**:
- 监听 `execution_cancelled` 事件，收到后再 `loadSession`
- 如果 2 秒内没收到，强制 `loadSession`

**验收标准**:
- 执行中快速切换会话 → 消息列表干净，无脏数据
- 切换后新会话消息正确显示

---

#### 任务 1.3 `onOpenFilePathPicker` 失败提示

**文件**: `src/react/components/Input/ChatInput.tsx`  
**函数**: `onOpenFilePathPicker`（当前 line 222-250）

**改动要点**:
```typescript
const onOpenFilePathPicker = useCallback(async () => {
  const datasource = (window as any)?.leaderoAPI?.datasource;
  if (!datasource?.pickFile) {
    addToast({ 
      message: getString("chat-file-picker-unavailable") || "File picker is not available in this mode", 
      severity: "warning" 
    });
    return;
  }
  // ... 现有逻辑
}, [attachments, addToast]);
```

**验收标准**:
- 未初始化时点击 `+` 按钮 → 看到 toast 提示"功能暂不可用"
- 初始化完成后点击 `+` 按钮 → 正常打开文件选择器

---

### 阶段 2：性能与容错优化（P1）

**目标**: 提升滚动流畅度，统一模式行为，增加关键确认  
**周期**: 2-3 天  
**依赖**: 阶段 1 完成

#### 任务 2.1 `runningInIframe()` 判断统一

**文件**: `src/react/components/Input/useInputAttachments.ts`  
**函数**: `handlePaste`（当前 line 309-360）

**改动要点**:
```typescript
const handlePaste = (e: React.ClipboardEvent) => {
  const items = e.clipboardData?.items;
  if (!items) return;

  // 统一模式判断
  const isIframe = runningInIframe();
  
  // ... 现有图片处理逻辑 ...
  
  // 如果是 iframe 模式且粘贴了非图片内容，可做额外处理
  if (!imageItems.length && isIframe) {
    // iframe 下可做 text/plain 特殊处理
  }
  
  // ... 其余逻辑保持不变 ...
};
```

**验收标准**:
- sidebar 模式下粘贴图片 → 正常读取并显示预览
- window 模式下粘贴图片 → 正常读取并显示预览
- 两种模式下行为一致

---

#### 任务 2.2 `useAutoScroll` 执行中 rAF 轮询优化

**文件**: `src/react/hooks/useAutoScroll.ts`  
**函数**: 执行中轮询逻辑（当前 line 121-143）

**方案 A（推荐，用 ResizeObserver）**:
```typescript
useEffect(() => {
  if (!isExecuting) return;
  
  const el = containerRef.current;
  if (!el) return;

  let rafId: number;
  let lastScrollTime = 0;
  const SCROLL_THROTTLE_MS = 100;

  // 用 ResizeObserver 监听内容高度变化
  const resizeObserver = new ResizeObserver(() => {
    if (!userScrolledRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    prevScrollHeightRef.current = el.scrollHeight;
  });
  
  resizeObserver.observe(el);
  
  // 保留 rAF 作为 fallback（处理非高度变化但需要滚动的场景）
  const track = (now: number) => {
    const el = containerRef.current;
    if (el) {
      prevScrollHeightRef.current = el.scrollHeight;
      if (!userScrolledRef.current && now - lastScrollTime >= SCROLL_THROTTLE_MS) {
        lastScrollTime = now;
        el.scrollTop = el.scrollHeight;
      }
    }
    rafId = requestAnimationFrame(track);
  };
  rafId = requestAnimationFrame(track);

  return () => {
    cancelAnimationFrame(rafId);
    resizeObserver.disconnect();
  };
}, [isExecuting]);
```

**方案 B（更激进，完全取消 rAF）**:
- 仅在 `messages` 或 `streamingContent` 变化时滚动
- 用 `useEffect` 监听这些 atom 变化

**验收标准**:
- 执行中滚动流畅，无卡顿（可用 Chrome DevTools Performance 验证 rAF 回调次数）
- 新内容出现时自动滚动到底部

---

#### 任务 2.3 `selectSession` 执行中确认弹窗

**文件**: `src/react/hooks/useSessionManager.ts`  
**函数**: `handleSelectSession`（当前 line 761-795）

**改动要点**:
```typescript
const handleSelectSession = async (id: string) => {
  // 执行中切换会话 → 确认弹窗
  if (isExecuting) {
    const confirmed = await showConfirm({
      title: getString("chat-switch-session-confirm-title"),
      message: getString("chat-switch-session-confirm-message"),
      confirmLabel: getString("chat-switch-session-confirm-ok"),
      cancelLabel: getString("chat-switch-session-confirm-cancel"),
    });
    if (!confirmed) return;
    
    sendToBackend("cancelExecution");
    sendToBackend("researchCancel");
    
    // 等待清理完成
    await new Promise(resolve => setTimeout(resolve, 300));
    
    // 清理状态
    const store = getStore();
    store.set(isExecutingAtom, false);
    store.set(executionStateAtom, "idle");
    store.set(progressStepsAtom, []);
    // ... 其他清理
  }
  
  setActiveSession(id);
  sendToBackend("loadSession", { sessionId: id });
  // ... 其余逻辑
};
```

**验收标准**:
- 执行中点击另一个会话 → 弹出确认框
- 点击"取消" → 留在当前会话，执行继续
- 点击"确认" → 取消执行，切换到新会话

---

#### 任务 2.4 `MessageList` 条件渲染优化

**文件**: `src/react/components/MessageList/MessageList.tsx`  
**位置**: line 262

**改动要点**:
```tsx
// 当前：
{!isExecuting && <PendingAssistantView />}

// 改为：
{!isExecuting && pending && <PendingAssistantView />}
```

**验收标准**:
- 非执行状态且无 pending 数据 → 不渲染 PendingAssistantView
- 执行结束到 reloadMessages 之间 → 正常显示占位

---

### 阶段 3：交互体验完善（P2）

**目标**: 功能可发现、操作可预期、反馈及时  
**周期**: 3-5 天  
**依赖**: 阶段 1、2 完成

#### 任务 3.1 首页功能引导增强

**文件**: `src/react/components/HomePage.tsx`

**方案 A（增加卡片）**:
- 增加 `/research`、`/grill`、`/undo`、`/compact`、`/context` 的快捷卡片
- 卡片数量控制在 6-8 个，超出部分可横向滚动

**方案 B（命令面板入口，推荐）**:
```tsx
// 在动作卡片下方增加一个固定入口
<div className="leadero-homepage-commands">
  <div className="leadero-command-panel-trigger" onClick={openCommandPalette}>
    <SearchIcon size={ICON.base} />
    <span>{getString("homepage-command-panel")}</span>
    <kbd>Ctrl+K</kbd>
  </div>
</div>
```

**验收标准**:
- 新用户首次使用能看到 `/research`、`/grill` 入口
- 点击命令面板可看到所有可用命令

---

#### 任务 3.2 Toolbar 手风琴改进

**文件**: `src/react/components/Input/Toolbar.tsx`  
**函数**: `toggleSection`（当前 line 151-153）

**改动要点**:
```typescript
// 当前：互斥展开
const toggleSection = useCallback((section: AccordionSection) => {
  setExpandedSection((prev) => prev === section ? prev : section);
}, []);

// 改为：可同时展开多个
const toggleSection = useCallback((section: AccordionSection) => {
  setExpandedSection((prev) => 
    prev.includes(section) 
      ? prev.filter(s => s !== section) 
      : [...prev, section]
  );
}, []);
```

**验收标准**:
- 可同时展开 Agents + Tools + Templates
- 或者 Agents 区域始终可见，不随其他区域收起

---

#### 任务 3.3 消息 edit 按钮

**文件**: `src/react/components/AgentRun/UserRequest.tsx`  
**函数**: `UserRequestActions`

**改动要点**:
```tsx
export function UserRequestActions({ message, onAction }: UserRequestActionsProps) {
  return (
    <div className="leadero-user-request-actions" role="toolbar" aria-label="Message actions">
      <Button
        variant="ghost"
        className="action-btn"
        tooltip={getString("chat-action-copy-markdown")}
        ariaLabel={getString("chat-action-copy-markdown")}
        icon={<CopyIcon size={ICON.sm} />}
        onClick={() => onAction(message.id, "copy")}
      />
      {/* 新增：编辑按钮（仅用户消息显示） */}
      <Button
        variant="ghost"
        className="action-btn"
        tooltip={getString("chat-action-edit")}
        ariaLabel={getString("chat-action-edit")}
        icon={<EditIcon size={ICON.sm} />}
        onClick={() => onAction(message.id, "edit")}
      />
    </div>
  );
}
```

**配套改动**:
- `ChatPane.tsx` 的 `onMessageAction` 增加 `edit` case
- `useSessionManager.ts` 的 `handleEditMessage` 已有实现，需增加 inline edit UI

**验收标准**:
- 用户消息 hover 显示 edit 按钮
- 点击 edit → 消息变为可编辑文本框
- 编辑完成后保存到后端

---

#### 任务 3.4 搜索高亮延长

**文件**: `src/react/hooks/useSessionManager.ts`  
**函数**: `handleSearchNavigate`（当前 line 869-876）

**改动要点**:
```typescript
const handleSearchNavigate = (messageId: string) => {
  // 清除之前的高亮
  const prev = document.querySelector('.search-highlight');
  prev?.classList.remove('search-highlight');
  
  const el = document.querySelector(`[data-message-id="${messageId}"]`);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("search-highlight");
    // 不清除高亮，让用户手动跳到下一个匹配时清除
  }
};
```

**验收标准**:
- 搜索匹配高亮持续显示，直到用户跳到下一个匹配
- 关闭搜索时所有高亮清除

---

#### 任务 3.5 消息分页语义改进

**文件**: `src/react/components/MessageList/MessageList.tsx`  
**位置**: line 194-214

**改动要点**:
```tsx
<div className="leadero-load-more" ...>
  {getString('chat-load-earlier', { count: runs.length - visibleCount })}
</div>
```

**验收标准**:
- 文案从"加载更多"改为"加载更早的消息"
- 顶部显示时间戳提示（如"2024 年 1 月"）

---

### 阶段 4：代码质量与可演进性（P3）

**目标**: 职责清晰、类型安全、命名自文档化  
**周期**: 持续进行，不占用专门排期  
**原则**: 遵循第 8 条"代码清晰与可演进性"

#### 任务 4.1 `sendMessage` 函数拆分

**文件**: `src/bridge/handlers/sendMessage.ts`  
**当前**: `handleSendMessage` 300+ 行

**拆分方案**:
```
handleSendMessage (主流程，80 行)
├── validateMessage(content, attachments)
├── checkExecutionStatus(sid)
├── ensureSessionPersisted()
├── saveUserMessage(...)
├── resolveSessionContext(session, sid) → sessionContext
├── parseAttachments(attachments, content) → enrichedContent + agentImages
├── resolveAgentRouting(...) → routedConfig
├── executeAgent(...)
└── saveAssistantResult(...)
```

**验收标准**:
- 每个子函数不超过 50 行
- 单一职责，命名自文档化

---

#### 任务 4.2 Attachment Chip 类型区分

**文件**: `src/react/components/Input/ChatInput.tsx`  
**位置**: line 193-334

**改动要点**:
```tsx
// prompt template chip — 虚线边框 + 星标
<div className="attachment-chip prompt-chip">
  <SparklesIcon size={ICON.xs} />
  <span>{activeTemplate.name}</span>
</div>

// bypass mode chip — 红色警示
<div className="attachment-chip bypass-chip warning">
  <WarningIcon size={ICON.xs} />
  <span>{getString("bypass-mode-label")}</span>
</div>

// quotes / images / items / files — 保持现有样式
```

**验收标准**:
- 视觉上一眼可区分 prompt template 和 bypass mode
- bypass chip 有足够警示性（不刺眼但明确）

---

#### 任务 4.3 孤立消息时间戳

**文件**: `src/react/utils/messageGrouping.ts`  
**函数**: `groupMessagesIntoRuns`

**改动要点**:
```typescript
// orphaned assistant 消息
if (currentRun.userMessage === null && currentRun.assistantMessages.length > 0) {
  const prevTs = runs.length > 0 ? runTimestamp(runs[runs.length - 1]) : 0;
  const currTs = runTimestamp(currentRun);
  currentRun.showTimestamp = (currTs - prevTs) >= TIMESTAMP_GAP_MS;
}
```

**验收标准**:
- 孤立 assistant 消息与前一条消息间隔 > 5 分钟时显示时间戳

---

#### 任务 4.4 `sendNotifyToIframe` 类型修复

**文件**: `src/ui/chat/ChatWindowBridge.ts`  
**位置**: line 786-789

**改动要点**:
```typescript
// 方案 A：扩展 sendNotification 的 channel 类型
private sendNotification(channel: "progress" | "stream" | "pref" | "toast", event: any): void {
  // ...
}

// 方案 B（推荐）：增加专门方法
sendNotifyToIframe(event: string, payload: any): void {
  if (this.iframeWin) {
    try {
      this.iframeWin.postMessage(
        { type: "leadero-notify", event, payload: replaceUndefined(payload) },
        "*"
      );
    } catch {
      /* iframe may be destroyed */
    }
  }
}
```

**验收标准**:
- TypeScript 编译无 `as any` 警告
- 功能与之前一致

---

#### 任务 4.5 `ChatInputToolbar` disabled 清理

**文件**: `src/react/components/Input/ChatInputToolbar.tsx`  
**位置**: line 98-99

**改动要点**:
```tsx
const isUndoDisabled = undoing || undoState.depth === 0;

<button
  className={`attachment-btn${isUndoDisabled ? ' disabled' : ''}`}
  disabled={isUndoDisabled}
  // ...
>
```

**验收标准**:
- 逻辑等价，无重复计算
- 代码更简洁

---

## 五、验收总览

| 阶段 | 验收项数 | 核心验收标准 |
|------|----------|--------------|
| 1 | 2 | 零残留、零竞态 |
| 2 | 4 | 模式统一、滚动流畅、有确认、渲染优化 |
| 3 | 3 | 功能可发现、操作可预期、反馈及时 |
| 4 | 5 | 类型安全、职责清晰、命名自文档化 |

**总验收项**: 14 项

---

## 六、关键指标与验收标准

| 指标 | 当前 | 目标 |
|------|------|------|
| 执行状态残留 bug 复现率 | 100%（必现） | 0% |
| `selectSession` 竞态触发率 | 高频（执行中切换时） | 0% |
| 静默失败场景数 | 2+ | 0 |
| rAF 轮询回调/秒（执行中） | ~60 次 | ≤10 次 |
| 首页可发现的高级功能数 | 4 个 | ≥8 个 |
| TypeScript `as any` 数量（chat 相关） | ~10 处 | ≤2 处 |
| 消息操作按钮完整度 | 50%（缺 edit/delete） | 100% |

---

## 七、风险与回退策略

| 风险 | 概率 | 影响 | 回退策略 |
|------|------|------|----------|
| 阶段 1 状态清理不全导致 UI 异常 | 中 | 高 | 保留旧逻辑作为 fallback，新逻辑开关控制 |
| 阶段 2 ResizeObserver 兼容性 | 低 | 中 | iframe 宿主可能不支持，降级为 rAF 轮询 |
| 阶段 3 inline edit 与后端协议不匹配 | 中 | 中 | 先做前端 UI，后端能力已就绪，接口对齐 |
| 阶段 4 拆分函数影响性能 | 低 | 低 | 函数拆分不改变逻辑，性能影响可忽略 |

---

## 八、下一步行动

**立即开始（本周）**: 阶段 1 的 3 个任务（1.1、1.2、1.3）。这些是宿主稳定性风险，最符合铁律"宿主稳定 > 一切"。

**可以并行**: 阶段 2 的性能优化（2.2）可以和阶段 1 同时做，不互相依赖。

**可以延后**: 阶段 3 的用户体验改善属于"功能优雅度"，按铁律应在稳定性问题解决后才考虑。

**持续进行**: 阶段 4 的代码质量调整可以在日常开发中逐步改进，不需要专门排期。

---

## 附录：涉及文件清单

### React UI 层
- `src/react/components/Input/ChatInput.tsx`
- `src/react/components/Input/ChatInputToolbar.tsx`
- `src/react/components/Input/Toolbar.tsx`
- `src/react/components/Input/SlashMenu.tsx`
- `src/react/components/Input/useInputAttachments.ts`
- `src/react/components/Input/useInputSend.ts`
- `src/react/components/Input/useInputKeyboard.ts`
- `src/react/components/HomePage.tsx`
- `src/react/components/MessageList/MessageList.tsx`
- `src/react/components/AgentRun/AgentRunView.tsx`
- `src/react/components/AgentRun/ModelResponse.tsx`
- `src/react/components/AgentRun/UserRequest.tsx`
- `src/react/components/AgentRun/PendingAssistantView.tsx`
- `src/react/components/Agent/LiveProgress.tsx`
- `src/react/components/Sidebar/ChatPane.tsx`
- `src/react/components/Sidebar/ChatSidebar.tsx`

### Hooks & State
- `src/react/hooks/useSessionManager.ts`
- `src/react/hooks/useProgressEvents.ts`
- `src/react/hooks/useAutoScroll.ts`
- `src/react/hooks/useInputHistory.ts`
- `src/react/atoms/chat.ts`
- `src/react/atoms/messageUIState.ts`
- `src/react/atoms/sidebar.ts`
- `src/react/atoms/search.ts`
- `src/react/atoms/agent.ts`
- `src/react/atoms/research.ts`

### Core & Bridge
- `src/bridge/handlers/sendMessage.ts`
- `src/ui/chat/ChatWindowBridge.ts`
- `src/types/chat.ts`
- `src/react/utils/messageGrouping.ts`
