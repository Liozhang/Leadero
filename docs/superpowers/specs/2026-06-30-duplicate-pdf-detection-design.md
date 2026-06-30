# 同一 Item 内重复 PDF 检测与清理设计

**日期**: 2026-06-30
**作者**: Claude Code + 用户协作设计
**状态**: 待审核

## 背景

Zotero 原生的 `Zotero.Duplicates`(`xpcom/duplicates.js`)只检测 **item 级别**的重复(标题/作者/DOI/ISBN 模糊匹配),完全忽略 attachment 级别。用户在长期使用过程中,经常因重复下载、重新导入、同步冲突等原因,在同一 item 下累积多个 PDF attachment——其中部分是**字节完全相同**的重复文件。

这些重复 PDF 带来三个问题:

1. **存储浪费** — 同一文件存多份(尤其大 PDF)
2. **标注分裂** — 用户可能在新 PDF 上加了标注,旧 PDF 上也有,导致同一文献的标注分散在多份 PDF 上
3. **Reader 选择困惑** — 双击 item 时 Zotero 用 `getBestAttachment()` 选一个,用户实际打开的 PDF 可能不是自己最近标注的那份

Leadero 现有 batch 框架(`src/core/tool/builtin/handlers/batch.ts`、`src/shortcuts/batch.ts`、`src/modules/menuManager.ts`)已有 `batchCheckAttachments`、`batchRenameAttachments`、`mergeAllDuplicates` 等模式,本功能完全套用现有模式。

## 设计原则

- **复用现有 batch 框架** — 不新建 Bridge 通道、不新建 React 视图,加菜单项 + handler + shortcut 即可
- **保留旧 PDF** — 用户明确语义:"旧的才是权威的";用 `dateAdded` 最早判定"旧"
- **标注必须先迁移后删** — Zotero 数据库 `itemAnnotations` 表 FK 是 `ON DELETE CASCADE`(`userdata.sql:238`),直接 trash 新 PDF 会连带删除其所有标注——必须先迁移可迁移标注,再 trash
- **三级筛选降低 MD5 开销** — `item 内 ≥2 个 PDF` → `文件大小相同` → `MD5 相同`。前两级只读 DB 字段/缓存属性,只有真正可疑的 PDF 对才计算 MD5
- **破坏性操作必须 confirm + 可恢复** — 沿用 XUL confirm 对话框 + `Zotero.Items.trash()` 软删除(不调用 `eraseTx` 永久删除)
- **冲突标注跳过** — 旧 PDF 已有相同 position 的标注时,不迁移该标注,让它随新 PDF 一起 trash(可从回收站恢复)
- **同 item 内多组重复** — 一个 item 可能同时有多组不同 MD5 的重复 PDF(见下文示例),算法用嵌套循环收集所有组
- **失败隔离** — 单个 item / 单组失败不影响其他,逐 set 事务边界

---

## 重复场景示例(多组情况)

同一 item 下可能有(以一个文献为例):

```
attachment-1.pdf   size=2.1MB  md5=AAA  dateAdded=2023-01-15  ← 旧
attachment-2.pdf   size=2.1MB  md5=AAA  dateAdded=2024-06-20  ← 与 1 重复(组 A 的副本)
attachment-3.pdf   size=2.1MB  md5=AAA  dateAdded=2024-06-25  ← 与 1 重复(组 A 的副本)
supplement.pdf     size=800KB  md5=BBB  dateAdded=2023-01-15  ← 旧
supplement (1).pdf size=800KB  md5=BBB  dateAdded=2024-08-10  ← 与 supplement 重复(组 B 的副本)
errata.pdf         size=150KB  md5=CCC  dateAdded=2023-02-01  ← 唯一,无重复
```

执行后期望结果:

- **组 A**:保留 `attachment-1.pdf`;`attachment-2.pdf`、`attachment-3.pdf` 上的标注迁移到 1,然后两者 trash
- **组 B**:保留 `supplement.pdf`;`supplement (1).pdf` 上的标注迁移到 supplement,然后 trash
- **`errata.pdf`**:不动

算法不能假设"一个 item 只有一组重复"。

---

## 数据模型与 API 依据

### 标注存储

