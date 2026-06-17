# Leadero 集成测试设计文档

日期：2026-06-15

## 目标

为 Leadero 构建全面的端到端集成测试体系，覆盖核心流程、用户旅程和独立界面功能。所有测试在真实 Zotero 环境中运行（`zotero-plugin test`），AI 调用使用预设响应 Mock。

## 方案选择

**方案 C：全面真实 Zotero 环境**

- 所有集成/旅程/界面测试通过 `zotero-plugin test --exit-on-finish --no-watch` 运行
- 利用真实 Zotero API 和 SQLite 数据库
- AI 调用通过拦截机制注入预设响应
- 最大化测试保真度

## 目录结构

```
tests/
├── integration/          # 现有集成测试（保留并增强）
│   ├── startup.test.ts              # 升级为启动冒烟测试
│   ├── soul-memory-system.test.ts   # 保留
│   ├── html-storage.test.ts         # 保留
│   ├── task-store.test.ts          # 保留
│   ├── note-version-store.test.ts   # 保留
│   ├── reading-progress.test.ts     # 保留
│   ├── pending-ref-store.test.ts    # 保留
│   ├── relation-manager.test.ts     # 保留
│   └── sqlite-smoke.test.ts         # 保留
│
├── e2e/                 # 端到端流程测试（新增）
│   ├── chat-lifecycle.test.ts       # 聊天完整流程
│   ├── agent-execution.test.ts      # Agent 执行流程
│   ├── memory-context.test.ts       # Memory + 上下文流程
│   └── reader-workflow.test.ts      # 文献/Reader 工作流
│
├── journey/             # 用户旅程测试（新增）
│   ├── helpers/
│   │   ├── journey-setup.ts         # 旅程测试基础 setup
│   │   ├── ai-mock-responses.ts     # AI 预设响应库
│   │   └── data-factory.ts          # 测试数据工厂
│   ├── onboarding.test.ts          # 新用户上手
│   ├── research-workflow.test.ts    # 文献研究工作流
│   ├── deep-research.test.ts       # 深度研究工作流
│   └── config-switching.test.ts     # 配置与切换流程
│
├── ui/                 # 独立界面功能测试（新增）
│   ├── chat-ui.test.ts             # 聊天界面
│   ├── brain-ui.test.ts            # Academic Brain 界面
│   ├── research-hub-ui.test.ts      # Research Hub 界面
│   ├── prefs-ui.test.ts            # 偏好设置界面
│   └── sidebar-ui.test.ts          # 侧边栏界面
│
├── helpers/             # 共享测试基础设施（扩展）
│   ├── mockZotero.ts               # 现有：轻量 Zotero API Mock
│   ├── mockBridgeContext.ts         # 现有：Bridge 上下文 Mock 工厂
│   ├── handler-mock-factory.ts      # 现有：Handler Mock 工厂
│   ├── sqlite-db.ts                 # 现有：真实 SQLite 内存库
│   ├── ai-response-mock.ts          # 新增：AI 预设响应 Mock
│   └── zotero-test-env.ts           # 新增：真实 Zotero 环境 setup/teardown
│
└── setup.ts             # 现有全局 Mock 设置（unit/scenario 使用）
```

## AI Mock 机制

### 原理

在真实 Zotero 环境中，通过拦截 Vercel AI SDK 的 `streamText` / `doGenerate` 调用点注入预设响应。按场景预定义响应模板，支持流式模拟。

### 预设响应场景

| 场景 ID | 描述 | 工具调用 | 流式 |
|---------|------|---------|------|
| `chat_simple` | 简单文本回复 | 无 | 是 |
| `chat_with_citation` | 带引用的回复 | searchLibrary | 是 |
| `agent_single_tool` | 单工具 Agent | 1 个工具调用 | 否 |
| `agent_multi_tool` | 多工具链式调用 | 2-4 个工具调用 | 否 |
| `agent_with_error` | 工具调用失败 | 1 成功 + 1 失败 | 否 |
| `empty_response` | 空回复 | 无 | 是 |
| `timeout_response` | 超时场景 | 无 | 否 |

### 实现位置

`tests/helpers/ai-response-mock.ts` — 提供 `enableAIMock(scenario)` 和 `disableAIMock()` 函数。

## 数据工厂

### 职责

在真实 Zotero 环境中创建和清理测试数据，确保测试隔离。

### API

