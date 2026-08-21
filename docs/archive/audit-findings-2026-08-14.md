# LeadeRo 审计发现清单（已核实）

> **日期**：2026-08-14　**方法**：6 路并行子系统深扫 → 全部发现逐项对抗式裁定（其中 3 个争议点用 Zotero / Gecko 一手源码定案）→ 主 agent 对全部 CRITICAL/HIGH 亲验复核。
> **核实体系**：✅ = 主 agent 亲自读代码验证；🔶 = 裁定 agent 持完整代码证据（含行号核对）；📚 = 以上游一手源码（Zotero styles.js / db.js / reader pdf-view.js / Gecko nsWindowMediator.cpp）定案。
> **结果**：原始发现 ~110 项 → 去重后 103 项送审 → **0 项被完全推翻**，8 个子论断被精化/降级（见附录 A，勿照单修）。PARTIALLY 项已按更正后的口径收录。
> **用法**：每项有稳定 ID 与复选框，修完打勾并注明 commit。行号为 2026-08-14 快照，若代码已移动请按符号搜索。

## 🔧 修复进度（2026-08-14 当天，三批）

**累计修复 62 项**（打勾标记），4 个 CRITICAL 全修、19 个 HIGH 中 18 个已修。验证：双 tsc 树干净、`zotero-plugin build` + locale 再生成通过、vitest 477/481（与基线一致）。
修复附带产出：H-18 实际缺 6 个 key（审计漏了 `dashboard-pin/unpin-tooltip` 2 个）；M-36 根因 = Fluent 值中 `{"` 被当作非法 placeable → scaffold 静默丢 key（已改无花括号文案）；M-19/M-15 两项经裁定后"实况比指控更糟"（孤儿进程链/整段死代码），修复覆盖加重部分。

**批次 3（决策项，用户拍板：filters 方案 + 7 个 clear 审批 + 首用审批）**：
- **C-1 主修**：新增 `src/core/data/utils/filters.ts`（结构化 `{field,op,value}[]`，字段白名单=PRAGMA 真实列，全量参数绑定）；crud.clearTable/exportTable 改 BuiltWhere；4 个 Store + 4 个原子工具 + bealls-clear-all 三表独立 filters；schema/三语言 FTL/soul prompt 同步；审计 recordKey 存 filters JSON；exportTable 的 year 内插一并绑定。**12 个注入点全部关闭**。
- **C-1 审批门**：7 个 clear 类进 WRITE_TOOL_IDS + ALWAYS_CONFIRM_PATTERNS（每弹必审，免疫 per-tool 会话缓存）；审批卡展示 filters/路径（防盲盒）。
- **H-08**：read-file/parse-csv/parse-json 进审批门（首用审批，能力保留）。
- **H-06**：ParallelMutableBag 新增 CUSTOM_MERGERS 注册表，_evidenceChain 走 deserialize 联合合并。
- **H-07**：backflow 超时改 abort→await partial→finalize（archive+markInjected）；孤儿/重复注入双关闭。
- **H-05**：schema v8 迁移（source_item_id NOT NULL DEFAULT 0 + 去重重建）；storeArgument/rowToArgument 适配。
- **M-23**：odlMarkdown 键加 scope（full/50p）；AICache.set 更新不再缩短既有 TTL；invalidateItem 清三键。
- **M-15**：页码导航统一走 `_state.pageLabels`（0 基）+ navigate()；数字标签同语义；useReaderTextSelection 同修。

**部分修复（已打勾但有残留，按符号搜索跟进）**：
- **C-2**：Node vm 路径已重写（空 realm + JSON 字面量传参 + 沙箱内惰性 console）；Cu.Sandbox 回退路径（无 node 机器）的宿主对象注入与同步死循环冻结**未处理**，见 M-35。
- **H-09**：三层钳制已做（schema min/max + handler + CodeExecutor 内部）；toolExecutor race 超时后杀进程的 AbortSignal 贯穿链**未做**（与 M-02 同批）。
- **M-19**：ODL 的 Unix `exec` 前缀 + Windows `taskkill /T /F` 已做；CodeExecutor guard-kill、RemoteExecManager.ts:124、JavaRuntimeManager.ts:293 三处同模式 `proc.kill()` **未改**。
- **L-42**：CronStore.remove 已修；AgentStore/ProtocolStore/PipelineStore/BrainKnowledgeStore 4 处同模式**未修**。
- **M-17**：cronRpc×3、feedsRpc×2、sharedActions(switchSoul/saveAsNote) 已加守卫；approval/session/sendMessage/research 的 10 处**未加**。
- **M-15 注记**：`Zotero.Reader.open(attId, { location })` 传参形状（typings 要求 location 本体）与 `annotationID` vs `annotationKey` 疑点（分析 agent 提出）**未动**——需实机验证后再改，避免引入回归。

**批次 4（最终批，全部剩余项）**：H-10 错误回推通道；M-01..M-06（phase-loop/AbortSignal 贯穿至 CodeExecutor/取消优先于预批准/force-synthesis 计费/压缩基线重置/零阅读全检——后者同步更新了固化旧行为的测试）；M-09..M-12/M-14/M-17/M-18（cron 运行时启停/recommend 竞态/cancelAll 作用域/多窗口注销/destroy 守卫/remoteDefaults 死写删除）；M-20/M-22/M-24/M-25（取消传播三断裂/ONNX 并发去重/PDF 并发去重/java 误诊）；M-27..M-35/M-37/M-38（乐观回滚/href 白名单/自动导航闩锁/flush 定时器/sanitize style/已读门控/逐行白名单/无 node 拒 JS/缺 key 日志/死 FTL 删除）；L-03..L-42 除 L-41 外全部。

**L-41 完成（同日）**：`scripts/analyze-dead-locale-keys.cjs`（四层防线：精确字面量引用 + 动态前缀保护 + 动态后缀保护 + FTL placeable 互引用保护，排除 generated 文件）判定 731 个真死 key，15 随机样本 grep 复核 + 4 活 key 阳性对照全部通过后，经 `remove-dead-locale-keys.cjs` 三语言对称删除（各 3660→2929）。验证：build（Fluent 解析）+ 双 tsc 树（主树强类型兜底）+ vitest 477/481 + 孤儿属性行 0 + 三语言集合对称。仅剩 M-15 注记（Reader.open 传参形状需实机验证）。

---

## 🔴 CRITICAL（4）

