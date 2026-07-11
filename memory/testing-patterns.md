# 测试模式与踩坑

> 架构 + 高频踩坑。新写测试前先读，避免重蹈覆辙。（2026-07-10 合并重写，框架已从纯 Mocha 迁移到 Vitest+Mocha 双框架）

## 测试架构（双框架）

| 层 | 框架 | 目录 | 命令 | 跑在哪 |
|---|------|------|------|--------|
| 单元测试 | **Vitest** | `tests/**/*.test.ts` | `npx vitest run [path]` | Node（无 Zotero global） |
| 集成测试 | **Mocha + Chai** | `test/*.spec.js` | `npm test`（=`zotero-plugin test --exit-on-finish`） | 真实 Zotero 进程 |

**配置**：`zotero-plugin.config.ts`（`test.entries: "test"` 自动加载所有 `*.spec.js`，`test.waitForPlugin` 等待 `Zotero.Leadero?.data?.initialized`，`test.mocha.timeout: 30000`）。

**单元测试原则**：只测纯函数（无 Zotero global 依赖）。涉及 Zotero API 的逻辑拆成「纯函数 + 副作用函数」，纯函数单测，副作用靠集成测试。参考 `src/core/zotero/attachmentDedupe.ts` 的拆分。

## 命令速查

```bash
# 单元测试（快，subagent 可跑）
npx vitest run tests/path/to/file.test.ts

# 集成测试（慢，需本机 Zotero，主对话跑——subagent 跑不了，文件锁）
npm test
# 本机若 scaffold 探测不到 D 盘 Zotero：
ZOTERO_PLUGIN_ZOTERO_BIN_PATH="D:/zotero8/zotero.exe" npm test

# 类型检查（主 tsc + react tsc 都要跑，二者皆 build 阻断点）
npx tsc --noEmit
npx tsc -p tsconfig.react.json --noEmit

# lint（不要用 lint:fix，会重排大量无关文件）
npm run lint
```

## 暴露内部模块给测试访问

测试通过 `Zotero.Leadero.X` 命名空间访问内部模块。在 `src/hooks/servicesInit.ts` 末尾挂载：

```typescript
(_globalThis as any).addon.<namespace> = { fn1, fn2, ... };
```

现有命名空间：`addon.cleanup`（各种 Store）、`addon.tracking`、`addon.attachmentDedupe`、`addon.institutionalLogin` 等。新功能要被集成测试覆盖时，加一个挂载点。

## 高频踩坑

### 1. IOUtils 在 Windows 不接受正斜杠绝对路径
`NS_ERROR_FILE_UNRECOGNIZED_PATH`。Firefox 115 IOUtils 在 Windows 要求反斜杠 `D:\...` 或 `file:///D:/...` URL。**正确**：`"D:\\github_code\\leadero\\test\\fixtures\\a.pdf"`。不要写 `"D:/path"`。

### 2. annotationType 要求字符串名，不是数字 ID
`annot.annotationType = "highlight"` ✓；`= 1` ✗（`Unknown annotation type '1'`）。数字 ID 只在 `Zotero.Annotations.ANNOTATION_TYPE_*` 内部用。

### 3. Zotero 7+ 修改 annotation / 删除 item 必须在显式事务内
`annot.saveTx()` 单独、`Zotero.Items.trash([id])` 单独都会报 `Not in transaction`。参照 `src/core/zotero/duplicateAdapter.ts`：`executeTransaction` 内用 `save()`（非 `saveTx()`），trash 用 `item.deleted = true; item.save()`。

### 4. Zotero 9 的 SQL LIKE 注入防御
`Zotero.DB.queryAsync("DELETE ... WHERE name LIKE 'Test%'")` 直接抛 `Please enter a LIKE clause with bindings`。Z9 扫描裸 LIKE 字面量。**等值用 `=`；模糊用绑定 `LIKE ?`**。仅 Z9 有此防御，但绑定写法 7/8/9 通用。

### 5. `queryAsync(INSERT)` 不返回 lastInsertRowID
`const id = await Zotero.DB.queryAsync("INSERT ...")` → id 为 undefined。紧跟 `SELECT last_insert_rowid() AS id`。**7/8/9 通用**。
- ⚠️ `INSERT ... RETURNING` **不可用**：Zotero.DB 按 SQL 第一关键字分流，INSERT 走 else 分支 `return;`（丢弃 RETURNING 结果）。即使 SQLite 3.35+ 支持，API 不暴露。
- ⚠️ 区分：`SELECT last_insert_rowid()` SQL 函数（Zotero.DB 单连接事务内可靠）≠ JS 属性 `connection.lastInsertRowID`（queryAsync 对 INSERT 不暴露）。项目约定用前者（`src/core/data/utils/crud.ts`）。