- **位置**:`itemAnnotations` 表(`userdata.sql:226-241`),字段含 `parentItemID`(父 attachment)、`type`、`text`、`comment`、`color`、`pageLabel`、`sortIndex`、`position`(JSON)、`isExternal`
- **CASCADE**:`FOREIGN KEY (itemID) REFERENCES items(itemID) ON DELETE CASCADE` — 删 attachment 自动删其所有标注
- **标注类型**(`annotations.js:31-36`):1=highlight, 2=note, 3=image, 4=ink, 5=underline, 6=text
- **position JSON**:`{ pageIndex, rects: [[x1,y1,x2,y2], ...] }`(image/ink 额外含 `width`/`height`/`paths`)
- **关键事实**:Zotero 6+ 标注**只存在数据库**,不写入 PDF 文件本身。所以"两 PDF MD5 相同 + 标注只在新 PDF"的语义,意味着标注都在 Zotero DB 里以 annotation item 形式存在

### 可用 API(全部 Zotero 原生)

| 操作                       | API                                                                         | 文件:行号                             |
| -------------------------- | --------------------------------------------------------------------------- | ------------------------------------- |
| 算文件 MD5                 | `await attachmentItem.attachmentHash`                                       | `xpcom/data/item.js:4080`             |
| 列出 item 的所有 PDF       | `parentItem.getFileAttachmentsWithContentType('application/pdf')`           | `xpcom/data/item.js:2841`             |
| 列出 attachment 的所有标注 | `attachmentItem.getAnnotations(includeTrashed=false, asIDs=false)`          | `xpcom/data/item.js:4617`             |
| 标注 position 字段         | `annotationItem.annotationPosition`                                         | `xpcom/data/item.js` (loadAnnotation) |
| 修改标注 parent            | `annotationItem.parentID = oldAttachment.id; await annotationItem.saveTx()` | `xpcom/data/item.js:147-158`          |
| 软删除 attachment          | `await Zotero.Items.trash([id1, id2, ...])`                                 | `xpcom/data/items.js:1013`            |
| 标注排序键                 | `annotationItem.annotationSortIndex`                                        | (loadAnnotation)                      |
| 标注类型                   | `annotationItem.annotationType`(数字 1-6)                                   | (loadAnnotation)                      |

### 直接改 `parentID` 的语义

`annotationItem.parentID = X; await saveTx()` 只改 `itemAnnotations.parentItemID` 字段:

- ✅ 保留 `annotation.*` 所有内容字段(text/comment/color/position/sortIndex)
- ✅ 保留 itemTags(`itemTags` 表的 `itemID` 不变,annotation itemID 不变)
- ✅ 保留 itemRelations
- ✅ 保留 image/ink 缓存图片(路径 `cache/library/[groups/ID]/key.png`,key 不变)
- ⚠️ 触发 sync 标记(标注被标记为待同步)—— 这是期望行为,正常

---

## 架构归属

| 层           | 文件                                                                                      | 改动                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 核心算法     | `src/core/zotero/attachmentDedupe.ts`                                                     | **新增** — MD5 检测、冲突检测、迁移、删除的封装                                                                              |
| 工具 handler | `src/core/tool/builtin/handlers/batch.ts`                                                 | 加 `batchDeduplicatePdfs` handler,调用核心算法                                                                               |
| 工具定义     | `src/core/tool/builtin/definitions/batch.ts`                                              | 加 `batch-deduplicate-pdfs` 定义(参数 `itemIds: number[]`, `dryRun: boolean`)                                                |
| 快捷键入口   | `src/shortcuts/batch.ts`                                                                  | 加 `deduplicatePdfs` shortcut(orchestrator:扫描 → confirm → 执行 → 报告)                                                     |
| 菜单注册     | `src/modules/menuManager.ts:24`                                                           | MENU_ITEMS 加一行 `{ id: "deduplicate-pdfs", l10n: "menuitem-deduplicate-pdfs", action: "deduplicatePdfs", group: "batch" }` |
| i18n 三层    | `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl` + `typings/i10n.d.ts` + Bridge `LOCALE_KEYS` | 加约 7 个 key(见下)                                                                                                          |

**为什么 `attachmentDedupe.ts` 独立**:算法涉及 MD5、annotation 操作、冲突检测、事务编排,逻辑自成一域。放 `handlers/batch.ts` 会让该文件膨胀超 500 行(违反 CLAUDE.md 单文件上限)。`src/core/zotero/` 是已有的"封装 Zotero API 操作"目录(`duplicateAdapter.ts` 也在那),归属一致。

