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

---

# Zotero 9 GUI 集成测试踩坑（2026-07 数据源管理会话）

> 以下经验来自 Leadero 数据源管理（CRUD + 文件输入 + datasource-manager agent）3 个 Plan 共 79 commit 的实战。区别于上面 Node.js mock 测试：这里跑的是真实 Zotero 9 + 真实 `Zotero.DB`（`npm test` → `zotero-plugin-scaffold` → 启动 zotero.exe 跑 mocha）。

## SQL 与事务陷阱

### 现象
测试代码 `Zotero.DB.queryAsync("DELETE FROM ... WHERE journal_name LIKE 'Test%'")` 直接抛错：
```
Please enter a LIKE clause with bindings
```

### 根因
Zotero 9 在 `Zotero.DB` 层加了 SQL injection 防御，扫描 SQL 文本里**裸 LIKE 字符串字面量**（即 LIKE 后面跟一个引号包裹的常量、不带 `?` 绑定）。本意是阻止应用代码拼接用户输入，但**测试清理代码**用固定前缀批量 DELETE 时也会被拦下。

### 修复
- 等值匹配优先：`WHERE journal_name = 'Test X'`（精确名不受影响）
- 必须模糊匹配时用参数化绑定：`queryAsync("... LIKE ?", ['Test%'])`
- **不要**用字符串拼接绕过（如 `'LIKE ' + "'Test%'"`），防御规则可能也覆盖

### 适用范围
仅 Zotero 9。Zotero 7/8 不带此防御。但参数化写法 7/8/9 通用，写新代码默认用绑定即可。

## Zotero.DB API 行为

### `queryAsync(INSERT)` 不返回 lastInsertRowID
- **现象**：`const id = await Zotero.DB.queryAsync("INSERT INTO ...")` 后 `id` 为 `undefined`
- **根因**：Zotero.DB 的 `queryAsync` 对 INSERT 路径不暴露 sqlite 的 `lastInsertRowID`（与 better-sqlite3 / node-sqlite3 的行为不同）
- **修复**：紧跟一条 `SELECT last_insert_rowid() AS id` 单独取
- **适用范围**：7/8/9 通用，非版本特定

### `SELECT changes() AS c` 在事务上下文不稳定
- **现象**：单独 probe 跑 OK，套进测试套件（多 beforeEach/afterEach 事务嵌套）时返回虚低值（如实际写 5 行返回 0/1）
- **根因**：`changes()` 是连接级状态，Zotero 事务包装/复用连接时该状态可能被前后操作污染；具体机制未完全定位，但实测不可靠
- **修复**：统计写入行数用 `SELECT COUNT(*) FROM ...` 前后差值；不需要精确数时直接断言"存在"（`expect(rows.length).to.be.greaterThan(0)`）

## scaffold 测试运行器

### 现象
测试抛非 `Error` 对象（如字符串、Plain object）时，`zotero-plugin test` 报告 `undefined`，真实 stack 和 message 全部丢失。

### 根因
scaffold 的 fail handler 取 `err.message`，非 Error 对象没有该属性 → 渲染为 undefined。scaffold 每次 `npm test` 重新生成 `.scaffold/test/resource/content/index.xhtml`，**直接改它会被下次运行覆盖**，不能持久修。

### 修复
测试代码内 try-catch 包住可疑段，把异常转译成 chai assertion：
```js
try {
  await riskyOp();
} catch (e) {
  const msg = e instanceof Error ? `${e.message}\n${e.stack}` : String(e);
  expect(false, `riskyOp threw: ${msg}`).to.equal(true);
}
```
这样 scaffold 看到的是 chai 抛的标准 Error，message 完整传递。

### scaffold 文件不能持久改
`.scaffold/test/resource/content/index.xhtml` 每次由 scaffold 重新生成。需要定制 test runner 行为时改源项目（`package.json` 的 scaffold 配置 / 自己写的 setup 文件），不要改 scaffold 产物。

## 测试执行约束

### subagent sandbox 跑不了 `npm test`
- **现象**：subagent shell 调 `npm test` 卡住或失败
- **根因**：`npm test` → 启动 zotero.exe（GUI 进程）+ 加载 `.scaffold/test/profile/*.sqlite`（文件锁）；subagent sandbox 既没 GUI 也没独占文件锁
- **修复**：subagent 只负责写代码 / 静态分析；批量 `npm test` 由主对话执行。CLAUDE.md 已放开允许 kill zombie zotero.exe

### zombie zotero.exe 占用文件锁
- **现象**：`npm test` 结束但 zotero.exe 未退出，下次跑报 sqlite 文件锁错误（`database is locked` / `WAL mode` 相关）
- **修复**：跑前 `taskkill /F /IM zotero.exe`（Windows）清理僵尸进程；CLAUDE.md 允许此操作

### beforeEach try-catch 吞错模式
Gecko 测试环境对某些 SQL（特别是上面提到的 LIKE 防御）可能直接 reject 整个 test setup。参考 `test/protocol-pipeline-crud.spec.js` 的 beforeEach 模式：
```js
beforeEach(async () => {
  try {
    await Zotero.DB.queryAsync("DELETE FROM ... WHERE name = 'Test X'");
  } catch (e) {
    // Gecko test env 可能拒绝 DELETE，吞掉避免污染后续用例
  }
});
```
**注意**：吞错要谨慎，只用于已知"环境拒绝但业务无害"的清理操作；业务断言绝不能吞。

## XPCOM 对象序列化

### 现象
`Zotero.DB.queryAsync` 返回的 row 是 `mozIStorageStatementRow` XPCOM 对象。`JSON.stringify(row)` 抛：
```
DB column 'toJSON' not found
```

### 根因
`JSON.stringify` 调用对象的 `toJSON` 方法；XPCOM wrapper 把属性访问转发到底层 statement，查 `toJSON` 列时找不到 → 抛 DB 错误（误导性强，看着像 SQL bug 实际是序列化 bug）。

### 修复
写入 audit / snapshot / 日志前转 plain object：
```js
const rows = await Zotero.DB.queryAsync("SELECT ...");
const plain = rows.map(r => ({ ...r }));        // spread 解包
// 或
const plain = rows.map(r => Object.assign({}, r));
```
之后再 `JSON.stringify(plain)`。

### 相关
`{ ...row }` 解包只复制 enumerable own properties，XPCOM wrapper 上的方法不会带过去，是安全的转换方式。