### - [x] C-1　datasource 工具 SQL 注入直达 Zotero 主库 + 写工具全量绕过审批
- **位置**：`src/core/tool/builtin/atomic/datasource/write-jcr.ts:158-162`、`src/core/data/utils/crud.ts:380`、`src/core/data/utils/export.ts:29-38`、`src/core/tool/ToolManager.ts:328`（WRITE_TOOL_IDS）
- **证据**：`const where = args.whereClause ?? '1=1'; SELECT * FROM ${TABLE} WHERE ${where}` —— LLM 可控的 `whereClause` 原样拼接进 SQL，目标库是 `Zotero.DB`（主库 zotero.sqlite）。schema（`datasource-write.ts:66`）主动向 LLM 宣告该参数。`jcr-*`/`cass-*`/`bealls-*`/`warning-*` 全部不在 `WRITE_TOOL_IDS`（grep 为空）→ `toolExecutor.ts:142-145` 只对 write 工具触发审批 → `jcr-clear`/`bealls-clear-all`（自述 DANGEROUS）**零用户确认执行**。
- **攻击链**：恶意 PDF/导入内容提示注入 → 子代理调 `jcr-export` 传 `whereClause: "1=1 UNION SELECT … FROM items"` → 主库任意表读出进对话并外发 LLM 供应商。
- **修复要点**：whereClause 改结构化过滤（字段白名单 + 参数绑定）；全部 datasource 写工具加入 WRITE_TOOL_IDS。
- **核实**：✅

### - [x] C-2　CodeExecutor JS 沙箱：当前 100% 必败，修好后 100% 可逃逸
- **位置**：`src/core/security/CodeExecutor.ts:244-257`
- **证据**：`'…})(sandbox.__args__)'` —— `sandbox` 是 Node 外层脚本的变量，vm 上下文内不存在 → 任何 `language:"javascript"` 调用必抛 `ReferenceError`（整条 JS 执行路径当前是死路，:212 的 Cu.Sandbox 回退因 Node 路径"成功返回"永不触发）。逃逸面：`:241` `console:{log(){},…}` 为宿主 realm 函数对象，进入 vm 上下文后 `console.log.constructor("return process")()` 即取宿主 process（Node 官方明确 vm 非安全机制）——一旦有人修掉 ReferenceError 即激活。
- **修复要点**：改用 `vm.runInNewContext` 且上下文内不放假函数对象（用 `vm.Script`+`runInContext` 传参模式），或直接放弃 vm 用 `worker_threads`+`resourceLimits`。
- **核实**：✅

### - [x] C-3　Phase 1 服务健康上报系统性错位：名字数组 30 项 vs 任务 32 项
- **位置**：`src/hooks/servicesInit.ts:109-140`（phase1Names）vs `:224-276`（Promise.allSettled）
- **证据**：实际任务第 6 项是 PdfChunkStore/EmbeddingsManager IIFE，名字表 index 6 却是 "NoteTemplate"；`openalexJournalCacheSchema/Store`（实际 25/26 位）在名字表不存在；实际 30/31 位映射 `phase1Names[30]/[31] = undefined`。任一服务失败 → `setServiceStatus(错误名, "failed")`，"Critical services failed" 日志与健康面板全失真，还会 `map(undefined)`。
- **修复要点**：名字数组补齐 32 项与任务一一对应（或改为 promise 附带 name 元组）。
- **核实**：✅

### - [x] C-4　`npm run test`（Zotero 集成测试）脚本已损坏，从未在当前 CLI 版本下跑过
- **位置**：`package.json` `"test"` 脚本
- **证据**：`zotero-plugin test --skip-build --exit-on-finish`，但 CLI 仅支持 `--abort-on-fail/--exit-on-finish/--no-watch`（`--help` 实测）→ 每次立即 `error: unknown option '--skip-build'` 退出（管道吞掉非零码伪装成功）。CI 走 `test:unit`（vitest 477 通过）所以未暴露。
- **修复要点**：删 `--skip-build`（改为先跑 build）或升级 CLI 对应版本；恢复后跑一遍全量集成测试。
- **核实**：✅

---

## 🟠 HIGH（19）

### - [x] H-01　ODL 进程正常退出被硬编码为 exitCode 0，掩盖 JVM 真实崩溃
- **位置**：`src/core/pdf/OpenDataLoaderPdfClient.ts:441`
- **证据**：`safeResolve({ exitCode: 0, stdout, stderr, timedOut: false })` 忽略 `subject.exitValue` → `runOpenDataLoader:753` 与 `checkHealth` 的 `exitCode !== 0` 检查全是死代码；OOM/类版本错/坏参数都走"成功"路径，最终报误导性的 "No .json output found"，真实 stderr 丢弃。违反回溯原则（错误不得掩盖）。
- **修复要点**：从 observer 取真实 exitValue；health check 用退出码+stderr 联合判定。
- **核实**：✅

### - [x] H-02　MinerU ZIP 提取：IOUtils 未 await 与同步 zipReader.open() 竞态
- **位置**：`src/core/pdf/MinerUApiClient.ts:417-433`
- **证据**：`(IOUtils as any).mkdir(tmpDir)`（try/catch 包不住异步拒绝）与 `IOUtils.write(tmpZip, zipBytes)`（连 try 都没有）均未 await，紧跟同步 `zipReader.open(zipFile)`。IOUtils 全 API 异步（同文件 :145/:249/:471 与 `LeaderoAPI.ts:824/833` 都正确 await，唯此处不）→ 首次运行目录未建/zip 未落盘即打开，间歇性 NS_ERROR_FILE_NOT_FOUND / 半截 ZIP。
- **修复要点**：await 两个调用并 catch；open 前校验文件存在。
- **核实**：🔶

### - [x] H-03　MinerU readZipEntry 用 Latin-1 读 UTF-8 → 中文内容全量乱码
- **位置**：`src/core/pdf/MinerUApiClient.ts:481-494`
- **证据**：`const str = bis.readBytes(available)` 后**无任何解码步骤**直接返回（全文件 grep "TextDecoder" 0 命中；:490 注释自称 "read as UTF-8 string" 但代码没做）。nsIBinaryInputStream.readBytes 返回 Latin-1 二进制串，MinerU 输出的 full.md/content_list.json 是 UTF-8 → CJK 每字节拆成独立字符。JSON.parse 因 ASCII 骨架仍成功，**静默污染字符串值**。MinerU 主打场景恰是中文论文。对照：`OpenDataLoaderPdfClient.ts:621` 正确用了 nsIConverterInputStream + "UTF-8"。
- **修复要点**：readBytes 后按字节转 Uint8Array 再 `new TextDecoder("utf-8").decode()`。
- **核实**：🔶