---

## 核心算法

### 入口

```ts
// src/core/zotero/attachmentDedupe.ts

export interface DedupePlanSet {
  keep: Zotero.Item; // 保留的旧 PDF attachment
  remove: Zotero.Item; // 待移除的新 PDF attachment
  migrated: Zotero.Item[]; // 计划迁移的标注(无冲突)
  skipped: Zotero.Item[]; // 冲突跳过的标注(将随 remove 一起 trash)
}

export interface DedupePlan {
  itemID: number;
  itemTitle: string;
  sets: DedupePlanSet[]; // 同 item 内可能多组(不同 MD5)
  errors?: string[]; // 执行阶段填充
}

export async function scanDuplicatePdfsInItem(
  itemID: number,
): Promise<DedupePlan | null>;

export async function executeDedupePlan(plan: DedupePlan): Promise<DedupePlan>; // 填充 errors
```

### 扫描(`scanDuplicatePdfsInItem`)

```
1. parentItem = Zotero.Items.get(itemID)
   if !parentItem || !parentItem.isRegularItem(): return null

2. pdfs = parentItem.getFileAttachmentsWithContentType('application/pdf')
   if pdfs.length < 2: return null  // 一级筛选:item 内 ≥2 个 PDF

3. bySize = groupBy(pdfs, p => p.attachmentFileSize)
   candidateGroups = Object.values(bySize).filter(g => g.length >= 2)
   if candidateGroups.length === 0: return null  // 二级筛选:文件大小相同

4. plan = { itemID, itemTitle: parentItem.getField('title'), sets: [] }

5. for each sizeGroup in candidateGroups:
     // 三级筛选:逐个算 MD5(串行,避免并发 IO 压力)
     for each pdf in sizeGroup:
       try:
         pdf._md5 = await pdf.attachmentHash  // false 表示文件丢失
       catch:
         pdf._md5 = false
       if pdf._md5 === false: continue  // 文件丢失,跳过

     validPdfs = sizeGroup.filter(p => p._md5 !== false)
     byHash = groupBy(validPdfs, p => p._md5)

     for each hashGroup in byHash where hashGroup.length >= 2:
       // 保留 dateAdded 最早的(UTC 字符串字典序比较)
       sorted = sortBy(hashGroup, p => p.dateAdded)  // 升序
       keep = sorted[0]
       toRemove = sorted.slice(1)

       // 收集每个待删 PDF 的迁移计划
       keepPositions = new Set(
         keep.getAnnotations(false, false).map(a => a.annotationPosition)
       )

       for each removePdf in toRemove:
         anns = removePdf.getAnnotations(false, false)  // 不含 trashed
         migrated = anns.filter(a => !keepPositions.has(a.annotationPosition))
         skipped  = anns.filter(a => keepPositions.has(a.annotationPosition))
         plan.sets.push({ keep, remove: removePdf, migrated, skipped })

6. return plan
```

**关键点**:

- 同一 item 内**多组重复**(不同 MD5)通过外层 `for sizeGroup` × 内层 `for hashGroup` 嵌套收集,全部进入 `plan.sets`
- 文件大小是 DB 字段(`attachmentFileSize`),不读文件,极快
- MD5 用 `attachmentHash` getter 内部走 `nsIFileInputStream` 流式读取,大文件几百 ms,**串行**避免并发 IO 抖动
- 文件丢失(`attachmentHash` 返回 `false`)直接跳过,不报错

### 执行(`executeDedupePlan`)

```
for each set in plan.sets:
  try:
    // 1. 迁移标注(改 parentID,保留 tags/relations/缓存图片)
    for each annot in set.migrated:
      annot.parentID = set.keep.id
      await annot.saveTx()

    // 2. trash 新 PDF — 跳过的标注随 PDF 进回收站,可恢复
    //    注意:必须在所有标注迁移完成后才 trash(CASCADE 否则误删)
    await Zotero.Items.trash([set.remove.id])
  catch e:
    set.error = e.message  // 单 set 失败不影响后续
    plan.errors = plan.errors || []
    plan.errors.push(`Item ${plan.itemID} set failed: ${e.message}`)

return plan
```

**事务边界**:每个 set 一个 try-catch,失败隔离。**关键约束:迁移阶段任何错误都会让该 set 跳过 trash 步骤**(catch 直接跳到下个 set)。

