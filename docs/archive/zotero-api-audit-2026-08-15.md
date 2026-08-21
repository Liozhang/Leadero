# LeadeRo ↔ Zotero 7 API 对照审计（2026-08-15）

> **修复状态（2026-08-15，同日完成）**：14 BUG + 8 RISK + OB1/OB3 全部修复（B1-B14、
> R1-R8、OB1 部分[16 处 Pattern A 站点转 catch 内 e.status]、OB3）。
> 验证：tsc 干净；vitest 573 passed（唯一失败 slashCommands.test.ts 为修复前即存在的
> 无关 React 树 drift）。衍生发现并修复：`listAllItems` 默认 `libraryID ?? 0` 恒空
> （userLibraryID 实为 1，改为 `Zotero.Libraries.userLibraryID`）；测试基建发现：
> vitest 模块沙箱内裸 `Zotero` 与 `(globalThis as any).Zotero` 解析不同，src 代码
> 必须用裸标识符（见 tagItems.ts 注释）。
> 新增文件：`src/core/task/externalDb.ts`（DBConnection + 主库迁移）、
> `handlers/tags/tagItems.ts`（按标签名跨库解析 item）。

对照基准：`D:\github_code\zotero` @ d54327a（main 线，7.0.0 之后）。方法：五路并行审计
（Items/Collections、Search、DB/HTTP、Attachments/Annotations/Tags、Reader/URI/misc），
每条结论均在两侧源码核实（leadero 调用点 + Zotero 源码行号）。

总计：**14 BUG / 8 RISK / 5 OK-BUT / 30+ FINE**。

---

## BUG（运行时必炸或行为错误）

### B1. `Zotero.Items.getByTag` 不存在 — 3 处调用全部 TypeError
- `src/core/tool/builtin/handlers/tags/tags.ts:127-128`（manage-tags delete 路径）
- `src/core/tool/builtin/handlers/undo/capturePreState.ts:87,93`
- Zotero 全树无此方法（`git log --all -S` 亦无历史）。正确原语：
  `Zotero.Tags.getTagItems(libraryID, Zotero.Tags.getID(name))`（`data/tags.js:213,86`）。

### B2. `executeTransaction` 内 `addItem` 未 await — 与 COMMIT 竞态
- `handlers/collections/collections.ts:163,168`。`Collection.addItem` 内部
  `requireTransaction()` + `await item.save()`（`data/collection.js:412-438`），
  浮动 promise 可在事务结束后运行 → 间歇性"未加入集合"。同文件 :264/:290 已正确 await。

### B3. `collection` 条件传数字 ID → 关键词搜索恒 0 结果
- `handlers/library/searchItems.ts:99-105`。`collection` 条件要 **key**（`search.js:408-414`），
  数字 ID 解析失败 → `itemID IN (0)`。应改用 `collectionID` 条件（`fulltextQA.ts:25` 即正确写法）。
  加重因素：`searchLibrary`（`items/crud.ts:13`）未设 `s.libraryID`，key 无从解析。

### B4. 不存在的 `sort` 条件 → detect-external-annotations 必抛
- `handlers/annotationsExport/annotationsExport.ts:264` `addCondition("sort", ...)`。
  `searchConditions.js` 无此条件 → `hasOperator` 抛 `ZoteroInvalidDataError`。
  Zotero 无排序条件；应对返回 ID 数组自行排序。

### B5. `dateAdded isAfter "365 days ago"` 静默空结果
- `builtin/feedTools.ts:362`。`strToDate` 解析不出年份 → `'____-__-__'` → `=0`，
  外层 catch 不触发。正确写法：`("dateAdded","isInTheLast","365 days")`。

### B6. search-items 工具描述 joinMode 指导反了
- `definitions/search.ts:8`：OR 需要 `operator:'any'`；文档写 'all'（=AND=默认）。LLM 永远拿不到 OR。

### B7. `queryAsync` 第三参 `{db: dbPath}` 是臆造选项 — 任务表写进主 zotero.sqlite
- `src/core/task/TaskStore.ts`、`TaskContextStore.ts`（42 处）+ `undoScheduling.ts:44-64`。
  db.js 的 `queryAsync` options 仅 `noParseParams/ignoreDBLock/onRow/noCache`（db.js:608-643），
  `_getConnection()` 完全忽略参数（db.js:1453-1462）。`leadero_tasks.sqlite` 从未被创建，
  tasks/task_tags/task_contexts 建到了用户主库。正确 API：`new Zotero.DBConnection(path)`（db.js:1466+）。