### - [x] H-04　AICache.set 更新路径漏记 sizeDelta → LRU 字节账目漂移
- **位置**：`src/core/cache/AICache.ts:159-172`
- **证据**：`const sizeDelta = size - existing.size;` 用于驱逐判断但**从不执行 `this.stats.size += sizeDelta`** → 值变大时持续低估（缓存可无限超 50MB 上限），变小时高估（过度驱逐）。
- **修复要点**：更新 existing.size 的同时累加 delta。
- **核实**：✅

### - [x] H-05　ArgumentStore UNIQUE 约束含 NULL 列 → upsert 失效，重复行无限累积
- **位置**：`src/core/brain/schema.ts:178` + `src/core/brain/ArgumentStore.ts:61-70`
- **证据**：`UNIQUE(claim_id, source_item_id)` 中 SQLite NULL 互不相等 → 管道写入的 arg 不带 sourceItemId（PaperAnatomyParser.normalizeArguments 不产出该字段）时 `ON CONFLICT(claim_id, source_item_id) DO UPDATE` 永不命中，每次深研重跑同论文都插入新行；`storeArgument` 的 `SELECT id … LIMIT 1` 无序，返回任意行 id。
- **修复要点**：source_item_id 改 NOT NULL DEFAULT ''（迁移）或冲突目标改为 `(claim_id, coalesce(source_item_id,''))` 的表达式索引；管道侧补传 sourceItemId。
- **核实**：✅

### - [x] H-06　并行 investigation 的 EvidenceChain 合并丢失（前置条件：exploration 阶段未产出 anatomy links）
- **位置**：`src/core/pipeline/ParallelMutableBag.ts:242-249` + `PipelineSubTaskRunner.ts:586` + `shared-helpers.ts:83-88`
- **证据**（裁定后收窄）：bag 的 mutable 由 `Object.assign({}, parentState.mutable, …)` 构成，`_evidenceChain` 按引用转发——若父 state 已有 chain（exploration 产出了 links）则各 bag 共享同一实例、**不丢失**。仅当 exploration 未产出可解析 links 且非 resume 恢复时，各 sub-task 在自己 bag 上 `new EvidenceChain()`，mergeBag 对象分支用 bag-N 的 `links`/`claimIds` **字段级覆盖** bag-(N-1) 的（数组只在顶层合并，嵌套字段不合并）→ 只剩最后 merge 的 sub-task 的 claim-evidence 链接；矛盾检测（result-builder.ts:373-398）与 epistemic risk 扫描静默失去输入。`getInvestigationParallel()` 默认 true（constants.ts:57）。
- **修复要点**：EvidenceChain 注册为 bag 的自定义合并器（concat links / union claimIds），或 merge 时对 EvidenceChain 实例调用 `chain.merge(other)`。
- **核实**：✅机制 + 🔶可达性（裁定修正：非必然触发）

### - [x] H-07　tracking backflow 60s 超时：孤儿 Zotero 条目必现；重复注入限于 partial/崩溃路径
- **位置**：`src/core/pipeline/presets/research-task.ts:741-751` + `injectIncrementalEvidence.ts:112`
- **证据**（裁定后收窄）：race 超时返回 `{injected:[], eventIds:[]}` → `markInjected`（:751，唯一调用点，位于 `injected.length>0` 守卫内）永不执行；后台 `injectIncrementalEvidence` 继续 `item.saveTx()` 写库 → **已建条目永不进 EvidenceStore（孤儿）+ 事件永不标 digested** 必现。重复注入被 `advanceThemeCursor`（result-builder.ts:514-518）+ `listUndigested` 的 `detected_at > since` 过滤（EventStore.ts:189）挡住——仅在 truncation/partial 路径（游标不推进）或 buildResult 未执行（崩溃）后的下一次运行发生。
- **修复要点**：超时时等待或取消后台注入（传 AbortSignal）；markInjected 改为注入器内部逐事件标记。
- **核实**：🔶（裁定修正）

### - [x] H-08　read-file/parse-csv/parse-json 任意绝对路径读取，零审批零白名单，默认 agent 全工具暴露
- **位置**：`src/core/tool/builtin/atomic/read-file.ts:29-49` + `src/core/agent/toolExecutor.ts:142-145` + `src/core/agent/AgentExecutionLoop.ts:108-110`
- **证据**：read-file 仅约束"绝对路径 + 拒绝 xlsx + ≤5MB"，无目录白名单；三个读工具均不在 WRITE_TOOL_IDS（审批只对 write 工具触发）；默认 agent（AgentRouter 种子 system agent 无 tools 字段）fallback `allowedTools: undefined` 拿到全部 215 工具。提示注入可让 agent 读 `~/.aws/credentials` 等敏感文件进对话并外发 LLM 供应商。
- **修复要点**：读工具纳入审批（首次使用弹确认）或加目录白名单（profile/数据目录）；默认 agent 收窄工具面。
- **核实**：✅

### - [x] H-09　execute-code 的 timeout 参数无上限 → 超时防护可被 LLM 单方面关闭
- **位置**：`src/core/tool/builtin/atomic/code-executor.ts:45-48` + `definitions/reader.ts:104-109`
- **证据**：`const timeout = args.timeout || getPref(...) || 300000` 无 `Math.min` 封顶；schema 声明 number 无 min/max。LLM 传 20 亿 ms → guardTimer kill 对话框 23 天不弹；toolExecutor 的 5 分钟 race 只放弃等待不杀 `startHidden` 进程（`CodeExecutor.ts:511`）→ 任意时长静默进程 + 临时文件永不清理。
- **修复要点**：`Math.min(args.timeout ?? pref, HARD_CAP如600_000)`；race 超时时主动 kill 进程。
- **核实**：✅

### - [x] H-10　sidebar 模式吞掉 handler 未自捕获的异常，且 notify 是唯一应答通道
- **位置**：`src/bridge/BridgeTransport.ts:108`（ChatWindowBridge.ts:222-224 同）
- **证据**：`Promise.resolve(handler(message.payload)).catch(() => {})` —— catch 体为空。handler 中途 throw（如 H-11 的 SQL 错）时前端回调永远等不到事件，UI 停留加载态且零日志。iframe 的 req 路径有 `sendResponse({success:false})` 错误通道，sidebar 路径没有——通道不对称。
- **修复要点**：catch 内 `Zotero.debug` + 向前端派发统一 error 事件。
- **核实**：🔶