后果:

- 迁移成功 + trash 成功 → 完成态(标注在 keep,remove 在回收站)
- 迁移半途失败 → 已迁移的标注已落到 keep(不可回滚),未迁移的标注**仍在 remove 上未被 trash**,该 set 标记 error;用户可重试(重跑会再次算 plan,已迁移的标注现在 parentID 是 keep,不会再被算作 remove 的标注)
- 迁移全成功 + trash 失败 → 标注全在 keep,remove 还在原位,该 set 标记 error;用户重试只会重复 trash 一次(幂等,因为已迁移的标注 parentID 已是 keep,不会重复处理)

**为什么不"迁移失败时也 trash"**:迁移失败说明 Zotero 异常(权限/同步冲突/DB 锁),此时删 PDF 风险更高,保留原状让用户排查后再重试最安全。

---

## UI 交互流程

```
用户右键 item(s) → "Leadero" 子菜单 → "检测/清理重复 PDF"
       │
       ▼
 shortcut handler 调用:
   ids = ctx.getSelectedItemIds()
   plans = []
   for id in ids:
     plan = await scanDuplicatePdfsInItem(id)
     if plan: plans.push(plan)
       │
       ▼
   ┌─── 是否发现重复?───┐
   │                      │
   ▼ No                   ▼ Yes
 聊天窗口系统消息:      XUL confirm 对话框:
 "未发现重复 PDF        ┌────────────────────────────────────┐
  (扫描了 N 个 item)"   │ Leadero — 重复 PDF 清理              │
                        │                                      │
                        │ 发现 {sets} 组重复,跨 {items} 个 item│
                        │ 将迁移 {annots} 个标注,移除 {pdfs}   │
                        │ 个 PDF(可从 Zotero 回收站恢复)       │
                        │                                      │
                        │ ─ Item 1: Title (Author, Year) ─────│
                        │   组 A:                              │
                        │     保留:attachment-1.pdf           │
                        │           (2023-01-15, 2.1MB)        │
                        │     移除:attachment-2.pdf           │
                        │           (2024-06-20, 2.1MB)        │
                        │           → 迁移 3 标注,跳过 1 冲突 │
                        │     移除:attachment-3.pdf           │
                        │           (2024-06-25, 2.1MB)        │
                        │           → 迁移 0 标注              │
                        │   组 B:                              │
                        │     保留:supplement.pdf             │
                        │     移除:supplement (1).pdf         │
                        │           → 迁移 2 标注              │
                        │ ─ Item 2: ... ────────────────────  │
                        │                                      │
                        │     [取消]      [确认清理]           │
                        └────────────────────────────────────┘
                              │ 确认
                              ▼
 for each plan in plans:
   await executeDedupePlan(plan)
                              │
                              ▼
 聊天窗口系统消息报告:
 "重复 PDF 清理完成
  - 扫描 X item / Y 组重复
  - 迁移 K 标注 / 移除 L 个 PDF
  - 失败 M 组(若有)"
```

### 进度反馈

扫描阶段会算 MD5,大 PDF 或大量 item 时可能耗时数秒到数十秒。在扫描开始前,聊天窗口先发一条系统消息:"正在扫描 N 个 item 中的重复 PDF...",并立即渲染(避免用户以为卡死)。扫描完成后弹 confirm。

### confirm 对话框实现

用 Zotero 原生 `Services.prompt.confirm(window, title, text)`(简单 yes/no)。文本内容通过 plan 列表生成,长度限制:超过 20 组时只列前 20 组并附"等共 N 组"。

**不使用** `Services.prompt.select`(只用于多选),也不新建 XUL window(过度工程)。

---

## 边界与错误处理