### 6. `SELECT changes() AS c` 在事务上下文不稳定
连接级状态，事务包装/复用连接时可能被前后操作污染，实测虚低。统计写入行数用 `COUNT(*)` 前后差值。

### 7. XPCOM 行序列化
`JSON.stringify(row)`（row 是 mozIStorageStatementRow）抛 `DB column 'toJSON' not found`。写入前转 plain object：`rows.map(r => ({ ...r }))`。

### 8. scaffold 吞错 / 不转发顶层 console
- `test/*.spec.js` **模块顶层**的 `console.log` 不出现在 `npm test` 输出（被 Zotero debug 通道吞），`it()` 内的能出现。
- 抛非 Error 对象时，scaffold 报告 `undefined`（真实 stack/message 丢失）。
- **绕过**：把诊断塞进 chai expect 失败消息：`expect(info, JSON.stringify(diag)).to.equal("DIAG-OK")`（故意失败强制 mocha 显示）。
- `.scaffold/test/resource/content/index.xhtml` 每次由 scaffold 重新生成，**不能持久改**，定制改源项目。

### 9. subagent sandbox 跑不了 `npm test`
`npm test` 启动 zotero.exe（GUI）+ 锁 `.scaffold/test/profile/*.sqlite`，subagent sandbox 无 GUI 也无独占文件锁。**subagent 只写代码/静态分析，批量 `npm test` 由主对话跑**。zombie zotero.exe 占锁时 `taskkill /F /IM zotero.exe`（CLAUDE.md 允许）。

### 10. 全量 `npx vitest run`（不带路径）会假失败 45 个
误收纳 `test/*.spec.js`（Zotero 集成测试，vitest 里 `window/describe/expect is not defined`）。vitest 单测验证只带具体路径：`npx vitest run tests/...`。

### 11. beforeEach try-catch 吞错
Gecko 测试环境对某些 SQL（如 LIKE 防御）会 reject 整个 setup。`beforeEach` 内已知「环境拒绝但业务无害」的清理可 try-catch 吞掉；**业务断言绝不能吞**。

## Fixture 管理
测试 PDF 等放 `test/fixtures/`，已 `.gitignore`（版权）。用候选数组 + 探测解析路径，`this.skip()` 优雅处理 fixture 缺失。

## 调查方法论：flaky ≠ 确定性 bug（2026-07-08 lens spec 调查实录）
- **flaky（失败子集每次不同）强烈指向状态泄露/时序（test 跨 spec 隔离）**，非单点逻辑错。系统性 API 失效（如 last_insert_rowid）会让 createInquiry **确定性**失败，而非时通时败——flaky 特征本身即可证伪「系统性失效」假设。
- **Zotero DB 行为结论必须交叉验证**：项目约定（crud.ts / 现有 store 模式）+ Zotero 源码（db.js 分流逻辑）+ 复现特征（flaky vs 确定性），不信任单次分析。一次调查把推测「564 vs 565 = last_insert_rowid 不稳定」当确定结论，implementer 交叉验证（crud.ts 约定 + 单连接 + flaky 特征）推翻。
- **集成测试跨 spec 隔离**：多 spec 共享持久化 profile SQLite（`.scaffold/test/profile/`，跨 run 不清，AUTOINCREMENT 累积），`beforeEach/afterEach` 全表 DELETE 在事务外与 `ON DELETE CASCADE` 时序重叠 → flaky。修法：清理包进单个 `executeTransaction`，或用唯一 prefix + LIKE 绑定清理。

## 不要做的事
- ❌ `npm run lint:fix` — 重排整个项目几百文件，污染 commit
- ❌ fixture PDF 提交 git（已 .gitignore，版权）
- ❌ `tests/` 单元测试里 mock Zotero global — 应拆纯函数单测
- ❌ 信任 `npm test` 报告「N passed」就放行 — grep 自己的测试是否真 ran（可能全 pending）
- ❌ `Zotero.Items.trash` / `saveTx` 裸用在 annotation/note 修改流程（必须在事务内）