### - [x] H-11　CronScheduler.runJob 缺懒初始化 + runJob/tick 无 per-job 锁
- **位置**：`src/core/cron/CronScheduler.ts:119-125`（对比 listJobs:110）
- **证据**：`runJob` 直入 `CronStore.get`；cron.enabled 默认 false（prefs.js:105）时 servicesInit 不调 initialize → `leadero_cron` 表不存在 → "no such table"。缓解：`handleCronRunNow` 的 `.catch` 会回推 `cron_runComplete success:false`（在 sidebar 模式又被 H-10 吞）；UI 先触发过 `cron.list` 则表已建。另：`this.running` 只护 tick-vs-tick（:128-129），runJob 与 tick（或两个 runJob）可并发同一 job → 双跑 agent 轮次双计费，finalizeJob 互相覆盖 state。
- **修复要点**：runJob 补懒初始化；executeJob 加 per-job 锁（runningJobIds Set）。
- **核实**：🔶

### - [x] H-12　cron toggle/delete 结果造假 + 重新启用立即补跑过期任务
- **位置**：`src/bridge/handlers/cronRpc.ts:102-108,117-118`
- **证据**：(a) `if (job) {...}` 之后无条件发 `updated: true`（job 不存在也"成功"）；(b) toggle 直写 CronStore 只改 `enabled/updatedAt`，不重算 `state.nextRunAt` → 禁用期间过期的任务重新启用后下一 tick（CronScheduler.ts:136 `nextRunAt <= now`）**立即执行一轮**（可能是昂贵 agent turn）；(c) delete 无条件 `deleted: true`。另：`CronStore.remove` 的 `result?.changes > 0` 恒 false（Zotero queryAsync 对 DELETE 返回 undefined——📚 db.js 源码定案），目前无调用方消费该布尔（死值）。
- **修复要点**：job 为 null 时回传失败；enable 时重算 nextRunAt = getNextRun(now)；remove 用受影响行数真实回传。
- **核实**：🔶+📚

### - [x] H-13　退出时 flush 判断永不成立 → TokenUsage/ReadingTime/AICache 缓冲与 RemoteExec daemon 关停代码从不执行
- **位置**：`src/hooks/windowLifecycle.ts:107` + `bootstrap.js:35-37`
- **证据**（📚 Gecko 源码升格定案）：`nsWindowMediator.cpp::UnregisterWindow` **先** `OnCloseWindow` 通知、**后**摘链——`onMainWindowUnload` 执行时正在关闭的窗口仍在 mediator 列表，`Zotero.getMainWindows().length === 0` 恒 false → `flushCriticalState()`（TokenUsageStore/ReadingTimeStore/AICache/RemoteExecManager）从不执行。bootstrap.js APP_SHUTDOWN 提前 return 无兜底。附注：即使判断成立，unload 内 `await` 异步 flush 也与进程退出竞速。
- **修复要点**：改 `getMainWindows().filter(w => w !== win).length === 0`；关键缓冲改定期落盘（如 30s）而不依赖退出 flush。
- **核实**：📚（Gecko + Zotero 源码）

### - [x] H-14　shutdown 序列 4 处清理调用未包 try/catch，一个抛错中断全部后续
- **位置**：`src/hooks/shutdownSequence.ts:32,33,209,210`
- **证据**：`chatWindowManager.closeAll()`、`shortcutManager.destroy()`、`readerStateManager.cleanup()`、`progressWindowManager.closeAll()` 裸奔（同文件其余清理全包 try/catch）→ 任一抛异常则其后 cronScheduler.destroy/agentEngine.destroy/unregisterNotifierObserver/`alive=false` 全跳过，disable/enable 循环留僵尸 interval/observer。
- **修复要点**：补齐 4 处 try/catch（与文件既有模式一致）。
- **核实**：🔶