### B8. RepoBackend 304 ETag 分支是死代码
- `src/core/tracking/RepoBackend.ts:45-53`。无 `successCodes` 时 http.js 对 304
  reject（http.js:461-477,552）。修复：`successCodes: [200, 304]`。

### B9. `convertLinkedFileToStoredFile(attId)` 传 ID 不传 item
- `handlers/batch/batch.ts:549`。签名 `(item, options)`，立即调用 `item.isLinkedFileAttachment()`
  （attachments.js:3138-3140）→ TypeError。linked→stored 转换路径必炸。修复：`Zotero.Items.get(attId)`。

### B10. `hasCacheImage` 未 await — Promise 恒 truthy
- `annotationsExport.ts:220-221`。`annotations.js:67-69` 为 async。过滤失效 →
  缺图 annotation 走 `getBinaryContents` 抛错，连累整个 item 导出。

### B11. `File.getBinaryContents` 传字符串路径 + 错误的 Uint8Array 转换
- `annotationsExport.ts:223,229-231`。该 API 同步、已废弃、要求 nsIFile（file.js:135-149）；
  字符串直接抛。应 `await Zotero.File.getBinaryContentsAsync(imgPath)`（file.js:313，接受字符串），
  且二进制串→字节需正确转换（`new Uint8Array(str)` 不对）。图片注释导出分支实际不可用。

### B12. `Reader.open(attId, { location })` 包了一层 — 定位参数全部失效
- `handlers/reader/reader.ts:175`、`src/bridge/handlers/sharedActions.ts:222`。
  签名 `open(itemID, location, options)`（reader.js:2872）。location 形如
  `{annotationID, pageIndex, pageLabel}`（reader/src/common/reader.js:355-358）。
  修复：`open(pdfAttId, location)`。阅读器定位功能静默失效、工具却报告 navigatedTo。

### B13. RetractionAdapter 初始化自我炸掉 → 所有撤稿检查恒 false
- `src/core/zotero/retractionAdapter.ts:40` `Notifier.trigger("retractions:updated")`
  缺 type 参数 → notifier.js:132-140 抛 Invalid type → 自身 catch 置 `initialized=false`
  → `checkItem` 恒返回 `{isRetracted:false}`。比报错更糟：静默错误结论。

### B14. RetractionAdapter 探测不存在的 API + 错误的就绪标志
- `retractionAdapter.ts:29`（`initialized`，实际是 `_initialized`，retractions.js:36）、
  `:92-93`（`getRetractionReason/getRetractionSource` 不存在）、`:243-245`
  （`isRetractedByIdentifier/checkRetraction` 不存在）。retractions.js 实际暴露：
  `isRetracted/shouldShowCitationWarning/hideRetraction/getRetractionsFromJSON/hasRetractedItems`。
  reason 恒 "Unknown reason"、identifier 查询恒 null。

## RISK（特定条件下出错/丢数据）

- **R1** 同步 `Items.get/Collections.get` 对"已注册未加载"ID 抛 `UnloadedDataException`
  而非返回 false（dataObjects.js:120-126）。SQL 直查 ID 再 `Items.get` 的站点
  （backlinks.ts:19、journals.ts、analysis/tags.ts:40、retractionTools.ts:95、pdf.ts:29）最易踩。
- **R2** `item.getField` 在 itemData 未加载时抛 UnloadedDataException（item.js:294-299）；
  Zotero 无 getFieldAsync。稳妥路径：`item.loadDataType('itemData')`。
- **R3** `getAttachments/getNotes/getAnnotations` 全部未传 `includeTrashed` —— 批量迁移
  linked→stored 时（batch.ts:583-586）垃圾箱内的 note/annotation 被遗留在被删除的旧附件上
  （静默数据丢失边角）。
- **R4** 13 处程序化 `new Zotero.Search()` 均未设 `s.libraryID` → 搜索横跨用户库+全部群组库，
  与工具描述"your library"不符（search.js:1333-1337）。
- **R5** Semantic Scholar 调用（paper-quality-scorer.ts:35,61；research.ts:79,106,127）
  未设 `errorDelayMax:0` → 继承 Zotero 默认最长 1 小时的 429/5xx 退避重试（http.js:7-8,1528+）
  → agent 循环可能挂死数分钟到一小时。其余 25 处站点均已正确设 0。