```typescript
class TestDataFactory {
  /** 创建测试文献条目，可选附带注解配置 */
  async createPaper(title: string, annotations?: AnnotationConfig[]): Promise<number>

  /** 在指定父项下创建笔记 */
  async createNote(parentId: number, content: string): Promise<number>

  /** 创建集合，可选包含条目 */
  async createCollection(name: string, items?: number[]): Promise<number>

  /** 创建测试标签 */
  async createTag(name: string): Promise<number>

  /** 批量清理所有测试创建的数据 */
  async cleanup(itemIds: number[]): Promise<void>
}
```

### 清理规则

- 所有创建的 Zotero 数据必须用 `_testMarker` 标签标记
- 清理时只删除带此标记的数据
- 使用 Zotero.DB.executeTransaction 包装批量删除
- after() 中必须调用 cleanup，用 try/finally 保证执行

## 环境管理

### 真实环境 Setup/Teardown

```typescript
// tests/helpers/zotero-test-env.ts
interface TestEnvConfig {
  aiMockScenario?: string  // AI Mock 场景 ID
  createData?: DataConfig   // 需要创建的测试数据
  prefs?: Record<string, any>  // 测试偏好覆盖
}

/** 初始化测试环境：启用 AI Mock、创建数据、设置偏好 */
export async function setupTestEnv(config: TestEnvConfig): Promise<CleanupHandle>

/** 清理测试环境：删除数据、恢复偏好、禁用 Mock */
export async function teardownTestEnv(handle: CleanupHandle): Promise<void>
```

### 超时配置

- E2E 流程测试：60 秒
- 用户旅程测试：120 秒（涉及多步骤链式操作）
- 界面测试：45 秒

## E2E 流程测试

### chat-lifecycle.test.ts

完整聊天消息生命周期验证。

| 测试用例 | 类型 | 描述 |
|---------|------|------|
| 普通消息发送接收 | 隔离 | 用户发送 → AI 回复 → 消息存储 |
| 流式响应渲染 | 隔离 | 验证流式 chunk 逐步到达和渲染 |
| 多轮对话上下文 | 隔离 | 3 轮对话验证上下文保持 |
| Token 预算控制 | 隔离 | 长对话触发预算截断 |
| AI 超时重试 | 隔离 | 模拟超时 → 验证重试机制 |
| 重新生成消息 | 隔离 | 相同上下文重新请求 AI |
| 空回复处理 | 隔离 | AI 返回空内容时的 UI 行为 |

**链路**：用户输入 → Bridge → AgentEngine → ContextBuilder → AI Mock → 流式响应 → Bridge → 消息存储 → UI 验证

### agent-execution.test.ts

Agent 执行完整流程验证。

| 测试用例 | 类型 | 描述 |
|---------|------|------|
| 单工具执行 | 隔离 | Agent 调用单个工具并返回结果 |
| 多工具链式调用 | 隔离 | searchLibrary → extractAnnotations → generateSummary |
| 执行状态管理 | 隔离 | pending → running → completed 状态转换 |
| 执行取消 | 隔离 | 运行中取消，验证清理 |
| 工具调用失败 | 隔离 | 工具返回错误，验证降级处理 |
| Soul 行为差异 | 隔离 | 同一请求在不同 Soul 下的响应差异 |

**链路**：触发 Agent → AgentRouter → Soul 应用 → SkillManager → 工具调用 → 结果聚合 → 报告 → 清理

### memory-context.test.ts

Memory 系统与上下文构建验证。

| 测试用例 | 类型 | 描述 |
|---------|------|------|
| 记忆自动提取 | 隔离 | 对话中自动提取并存储记忆 |
| 语义搜索检索 | 隔离 | 验证语义搜索返回相关记忆 |
| 上下文注入 | 隔离 | 验证 ContextBuilder 将记忆注入提示词 |
| 跨会话持久化 | 隔离 | 关闭重开后记忆仍在 SQLite 中 |
| LRU 淘汰 | 隔离 | 超过容量时旧记忆被淘汰 |
| experience_log 清理 | 隔离 | 超过 50K 行触发 60 天清理 |

**链路**：对话 → 记忆提取 → 语义搜索 → ContextBuilder → 下次对话验证 → 持久化验证

### reader-workflow.test.ts

文献/Reader 工作流验证。

| 测试用例 | 类型 | 描述 |
|---------|------|------|
| 注解提取解析 | 隔离 | 从 PDF 注解中提取结构化数据 |
| 基于注解对话 | 隔离 | 引用注解内容回答问题 |
| 摘要生成存储 | 隔离 | 生成摘要并创建关联 Note |
| 多文献批量分析 | 隔离 | 同时分析多篇文献的注解 |
| Note 元数据验证 | 隔离 | 验证 Note 的 parentItem、标签等 |

**链路**：导入文献 → Reader 打开 → 注解提取 → AI 对话 → 摘要生成 → Note 存储 → 关联验证