### - [x] H-15　SvgBlock 把未消毒的 LLM SVG 拼进 HTML 再入 Blob iframe（XSS 面）
- **位置**：`src/react/components/Markdown/blocks/SvgBlock.tsx:219-220,277`
- **证据**：`buildSvgHtml` 直接拼接 `code`（LLM 输出的 ```svg 代码块，可被论文/网页内容提示注入），`new Blob([buildSvgHtml(code, …)])` 给 iframe；**全文件 grep "sandbox" 零命中**（iframe 无 sandbox 属性）；仅 innerHTML 路径（:48）调 `sanitizeSvgHtml`。`<svg onload=…>`/内嵌 `<script>`/`<a xlink:href="javascript:…">` 原样进入。blob: 继承创建文档的 principal——XUL 主窗口（chrome 特权）侧栏下为特权执行（特权幅度需运行时确认）。
- **修复要点**：blob 路径同样过 sanitizeSvgHtml；iframe 加 `sandbox` 属性。
- **核实**：✅（拼接+无sandbox）；特权幅度⚠️

### - [x] H-16　useSessionManager 进度事件订阅 stale closure → 跨会话数据错乱
- **位置**：`src/react/hooks/useSessionManager.ts:309-346`
- **证据**：订阅 effect 依赖 `[]`（:345 eslint-disable），闭包冻结首渲染的 `activeSession`/`handleSystemMessage`；`api?.chat.getMessages(activeSession)`（:320-323）与 `api.chat.addMessage(activeSession, …)`（:372）在用户切换/新建会话后仍用旧 id。触发 `compact_done` → 拉旧会话消息 `setMessages` **覆盖当前视图**、系统消息写错库。无 ref 同步（对比 useProgressEvents.ts:59-60 的 sessionIdRef 正确模式）。
- **修复要点**：activeSession/activeSoul 走 ref；或 effect 依赖补齐。
- **核实**：🔶

### - [x] H-17　侧栏"返回列表→选会话"缺执行态清理 → isExecuting 幽灵卡死
- **位置**：`src/react/components/Sidebar/useSessionActions.ts:67-75`（对比完整清理 useSessionManager.ts:831-855）
- **证据**：轻量 handler 只 `setActiveSessionId` + `setSidebarChatSession`；`execution_end` 对非当前 session `break`（useProgressEvents.ts:260-262）不复位 `isExecutingAtom` → 执行中返回列表再选会话 B，ChatPane 重挂载后 B 的 UI 永久显示执行中/输入禁用（直到下次 execution_start）。`pendingAssistantAtom` 幽灵卡片被 `PendingAssistantView.tsx:14` 的 sessionId 过滤挡住（影响有限）。ChatSidebar.tsx:224 的 SessionPane 确实未传 onSelectSession。
- **修复要点**：轻量 handler 补 isExecutingAtom/pendingAssistantAtom 复位。
- **核实**：🔶

### - [x] H-18　四个 FTL key 代码引用但三语言均无定义 → 用户看到裸 key
- **位置**：`grill-no-tree`（grill.ts:103,186,233，还带 `as FluentMessageId` 强转）、`dashboard-hide-tooltip`/`dashboard-expand-tooltip`（DashboardPanel.tsx:192,202,203）、`tracking-tab-domain`（FollowingPane.tsx:271）
- **证据**：grep 三个 locale 目录零定义，`typings/i10n.d.ts` 与 `locale-keys.generated.ts` 也无。React 树 getString 弱类型（M-34 根因），缺失时返回裸 key 本身（react/utils/locale.ts:40,42,73）。
- **修复要点**：补三个 FTL 四个 key（en/zh-CN/zh-TW）+ 重跑 locale 生成。
- **核实**：🔶（全量 grep 复核）

### - [x] H-19　README/configuration.md 仍指向已删除的 XUL 偏好面板 → 新用户找不到配置入口
- **位置**：`README.md:48`、`README-zh.md:121`、`docs/configuration.md:3,95,203,224`
- **证据**：grep 全 src 无 PreferencePanes 注册、addon/ 无 preferences.xhtml；CHANGELOG.md:21 已声明 "Hub is now the sole settings UI"。文档全部指向不存在入口。
- **修复要点**：三处文档改为 Hub 设置入口路径。
- **核实**：🔶

---

## 🟡 MEDIUM（38）

### Pipeline / Agent（6）
| ID | 问题 | 位置 | 修复要点 | 核实 |
|---|---|---|---|---|
| - [x] M-01 | phase-loop truncated 分支的最新 partial 输出被循环外 `phaseResult.output = currentOutput`（旧值）覆盖，与 :286 "保留 partial 供 resume 复用"注释意图相反 | PipelinePhaseRunner.ts:434-454 | break 前同步 currentOutput，或循环外判 truncated | 🔶 |
| - [x] M-02 | 工具 5 分钟 race 超时后底层执行无取消机制继续运行（副作用照常发生，结果丢弃） | toolExecutor.ts:242-258 | 传 AbortSignal 贯穿 executeToolCall/MCP | 🔶 |
| - [x] M-03 | 用户取消后 `approvedIds` 中的工具（含写工具）仍执行：`engine.isCancelled() && !approvedIds.has(tc.id)` | toolExecutor.ts:197 | 取消语义应优先于预批准 | 🔶 |
| - [x] M-04 | force-synthesis 路径 token 不进 costTracker（全库唯一 recordUsage 在 :437）且缺 sessionId/soulId | AgentExecutionLoop.ts:843-912 | 补 recordUsage 与上下文参数 | 🔶 |
| - [x] M-05 | auto_compress 后 `_lastPromptTokens/_lastTotalChars` 不重置；"曾校准→压缩→后续响应无 usage"窗口内 estimatedTokens 钉死高位，误触 force-synthesis/反复注入逼近上限通知 | AgentExecutionLoop.ts:665-670,744-757 | 压缩后清零校准基线 | 🔶（条件窗口已裁定） |
| - [x] M-06 | P1"未读引用"检查在 agent 零阅读记录时整体跳过——全编造场景恰好免检 | citation-verification.ts:139 | Set 全空时按全部未读处理 | 🔶 |

### Bridge / 生命周期（12）
| ID | 问题 | 位置 | 修复要点 | 核实 |
|---|---|---|---|---|
| - [x] M-07 | cron delete 结果造假（无条件 deleted:true） | cronRpc.ts:117-118 | 真实回传 | 🔶 |
| - [x] M-08 | feeds markRead 永远 updated:true（adapter 吞错/不存在都返回 0） | feedsRpc.ts:75-76 + feedAdapter.ts:212-229 | 区分三种结果 | 🔶 |
| - [x] M-09 | cron.enabled 运行时开启无效（start 仅启动时调用一次，无 pref observer），期间健康面板报 healthy | servicesInit.ts:779-787 + backgroundTasksRpc.ts:81-85 | hubPrefWriter 检测到开启时 initialize+start | 🔶 |
| - [x] M-10 | handleGetRecommendations 并发竞态：cancelFn 在两个 await 之后才赋值，后到者覆盖 → 孤儿轮询链最长 60s 双推更新 | handlers/index.ts:104-152 | 进入即置 cancel 标记再 await | 🔶 |
| - [x] M-11 | 任一窗口 unload `agentEngineFactory.cancelAll()` 取消**全部**窗口在途执行（工厂全局作用域） | SidebarBridge.ts:105-108 + ChatWindowBridge.ts:263 | 按会话/bridge 作用域取消 | 🔶 |
| - [x] M-12 | 单窗口 unload 全局注销 reader sections 与 ReaderIntegration（模块级单例），多窗口下关一窗其余窗口功能连带消失 | windowLifecycle.ts:93,99 + readerSections.ts:172-181 | 引用计数或只在最后一个窗口注销 | 🔶 |
| - [x] M-13 | switchSoul 无 payload 守卫：undefined soulId 在 SidebarBridge（无守卫展开）清掉字段、在 ChatWindowBridge（!==undefined 守卫）忽略——同一 handler 两宿主行为分叉 | sharedActions.ts:18-19 + SidebarBridge.ts:79-81 | 统一守卫 | 🔶 |
| - [x] M-14 | notify 无 destroyed/closed 守卫，窗口关闭后异步回调仍向死窗口 dispatch（对比 ChatWindowBridge.sendResponse 有 target.closed 检查） | BridgeTransport.ts:42-50 | dispatch 前判 destroyed | 🔶 |
| - [x] M-15 | `_pageLabels` 导航整段是**死代码**：`reader._internalReader._pageLabels` 属性不存在（Reader 实际存于 `_state.pageLabels`）→ 非数字 pageLabel 定位静默 no-op；且循环 i=1/i-1 按错误的 1 基假设写，即使属性修好也偏移一页。`useReaderTextSelection.ts:35` 同病 | sharedActions.ts:174-193 | 改用 `_state.pageLabels`（0 基） | 📚（Zotero reader 源码） |
| - [x] M-16 | CronScheduler runJob 与 tick 可并发同一 job（无 per-job 锁，见 H-11） | CronScheduler.ts:119-147 | per-job 锁 | 🔶 |
| - [x] M-17 | 18 处 handler 顶层无守卫解构 `const {id} = payload`，payload undefined 即 TypeError（iframe 路径回 success:false，sidebar 路径被 H-10 吞） | cronRpc.ts:74/101/116、feedsRpc.ts:46/74、sharedActions.ts:18/53/74、approval.ts:55/70、session.ts:19/95/131、sendMessage.ts:1082/1210、research.ts:16/124/213 | 统一 `payload || {}` + 字段校验 | 🔶 |
| - [x] M-18 | remoteDefaults 写裸 key 到全局 pref 分支（无 `extensions.zotero.leadero.` 前缀），全库无读取方——死写入 + 污染全局命名空间（功能无损：prefs.js:114-116 已有正确默认值 + 一致性测试互锁） | servicesInit.ts:800-808 | 删除该段或改带前缀 | 🔶（功能后果被反证，降格为清理项） |

### PDF / 嵌入 / 翻译 / 研究（7）
| ID | 问题 | 位置 | 修复要点 | 核实 |
|---|---|---|---|---|
| - [x] M-19 | Windows 超时 proc.kill() 只杀 cmd.exe（.bat 经 cmd 宿主），java.exe 孤儿 200-400MB；同时信号量已释放，JVM_SEMAPHORE(2) 限额被击穿；Unix /bin/sh 分支同病 | OpenDataLoaderPdfClient.ts:475-523 | `taskkill /T /F` 或 Job Object；超时不放行信号量 | 🔶 |
| - [x] M-20 | 取消传播三处断裂：(a) execJava 签名无 signal，运行中 JVM 无法取消；(b) 用户取消抛 MinerUInfraError 被 backendSelector 判为 infra → 触发次级后端对同一 PDF 再解析一遍，/abort/i 同归 infra；(c) JsonAdapter aborted 返回"成功空结果"被下游转成 no-text 内容错误 | OpenDataLoaderPdfClient.ts:251,743 + MinerUApiClient.ts:143,197 + backendSelector.ts:188,210 + OpenDataLoaderJsonAdapter.ts:784-798 | AbortError 独立分类不触发回退；aborted 上抛 | 🔶 |
| - [x] M-21 | removeCustomStyle 调不存在的 `Zotero.Styles.remove`（正确是 `Zotero.Styles.get(name).remove()` 实例方法）→ 守卫恒假，功能永久 no-op 静默返回 false | CiteManager.ts:550-551 | 改实例方法调用 | 📚（Zotero styles.js 源码） |
| - [x] M-22 | ONNX pipeline 懒加载无并发去重：并发 embed() 各自加载，后完成者覆盖 cachedPipeline，前者 InferenceSession 无人 dispose（WASM 堆滞留）；embedText 间未串行化（embedBatch 注释自认 NOT concurrency-safe 但只管批内） | LocalEmbeddingProvider.ts:81,105 + EmbeddingsManager.ts:47-69 | in-flight promise 去重 | 🔶 |
| - [x] M-23 | `odlMarkdown` 同键混存两种语义：50 页截断/24h（ContextBudgetManager:234、pdfStructure:26）与全文/7 天（AutoAnalyzer:468-472）；annotationsWorkflow:118 期望全文却可能命中截断版；AICache 更新路径还会把 7 天降格 24h；且 AutoAnalyzer:444 `if(existing) return` 使全文版永无机会覆盖 | AICache.ts:507 等 | 键加 scope 参数（full/50p）区分 | 🔶 |
| - [x] M-24 | 同一 PDF 并发解析无 in-flight 去重（对照 SectionTreeCache.ts:33 有标准做法）→ 并发双 JVM 打满信号量(2) | PdfTextProvider.ts:57-63 | pending map 去重 | 🔶 |
| - [x] M-25 | 错误分类子串匹配 `"java"`：`java.lang.NullPointerException` 堆栈被误诊 java-missing（infra）→ 触发回退 + 谎报"Java 不可用" | backendSelector.ts:220-221 | 匹配 "is not recognized"/"not found" 等启动期特征 | 🔶 |

### 前端（8）
| ID | 问题 | 位置 | 修复要点 | 核实 |
|---|---|---|---|---|
| - [x] M-26 | LiveProgress 在 JSX 文本位二次 escapeHtml → `&`/`'` 显示为 `&amp;`/`&#039;` | LiveProgress.tsx:291,298,331 | 去掉 escapeHtml | 🔶 |
| - [x] M-27 | 乐观更新在 API 方法缺失时 early return 不回滚（删除/置顶/改名三处）→ 幽灵操作，刷新后回滚 | useSessionActions.ts:84,128,156 | early return 前回滚乐观变更 | 🔶 |
| - [x] M-28 | 删除当前会话后未同步 sidebarChatSessionIdAtom（ChatPane 的实际驱动），也未处理 remaining 为空 | useSessionActions.ts:90-94 | 双 atom 同步更新 + 空列表兜底 | 🔶 |
| - [x] M-29 | CompletedResearchView 参考文献链接 `href={match[2]}` 无协议过滤，绕过 sanitizeSchema 白名单（反引号形式 `javascript:alert\`1\`` 可通过正则） | CompletedResearchView.tsx:411,431-438 | http(s) 白名单后再渲染 | 🔶 |
| - [x] M-30 | useResearchWorkflow 自动导航无"仅首次"守卫：reader 模式用户手动切换/新建会话被强制拉回 findLatestSessionByItemId 结果 | useResearchWorkflow.ts:64-78 | 首次闩锁 | 🔶 |
| - [x] M-31 | 流式 flush 定时器仅 stream_end 与卸载清除；错误中断无 stream_end 时 150ms 定时器空转至卸载 | useProgressEvents.ts:638,647,679 | error/execution_end 路径补 clearInterval | 🔶 |
| - [x] M-32 | sanitizeSchema `'*'` 放行 style 属性，rehype-raw HTML 通道可注入任意内联样式（仿冒 UI/覆盖层） | sanitizeSchema.ts:18-19 | 收紧 style 或仅白名单属性值 | 🔶 |
| - [x] M-33 | registerReadItemId 不检查工具名：任何带 itemId 的成功调用（update-item-field 等）把条目"洗白"为已读，稀释 unread_source 检测 | AgentExecutionLoop.ts:608-613 | 限定 READING_TOOLS 名单 | 🔶 |

