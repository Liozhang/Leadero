# 测试策略与模式（2026-05）

## 基础设施
- **框架**: Mocha + Chai + Sinon，tsx/esm loader，Node.js 环境
- **配置**: `tests/setup.ts` 提供 Zotero/global mock，`.mocharc.yml` 匹配 unit + scenario
- **两层 mock 测试**: `tests/unit/**/*.test.ts` + `tests/scenario/**/*.test.ts`
- **当前规模**: 2201+ passing (2026-05-31 基准，后续未重新计数)

## SQLite 迁移（Round 3 部分完成）
- **已完成**: better-sqlite3 安装、`tests/helpers/sqlite-db.ts`（21 表 + 2 VIEW）、smoke test（7 个测试）
- **关键发现**: better-sqlite3 不支持 `strftime('%s','now') * 1000` DEFAULT → 用 `patchSchemaForBetterSqlite3()` 替换为 `DEFAULT 0`
- **Phase 2C 失败**: 一步替换 setup.ts 导致 61 个测试失败（2194→1845 passing）
- **失败根因**: Map mock 的 `sql.includes()` 对未识别 SQL 返回空数组，SQLite 抛错；Map mock INSERT 存储的字段结构（如 JSON 格式）与源码期望的不同
- **教训**: Map mock → SQLite 不能一步到位，需要逐模块分析适配，或放弃全量替换方案
- **直接引用 _dbStore 的文件**: failure-pattern-analyzer、semantic-memory-retriever、memory-store、memory-manager

## Handler Mock 工厂（Round 3 已完成）
- **文件**: `tests/helpers/handler-mock-factory.ts`（~250 行）
- **用法**: `setupHandlerTest(sandbox)` → 自动 stub Items.getAsync, DB.executeTransaction, Collections.getAsync, Zotero.Collection 构造函数
- **注意**: 使用直接赋值（非 sinon.stub），因为 `Zotero.Items.getAsync` 在 ESM 中不可被 stub
- **已覆盖**: tags (11)、collections (9)、items (7)、notes (5) = 32 个 handler 测试

## 三阶段测试策略
1. **Phase 1 — 零 mock 纯函数**: 无外部依赖，直接 import 测试。优先级最高，最稳定
2. **Phase 2 — 最小 mock (sinon stub)**: 少量依赖替换，如 stub 单例方法
3. **Phase 3 — 重 mock (完整 BridgeContext)**: 需 `createMockContext()` 工厂，大量 stub

先跑通 Phase 1 再建 Phase 2，避免同时调试 mock 和业务逻辑。

## ESM 单例测试隔离
- UndoStore、AgentEventBus 等是模块级单例，所有测试共享同一实例
- **必须 afterEach 清理**: `undoStore.clear("sessionId")` / `agentEvents.off(event, handler)`
- **用 trackOn() 模式**: `handlers.push({event, handler})` 统一注册和清理
- 不清理 → 用例间数据污染，偶现失败

## 评分/阈值函数测试原则
- **不要假设具体输出数量**: 归一化评分可能让所有项得分相同，导致阈值过滤无效
- **验证单调性不变量**: `expect(high.length).to.be.at.most(low.length)` 而非 `expect(high.length).to.equal(N)`
- **原因**: `normalizedFreq * lengthBonus` 且 cap 在 1.0，等频词全部得 1.0

## Mock 设计要点

### MockItem 必须覆盖所有被调用方法
- 测试中发现 `setCreators()`、`getDisplayTitle()` 被调用但 MockItem 未实现 → 静默 undefined → 测试通过但逻辑未验证
- 修复: 在 `tests/setup.ts` 的 MockItem 类中补齐方法

### Bridge/PostMessage 测试 mock
- Node.js 无 `window`，PostMessageBridge 需 mock `globalThis.window`
- 关键 mock 结构:
  ```
  window = { addEventListener(stub→捕获listener), postMessage(stub), setTimeout, clearTimeout }
  ```
- 测试流程: beforeEach 捕获 listener → 手动调用 listener(data) → 验证行为
- BridgeTransport 还需 mock `CustomEvent` 构造器和 `dispatchEvent`

### Zotero API mock 补充
- `Zotero.Items.getAsync` 需 per-test `sandbox.stub()` 返回带 `getField()` 的对象
- `Zotero.CreatorTypes.getID` 需在需要的 describe 块内手动添加
- `bundle.api.zotero.saveNote` 需手动注入到 mock bundle

## 数据流断言陷阱
- **collectionId 是文本级注入，不是上下文传递**: `handleSendMessage` 把 collection 拼进消息文本，但 `executeAgent` 的 context 只转发 `itemId`。断言 `call.context.collectionId` 会失败，应断言消息内容
- 写测试前先读源码确认数据流，不要基于假设断言

## SQL Mock 陷阱

### 通用 COUNT(*) handler 截获问题
- `tests/setup.ts` 的 `query()` 函数中，通用 `COUNT(*)` handler（line ~243）会截获**所有** COUNT 查询
- 必须在通用 handler 顶部排除已有专用 handler 的表（leadero_agents, leadero_routes, leadero_cron, leadero_skill_metrics, leadero_experience_log）
- 否则专用 handler（如 `SELECT COUNT(*) as count FROM leadero_agents`）永远不会被到达

### 多文件覆盖 Zotero.DB.query
- brain-store, experience-store, reflection-engine 在 `before()` 中用 wrapper 替换 `query`/`queryAsync`
- embedding-store 在 `beforeEach()` 中替换 `queryAsync`，`afterEach()` 恢复
- wrapper 链：reflection → experience → brain → setup.ts query
- 影响：任何依赖 DB mock 的测试都可能被 wrapper 链干扰

### SQL Mock 数据格式
- INSERT handler 必须存储与源代码 JSON.parse 兼容的格式
- `data` TEXT 列存储为 JSON 字符串（不是对象），因为源码 SELECT 后调用 `JSON.parse(row.data)`
- DELETE handler 必须返回 `[{changes: 1}]`，因为源码检查 `result?.changes > 0`

### Prefs 清理
- `Zotero.Prefs.clear()` 在共享测试环境中可能不够可靠
- 更安全的方式：显式 `Zotero.Prefs.set(key, defaultValue)` 而非仅 clear

## handleSendMessage stub 模式
- `stubSendDeps()` helper: 一次性 stub agentEngine.getState / PermissionManager.* / agentRouter.getAgent
- 所有 stub 用 `sandbox.stub()` 创建，`sandbox.restore()` 在 afterEach 统一清理
- `sinon.createSandbox()` per-describe 避免跨用例污染
