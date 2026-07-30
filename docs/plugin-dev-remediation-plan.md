# Leadero 插件改进实施计划（Remediation Plan）

> 目标：把对 Leadero v0.9.0（Zotero 7 学术智能体插件）的评估结论，转化为**可执行、有验收标准、有精确改动点（file:line）**的实施规划。
> 平台前提：Leadero 是 Zotero 7 JS 插件，运行于独立 `Cu.Sandbox`（`zotero/plugins.js:133`）；`APP_SHUTDOWN` 时进程退出由 OS 回收内存/监听器/句柄，插件无需手动释放；`onDisabled→shutdown(ADDON_DISABLE)` 不重启进程，是僵尸副作用的真实发生场景；`Zotero.debug` 是唯一日志出口，Debug Output Viewer 按行展示人读文本。
> 优先级遵循终极铁律：**宿主稳定 > 资源节俭 > 生命周期干净 > 宿主容错 > 功能正确性 > 代码可读性 > 性能极致**。

---

## P0 工作流（真问题，2–4 周）

### P0-A Reader 监听器僵尸修复（要求 7）★ 最高优先级

**问题**：8 处 `Reader.registerEventListener`（5 个实注册 + 3 个守卫），0 处反注册；`ReaderIntegration.unregisterAll()` 是 no-op（`src/ui/ReaderIntegration.ts:167`）。Zotero `onDisabled→shutdown(ADDON_DISABLE)` 不重启进程（`zotero/plugins.js:766-771`），故 disable→enable 循环会累积重复监听器与菜单项。

**反注册 API 已确认存在**：`Zotero.Reader.unregisterEventListener(type, handler)`（`zotero/reader.js:2614`），签名取 type+handler。

**5 个实注册点**

| 文件:行 | 事件 | 处理 |
|---|---|---|
| `src/ui/ReaderIntegration.ts:45` | `createAnnotationContextMenu` | 存 `_annotationHandler` 实例字段 |
| `src/modules/readerContextMenu.ts:34` | `createAnnotationContextMenu` | 内联 handler 提升为模块级命名常量 + 新增 `unregisterReaderContextMenu()` |
| `src/core/pdf/splitview/splitViewFactory.ts:469` | `createViewContextMenu` | 实现 `unregisterSplitViewMenu()`（现 no-op，`splitViewFactory.ts:556`） |
| `src/core/pdf/splitview/splitViewFactory.ts:688` | `createViewContextMenu` | 实现 `unregisterOpenDataLoaderMenu()` |
| `src/core/pdf/translation/splitTranslateOrchestrator.ts:347` | `createViewContextMenu` | 新增 `unregisterSplitTranslateMenu()`（当前注册被注释禁用，仍补反注册函数） |

**方案**：每个 handler 提升为模块级命名常量；`shutdownSequence.ts` 统一调用各 unregister，用特性检测守卫 `typeof Zotero.Reader?.unregisterEventListener === 'function'`。

**验收**：disable→enable 3 次后 reader 右键菜单无重复项；debug 日志中监听器计数不增长。

---

### P0-B 卸载数据清理（要求 5）

**问题**：`addon/bootstrap.js:47` `uninstall()` 为空。bootstrap 运行于 chrome context，`Services.prompt.confirm` 可用（代码多处已用，如 `splitViewFactory.ts:627`）。

**清理对象**
- DB 表：动态 `SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'leadero_%'` → 逐个 `DROP TABLE`；FTS 虚表 `leadero_chat_messages_fts` + 触发器 `leadero_fts_ai/ad/au` 显式 drop。
- 数据目录：`PathUtils.join(Zotero.DataDirectory.dir, "leadero")` → `IOUtils.remove(dir, { recursive: true })`。
- prefs：`Services.prefs.deleteBranch("extensions.zotero.leadero")`。

**方案**：uninstall 弹"是否清除 Leadero 数据"，同意则三步清理（每步 try/catch + `Zotero.logError`，单点失败不阻塞其余清理）；加 locale `uninstall-title` / `uninstall-message`（zh-CN/en-US FTL）。

**验收**：卸载选"清除" → zotero.sqlite 无 `leadero_%` 表、`<DataDir>/leadero` 不存在、`Zotero.Prefs` 无 `extensions.zotero.leadero.*`；选"保留" → 数据完好。

---

### P0-C 依赖供应链（要求 4）