### 安全（2）
| ID | 问题 | 位置 | 修复要点 | 核实 |
|---|---|---|---|---|
| - [x] M-34 | 代码执行白名单只匹配代码**首行**（`command.split("\n")[0]`）+ 前缀 glob：首行 `Get-Date` 命中 `Get-*` 即放行后续 `Remove-Item -Recurse …` | PermissionManager.ts:535,549-553 | 按行逐条匹配或拒绝多行 payload 走白名单 | 🔶 |
| - [x] M-35 | Cu.Sandbox 回退路径（无 node 机器）：同步死循环冻结主线程，Promise.race 超时永不触发，无逃生 UI | CodeExecutor.ts:341-362 | 主路径失败时禁用 execute-code 或仅允许 JS（vm timeout 可中断） | 🔶（条件：系统无 node） |

### i18n（3）
| ID | 问题 | 位置 | 修复要点 | 核实 |
|---|---|---|---|---|
| - [x] M-36 | i10n.d.ts / locale-keys.generated.ts 落后 FTL 2 个 key（pref-hooks-placeholder、pref-security-codeexec-whitelist-placeholder），经弱类型 placeholderKey 引用无法编译期捕获 | en-US/preferences.ftl:785,791 | 重跑 build + gen-locale-keys | 🔶 |
| - [x] M-37 | React 树 getString 弱类型 `(key: string)`（主树强类型 FluentMessageId），缺失 key 静默裸显——H-18 的根因 | src/react/utils/locale.ts:61 | react 树收敛到 FluentMessageId 或加 lint 规则 | 🔶 |
| - [x] M-38 | zh-TW 缺 mainWindow.ftl（en-US/zh-CN 有）——目录结构不一致（该文件本身是死 key，见 L-24，可三边同删） | addon/locale/zh-TW/ | 补文件或统一删除 | 🔶 |