- **R6** 标签重命名库推导 `LIMIT 1`（maintenance.ts:216-226）——同名标签跨库时只改一个库。
- **R7** QuickCopy BibTeX 导出路径必失败（export.ts:197-204；`unserializeSetting("biblatex")`
  → Invalid mode 抛出，且返回经 callback 而非数组）→ 永远落到手写降级生成器。可用性损失而非崩溃。
- **R8** relationshipGraph.ts:56 仅在用户库解析 relations，群组库条目静默出图不全。

## OK-BUT（可用但值得知道）

- **OB1** ~18 处 `await HTTP.request` 之后的 `status >= 400` 检查是死代码（默认非 2xx 即 reject）；
  401/403/429 的专属提示语不可达，错误全部走泛化 catch（core.ts:53+、openalex、arxiv、github、
  doiLookup、citations、lens 等）。
- **OB2** readerAnnotation 依赖 Reader 私有内部（`_readers/_initPromise/_internalReader/
  _primaryView/_pdfPages`）——当前全部存在，Zotero 升级易碎。
- **OB3** `Libraries.getType` 已废弃（libraries.js:192-195，刷 debug 日志）；已有 `libraryType` 回退。
- **OB4** `collectionID` 条件在集合未加载时被静默丢弃（search.js:378-390）→ 搜索范围意外放宽。
- **OB5** 搜索返回 ID（非 item）的约定全部处理正确，但依赖隐式类型判断（`typeof a === "number"`）。

## FINE（核实无误，抽样列出）

- **事务纪律 100% 正确**：31 个 `executeTransaction` 块内全部用 `save()`/`erase({tx:false})`，
  无一处 saveTx/eraseTx 嵌套（嵌套=30s 死锁超时）。TX_CHUNK=50 分块合理。
- `Items.getAsync` 101 处中 97 处有 null 检查；`getByLibraryAndKey(Async)`、`Items.getAll` 正确。
- `Attachments.importFromFile` 3 处全部用 options 对象形式；LINK_MODE 常量值正确；
  `importFromSnapshotContent` 参数正确且规避了 parentItemID/collections 互斥。
- `Annotations.saveFromJSON(att, json)` 参数序正确、key 已生成、无需预建 item（annotations.js:222-228）；
  `toJSON` 往返闭环正确。
- `Tags.rename(libraryID, old, new)` 参数序正确；`getID/getTagItems` 正确；所有 addTag/removeTag
  后均正确 save。
- `HTTP.request` 28 处的 options 键全部真实存在（headers/body/timeout/responseType/errorDelayMax），
  无臆造键；responseType 与读取方式配对正确；`HTTP.download(url, path, {headers, timeout})` 签名匹配。
- `URI.getItemURI/getURIItemLibraryKey`、`Libraries.getAll/userLibraryID`、`Utilities.Item.itemToCSLJSON`
  （同步，与 editorInstance.js 用法一致）、`File.getContentsAsync(path, null, 5)`（PDF magic 校验）、
  `Prefs.get`（分支相对键）、`ItemTypes.getName`（同步）、`Profile.dir` 均正确。
- erase vs trash 语义无混淆：trash=`.deleted=true`+save，emptyTrash=`erase({tx:false})`。
- saved-search 的 create/run/list/delete/revert 全链路正确（name 预校验、条件往返、search() 返回 ID 正确映射）。

## 冲突裁决记录

misc 路审计曾声称 `{db:}` 选项受支持（误读 db.js:608 注释）；DB 路审计给出反证并经主会话复核：
`_getConnection = function ()` 不接收参数（db.js:1453），全文件无 `db` 选项键。**B7 成立。**

## 建议修复优先级

| 批次 | 内容 | 理由 |
|---|---|---|
| P0 | B7（DB 污染主库）、B13+B14（撤稿恒 false）、B1 | 数据完整性/静默错误结论 |
| P1 | B3+B4+B5+B6（搜索四连）、B12（Reader 定位）、B9、B2 | 功能整体不可用 |
| P2 | B8、B10、B11、R3、R5 | 导出/转换/网络健壮性 |
| P3 | R1/R2/R4/R6/R8、OB1（死代码清理） | 边角加固 |