**现状**：37 个 `^` 依赖；CI 已 `npm ci`（`ci.yml:26`），`package-lock.json` 已提交（安装瞬时已锁）。**不重写 package.json 范围**（风险大、破坏更新），改由 audit + Dependabot 管控供应链安全。

**方案**
1. `.github/workflows/ci.yml` install 后加：
   ```yaml
   - name: Audit dependencies
     run: npm audit --omit=dev --audit-level=moderate
   ```
2. 新建 `.github/dependabot.yml`：
   ```yaml
   version: 2
   updates:
     - package-ecosystem: npm
       directory: /
       schedule: { interval: weekly }
       open-pull-requests-limit: 10
       allow: [{ dependency-type: direct }]
       ignore: [{ dependency-name: "@opendataloader/pdf" }]
   ```

**验收**：CI 含 audit 步骤；Dependabot 生效（周度 PR）。

---

### P0-D 关键缓冲 flush + daemon 关闭（要求 1）

**问题**：`bootstrap.js:35` `if (reason === APP_SHUTDOWN) return;` 跳过 `onShutdown()`。APP_SHUTDOWN 时进程退出，OS 回收内存/监听器/句柄，**唯一真实风险是未 flush 的内存数据缓冲**（TokenUsageStore/ReadingTimeStore/AICache 周期 flush 之间的窗口）与**远程执行 daemon 未关**。

**机制**：`onMainWindowUnload` 在窗口关闭时触发（`zotero/plugins.js:111-122`），早于 APP_SHUTDOWN，是挂载 flush 的正确位置。

**方案**：`src/hooks/windowLifecycle.ts` `onMainWindowUnload` 末尾，当 `Zotero.getMainWindows().length === 0`（即将退出）时调 `flushCriticalState()`：
- `tokenUsageStore.flush()` / `readingTimeStore.flush()` / `AICache.stopPeriodicSave()` + 立即 saveNow
- `RemoteExecManager.destroy()`（关 daemon，若启用）
- 不做全量单例 destroy（无必要，进程即死）
- 各 store 若无同步 `flush()`，补一个轻量 flush。

**验收**：正常退出后 `leadero_token_usage` / `leadero_reading_time` 数据与运行期累计一致。

---

### P0-E disable/enable 路径 dispose 补漏（要求 1）

**问题**：仅 disable/enable（进程继续运行）路径有副作用的资源需要 dispose。绝大多数单例已具备 destroy；仅个别漏调。

**收缩后的"需补"清单**（持有跨 shutdown 存活副作用的）：
- 持有 `setInterval`：`AgentApprovalManager.clearAll()`（`AgentEngine.ts:176,191` 的 5min/5.5min 定时器，`clearAll()` 存在但未调）→ shutdown 序列补调。
- 其余（CronScheduler/AgentSessionManager/TokenUsageStore/ReadingTimeStore/AICache、Notifier observers、Reader 监听器）已具备或在 P0-A/D 处理。

**方案**：`shutdownSequence.ts` 补 `AgentApprovalManager.clearAll()`（带 try/catch）。沿用现有"逐项 try/catch"模式，不引入全量 disposables 登记表。

**验收**：disable→enable 后 debug 日志无遗留 `setInterval`/Notifier observer。

---

### P0-F 覆盖率工具 + Flaky 消除（要求 10）

**问题**：无 coverage 配置/阈值；`test/datasource-stores.spec.js:18-19` 自承"静态前缀 UNIQUE 冲突"导致跨 run 失败数漂移（12–20）。

**方案① 覆盖率**（`vitest.config.ts` 加 coverage 段）
- 仅 vitest 可达的 `tests/`+`test-node/`（mocha 在真实 Zotero 内，v8 不可度量）。
- 基线 20%（lines/functions/branches/statements），季度爬坡 20→35→50→70，85% 长期目标。
- `include: ["src/**/*.ts", "src/**/*.tsx"]`，`exclude` 类型声明/index/fixtures。
- `package.json` 加 `"test:coverage": "vitest run --coverage"`，CI 先 warn-only，稳定后 fail。

**方案② Flaky 根因消除**（`test/datasource-stores.spec.js` 等同类）
- 每文件 `TEST_PREFIX = TestStoreAPI-${Date.now()}-${rand}`；每 `it` 用 `${TEST_PREFIX}-${title}` 保证唯一。
- `beforeEach` + `afterEach` 双保险清理 `${TEST_PREFIX}%`；清理错误不再 `catch{}` 静默，至少 `Zotero.debug`。