## 用户旅程测试

### onboarding.test.ts（新用户上手）

| 测试用例 | 类型 | 描述 |
|---------|------|------|
| 完整新手流程 | 链式 | 启动 → 配置 Provider → 发送消息 → 查看回复 |
| Provider 配置保存 | 隔离 | 配置 AI Provider 后持久化验证 |
| 配置校验 | 隔离 | 无效 API Key 的错误提示 |
| 默认 Soul 加载 | 隔离 | 首次启动默认 Soul 为 default |

### research-workflow.test.ts（文献研究工作流）

| 测试用例 | 类型 | 描述 |
|---------|------|------|
| 完整研究流程 | 链式 | 导入 → 标注 → 对话 → 摘要 → Note 存储 |
| 注解提取准确性 | 隔离 | 高亮、笔记、标注的提取质量 |
| AI 引用格式 | 隔离 | 引用注解时的格式正确性 |
| Note HTML 格式 | 隔离 | 生成 Note 的 HTML 结构和元数据 |

### deep-research.test.ts（深度研究工作流）

| 测试用例 | 类型 | 描述 |
|---------|------|------|
| 完整深度研究 | 链式 | 多轮对话 → Agent 调用 → 记忆积累 → 后续利用 |
| Agent 多工具协调 | 隔离 | 搜索→提取→综合的多步骤执行 |
| 跨对话记忆检索 | 隔离 | 后续对话正确检索之前的记忆 |
| 长对话 Token 预算 | 隔离 | 10+ 轮对话的 Token 预算行为 |

### config-switching.test.ts（配置与切换流程）

| 测试用例 | 类型 | 描述 |
|---------|------|------|
| 完整配置切换 | 链式 | Soul 切换 → Provider 切换 → 预算调整 → 恢复默认 |
| Soul 响应差异 | 隔离 | 每种 Soul 的对话风格差异 |
| Provider 路由 | 隔离 | 切换 Provider 后模型路由正确 |
| 配置持久化 | 隔离 | 配置变更重启后仍然生效 |

## 独立界面功能测试

### chat-ui.test.ts

- 消息列表渲染和自动滚动
- Markdown 渲染（代码块、表格、有序/无序列表）
- 流式消息增量渲染
- 消息操作（复制、重新生成、删除）
- 输入框状态（流式传输时 disabled、placeholder 文本）
- 错误消息显示（网络错误、超时等）

### brain-ui.test.ts

- 概念图谱节点渲染
- 节点交互（展开/折叠、点击查看详情）
- 搜索和过滤功能
- 数据持久化（关闭重开后图谱仍在）

### research-hub-ui.test.ts

- Task/Project 模式切换
- 研究进度展示（Phase 进度条）
- Phase 状态可视化（进行中/完成/跳过）
- 结果查看和导出

### prefs-ui.test.ts

- Agent 配置面板加载和显示
- Provider 配置（添加、编辑、删除）
- Feature 配置网格交互
- Vision 配置面板
- 配置保存和重置功能

### sidebar-ui.test.ts

- 侧边栏打开/关闭切换
- iframe 加载和 Bridge 初始化
- 窗口大小调整响应式行为

## 测试运行命令

```json
{
  "test:e2e": "zotero-plugin test --exit-on-finish --no-watch tests/e2e/",
  "test:journey": "zotero-plugin test --exit-on-finish --no-watch tests/journey/",
  "test:ui": "zotero-plugin test --exit-on-finish --no-watch tests/ui/",
  "test:integration": "zotero-plugin test --exit-on-finish --no-watch tests/integration/",
  "test:all-e2e": "zotero-plugin test --exit-on-finish --no-watch tests/{e2e,journey,ui}/"
}
```

## 质量保障规则

1. **数据清理**：每个测试必须在 after 中清理所有创建的 Zotero 数据（通过 `_testMarker` 标签）
2. **Mock 安全**：AI Mock 必须用 try/finally 确保禁用，避免影响其他测试
3. **链式断言**：链式测试的每一步都需断言，不允许跳过验证
4. **超时控制**：E2E 60s，旅程 120s，界面 45s
5. **事务安全**：数据创建/清理使用 Zotero.DB.executeTransaction
6. **状态隔离**：测试之间不共享可变状态，通过 setup/teardown 保证

## 新增测试文件统计

| 类别 | 文件数 | 测试用例数（估） |
|------|--------|-----------------|
| E2E 流程 | 4 | ~30 |
| 用户旅程 | 4 | ~18 |
| 界面功能 | 5 | ~30 |
| 测试基础设施 | 4（helpers） | N/A |
| **合计** | **17** | **~78** |