---

## ⚪ LOW（41）

### Pipeline / Agent（14）
| ID | 问题 | 位置 |
|---|---|---|
| - [x] L-01 | result-builder 死变量 fallbackRaw（声明后零引用） | result-builder.ts:174 |
| - [x] L-02 | progress.startedAt 每轮迭代被 Date.now() 覆盖（语义为启动时间；当前无消费者） | AgentOrchestrator.ts:125,161,208 |
| - [x] L-03 | reload 不清过时 defaultAgent（旧引用可能已不在新列表） | AgentRouter.ts:178-192 |
| - [x] L-04 | initialize 无并发防护（initialized 只挡已完成态） | AgentRouter.ts:161-176 |
| - [x] L-05 | ConcurrencyQueue 调大上限后 pending 不补位（drainNext 只在任务结束时调用） | ConcurrencyQueue.ts:78-85 |
| - [x] L-06 | resume 错误路径不 flush/checkpoint（startPipeline 有），:577 注释自称 mirror 但不完整 | PipelineEngine.ts:573-614 |
| - [x] L-07 | emptyExhausted 后 follow-up 队列非空时 continue 丢弃带错误的 result（延迟非永久丢失，引擎态已 error） | AgentExecutionLoop.ts:1033-1045 |
| - [x] L-08 | preserveCancel 死选项（4 处调用方全传 false） | AgentEngine.ts:258-261 |
| - [x] L-09 | compactionPersistedSummary 先 clear 再 triggerSessionReflection → AgentEngine:532 的 has() guard 恒真（靠 session.summary 兜底） | AgentExecutionLoop.ts:1102-1107 |
| - [x] L-10 | pre-search race 输掉的搜索继续后台跑（浪费 API；unhandled rejection 已被裁定不成立——race 已挂接回调） | research-task.ts:769-787 |
| - [x] L-11 | R10 注释写 0.15/0.05/0.1，实际 0.25/0.10/0.15 | citation-verification.ts:169-172 vs 222-224 |
| - [x] L-12 | 无意义 catch（两分支同为 throw error） | PipelinePhaseRunner.ts:661-663 |
| - [x] L-13 | 并行子任务仅在全部完成后 checkpoint 一次（串行逐个保存），中途崩溃丢整阶段进度 | PipelineSubTaskRunner.ts:596 vs 348 |
| - [x] L-14 | soulId 误传 sessionId：查不到即**强制回退 default soul**（比传 undefined 走 getActiveSoul 更差） | PipelineSubTaskRunner.ts:111,285,501 + PipelinePhaseRunner.ts:845 |
| - [x] L-15 | force-synthesis 传 messages 可变引用（主调用是 [...messages] 浅拷贝） | AgentExecutionLoop.ts:844 vs 250 |

### Bridge / 生命周期（5）
| ID | 问题 | 位置 |
|---|---|---|
| - [x] L-16 | saveAsNote catch 丢弃 err（无宿主日志；前端有 error 事件） | sharedActions.ts:60-66 |
| - [x] L-17 | anchorProbeJudge 无 detach 且 shutdown 无清理 → disable/enable 循环后 turn:end 订阅成僵尸 | servicesInit.ts:829 + AnchorProbeJudge.ts |
| - [x] L-18 | hubPrefWriter 运行中的健康检查直接 return 丢弃新触发（不补排） | hubPrefWriter.ts:45 |
| - [x] L-19 | prefChanged 广播只覆盖 hub/chat 窗口，主窗口 sidebar 收不到 → pref 显示陈旧 | broadcastPrefChanged.ts:18,36 |
| - [x] L-20 | itemsView/collectionsView 引用捕获一次，视图重建（库切换等）后监听失效；cleanup 可能摘错对象 | zoteroMonitors.ts:39,58,97-100 |
| - [x] L-21 | addon.data.initialized 写后零读取，未用作重入门闩 | hooks.ts:48 |

### PDF / 嵌入 / 翻译（7）
| ID | 问题 | 位置 |
|---|---|---|
| - [x] L-22 | 发布代码残留开发机绝对路径（D:\IGV_2.17.3\jdk-17\bin\java.exe、本地 JAR 路径），候选表排在 PATH 之前，存在即命中 | OpenDataLoaderPdfClient.ts:208-215,306 |
| - [x] L-23 | clearTranslationCache 零调用；翻译缓存键不含 apiKey/model/url（会话级 Map，重启即清） | translationEngines.ts:392-396,421 |
| - [x] L-24 | getArgumentsForItem 按 modality 字典序排序（实为中间两项颠倒的任意序；已 import modalityRank 未用） | ArgumentStore.ts:121 |
| - [x] L-25 | 同名 alt 图片互相覆盖 + HTML 回退 image-N 命名再撞 | OpenDataLoaderPdfClient.ts:666,674 |
| - [x] L-26 | --pages start>end 时静默解析全文（无告警） | OpenDataLoaderPdfClient.ts:736-738 |
| - [x] L-27 | 本地 MinerU /file_parse fetch 无超时（健康检查有 5s、云端有 5min 上限，唯独本地无界） | MinerUApiClient.ts:263-267 |
| - [x] L-28 | runProcess 成功后超时 setTimeout 不 clearTimeout（闭包扣留至多 300s，无功能损害） | OpenDataLoaderPdfClient.ts:510-523 |