**验收**：`test:coverage` 出 html/json 报告且 CI 显示覆盖率；连续 5 次 mocha 通过数方差 < 3。

---

### P0-G traceId 关联日志（要求 9）

**问题**：`logger.log` 是死代码（0 调用）；475 处直连 `Zotero.debug`；一次 agent 跨 ai.request→tool.invoke→ai.request 全链路无关联。Zotero Debug Output Viewer 按行展示人读文本，故采用**人读字符串 + traceId 关联**（非强制 JSON，避免反人性）。

**方案**
- 复用现有 sessionId（`ChatWindowManager.ts:85` 生成 `session_<ts>_<rand>`）作 traceId。
- `src/bridge/handlers/sendMessage.ts:114-120` 注入 `context.traceId = sid` 到 `AgentInput`，沿异步边界显式透传（SpiderMonkey 无 AsyncLocalStorage）：`provider.execute({...,traceId})` / `toolManager.executeToolCall({...,traceId})` / `orchestrateSplitTranslate({...,traceId})`。
- 重写 `src/utils/logger.ts`：导出 `info/warn/error/debug(event, fields, traceId)`，输出 `Zotero.debug(\`[Leadero] trace=xxx event=ai.request model=... latency=123ms\`)` 形式；门控 `__env__==='development'` 或 pref `advanced.debugLog`。
- 高价值埋点：

| 事件 | 文件 | 行 |
|---|---|---|
| `ai.request.start/end` | `src/core/ai/AIProviderRegistry.ts` | 375 / 487 / 492 |
| `tool.invoke.start/end` | `src/core/tool/ToolManager.ts` | 639 / 746 |
| `pdf.translate.start/end` | `src/core/pdf/translation/splitTranslateOrchestrator.ts` | 183 / 270 |
| `shutdown.step` | `src/hooks/shutdownSequence.ts` | 各 try 块 |
| `startup.phase` | `src/hooks.ts` | 17 / 27 |

**验收**：一次 agent 执行全链路可按同一 traceId 在 Debug Output 串联。

---

## P1 工作流（质量加固，1–2 月）

### P1-1 启动 8MB JSON reorder + locale 延迟（要求 3）

**8MB JSON**（`src/hooks/servicesInit.ts`）：JCR(304)/CASS(325)/Warning(345) 三处先 `loadDataFile`（读+parse 8MB）再查 DB 比对。Bealls 已正确（`getCounts` 在前，365→367）不动。
**修复**：先查 DB `getLatestYear()`/`getCount()`，不匹配才 `loadDataFile`。`loadDataFile` 有进程内缓存（`DataLoader.ts:46`），reorder 后冷启动也跳过。

**locale**（`src/hooks.ts:40-50`）：启动同步 `resolveAllLocaleKeys()` 解析 2290 key；唯一消费者是子窗口 bridge（`localeBatch.ts:68`）。
**修复**：删除启动调用；`localeBatch.ts:68` 改首次 miss 时懒构建 snapshot 并写回 `addonInstance.data.locale.cacheSnapshot`。

**验收**：启动 debug 中 JCR/CASS/Warning 的 `loadDataFile` 仅在数据版本变化时出现；locale snapshot 在首次开子窗口（而非启动）时构建。

---

### P1-2 注册收口 + 特性检测（要求 2）

**注册无 try/catch**（真问题）：`safeRegister(name, fn)` 包装器收口，单点失败仅 `appStateManager.setServiceStatus(name,"failed")` 不冒泡。收口点：
- `servicesInit.ts`：`registerPrefs`(542)、`registerNotifier`(572)、`registerItemDeleteObserver`(687)、`registerItemTreeColumns`(689)。
- `windowLifecycle.ts onMainWindowLoad`：`registerStyleSheet/registerToolbarButton/registerSidebar/registerMenus/registerToolsMenu/ReaderIntegration.registerAll/registerReaderContextMenu/registerCollectionMenu/chatWindowManager.initialize/shortcutManager.initialize`。

**特性检测**：对随版本变化的 API 用特性检测守卫（与 P0-A 配合），如 `typeof Zotero.Reader?.unregisterEventListener === 'function'`。

**验收**：任一 register 失败不导致 `onMainWindowLoad` 整体 reject。

---

### P1-3 剪贴板门控（要求 5）