| 场景                                      | 处理                                                                                          |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| 选中包含 attachment/note 类型 item        | `isRegularItem()` 返回 false,跳过该 item,不报错                                               |
| item 只有 1 个 PDF                        | 第一级筛选返回 null,跳过                                                                      |
| item 有 ≥2 PDF 但大小都不同               | 第二级筛选 candidateGroups 为空,返回 null                                                     |
| 文件大小相同但 MD5 不同(假阳性)           | 第三级筛选后 hashGroup 只有 1 个,跳过,正确不命中                                              |
| PDF 文件丢失(`attachmentHash` 返回 false) | 跳过该 PDF,不参与配对,不报错                                                                  |
| item 在 My Library 或 Group Library       | 都支持,API 不区分 library                                                                     |
| 同 item 内 3+ PDF MD5 相同                | `sorted[0]` 保留,其余都迁移 + trash                                                           |
| 同 item 内多组不同 MD5 重复               | 嵌套循环收集多组,全部进入 `plan.sets`                                                         |
| 标注迁移中某个失败                        | 该 set 标记 error,后续 set 继续;用户可看到失败原因                                            |
| 用户选中大量 item(>100)                   | 串行扫描,逐 item 处理;每 10 item 更新一次进度消息(可选,初版可不做)                            |
| 用户取消 confirm                          | 不执行任何操作,聊天窗口提示"已取消"                                                           |
| 扫描期间用户切走/关窗                     | 已迁移的标注无法回滚(改 parentID 即时落库);未 trash 的 PDF 不受影响。文档提示用户确认后再操作 |

---

## i18n 三层同步

### 新增 locale keys(预期)

| key                              | 用途                                                             |
| -------------------------------- | ---------------------------------------------------------------- |
| `menuitem-deduplicate-pdfs`      | 菜单项标签(如"检测/清理重复 PDF")                                |
| `deduplicate-pdfs-scan-start`    | 扫描开始时聊天消息                                               |
| `deduplicate-pdfs-no-duplicates` | 未发现重复时的聊天消息                                           |
| `deduplicate-pdfs-confirm-title` | confirm 对话框标题                                               |
| `deduplicate-pdfs-confirm-body`  | confirm 对话框正文模板(含 {sets}/{items}/{annots}/{pdfs} 占位符) |
| `deduplicate-pdfs-confirm-row`   | 每组在 confirm 中的行模板                                        |
| `deduplicate-pdfs-result`        | 完成报告模板                                                     |

三层同步:

1. `addon/locale/en-US/addon.ftl` + `zh-CN/addon.ftl` + `zh-TW/addon.ftl` 加 key
2. `typings/i10n.d.ts` 加 key 到 FluentMessageId 类型
3. 重新生成 `src/locale-keys.generated.ts`(若有 codegen 脚本则跑,否则手动)
4. Bridge `LOCALE_KEYS` 加 key 别名(如该机制要求)

---

## 测试策略

### 单元测试(`attachmentDedupe.test.ts`)

参照 Leadero 已有 `ChangeTracker.integration.test.ts` 模式,用真实 Zotero DB fixture:

1. **scanDuplicatePdfsInItem — 基本命中**
   - 创建 item,导入同一 PDF 两次(相同内容)
   - 断言:返回 plan,sets.length=1,set.keep 是 dateAdded 早的,set.remove 是另一个

2. **scanDuplicatePdfsInItem — 多组重复**
   - 创建 item,导入两个不同 PDF,每个再导入一次(共 4 个 PDF,两组不同 MD5)
   - 断言:sets.length=2,两组的 keep 分别是两个原始 PDF

3. **scanDuplicatePdfsInItem — 大小相同但 MD5 不同**
   - 创建两个一字节差别的 PDF(大小相同)
   - 断言:返回 null 或 sets.length=0

4. **scanDuplicatePdfsInItem — 单 PDF / 无 PDF**
   - 创建 item 只导入 1 个 PDF,断言返回 null

5. **scanDuplicatePdfsInItem — 标注冲突检测**
   - keep PDF 上有一个 position="X" 的标注,remove PDF 上也有 position="X" 的标注 + 一个 position="Y" 的标注
   - 断言:migrated 含 position="Y" 的,skipped 含 position="X" 的

6. **executeDedupePlan — 完整流程**
   - 准备 plan(keep PDF + remove PDF + remove 上有标注)
   - 执行
   - 断言:keep.getAnnotations() 含原 remove 上的标注(且 parentID 变为 keep.id);remove 进了回收站(`Zotero.Items.get(id).deleted === true`)

7. **executeDedupePlan — 失败隔离**
   - 构造一个 set 故意失败(例如 mock saveTx 抛错)
   - 断言:其他 set 仍正常执行,失败的 set 有 error 字段

### 手动验证(Zotero 7/8/9)

