# User Behavior Acceptance Test Design

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 设计基于用户行为的验收测试，验证 Leadero 插件在真实 Zotero 环境下的用户可观察行为，捕获回归缺陷。

**Architecture:** 按功能模块组织测试文件，每个文件独立运行。通过 Zotero DB 查询、Bridge 事件拦截、偏好设置读写等可观察结果验证行为正确性。AI 调用通过 `globalThis.__LEADERO_MOCK_AI__` 预设响应 mock。

**Tech Stack:** TypeScript + zotero-plugin test (真实 Zotero 环境) + Mocha + Chai + existing helpers

---

## 设计原则

### 黑盒为主、白盒辅助

测试不验证内部实现细节（函数是否存在、模块是否 import），而是验证**用户可观察的结果**：

- Zotero DB 中有正确的记录（`leadero_chat_messages`、`leadero_chat_sessions` 等）
- Zotero item 被正确创建/修改/删除（`isNote()`、`parentID`、`getField()`）
- 偏好设置被正确读写（`Zotero.Prefs.get/set`）
- Bridge 事件被触发并携带正确数据

白盒辅助：允许检查 DB schema 存在性、mock 拦截结果、内部状态计数等，用于快速定位问题。

### 与现有测试的关系

- 现有测试（`tests/unit/`、`tests/e2e/`、`tests/integration/`）保留，作为内部结构验证的补充
- 新测试放在 `tests/acceptance/`，专注用户行为验证
- 共享现有 helpers：`ai-response-mock.ts`、`zotero-test-env.ts`、`mockBridgeContext.ts`
- `zotero-plugin.config.ts` 的 `test.entries` 追加 `tests/acceptance`

### AI 调用 Mock 策略

所有 AI 调用使用 `globalThis.__LEADERO_MOCK_AI__` 拦截（在 `AIProviderRegistry.execute()` 入口）。

Mock 预设：
- `chat_simple`：固定文本回复 + usage 元数据
- `chat_empty`：空字符串回复（测试空响应处理）
- `chat_timeout`：模拟网络超时（测试错误恢复）
- `tool_createNote`：模拟 createNote 工具调用（测试笔记创建链路）
- `tool_search`：模拟 searchLibrary 工具调用（测试上下文注入）

### 测试数据隔离

- 每个测试文件创建独立 session_id（使用 `test-{file}-{timestamp}` 格式）
- 使用 `_leadero_acceptance_test` tag 标记所有创建的 Zotero item
- after 钩子中按 tag 清理所有测试数据
- 不依赖其他测试的副作用，每个文件可独立运行

---

## 模块 1：Chat & Message Persistence

**文件:** `tests/acceptance/chat-message.test.ts`

**验证用户发消息后，对话数据正确落库。**

### 场景 1.1：发送单条消息

**用户行为：** 打开聊天，输入"总结这篇文献"，发送。

**前置条件：** 已配置 provider（API key in prefs），选中一个 Zotero item。

**验证：**
- `leadero_chat_sessions` 表有 1 条记录
- `leadero_chat_messages` 表有 2 条记录（role 分别为 `user` 和 `assistant`）
- user 消息的 `content` 等于输入文本
- assistant 消息的 `content` 不为空（来自 mock 回复）
- `session_id` 关联：两条消息的 `session_id` 等于 session 记录的 `id`
- `timestamp` 字段为正整数

### 场景 1.2：多轮对话上下文保持

**用户行为：** 连续发送 3 条消息，AI 每次回复。

**前置条件：** 同上。

**验证：**
- 只有 1 个 session（不因多轮创建新 session）
- 6 条消息，交替 user/assistant
- 时间戳递增
- 每轮 assistant 回复内容不为空

### 场景 1.3：AI 返回空内容

**用户行为：** 发送消息，AI mock 返回空字符串。

**验证：**
- 不抛异常
- assistant 消息 `content` 为空字符串
- session 仍存在（`message_count` ≥ 1）

### 场景 1.4：AI 超时

**用户行为：** 发送消息，AI mock 模拟超时错误。

**验证：**
- 不崩溃
- session 记录存在
- 消息数 ≥ 1（user 消息已落库）
- session 状态正常（未标记为 error，因为这是 AI 超时而非致命错误）

### 场景 1.5：消息元数据包含 timeline

**用户行为：** 发送消息，AI mock 返回带 tool 调用的响应。

**验证：**
- assistant 消息的 `metadata` 字段不为空
- metadata 包含 action/step 信息（结构由 mock 控制）

---

## 模块 2：Provider Configuration

**文件:** `tests/acceptance/provider-config.test.ts`

**验证 provider 配置生效后，AI 调用走正确路径。**

### 场景 2.1：配置 API Key 后发送消息

**用户行为：** 在偏好设置中填写 OpenAI API key，然后发送消息。

**验证：**
- `Zotero.Prefs.get("extensions.zotero.leadero.ai.openai.apiKey")` 有值
- mock 的 AI 执行函数被调用 1 次
- mock 收到的请求中包含正确的 system prompt（说明 provider 正确初始化）

### 场景 2.2：切换 Provider

**用户行为：** 从 OpenAI 切换到 Claude，发送消息。