**问题**：`ClipboardManager.ts:41` `readText()` 无 pref 门控；`utilities.ts:9` `clipboardRead` 工具无守卫。

**方案**：`addon/prefs.js` 加 `pref("extensions.zotero.leadero.security.clipboard.enabled", true)`；`ClipboardManager.readText()` 入口或 `utilities.ts` handler 层 `getPref("security.clipboard.enabled")` 守卫，关闭时返回 disabled。

**验收**：关闭 pref 后剪贴板工具返回 disabled，readText 抛明确错误。

---

## P2 工作流（可演进，长期，按需）

> 按"代码可读性/演进性"优先级最低，且多为工程审美而非阻断性缺陷，按需推进。

### P2-1 God-class 拆分 + 深嵌套消除（要求 8）
- `src/core/ai/AIProviderRegistry.ts`(1198) → ProviderFactory + HeaderBuilder + RequestExecutor。
- `src/core/agent/AgentEngine.ts`(1144，`AgentEngine.ts:444-539` 4-5 层嵌套) → 重试/错误分类抽独立类。
- `src/hooks/servicesInit.ts`(706) → `initDbStores/initAi/initAgent/initBackground` 子函数。

### P2-2 pref 版本化迁移（要求 7）
- `addon/prefs.js` 引入 `extensions.zotero.leadero.prefSchemaVersion`，升级跑 `migratePrefs(from,to)`（DB Schema 已优秀，prefs 落后）。

### P2-3 仓库清理
- 删除根目录调试垃圾（`fix-reporter-*.py` ×9、`patch-*.py` ×11、`zotero-test-run*.txt` ×25、`tsc_errors*.txt` ×5、`test-output*.txt` ×5），纳入 `.gitignore`。

---

## 验收清单（实施完成审计）

### 要求 1（生命周期）
- [ ] disable/enable 路径无僵尸监听器/定时器/observer（P0-A、P0-E）
- [ ] 正常退出关键缓冲已 flush + daemon 已关（P0-D）

### 要求 2（容错/版本）
- [ ] `safeRegister` 收口所有 register 调用（P1-2）
- [ ] 版本敏感 API 用特性检测守卫（P1-2）

### 要求 3（性能）
- [ ] JCR/CASS/Warning 先查 DB 再 load（P1-1）
- [ ] locale snapshot 懒构建（P1-1）

### 要求 4（依赖/供应链）
- [ ] CI 含 `npm audit`（P0-C）
- [ ] Dependabot 生效（P0-C）

### 要求 5（权限/沙箱）
- [ ] uninstall 数据保留询问 + 清除（P0-B）
- [ ] 剪贴板门控（P1-3）

### 要求 6（视觉/主题）— PASS，维持
- [ ] 无新增硬编码色值（CI `check-css-scope.cjs` 已具备）

### 要求 7（热插拔/升级）
- [ ] 5 个 Reader 监听器配对 unregister（P0-A）
- [ ] DB Schema 迁移维持（已具备）
- [ ] pref 版本化迁移（P2-2）

### 要求 8（代码/演进）
- [ ] God-class 拆分 / 深嵌套消除（P2-1）

### 要求 9（可观测）
- [ ] traceId 关联日志（P0-G）

### 要求 10（测试）
- [ ] vitest coverage 配置 + `test:coverage`（P0-F）
- [ ] Flaky 消除：连跑 5 次方差 < 3（P0-F）
- [ ] 覆盖率基线 20% 起步季度爬坡（P0-F）

---

## 执行顺序与里程碑

```
第 1–2 周（P0，并行）:
  P0-A Reader 僵尸    P0-B uninstall    P0-C 依赖/CI
  P0-D 缓冲flush     P0-E dispose补漏  P0-F 覆盖率+Flaky
  P0-G traceId日志

第 3–6 周（P1）:
  P1-1 性能(8MB/locale)  P1-2 注册收口+特性检测  P1-3 剪贴板门控

第 7 周+（P2，按需）:
  P2-1 God-class拆分  P2-2 pref迁移  P2-3 仓库清理
```

- **M1（P0 完成）**：disable/enable 无僵尸 / uninstall 可清数据 / CI 有 audit+coverage / 正常退出缓冲不丢 / 关键路径 traceId 关联。
- **M2（P1 完成）**：启动不浪费 8MB JSON / 注册失败不冒泡 / 剪贴板门控。
- **M3（P2 持续）**：代码整洁度 + 覆盖率爬坡。