### 前端 / 安全（10）
| ID | 问题 | 位置 |
|---|---|---|
| - [x] L-29 | citations.ts data-session-id 未转义注入属性（同文件其他属性都有 escapeHtml；被 sanitize 剥 on* 兜底） | citations.ts:83 |
| - [x] L-30 | verification/citation 预处理与搜索高亮作用于整段 markdown 不区分代码块 → 代码块内显示污染 | MarkdownRenderer.tsx:332-340 |
| - [x] L-31 | getString 插值用字符串替换串形式，$&/$'/$` 特殊序列生效（用户可控值经 verification-mismatch-line 流入） | react/utils/locale.ts:52-55 |
| - [x] L-32 | research_paused 不清 streamingContentAtom/isStreamingAtom（session_changed/execution_end 均清） | useProgressEvents.ts:495-506 |
| - [x] L-33 | CodeExecutor 临时文件 Date.now() 命名，同批并发（默认 3）同毫秒互踩 | CodeExecutor.ts:833,737 |
| - [x] L-34 | JS 路径输出不经 maxOutputLength 截断（提前 return 跳过；Node/Sandbox 两路均原样返回）→ 超长输出内存峰值 | CodeExecutor.ts:70-72,152-157,278-282 |
| - [x] L-35 | exportBibtex 手工回退字段裸插值不转义 {}/\ → .bib 注入（受害者在本地 LaTeX 展开宏） | export.ts:177-184 |
| - [x] L-36 | execute-code 工具描述谎称 "NO access to Zotero's database"（python/powershell 等以完整 OS 权限运行；审批弹窗自己都承认）——误导 LLM 与用户 | definitions/reader.ts:88 |
| - [x] L-37 | export-docx 描述称保存到指定目录，实际是交互式另存为对话框 | definitions/export.ts:34 + filePicker.ts:324-328 |
| - [x] L-38 | patchPresetTools 纯并集无"用户曾裁剪"标记 → 用户裁剪的 canonical 工具每次启动被加回 | AgentRouter.ts:220-237 |
| - [x] L-39 | CrossSoulValidator 白名单含不存在的工具 id 'get-related-items' | CrossSoulValidator.ts:33 |

### i18n / 文档（4）
| ID | 问题 | 位置 |
|---|---|---|
| - [x] L-40 | mainWindow.ftl 6 个脚手架 key 运行时不可达（initLocale 只加载 addon+preferences 两个 FTL）；README badge "7.0–9.*" 与 FAQ "Zotero 9 and above" 自相矛盾 | src/utils/locale.ts:6-15 + README.md:14,137 |
| - [x] L-41 | 死 locale key 清理完成（独立复核数量级吻合；preferences.ftl 死亡率高达 54%——与面板移除互为佐证）。清理前按组人工确认（动态前缀豁免存在误差） | addon/locale/ |

### 裁定过程中新发现（2）
| ID | 问题 | 位置 |
|---|---|---|
| - [x] L-42 | `result?.changes > 0` 对 DELETE 的 queryAsync 恒 false（返回 undefined）——同模式 5 处：CronStore.ts:86、AgentStore.ts:92、ProtocolStore.ts:224、PipelineStore.ts:167、BrainKnowledgeStore.ts:763（当前均无调用方消费，属埋雷） | 各 Store |
| - [x] L-43 | useReaderTextSelection.ts:35 `labels[pageIndex + 1]` 同样访问不存在的 _pageLabels 属性，恒走 fallback（并入 M-15 修复） | useReaderTextSelection.ts:35 |

---

## 附录 A：被推翻 / 削弱的子论断（防止误修）

1. **pre-search unhandled rejection**（原 L10 一半）：`Promise.race` 对每个入参立即挂接回调，后到的 reject 会被吞掉，**不会**产生 unhandledrejection。后台继续运行为真（已收录 L-10）。
2. **remoteDefaults 功能性后果**（原 M7 一半）：`addon/prefs.js:114-116` 已用正确的带前缀分支声明同一默认值，且 `defaults.ts:154-156` 有一致性测试互锁——**用户功能无损**，只剩死写入/全局命名空间污染（降格收录 M-18）。
3. **启动 onMainWindowLoad 系统性双触发**（原 M11 一半）：与 zotero-plugin-template 官方模式同构，Zotero plugins.js 的 mainWindowListener 不向已开窗口重放；onStartup 补偿循环是"会话中途启用插件"所需。**正常启动不双触发**。registerSidebar 若被二次调用的监听器覆盖缺陷保留为潜伏项（附录 B）。
4. **leaderoAPI 晚注入导致永久 loading**（原 L4）：两条 legacy 注入路径（sidebar.ts:398、ChatWindowBridge.ts:134）都在 React 挂载**之前**同步完成，当前不可触发（保留为脆弱性，见附录 B）。
5. **H-06 收窄**：exploration 阶段产出 anatomy links 时各 bag 共享父 EvidenceChain 实例，**不丢失**；仅"exploration 无 links 且非 resume"时触发。
6. **H-7 收窄**：完整运行的 `advanceThemeCursor` + `detected_at > since` 过滤挡住重复注入；孤儿条目与未标记事件仍必现。
7. **M-9（前端 M9→M-35）收窄**：Cu.Sandbox 冻结仅在系统无 node 的回退路径（Node 主路径 vm timeout 可中断同步循环）。
8. **modality 排序**（L-24）：非"完全相反"，实际产出 definitive, possible, probable, speculative——中间两项颠倒的任意序。

## 附录 B：潜伏项（缺陷存在、当前无触发路径，改动相关代码时注意）

1. `sidebar.ts:109-112`：registerSidebar 若对同一窗口二次执行，openChat 监听器累积且旧数组被覆盖（remove 回调孤儿化）。
2. `CodeExecutor.ts:695-701` buildBatContent 引号不转义：当前调用链不传 args/workingDir，一旦有人传参即成 cmd 注入。
3. `useLeaderoAPI.ts:315-321` useMemo([]) 一次性捕获 window.leaderoAPI：当前注入时序安全，新增"挂载后才注入"的宿主即触发永久 loading。
4. `ExecuteCodeArgs.inputArgs` 未在 schema 声明但可被 LLM 传入并直达 vm 上下文（与 C-2 逃逸面同源）。
5. H-15 的 blob iframe 特权幅度（chrome vs content principal）未运行时确证，但"无 sandbox 属性 + 无消毒"是静态事实。

## 附：本轮审计确认干净的部分

- 三个 addon.ftl key 集合完全一致（2927 个，两两 diff 为 0）；i10n.d.ts ↔ locale-keys.generated.ts 同步（仅落后 FTL 2 key，见 M-36）。
- HypothesisTree.ts 删除无残留引用；package.json scripts 引用文件全部存在；zotero-plugin.config 与目录结构一致。
- VerificationPanel 无 bug；useProgressEvents 订阅/退订成对；AgentEngine 异步互斥与 forceReset 锁释放正确；MCP Server 的 execute-code/reset-data 恒定拒绝；工具结果入库前有 sanitizeExternalContent；http 错误路径无 API key 泄漏。
- vitest 477/481 通过；双 tsc 树干净（2026-08-14 快照）。