1. **基本流程** — 创建 item,拖入两个相同 PDF,在新 PDF 上加几个高亮/笔记,右键执行 → 验证旧 PDF 有标注、新 PDF 进回收站
2. **多组重复** — 同 item 内两组不同 MD5 的重复,验证两组都正确处理
3. **3+ PDF 同 MD5** — 验证只保留最旧一个
4. **冲突标注** — 在两份相同 PDF 上手动加同位置高亮,验证跳过逻辑
5. **大 PDF 性能** — 50MB+ PDF,验证扫描时间可接受(<5s)且不卡 UI
6. **跨语言 UI** — zh-CN/en-US/zh-TW 切换,验证无裸 key
7. **取消 confirm** — 点取消,验证不执行任何操作
8. **从回收站恢复** — trash 后从 Zotero 回收站恢复新 PDF,验证标注和 PDF 都回来(包括跳过的冲突标注)

---

## 风险评估

| 风险                      | 概率 | 影响 | 缓解                                                                                                              |
| ------------------------- | ---- | ---- | ----------------------------------------------------------------------------------------------------------------- |
| 大量 PDF 算 MD5 卡 UI     | 中   | 中   | 三级筛选 + 串行 for-await;扫描前发"正在扫描"消息                                                                  |
| 标注迁移半途失败          | 低   | 中   | 失败的 set 跳过 trash,remove PDF 保留在原位,用户可重试;已迁移的标注已落到 keep 不可回滚(可接受:标注本就该到 keep) |
| 用户误判"旧"=dateAdded 早 | 中   | 中   | confirm 对话框列出每组的 keep/remove 文件名和 dateAdded,用户可视确认                                              |
| image/ink 缓存图片丢失    | 低   | 中   | 直接改 parentID 不动 key,缓存路径不变(已确认)                                                                     |
| Group Library 权限不足    | 低   | 低   | trash 失败会被 set.error 捕获,不阻塞其他                                                                          |
| 多组场景 UI 信息过载      | 中   | 低   | 超过 20 组只列前 20 + "等共 N 组"                                                                                 |

---

## 实施顺序建议

按依赖与风险递增:

1. **`attachmentDedupe.ts` 核心算法 + 单元测试** — 独立、可单测,先做
2. **batch handler + 工具定义** — 套现有 batch 模式,改动小
3. **shortcut + 菜单注册** — UI 入口接入
4. **i18n 三层同步** — 最后,等 UI 文案定型
5. **手动验证 + 调整** — 完整流程跑通

每步独立 commit,便于二分定位回归。

---

## 范围澄清

- **触发入口**:仅右键菜单多选 item(`getSelectedItemIds()`),不提供 Tools 菜单的"整库扫描"入口(YAGNI)
- **保留策略**:固定为 `dateAdded` 最早的(用户明确要求"保留旧的")
- **冲突处理**:固定为"跳过"(用户已选),不提供覆盖/全部保留选项
- **删除方式**:固定为 `trash` 软删除(用户已选),不提供 erase 选项
- **预筛标准**:固定为"文件大小相同"(用户已选),不做页数/PDF 元数据预筛

## 非目标(本次不做)

- 不做跨 item 的重复 PDF 检测(仅同一 parent item 内)
- 不做"近似内容"重复(版本不同的 arXiv 论文)
- 不新建 React 交互视图
- 不做"清空回收站"集成(留给 Zotero 原生功能)
- 不做扫描进度条(初版只发文字消息)
- 不做扫描取消(初版让用户等待,大库可分批操作)
- 不处理 EPUB/HTML/快照等其他附件类型
- 不重新生成 `attachmentSyncedHash`(只读实时 hash,不动同步字段)
- 不修复已存在的重复(用户必须主动触发,不在启动时自动清理)

---

## 待确认决策点

实施前需明确:

1. **菜单项放在哪个 group?** — 当前 MENU_ITEMS 有 copy / batch / analysis / annotations / tracking 五个 group。倾向放 `batch` 组(与 normalize/format-creators 同组),紧邻 `batch-format-creators` 之后。实施时确认。
2. **confirm 对话框文本长度限制?** — 默认超过 20 组只列前 20 + "等共 N 组"。是否合适?
3. **i18n key 命名风格** — 现有 key 风格混合(`menuitem-*` / `tool-*` / `tools-*`),本次按 `menuitem-deduplicate-pdfs` + `deduplicate-pdfs-*` 命名。是否一致?