**验证：**
- 切换后 `Zotero.Prefs` 中 `ai.provider` 值为 `claude`
- 第二条消息发送时，mock 被调用，且 provider 相关参数（baseUrl、model）与 Claude 匹配

### 场景 2.3：缺少 API Key

**用户行为：** 未配置任何 API key，发送消息。

**验证：**
- 不崩溃
- session 创建但消息发送失败
- 有错误记录或通知（可在 bridge 通知中验证）

### 场景 2.4：Temperature 参数生效

**用户行为：** 设置 temperature 为 0.9，发送消息。

**验证：**
- mock 收到的 AI 请求中 temperature 为 0.9（或通过 preferences 读取的值）

---

## 模块 3：AI Note Creation

**文件:** `tests/acceptance/ai-note-creation.test.ts`

**验证 AI 通过工具调用创建笔记后，笔记真实出现在 Zotero 中。**

### 场景 3.1：AI 创建笔记

**用户行为：** 发送"帮我为这篇文献创建笔记"，AI 调用 createNote 工具。

**验证：**
- mock 返回包含 createNote 工具调用的响应
- 执行后 `Zotero.Items.get(noteId)` 返回有效 item
- `item.isNote()` 为 true
- 笔记内容不为空

### 场景 3.2：笔记关联父 Item

**用户行为：** 基于选中的文献创建笔记。

**验证：**
- `note.parentID` 等于选中 item 的 id
- 通过 item 的子 notes 列表能查到该笔记

### 场景 3.3：笔记内容格式

**用户行为：** AI 生成包含引用的笔记。

**验证：**
- 笔记内容为有效 HTML（可被 Zotero 渲染）
- 如有引用，包含 Zotero citation 格式（`data-citation` 属性）

---

## 模块 4：Session Management

**文件:** `tests/acceptance/session-lifecycle.test.ts`

**验证会话创建、独立性和生命周期。**

### 场景 4.1：新会话创建

**用户行为：** 首次打开聊天窗口，发送第一条消息。

**验证：**
- DB 有新 session 记录
- `soul_id` 不为空（关联当前 soul）
- `message_count` ≥ 1

### 场景 4.2：多个独立会话

**用户行为：** 创建会话 A 发消息，关闭，创建会话 B 发消息。

**验证：**
- DB 有 2 个不同的 session 记录
- 各自的消息独立，不交叉
- 切换回会话 A 时消息仍可查询

### 场景 4.3：会话标题自动生成

**用户行为：** 发送第一条消息，AI 回复后。

**验证：**
- session 记录的 `title` 不为空（被 AI 回复或输入自动更新）

---

## 模块 5：Error & Recovery

**文件:** `tests/acceptance/error-recovery.test.ts`

**验证异常场景不崩溃，且有合理的用户反馈。**

### 场景 5.1：Provider 不可用时的错误恢复

**用户行为：** 配置了一个无效 API key，发送消息。

**验证：**
- 不崩溃
- 有明确的错误反馈（session 状态或通知）
- 用户可以继续使用其他功能

### 场景 5.2：空文献库

**用户行为：** Zotero 库中没有任何 item，发送消息。

**验证：**
- 聊天能正常响应（AI 没有文献 context 但仍然工作）
- 不抛出"未找到 item"异常

### 场景 5.3：快速连续操作

**用户行为：** 快速连续发送 5 条消息（不等待回复）。

**验证：**
- 所有消息按顺序落库
- 不出现数据损坏（消息数 ≥ 5）
- 无 SQLite 约束冲突

---

## 共享基础设施

### Acceptance Test Helper（新建）

**文件:** `tests/helpers/acceptance-setup.ts`

提供用户行为测试的通用工具：

```typescript
// 创建带标记的 Zotero item
export async function createAcceptanceItem(itemType: string, fields: Record<string, string>): Promise<number>

// 创建测试 session
export function createTestSessionId(prefix: string): string

// 查询 session 记录
export function querySession(sessionId: string): any | null

// 查询 session 下的消息
export function queryMessages(sessionId: string): any[]

// 查询 item 的子 notes
export function queryChildNotes(parentItemId: number): any[]

// 清理所有 acceptance test 数据
export async function cleanupAcceptanceData(): Promise<void>

// 设置 provider 配置（通过 Zotero.Prefs）
export function setProviderConfig(provider: string, apiKey: string, model: string): void

// 获取 mock 拦截的 AI 请求（用于验证 provider 路由）
export function getLastMockRequest(): any | null
```

### Mock 增强

**修改文件:** `tests/helpers/ai-response-mock.ts`

追加 acceptance 测试需要的 mock 场景：

- `tool_createNote`：返回包含 `createNote` 工具调用的响应
- `tool_search`：返回包含 `searchLibrary` 工具调用的响应
- `chat_with_tool_and_note`：组合场景（搜索→分析→创建笔记）

---

## 配置变更

**修改文件:** `zotero-plugin.config.ts`

在 `test.entries` 数组中追加 `tests/acceptance`：

```typescript
test: {
  entries: ["tests/integration", "tests/e2e", "tests/journey", "tests/ui", "tests/acceptance"],
  // ...
}
```
