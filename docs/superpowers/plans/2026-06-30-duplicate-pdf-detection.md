# 同一 Item 内重复 PDF 检测与清理 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Leadero 中实现"同一 Zotero item 内重复 PDF 检测、标注迁移、清理"功能,通过现有 batch 框架接入,用户右键选中 item(s) 即可执行。

**Architecture:** 三层结构:(1) 核心算法 `src/core/zotero/attachmentDedupe.ts`(纯函数 + Zotero 副作用函数,纯函数部分可单测);(2) batch handler/definition 接入现有工具体系;(3) shortcut orchestrator 协调扫描 → XUL confirm → 执行 → 聊天窗口报告。三级筛选(item 内 ≥2 PDF → 文件大小相同 → MD5 相同)控制扫描成本。

**Tech Stack:** TypeScript + Zotero 7/8/9 API + Vitest(单元测试)+ Mocha/Chai(集成测试,跑在真实 Zotero 内)

**Spec 参考:** `docs/superpowers/specs/2026-06-30-duplicate-pdf-detection-design.md`

---

## 关键 API 速查(任务中频繁引用)

| 操作                        | API                                                                | 文件:行号                             |
| --------------------------- | ------------------------------------------------------------------ | ------------------------------------- |
| 列出 item 的 PDF attachment | `parentItem.getFileAttachmentsWithContentType('application/pdf')`  | Zotero 源码 `xpcom/data/item.js:2841` |
| 算文件 MD5                  | `await attachmentItem.attachmentHash`(返回 hex 字符串或 `false`)   | `xpcom/data/item.js:4080`             |
| 获取 attachment 文件大小    | `attachmentItem.attachmentFileSize`(同步属性)                      | Zotero item.js                        |
| 获取 attachment 添加时间    | `attachmentItem.dateAdded`(ISO 字符串)                             | Zotero item.js                        |
| 列出 attachment 的标注      | `attachmentItem.getAnnotations(includeTrashed=false, asIDs=false)` | `xpcom/data/item.js:4617`             |
| 标注 position 字符串        | `annotationItem.annotationPosition`                                | Zotero item.js                        |
| 修改标注 parent             | `annotationItem.parentID = X; await annotationItem.saveTx()`       | `xpcom/data/item.js:147`              |
| 软删除(进回收站)            | `await Zotero.Items.trash([id1, id2])`                             | `xpcom/data/items.js:1013`            |
| XUL confirm 对话框          | `Services.prompt.confirm(window, title, text)` 返回 0/1            | Mozilla XPCOM                         |

## 验证命令速查

| 命令                                                        | 用途                                       |
| ----------------------------------------------------------- | ------------------------------------------ |
| `npx tsc --noEmit`                                          | TypeScript 类型检查                        |
| `npm run lint`                                              | Prettier + ESLint 检查                     |
| `npm run lint:fix`                                          | 自动修复 lint 问题                         |
| `npm test`                                                  | 跑集成测试(真实 Zotero,需要环境)           |
| `npx vitest run tests/core/zotero/attachmentDedupe.test.ts` | 跑指定单元测试                             |
| `npm run build`                                             | 完整构建(自动生成 i18n 类型 + locale keys) |
| `npm run update:xul`                                        | 仅更新 XUL(快速迭代 UI)                    |

---

## 文件结构

| 文件                                         | 操作         | 责任                                                                        |
| -------------------------------------------- | ------------ | --------------------------------------------------------------------------- |
| `src/core/zotero/attachmentDedupe.ts`        | **新建**     | 纯函数(分组/排序/冲突分类)+ `scanDuplicatePdfsInItem` + `executeDedupePlan` |
| `tests/core/zotero/attachmentDedupe.test.ts` | **新建**     | 纯函数单元测试(Vitest)                                                      |
| `test/duplicate-pdf.spec.js`                 | **新建**     | 真实 Zotero 内的端到端集成测试                                              |
| `src/core/tool/builtin/handlers/batch.ts`    | **修改**     | 加 `batchDeduplicatePdfs` handler                                           |
| `src/core/tool/builtin/definitions/batch.ts` | **修改**     | 加 `batch-deduplicate-pdfs` 工具定义                                        |
| `src/shortcuts/batch.ts`                     | **修改**     | 加 `deduplicatePdfs` shortcut orchestrator                                  |
| `src/modules/menuManager.ts`                 | **修改**     | MENU_ITEMS 加一行                                                           |
| `addon/locale/en-US/addon.ftl`               | **修改**     | 加 7 个 i18n key                                                            |
| `addon/locale/zh-CN/addon.ftl`               | **修改**     | 加 7 个 i18n key(简中)                                                      |
| `addon/locale/zh-TW/addon.ftl`               | **修改**     | 加 7 个 i18n key(繁中)                                                      |
| `typings/i10n.d.ts`                          | **自动生成** | `npm run build` 时从 FTL 生成                                               |
| `src/locale-keys.generated.ts`               | **自动生成** | `npm run build` 时从 typings 生成                                           |

---

## Task 1: 纯函数实现 + 单元测试(TDD)

**Files:**

- Create: `src/core/zotero/attachmentDedupe.ts`
- Create: `tests/core/zotero/attachmentDedupe.test.ts`

**目标**:把可单测的逻辑(分组、排序、冲突分类)拆成纯函数,不依赖 Zotero global。这样 Vitest 可以直接跑,不需要 mock Zotero。

### 步骤

- [ ] **Step 1: 创建测试文件,先写失败测试**

创建 `tests/core/zotero/attachmentDedupe.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import {
  groupByFileSize,
  groupByHash,
  pickKeepByDateAdded,
  partitionAnnotationsByConflict,
} from "../../../src/core/zotero/attachmentDedupe";

describe("groupByFileSize", () => {
  it("groups items by fileSize", () => {
    const items = [
      { id: 1, fileSize: 100 },
      { id: 2, fileSize: 200 },
      { id: 3, fileSize: 100 },
    ];
    const groups = groupByFileSize(items);
    expect(groups.size).toBe(2);
    expect(groups.get(100)!.map((i) => i.id)).toEqual([1, 3]);
    expect(groups.get(200)!.map((i) => i.id)).toEqual([2]);
  });

  it("returns empty map for empty input", () => {
    expect(groupByFileSize([]).size).toBe(0);
  });
});

describe("groupByHash", () => {
  it("groups by md5, excluding false (missing file)", () => {
    const items = [
      { id: 1, md5: "aaa" as const },
      { id: 2, md5: "bbb" as const },
      { id: 3, md5: "aaa" as const },
      { id: 4, md5: false as const }, // file missing
    ];
    const groups = groupByHash(items);
    expect(groups.size).toBe(2);
    expect(groups.get("aaa")!.map((i) => i.id)).toEqual([1, 3]);
    expect(groups.has("bbb")).toBe(true);
    // false-hash items excluded
    expect(groups.get("aaa")!.length + groups.get("bbb")!.length).toBe(3);
  });
});

describe("pickKeepByDateAdded", () => {
  it("keeps earliest dateAdded, returns rest as remove", () => {
    const items = [
      { id: 1, dateAdded: "2024-06-20 10:00:00" },
      { id: 2, dateAdded: "2023-01-15 08:00:00" }, // earliest
      { id: 3, dateAdded: "2024-06-25 12:00:00" },
    ];
    const result = pickKeepByDateAdded(items);
    expect(result.keep.id).toBe(2);
    expect(result.remove.map((i) => i.id)).toEqual([1, 3]);
  });

  it("returns null for empty input", () => {
    expect(pickKeepByDateAdded([])).toBeNull();
  });

  it("returns keep with empty remove for single item", () => {
    const items = [{ id: 1, dateAdded: "2023-01-15" }];
    const result = pickKeepByDateAdded(items);
    expect(result!.keep.id).toBe(1);
    expect(result!.remove).toEqual([]);
  });
});

describe("partitionAnnotationsByConflict", () => {
  it("splits annotations by whether position collides with existing set", () => {
    const candidates = [
      { id: 1, position: '{"pageIndex":0,"rects":[[1,2,3,4]]}' },
      { id: 2, position: '{"pageIndex":1,"rects":[[5,6,7,8]]}' }, // collides
      { id: 3, position: '{"pageIndex":2,"rects":[[9,10,11,12]]}' },
    ];
    const existing = new Set(['{"pageIndex":1,"rects":[[5,6,7,8]]}']);
    const { migrated, skipped } = partitionAnnotationsByConflict(
      candidates,
      existing,
    );
    expect(migrated.map((a) => a.id)).toEqual([1, 3]);
    expect(skipped.map((a) => a.id)).toEqual([2]);
  });

  it("migrates all when no existing positions", () => {
    const candidates = [{ id: 1, position: "X" }];
    const { migrated, skipped } = partitionAnnotationsByConflict(
      candidates,
      new Set(),
    );
    expect(migrated.length).toBe(1);
    expect(skipped.length).toBe(0);
  });
});
```

- [ ] **Step 2: 运行测试,确认失败**

Run: `npx vitest run tests/core/zotero/attachmentDedupe.test.ts`
Expected: FAIL,报错 "Failed to resolve import ../../../src/core/zotero/attachmentDedupe"(文件不存在)

- [ ] **Step 3: 创建纯函数实现**

创建 `src/core/zotero/attachmentDedupe.ts`(只放纯函数,scan/execute 留到 Task 2/3):

```typescript
/**
 * attachmentDedupe — 同一 Zotero item 内重复 PDF 检测与清理
 *
 * 三级筛选:item 内 ≥2 PDF → 文件大小相同 → MD5 相同
 * 保留策略:dateAdded 最早
 * 标注处理:迁移无冲突标注到保留 PDF;冲突标注随被删 PDF 一起 trash
 *
 * @module core/zotero/attachmentDedupe
 */

// ────────────────────────────────────────────────────────────
// 纯函数(不依赖 Zotero global,可单测)
// ────────────────────────────────────────────────────────────

/** 文件大小可识别的项(attachment 子集) */
export interface HasFileSize {
  fileSize: number;
}

/** MD5 已算出的项(md5=false 表示文件丢失) */
export interface HasHash {
  md5: string | false;
}

/** 有添加时间的项 */
export interface HasDateAdded {
  dateAdded: string;
}

/** 标注候选项(仅取迁移所需字段) */
export interface AnnotationCandidate {
  id: number;
  position: string;
}

/**
 * 按文件大小分组。
 * 第一级预筛:只有同大小的 PDF 才可能内容相同(MD5 相同 → 大小必然相同)。
 */
export function groupByFileSize<T extends HasFileSize>(
  items: T[],
): Map<number, T[]> {
  const map = new Map<number, T[]>();
  for (const item of items) {
    const size = item.fileSize;
    if (!map.has(size)) map.set(size, []);
    map.get(size)!.push(item);
  }
  return map;
}

/**
 * 按 MD5 分组。md5=false(文件丢失)的项被排除,不参与任何分组。
 */
export function groupByHash<T extends HasHash>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    if (item.md5 === false) continue; // 文件丢失,跳过
    if (!map.has(item.md5)) map.set(item.md5, []);
    map.get(item.md5)!.push(item);
  }
  return map;
}

/**
 * 从一组(同 MD5)PDF 中选出保留项:dateAdded 最早的。
 * ISO/SQL datetime 字符串字典序与时间序一致,可直接比较。
 * 其余按原顺序作为 remove 返回。
 *
 * 返回 null 表示输入为空(不应发生,由调用方保证 length ≥ 2)。
 */
export function pickKeepByDateAdded<T extends HasDateAdded>(
  items: T[],
): { keep: T; remove: T[] } | null {
  if (items.length === 0) return null;
  let keepIdx = 0;
  for (let i = 1; i < items.length; i++) {
    if (items[i].dateAdded < items[keepIdx].dateAdded) {
      keepIdx = i;
    }
  }
  const keep = items[keepIdx];
  const remove = items.filter((_, idx) => idx !== keepIdx);
  return { keep, remove };
}

/**
 * 把候选标注按"是否与现有位置冲突"二分。
 * 冲突判定:position 字符串完全相同。
 * (MD5 相同 → PDF 页面坐标系统相同 → position 字符串同即同位置)
 *
 * 返回 { migrated: 无冲突可迁移的, skipped: 冲突跳过的 }
 */
export function partitionAnnotationsByConflict(
  candidates: AnnotationCandidate[],
  existingPositions: Set<string>,
): { migrated: AnnotationCandidate[]; skipped: AnnotationCandidate[] } {
  const migrated: AnnotationCandidate[] = [];
  const skipped: AnnotationCandidate[] = [];
  for (const ann of candidates) {
    if (existingPositions.has(ann.position)) {
      skipped.push(ann);
    } else {
      migrated.push(ann);
    }
  }
  return { migrated, skipped };
}
```

- [ ] **Step 4: 运行测试,确认通过**

Run: `npx vitest run tests/core/zotero/attachmentDedupe.test.ts`
Expected: PASS,4 个 describe 全过

- [ ] **Step 5: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 6: Lint**

Run: `npm run lint:fix`
Expected: 无 lint 错误

- [ ] **Step 7: Commit**

```bash
git add src/core/zotero/attachmentDedupe.ts tests/core/zotero/attachmentDedupe.test.ts
git commit -m "$(cat <<'EOF'
✨ feat(zotero): add pure helpers for duplicate PDF detection

Pure functions for the upcoming duplicate-PDF cleanup feature:
groupByFileSize, groupByHash (first/third stage of the 3-stage
filter), pickKeepByDateAdded (keep oldest), and
partitionAnnotationsByConflict (split annotations by position
collision with the kept PDF).

Unit-tested in isolation; no Zotero global dependency.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 2: 扫描函数 `scanDuplicatePdfsInItem`

**Files:**

- Modify: `src/core/zotero/attachmentDedupe.ts`(追加扫描函数 + 类型定义)
- Create: `test/duplicate-pdf.spec.js`(端到端集成测试骨架)

**目标**:实现 dry-run 扫描,接受 itemID,返回完整的迁移计划 `DedupePlan`。集成测试在真实 Zotero 内跑,先写最小 case(2 个相同 PDF)。

### 步骤

- [ ] **Step 1: 在 `attachmentDedupe.ts` 顶部追加类型定义**

在 `src/core/zotero/attachmentDedupe.ts` 文件末尾(纯函数之后)追加:

```typescript
// ────────────────────────────────────────────────────────────
// 类型:扫描结果
// ────────────────────────────────────────────────────────────

/** 单组重复 PDF 的迁移计划 */
export interface DedupePlanSet {
  /** 保留的旧 PDF attachment(dateAdded 最早) */
  keep: Zotero.Item;
  /** 待移除的新 PDF attachment */
  remove: Zotero.Item;
  /** 计划迁移到 keep 的标注(无冲突) */
  migrated: Zotero.Item[];
  /** 冲突跳过的标注(将随 remove 一起 trash) */
  skipped: Zotero.Item[];
}

/** 单个 item 的扫描结果 */
export interface DedupePlan {
  itemID: number;
  itemTitle: string;
  /** 同 item 内可能多组(不同 MD5) */
  sets: DedupePlanSet[];
}

// ────────────────────────────────────────────────────────────
// 扫描(副作用,调用 Zotero API)
// ────────────────────────────────────────────────────────────

const Z = (globalThis as any).Zotero;

/**
 * 扫描某个 item 内的重复 PDF,返回迁移计划(不修改任何数据)。
 *
 * 三级筛选:
 *   1. item 内 ≥ 2 个 PDF attachment
 *   2. 文件大小相同的 PDF 才进一步算 MD5
 *   3. MD5 相同的 PDF 归为一组
 *
 * 多组场景:同 item 内可能有多组不同 MD5 的重复,全部进入 plan.sets。
 *
 * @returns DedupePlan,或 null 表示该 item 无重复(不报错)
 */
export async function scanDuplicatePdfsInItem(
  itemID: number,
): Promise<DedupePlan | null> {
  const parentItem = Z.Items.get(itemID);
  if (!parentItem) return null;
  if (!parentItem.isRegularItem()) return null;

  // 第一级筛选:PDF 数量
  const pdfs: Zotero.Item[] =
    parentItem.getFileAttachmentsWithContentType("application/pdf");
  if (pdfs.length < 2) return null;

  // 第二级筛选:文件大小分组,只对 size ≥ 2 的组继续
  const pdfsWithSize = pdfs.map((p) => ({
    item: p,
    fileSize: (p as any).attachmentFileSize ?? 0,
  }));
  const bySize = groupByFileSize(pdfsWithSize);
  const candidateGroups = [...bySize.values()].filter((g) => g.length >= 2);
  if (candidateGroups.length === 0) return null;

  const plan: DedupePlan = {
    itemID,
    itemTitle: parentItem.getField("title") || "",
    sets: [],
  };

  for (const sizeGroup of candidateGroups) {
    // 第三级筛选:逐个算 MD5(串行,避免并发 IO 压力)
    const pdfsWithHash: Array<{ item: Zotero.Item; md5: string | false }> = [];
    for (const p of sizeGroup) {
      try {
        const hash = await (p.item as any).attachmentHash;
        pdfsWithHash.push({ item: p.item, md5: hash === false ? false : hash });
      } catch {
        pdfsWithHash.push({ item: p.item, md5: false });
      }
    }

    const byHash = groupByHash(pdfsWithHash);
    for (const hashGroup of byHash.values()) {
      if (hashGroup.length < 2) continue;

      // 保留 dateAdded 最早
      const pick = pickKeepByDateAdded(
        hashGroup.map((p) => ({
          item: p.item,
          dateAdded: p.item.dateAdded,
        })),
      );
      if (!pick) continue;
      const keep = pick.keep.item;
      const removePdfs = pick.remove.map((r) => r.item);

      // 收集 keep 现有的标注位置集合(用于冲突检测)
      const keepAnnotations = keep.getAnnotations(
        false,
        false,
      ) as unknown as Zotero.Item[];
      const keepPositions = new Set<string>(
        (keepAnnotations || []).map((a) => (a as any).annotationPosition || ""),
      );

      // 每个 remove PDF 单独成 set(因为标注归属不同 PDF)
      for (const removePdf of removePdfs) {
        const anns = removePdf.getAnnotations(
          false,
          false,
        ) as unknown as Zotero.Item[];
        const candidates = (anns || []).map((a) => ({
          id: a.id,
          position: (a as any).annotationPosition || "",
        }));
        const { migrated, skipped } = partitionAnnotationsByConflict(
          candidates,
          keepPositions,
        );

        // 通过 id 还原回 Zotero.Item
        const findById = (arr: Array<{ id: number; position: string }>) =>
          arr
            .map((c) => (anns || []).find((a) => a.id === c.id)!)
            .filter(Boolean);

        plan.sets.push({
          keep,
          remove: removePdf,
          migrated: findById(migrated),
          skipped: findById(skipped),
        });
      }
    }
  }

  if (plan.sets.length === 0) return null;
  return plan;
}
```

- [ ] **Step 2: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无错误(若有 `Zotero.Item` 类型缺失,确认 `tsconfig.json` 已包含 Zotero 类型;Leadero 项目已配置)

- [ ] **Step 3: 创建集成测试骨架,先写失败测试**

创建 `test/duplicate-pdf.spec.js`:

```javascript
// 端到端集成测试 — 在真实 Zotero 内通过 `npm test` 运行
// 框架:Mocha + Chai(由 zotero-plugin-scaffold 注入 window.expect/assert)

describe("Duplicate PDF detection", function () {
  this.timeout(30000); // 算 MD5 + 创建 fixture 需要时间

  let parentItem;
  let pdfAttachment1;
  let pdfAttachment2;

  before(async function () {
    // 创建一个 regular item(journalArticle)
    parentItem = new Zotero.Item("journalArticle");
    parentItem.setField("title", "Test Paper for Dedupe");
    parentItem.setField("date", "2023-01-15");
    await parentItem.saveTx();

    // 导入同一 PDF 两次(模拟用户重复导入)
    // 用 Zotero 测试 fixture PDF,或一个最小可读 PDF
    const pdfPath = await window.getTestPDFPath?.();
    if (!pdfPath) {
      // 没有 fixture PDF 时跳过(集成测试环境应提供)
      this.skip();
    }

    pdfAttachment1 = await Zotero.Attachments.importFromFile({
      file: pdfPath,
      parentItemID: parentItem.id,
    });
    pdfAttachment2 = await Zotero.Attachments.importFromFile({
      file: pdfPath,
      parentItemID: parentItem.id,
    });
  });

  after(async function () {
    if (parentItem) {
      await parentItem.eraseTx();
    }
  });

  it("scanDuplicatePdfsInItem detects two same-content PDFs", async function () {
    // 通过 Leadero 模块系统拿到函数
    const { scanDuplicatePdfsInItem } =
      await import("../../src/core/zotero/attachmentDedupe");
    // 注:实际路径取决于 Leadero 在 Zotero 内的模块解析方式,
    // 可能需要从 Zotero.Leadero 命名空间取,实施时确认入口

    const plan = await scanDuplicatePdfsInItem(parentItem.id);

    window.expect(plan).to.not.be.null;
    window.expect(plan.sets.length).to.equal(1);
    const set = plan.sets[0];
    window.expect(set.keep.id).to.equal(pdfAttachment1.id); // dateAdded 最早
    window.expect(set.remove.id).to.equal(pdfAttachment2.id);
  });

  it("returns null for item with single PDF", async function () {
    const singlePdfItem = new Zotero.Item("journalArticle");
    await singlePdfItem.saveTx();
    try {
      const pdfPath = await window.getTestPDFPath?.();
      if (!pdfPath) this.skip();
      await Zotero.Attachments.importFromFile({
        file: pdfPath,
        parentItemID: singlePdfItem.id,
      });

      const { scanDuplicatePdfsInItem } =
        await import("../../src/core/zotero/attachmentDedupe");
      const plan = await scanDuplicatePdfsInItem(singlePdfItem.id);
      window.expect(plan).to.be.null;
    } finally {
      await singlePdfItem.eraseTx();
    }
  });
});
```

**注**:集成测试依赖一个 `window.getTestPDFPath` 辅助,如果项目没有,实施时需要:

- 检查 `test/` 目录现有 spec 是否有类似 fixture 机制
- 或者把一个小 PDF(几 KB)放进 `test/fixtures/`,在 spec 里用相对路径 `PathUtils.join(Zotero.DataDirectory.dir, "extensions", "leadero@zotero", "test", "fixtures", "small.pdf")` 拼路径
- 实施时确认 Leadero 在 Zotero 内的 import 方式(可能是 `Zotero.Leadero.[module]` 或 ESM import)

- [ ] **Step 4: 运行集成测试(可选,看环境是否就绪)**

Run: `npm test`
Expected: 集成测试在 Zotero 内启动,如果 fixture 就绪,测试通过;否则 skip(测试本身的正确性靠下一步手动验证)

- [ ] **Step 5: 手动验证扫描函数(在 Zotero JS Console)**

启动 Zotero(Leadero 已加载),选中一个含 2 个相同 PDF 的 item,在 JS Console 执行:

```javascript
const id = Zotero.getActiveZoteroPane().getSelectedItems()[0].id;
const { scanDuplicatePdfsInItem } = Components.utils.import(
  "chrome://leadero/content/core/zotero/attachmentDedupe.js",
);
const plan = await scanDuplicatePdfsInItem(id);
console.log(JSON.stringify(plan, null, 2));
```

Expected: 输出 plan,sets.length=1,keep/remove 正确,migrated/skipped 数组对应标注。

- [ ] **Step 6: Lint + 类型检查**

Run: `npm run lint:fix && npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 7: Commit**

```bash
git add src/core/zotero/attachmentDedupe.ts test/duplicate-pdf.spec.js
git commit -m "$(cat <<'EOF'
✨ feat(zotero): implement scanDuplicatePdfsInItem

Three-stage filter (≥2 PDFs → same fileSize → same MD5) per item,
collecting multi-group dedupe plans. Returns null for items without
duplicates. No side effects.

Includes end-to-end spec scaffold (skips without test PDF fixture).

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 3: 执行函数 `executeDedupePlan`

**Files:**

- Modify: `src/core/zotero/attachmentDedupe.ts`(追加执行函数)
- Modify: `test/duplicate-pdf.spec.js`(追加执行测试)

**目标**:实现标注迁移 + trash,每个 set 独立 try-catch 失败隔离。

### 步骤

- [ ] **Step 1: 在 `attachmentDedupe.ts` 追加执行函数**

在文件末尾(Task 2 的 scan 函数之后)追加:

```typescript
// ────────────────────────────────────────────────────────────
// 执行(副作用:迁移标注 + trash PDF)
// ────────────────────────────────────────────────────────────

/**
 * 执行 DedupePlan:迁移标注 + trash 新 PDF。
 *
 * 失败隔离:每个 set 独立 try-catch,单个失败不影响其他。
 * 关键约束:迁移阶段任何错误都会让该 set 跳过 trash 步骤
 * (保留 remove PDF 在原位,用户可重试)。
 *
 * @returns 原 plan,在每个 set 上附加 error 字段(若有失败);plan.errors 收集所有错误
 */
export async function executeDedupePlan(
  plan: DedupePlan,
): Promise<DedupePlan & { errors: string[] }> {
  const errors: string[] = [];

  for (const set of plan.sets) {
    try {
      // 1. 迁移标注(改 parentID,保留 tags/relations/缓存图片)
      for (const annot of set.migrated) {
        (annot as any).parentID = set.keep.id;
        await (annot as any).saveTx();
      }

      // 2. trash 新 PDF — 跳过的标注随 PDF 进回收站,可恢复
      //    必须在所有标注迁移完成后才 trash(CASCADE 否则误删)
      await Z.Items.trash([set.remove.id]);
    } catch (e: any) {
      const msg = `Item ${plan.itemID} set failed: ${e?.message || String(e)}`;
      (set as any).error = msg;
      errors.push(msg);
      Z.debug(`[Leadero] attachmentDedupe: ${msg}`);
    }
  }

  return { ...plan, errors };
}
```

- [ ] **Step 2: 在 `test/duplicate-pdf.spec.js` 追加执行测试**

在 Task 2 的 `describe` 块内,`after` 之前追加:

```javascript
it("executeDedupePlan migrates annotations and trashes new PDF", async function () {
  // 在新 PDF 上加一个标注(模拟用户标注)
  const annot = new Zotero.Item("annotation");
  annot.libraryID = pdfAttachment2.libraryID;
  annot.parentID = pdfAttachment2.id;
  annot.annotationType = 1; // highlight
  annot.annotationText = "highlighted text";
  annot.annotationPosition = '{"pageIndex":0,"rects":[[100,100,200,120]]}';
  annot.annotationSortIndex = "00000|000001|00010";
  await annot.saveTx();

  const { scanDuplicatePdfsInItem, executeDedupePlan } =
    await import("../../src/core/zotero/attachmentDedupe");
  const plan = await scanDuplicatePdfsInItem(parentItem.id);
  window.expect(plan).to.not.be.null;

  const result = await executeDedupePlan(plan);
  window.expect(result.errors).to.deep.equal([]);

  // 验证标注已迁移到 pdfAttachment1
  const keepAnns = pdfAttachment1.getAnnotations(false, false);
  window.expect(keepAnns.length).to.be.at.least(1);
  const migrated = keepAnns.find(
    (a) => a.annotationText === "highlighted text",
  );
  window.expect(migrated).to.not.be.undefined;
  window.expect(migrated.parentItemID).to.equal(pdfAttachment1.id);

  // 验证新 PDF 已 trash
  const trashedPdf = await Zotero.Items.getAsync(pdfAttachment2.id);
  window.expect(trashedPdf.deleted).to.equal(true);
});
```

- [ ] **Step 3: 类型检查 + lint**

Run: `npm run lint:fix && npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 4: 手动验证执行函数(在 Zotero JS Console)**

```javascript
const id = Zotero.getActiveZoteroPane().getSelectedItems()[0].id;
const mod = Components.utils.import(
  "chrome://leadero/content/core/zotero/attachmentDedupe.js",
);
const plan = await mod.scanDuplicatePdfsInItem(id);
const result = await mod.executeDedupePlan(plan);
console.log("Errors:", result.errors);
console.log("Sets processed:", result.sets.length);
```

Expected: `Errors: []`,`Sets processed: N`;刷新 item,旧 PDF 上的标注数量 = 原有 + 新 PDF 上的;新 PDF 在回收站。

- [ ] **Step 5: 验证失败隔离**

手动构造一个失败场景:在 `executeDedupePlan` 中暂时 mock `saveTx` 抛错,或者选中一个有特殊问题的 item。验证:失败的 set 有 `error` 字段,其他 set 正常 trash。

- [ ] **Step 6: Commit**

```bash
git add src/core/zotero/attachmentDedupe.ts test/duplicate-pdf.spec.js
git commit -m "$(cat <<'EOF'
✨ feat(zotero): implement executeDedupePlan

Migrates annotations (parentID rewrite, preserves tags/relations/
cache images) then trashes the newer PDF. Per-set try-catch for
failure isolation; migration failure skips trash to keep remove
PDF recoverable.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 4: Batch Handler + Tool Definition

**Files:**

- Modify: `src/core/tool/builtin/handlers/batch.ts:639`(在 `batchMoveAttachments` handler 之后、`}` 闭合前追加)
- Modify: `src/core/tool/builtin/definitions/batch.ts:134`(在 `batch-merge-duplicates` 定义之后、数组 `];` 前追加)

**目标**:把 `scanDuplicatePdfsInItem` / `executeDedupePlan` 包成 batch handler,符合现有 handler 模式(返回 `{ total, succeeded, failed, results }`)。

### 步骤

- [ ] **Step 1: 在 `handlers/batch.ts` 顶部追加 import**

修改 `src/core/tool/builtin/handlers/batch.ts:3`(在 `import DuplicateAdapter` 之后追加一行):

```typescript
import {
  scanDuplicatePdfsInItem,
  executeDedupePlan,
} from "../../../zotero/attachmentDedupe";
```

- [ ] **Step 2: 在 handlers 对象内追加 `batchDeduplicatePdfs`**

在 `src/core/tool/builtin/handlers/batch.ts` 的 `batchMoveAttachments` handler 结尾(`results,` + `};` 之后,即原第 638 行 `},` 之后,`};` 闭合 handlers 对象之前)追加:

```typescript
  async batchDeduplicatePdfs(args: {
    itemIds: number[];
    dryRun?: boolean;
  }): Promise<any> {
    const dryRun = args.dryRun !== false; // 默认 dry-run(只扫描)
    const results: any[] = [];

    for (const itemId of args.itemIds) {
      try {
        const plan = await scanDuplicatePdfsInItem(itemId);
        if (!plan) {
          results.push({ itemId, success: true, skipped: true, reason: "No duplicates" });
          continue;
        }

        if (dryRun) {
          results.push({
            itemId,
            success: true,
            dryRun: true,
            itemTitle: plan.itemTitle,
            sets: plan.sets.map(s => ({
              keep: { id: s.keep.id, title: s.keep.getField("title") || s.keep.attachmentFilename },
              remove: { id: s.remove.id, title: s.remove.getField("title") || s.remove.attachmentFilename },
              migratedCount: s.migrated.length,
              skippedCount: s.skipped.length,
            })),
          });
          continue;
        }

        // 真执行
        const executed = await executeDedupePlan(plan);
        const hasError = executed.errors.length > 0;
        results.push({
          itemId,
          success: !hasError,
          itemTitle: plan.itemTitle,
          setsProcessed: plan.sets.length,
          migratedCount: plan.sets.reduce((sum, s) => sum + s.migrated.length, 0),
          trashedCount: plan.sets.length,
          errors: executed.errors,
        });
      } catch (e: any) {
        results.push({ itemId, success: false, error: e.message });
      }
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      results,
    };
  },
```

- [ ] **Step 3: 在 `definitions/batch.ts` 追加工具定义**

在 `src/core/tool/builtin/definitions/batch.ts:134`(`batch-merge-duplicates` 定义之后,`];` 闭合数组之前)追加:

```typescript
      {
        id: "batch-deduplicate-pdfs",
        name: "Batch Deduplicate PDF Attachments",
        description: "Detect duplicate PDF attachments within each item (same MD5), migrate annotations from newer PDFs to the oldest one (by dateAdded), then trash the duplicates. Annotations with conflicting positions on the kept PDF are skipped (they get trashed with the new PDF and remain recoverable from trash). Three-stage filter: only items with ≥2 PDFs are scanned, only PDFs with identical file size are MD5-checked, only PDFs with identical MD5 are grouped. Use dryRun=true (default) to preview the migration plan; dryRun=false to actually migrate and trash. Trashing is reversible via Zotero's trash. Scope: same parent item only — does not detect cross-item duplicates.",
        category: "batch",
        parameters: [
          { name: "itemIds", type: "array", description: "Parent item IDs to scan for duplicate PDFs", items: { type: "number" }, required: true },
          { name: "dryRun", type: "boolean", description: "Preview mode, no actual changes (default: true)", required: false },
        ],
        handler: "batchDeduplicatePdfs",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
```

- [ ] **Step 4: 类型检查 + lint**

Run: `npm run lint:fix && npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 5: 手动验证 handler 调用(在 Zotero JS Console)**

```javascript
// 先选中一个有重复 PDF 的 item
const id = Zotero.getActiveZoteroPane().getSelectedItems()[0].id;
const { executeTool } = Zotero.Leadero.core.tool.builtin.registry;
const result = await executeTool.batchDeduplicatePdfs({
  itemIds: [id],
  dryRun: true,
});
console.log(JSON.stringify(result, null, 2));
```

Expected: 返回 dry-run plan;`dryRun: false` 时执行真实迁移+trash。

- [ ] **Step 6: Commit**

```bash
git add src/core/tool/builtin/handlers/batch.ts src/core/tool/builtin/definitions/batch.ts
git commit -m "$(cat <<'EOF'
✨ feat(tool): add batch-deduplicate-pdfs tool

Wraps scanDuplicatePdfsInItem/executeDedupePlan into the existing
batch tool framework. Supports dryRun (default true) for safe
preview. Returns per-item results following the standard batch
{ total, succeeded, failed, results } shape.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 5: Shortcut Orchestrator(扫描 → confirm → 执行 → 报告)

**Files:**

- Modify: `src/shortcuts/batch.ts:74`(在 `batchShortcuts` 对象内追加 `deduplicatePdfs`)

**目标**:右键菜单触发 → 扫描所有选中 item → 若发现重复弹 XUL confirm → 用户确认后批量执行 → 聊天窗口报告结果。

### 步骤

- [ ] **Step 1: 在 `shortcuts/batch.ts` 追加 shortcut handler**

在 `src/shortcuts/batch.ts` 的 `batchShortcuts` 对象内,最后一个 handler(`batchFormatCreators` 结尾 `},`)之后、对象闭合 `};` 之前追加:

```typescript
  deduplicatePdfs: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;

    // 进度反馈:先发"正在扫描"消息
    const cw0 = await ctx.openChatAndReady();
    if (!cw0) return;
    await cw0.addSystemMessage(`正在扫描 ${ids.length} 个 item 中的重复 PDF...`);

    // 扫描(用 dryRun=true 走 tool 路径,统一返回结构)
    const scanResult = await ctx.executeTool.batchDeduplicatePdfs({ itemIds: ids, dryRun: true });

    // 收集所有 set
    const allSets: Array<{ itemId: number; itemTitle: string; set: any }> = [];
    for (const r of scanResult.results) {
      if (r.dryRun && r.sets) {
        for (const set of r.sets) {
          allSets.push({ itemId: r.itemId, itemTitle: r.itemTitle || "", set });
        }
      }
    }

    if (allSets.length === 0) {
      await cw0.addSystemMessage(
        `**重复 PDF 扫描**\n\n扫描了 ${ids.length} 个 item,未发现重复 PDF。`,
      );
      return;
    }

    // 构造 confirm 对话框文本
    const totalMigrated = allSets.reduce((s, x) => s + x.set.migratedCount, 0);
    const totalSkipped = allSets.reduce((s, x) => s + x.set.skippedCount, 0);
    const itemGroups = new Map<string, typeof allSets>();
    for (const entry of allSets) {
      const key = entry.itemTitle || `Item ${entry.itemId}`;
      if (!itemGroups.has(key)) itemGroups.set(key, []);
      itemGroups.get(key)!.push(entry);
    }

    const MAX_GROUPS_IN_DIALOG = 20;
    const groupEntries = [...itemGroups.entries()];
    const shownGroups = groupEntries.slice(0, MAX_GROUPS_IN_DIALOG);
    const hiddenCount = groupEntries.length - shownGroups.length;

    const bodyLines: string[] = [
      `发现 ${allSets.length} 组重复,跨 ${itemGroups.size} 个 item`,
      `将迁移 ${totalMigrated} 个标注${totalSkipped > 0 ? `,跳过 ${totalSkipped} 个冲突标注` : ""}`,
      `移除 ${allSets.length} 个 PDF(可从 Zotero 回收站恢复)`,
      "",
    ];
    for (const [itemTitle, entries] of shownGroups) {
      bodyLines.push(`─ ${itemTitle} ─`);
      for (const entry of entries) {
        bodyLines.push(`  保留:${entry.set.keep.title}`);
        bodyLines.push(`  移除:${entry.set.remove.title}`);
        bodyLines.push(`    → 迁移 ${entry.set.migratedCount},跳过 ${entry.set.skippedCount}`);
      }
    }
    if (hiddenCount > 0) {
      bodyLines.push(`...(等共 ${groupEntries.length} 个 item,省略 ${hiddenCount} 个)`);
    }

    // 弹 XUL confirm
    const Services = (globalThis as any).Services || (Zotero as any).Services;
    const win = (Zotero as any).getMainWindow?.() || window;
    const confirm = Services.prompt.confirm(
      win,
      "Leadero — 重复 PDF 清理",
      bodyLines.join("\n"),
    );
    if (!confirm) {
      await cw0.addSystemMessage("**已取消**:未执行任何清理。");
      return;
    }

    // 执行
    const execResult = await ctx.executeTool.batchDeduplicatePdfs({ itemIds: ids, dryRun: false });
    await showBatchResult("重复 PDF 清理", execResult);

    // 额外报告错误细节
    const allErrors = execResult.results.flatMap((r: any) => r.errors || []);
    if (allErrors.length > 0) {
      await cw0.addSystemMessage(
        `**部分失败**:\n${allErrors.slice(0, 10).map((e: string) => `- ${e}`).join("\n")}`,
      );
    }
  },
```

- [ ] **Step 2: 确认 `showBatchResult` 已 import**

检查 `src/shortcuts/batch.ts:2`,确认有 `import { showBatchResult } from "./helpers";`。如果现有代码已 import 就不重复;否则在文件顶部 import 区追加。

- [ ] **Step 3: 类型检查 + lint**

Run: `npm run lint:fix && npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 4: 手动验证(在真实 Zotero)**

1. 启动 Zotero(Leadero 已加载),`npm run update:xul` 或重启
2. 选中一个含 2 个相同 PDF 的 item
3. 右键 → Leadero → "检测/清理重复 PDF"(菜单项尚未加,Task 6 才加;此步可暂时跳过或用 JS Console 调用)
4. 期望:聊天窗口显示扫描进度 → 弹 confirm 对话框列出迁移计划 → 点确认 → 执行 → 报告结果

- [ ] **Step 5: Commit**

```bash
git add src/shortcuts/batch.ts
git commit -m "$(cat <<'EOF'
✨ feat(shortcut): add deduplicatePdfs orchestrator

Right-click entry → scan all selected items → XUL confirm dialog
showing per-group migration plan → batch execute on user confirm →
chat window report. Falls back to "no duplicates" message when
nothing found.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 6: 菜单注册

**Files:**

- Modify: `src/modules/menuManager.ts:29`(MENU_ITEMS 数组,batch 组内追加一项)

**目标**:在 Leadero 右键子菜单 batch 组加一项"检测/清理重复 PDF"。

### 步骤

- [ ] **Step 1: 在 MENU_ITEMS 数组追加一项**

修改 `src/modules/menuManager.ts:24-42` 的 MENU_ITEMS。在 `batch-format-creators` 之后、`sep-batch` 之前(即原第 29 行之前)追加一行:

把:

```typescript
  // ── Batch ──
  { id: "batch-normalize", l10n: "menuitem-batch-normalize", action: "batchNormalize", group: "batch" },
  { id: "batch-format-creators", l10n: "menuitem-batch-format-creators", action: "batchFormatCreators", group: "batch" },
  { id: "sep-batch", type: "separator" },
```

改成:

```typescript
  // ── Batch ──
  { id: "batch-normalize", l10n: "menuitem-batch-normalize", action: "batchNormalize", group: "batch" },
  { id: "batch-format-creators", l10n: "menuitem-batch-format-creators", action: "batchFormatCreators", group: "batch" },
  { id: "deduplicate-pdfs", l10n: "menuitem-deduplicate-pdfs", action: "deduplicatePdfs", group: "batch" },
  { id: "sep-batch", type: "separator" },
```

- [ ] **Step 2: 类型检查 + lint**

Run: `npm run lint:fix && npx tsc --noEmit`
Expected: 无错误(此时 `menuitem-deduplicate-pdfs` 这个 l10n key 尚未在 FTL 中定义,但 `getString` 接受任意字符串,不会报类型错误;实际裸 id 问题在 Task 7 i18n 同步后修复)

- [ ] **Step 3: Commit**

```bash
git add src/modules/menuManager.ts
git commit -m "$(cat <<'EOF'
✨ feat(menu): add deduplicate-pdfs menu item

Adds "Detect/Clean Duplicate PDFs" to the Leadero right-click
submenu under the batch group, between Format Creators and the
separator.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 7: i18n 三层同步

**Files:**

- Modify: `addon/locale/en-US/addon.ftl`(在 batch 相关 key 之后追加)
- Modify: `addon/locale/zh-CN/addon.ftl`(同上)
- Modify: `addon/locale/zh-TW/addon.ftl`(同上)
- Auto-generate: `typings/i10n.d.ts` + `src/locale-keys.generated.ts`(由 `npm run build` 触发)

**目标**:为菜单项和 shortcut 用到的所有用户可见文案加 locale keys,三层同步(FTL → typings → locale-keys.generated)。

### 步骤

- [ ] **Step 1: 在 `en-US/addon.ftl` 追加 keys**

在 `addon/locale/en-US/addon.ftl` 找到现有 `menuitem-batch-*` 段落(约第 62-66 行),在其后追加:

```ftl
menuitem-deduplicate-pdfs = Detect/Clean Duplicate PDFs
```

**注**:其他对话文案(扫描中、未发现重复、已取消、报告)在 Task 5 的 shortcut 中是硬编码英文字符串。为遵守 CLAUDE.md "新组件必须同步 i18n",也补充对应 key。在 `en-US/addon.ftl` 同位置继续追加:

```ftl
deduplicate-pdfs-scan-start = Scanning { $count } item(s) for duplicate PDFs...
deduplicate-pdfs-no-duplicates = Scanned { $count } item(s). No duplicate PDFs found.
deduplicate-pdfs-cancelled = Cancelled. No changes made.
deduplicate-pdfs-confirm-title = Leadero — Duplicate PDF Cleanup
deduplicate-pdfs-confirm-summary = Found { $sets } duplicate group(s) across { $items } item(s). Will migrate { $annots } annotation(s){ $skippedClause }, remove { $pdfs } PDF(s) (recoverable from Zotero trash).
deduplicate-pdfs-confirm-row-keep = Keep: { $name }
deduplicate-pdfs-confirm-row-remove = Remove: { $name }
deduplicate-pdfs-confirm-row-detail =   → Migrate { $migrated }, skip { $skipped } conflict(s)
deduplicate-pdfs-result-title = Duplicate PDF Cleanup
deduplicate-pdfs-partial-fail = Partial failure:
```

- [ ] **Step 2: 在 `zh-CN/addon.ftl` 追加对应简中**

在 `addon/locale/zh-CN/addon.ftl` 对应位置追加:

```ftl
menuitem-deduplicate-pdfs = 检测/清理重复 PDF
deduplicate-pdfs-scan-start = 正在扫描 { $count } 个 item 中的重复 PDF...
deduplicate-pdfs-no-duplicates = 扫描了 { $count } 个 item,未发现重复 PDF。
deduplicate-pdfs-cancelled = 已取消:未执行任何清理。
deduplicate-pdfs-confirm-title = Leadero — 重复 PDF 清理
deduplicate-pdfs-confirm-summary = 发现 { $sets } 组重复,跨 { $items } 个 item。将迁移 { $annots } 个标注{ $skippedClause },移除 { $pdfs } 个 PDF(可从 Zotero 回收站恢复)。
deduplicate-pdfs-confirm-row-keep = 保留:{ $name }
deduplicate-pdfs-confirm-row-remove = 移除:{ $name }
deduplicate-pdfs-confirm-row-detail =   → 迁移 { $migrated },跳过 { $skipped } 个冲突
deduplicate-pdfs-result-title = 重复 PDF 清理
deduplicate-pdfs-partial-fail = 部分失败:
```

- [ ] **Step 3: 在 `zh-TW/addon.ftl` 追加对应繁中**

在 `addon/locale/zh-TW/addon.ftl` 对应位置追加:

```ftl
menuitem-deduplicate-pdfs = 偵測/清理重複 PDF
deduplicate-pdfs-scan-start = 正在掃描 { $count } 個 item 中的重複 PDF...
deduplicate-pdfs-no-duplicates = 掃描了 { $count } 個 item,未發現重複 PDF。
deduplicate-pdfs-cancelled = 已取消:未執行任何清理。
deduplicate-pdfs-confirm-title = Leadero — 重複 PDF 清理
deduplicate-pdfs-confirm-summary = 發現 { $sets } 組重複,跨 { $items } 個 item。將遷移 { $annots } 個標註{ $skippedClause },移除 { $pdfs } 個 PDF(可從 Zotero 回收站復原)。
deduplicate-pdfs-confirm-row-keep = 保留:{ $name }
deduplicate-pdfs-confirm-row-remove = 移除:{ $name }
deduplicate-pdfs-confirm-row-detail =   → 遷移 { $migrated },跳過 { $skipped } 個衝突
deduplicate-pdfs-result-title = 重複 PDF 清理
deduplicate-pdfs-partial-fail = 部分失敗:
```

- [ ] **Step 4: 重构 `shortcuts/batch.ts` 用 i18n keys 替换硬编码字符串**

修改 `src/shortcuts/batch.ts` 顶部 import 区,追加(若 `getString` 尚未 import):

```typescript
import { getString } from "../utils/locale";
```

把 Task 5 中所有硬编码中文字符串替换为 `getString(...)` 调用。逐项替换:

- `"正在扫描 ${ids.length} 个 item 中的重复 PDF..."` → `getString("deduplicate-pdfs-scan-start", { count: ids.length })`
- `"**重复 PDF 扫描**\n\n扫描了 ${ids.length} 个 item,未发现重复 PDF。"` → 拼接为 `` `**${getString("deduplicate-pdfs-result-title")}**\n\n${getString("deduplicate-pdfs-no-duplicates", { count: ids.length })}` ``
- `"Leadero — 重复 PDF 清理"` → `getString("deduplicate-pdfs-confirm-title")`
- `bodyLines` 中的 `"发现 ${allSets.length} 组重复..."` → 用 `getString("deduplicate-pdfs-confirm-summary", { sets, items, annots, skippedClause, pdfs })`(注意 `skippedClause` 当 `totalSkipped === 0` 时为空字符串)
- `"保留:${entry.set.keep.title}"` → `getString("deduplicate-pdfs-confirm-row-keep", { name: entry.set.keep.title })`
- `"移除:${entry.set.remove.title}"` → `getString("deduplicate-pdfs-confirm-row-remove", { name: entry.set.remove.title })`
- `"  → 迁移 ${entry.set.migratedCount},跳过 ${entry.set.skippedCount} 个冲突"` → `getString("deduplicate-pdfs-confirm-row-detail", { migrated: entry.set.migratedCount, skipped: entry.set.skippedCount })`
- `"**已取消**:未执行任何清理。"` → `` `**${getString("deduplicate-pdfs-cancelled")}**` ``
- `"重复 PDF 清理"`(showBatchResult 标题) → `getString("deduplicate-pdfs-result-title")`
- `"**部分失败**:"` → `` `**${getString("deduplicate-pdfs-partial-fail")}**` ``

**注**:`getString` 第二参数 args 是 `Record<string, unknown>`(Bridge 已支持,见 `src/bridge/LeaderoAPI.ts:363`)。

- [ ] **Step 5: 触发 i18n 类型/codegen**

Run: `npm run build`
Expected:

- `zotero-plugin build --dev` 完成,`typings/i10n.d.ts` 自动包含新 key
- `node scripts/gen-locale-keys.cjs` 完成,`src/locale-keys.generated.ts` 包含新 key
- `npx tsc --noEmit` 通过(若失败,通常是 key 拼写不一致,对照 FTL 修正)

- [ ] **Step 6: 验证 i18n 三层一致**

```bash
# 检查每个新 key 都在三个 FTL 文件中出现
for key in menuitem-deduplicate-pdfs deduplicate-pdfs-scan-start deduplicate-pdfs-no-duplicates deduplicate-pdfs-cancelled deduplicate-pdfs-confirm-title deduplicate-pdfs-confirm-summary deduplicate-pdfs-confirm-row-keep deduplicate-pdfs-confirm-row-remove deduplicate-pdfs-confirm-row-detail deduplicate-pdfs-result-title deduplicate-pdfs-partial-fail; do
  for lang in en-US zh-CN zh-TW; do
    grep -q "^$key " addon/locale/$lang/addon.ftl || echo "MISSING: $key in $lang"
  done
  grep -q "'$key'" typings/i10n.d.ts || echo "MISSING: $key in typings/i10n.d.ts"
  grep -q "\"$key\"" src/locale-keys.generated.ts || echo "MISSING: $key in locale-keys.generated.ts"
done
```

Expected: 无 MISSING 输出

- [ ] **Step 7: Commit**

```bash
git add addon/locale/en-US/addon.ftl addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl src/shortcuts/batch.ts typings/i10n.d.ts src/locale-keys.generated.ts
git commit -m "$(cat <<'EOF'
✨ feat(i18n): add deduplicate-pdfs locale keys (3 langs)

Three-layer sync: FTL (en-US/zh-CN/zh-TW) → typings/i10n.d.ts
(auto-generated) → src/locale-keys.generated.ts (auto-generated).
Refactors shortcut to use getString() instead of hardcoded strings.

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Task 8: 端到端验证 + 集成测试完善

**Files:**

- Modify: `test/duplicate-pdf.spec.js`(补充多组重复场景、3+ PDF 场景、冲突跳过场景)

**目标**:跑通完整流程,覆盖 spec §5 测试策略中列的所有手动验证场景。

### 步骤

- [ ] **Step 1: 补充集成测试用例**

在 `test/duplicate-pdf.spec.js` 的 `describe` 块内追加以下测试用例:

```javascript
describe("Multi-group duplicates", function () {
  this.timeout(30000);

  it("handles multiple groups with different MD5 in same item", async function () {
    // 需要两个不同的 PDF fixture(实施时准备 test/fixtures/a.pdf, b.pdf)
    const pdfA = await window.getTestPDFPath?.("a");
    const pdfB = await window.getTestPDFPath?.("b");
    if (!pdfA || !pdfB) this.skip();

    const parent = new Zotero.Item("journalArticle");
    parent.setField("title", "Multi-group test");
    await parent.saveTx();

    try {
      // 导入 a 两次、b 两次 → 两组重复
      const a1 = await Zotero.Attachments.importFromFile({
        file: pdfA,
        parentItemID: parent.id,
      });
      const a2 = await Zotero.Attachments.importFromFile({
        file: pdfA,
        parentItemID: parent.id,
      });
      const b1 = await Zotero.Attachments.importFromFile({
        file: pdfB,
        parentItemID: parent.id,
      });
      const b2 = await Zotero.Attachments.importFromFile({
        file: pdfB,
        parentItemID: parent.id,
      });

      const { scanDuplicatePdfsInItem } =
        await import("../../src/core/zotero/attachmentDedupe");
      const plan = await scanDuplicatePdfsInItem(parent.id);
      window.expect(plan).to.not.be.null;
      window.expect(plan.sets.length).to.equal(2);
      // 两组的 keep 应该分别是 a1 和 b1(dateAdded 最早)
      const keepIds = plan.sets.map((s) => s.keep.id).sort();
      window.expect(keepIds).to.deep.equal([a1.id, b1.id].sort());
    } finally {
      await parent.eraseTx();
    }
  });

  it("handles 3+ PDFs with same MD5", async function () {
    const pdfPath = await window.getTestPDFPath?.();
    if (!pdfPath) this.skip();

    const parent = new Zotero.Item("journalArticle");
    await parent.saveTx();
    try {
      const p1 = await Zotero.Attachments.importFromFile({
        file: pdfPath,
        parentItemID: parent.id,
      });
      // 稍等一下确保 dateAdded 顺序
      await new Promise((r) => setTimeout(r, 100));
      const p2 = await Zotero.Attachments.importFromFile({
        file: pdfPath,
        parentItemID: parent.id,
      });
      await new Promise((r) => setTimeout(r, 100));
      const p3 = await Zotero.Attachments.importFromFile({
        file: pdfPath,
        parentItemID: parent.id,
      });

      const { scanDuplicatePdfsInItem } =
        await import("../../src/core/zotero/attachmentDedupe");
      const plan = await scanDuplicatePdfsInItem(parent.id);
      window.expect(plan.sets.length).to.equal(2); // 2 个 set,分别对应 p2、p3
      window.expect(plan.sets[0].keep.id).to.equal(p1.id);
    } finally {
      await parent.eraseTx();
    }
  });
});

describe("Annotation conflict skipping", function () {
  this.timeout(30000);

  it("skips annotations that collide with keep PDF's existing position", async function () {
    const pdfPath = await window.getTestPDFPath?.();
    if (!pdfPath) this.skip();

    const parent = new Zotero.Item("journalArticle");
    await parent.saveTx();
    try {
      const keep = await Zotero.Attachments.importFromFile({
        file: pdfPath,
        parentItemID: parent.id,
      });
      const remove = await Zotero.Attachments.importFromFile({
        file: pdfPath,
        parentItemID: parent.id,
      });

      const conflictPos = '{"pageIndex":0,"rects":[[100,100,200,120]]}';
      const uniquePos = '{"pageIndex":1,"rects":[[100,100,200,120]]}';

      // 在 keep 上加一个标注(position=conflictPos)
      const keepAnnot = new Zotero.Item("annotation");
      keepAnnot.libraryID = keep.libraryID;
      keepAnnot.parentID = keep.id;
      keepAnnot.annotationType = 1;
      keepAnnot.annotationText = "existing";
      keepAnnot.annotationPosition = conflictPos;
      keepAnnot.annotationSortIndex = "00000|000001|00010";
      await keepAnnot.saveTx();

      // 在 remove 上加两个标注:一个冲突、一个不冲突
      const removeAnnot1 = new Zotero.Item("annotation");
      removeAnnot1.libraryID = remove.libraryID;
      removeAnnot1.parentID = remove.id;
      removeAnnot1.annotationType = 1;
      removeAnnot1.annotationText = "conflicting";
      removeAnnot1.annotationPosition = conflictPos;
      removeAnnot1.annotationSortIndex = "00000|000001|00020";
      await removeAnnot1.saveTx();

      const removeAnnot2 = new Zotero.Item("annotation");
      removeAnnot2.libraryID = remove.libraryID;
      removeAnnot2.parentID = remove.id;
      removeAnnot2.annotationType = 1;
      removeAnnot2.annotationText = "unique";
      removeAnnot2.annotationPosition = uniquePos;
      removeAnnot2.annotationSortIndex = "00000|000001|00030";
      await removeAnnot2.saveTx();

      const { scanDuplicatePdfsInItem } =
        await import("../../src/core/zotero/attachmentDedupe");
      const plan = await scanDuplicatePdfsInItem(parent.id);
      const set = plan.sets[0];
      window.expect(set.migrated.length).to.equal(1);
      window.expect(set.migrated[0].annotationText).to.equal("unique");
      window.expect(set.skipped.length).to.equal(1);
      window.expect(set.skipped[0].annotationText).to.equal("conflicting");
    } finally {
      await parent.eraseTx();
    }
  });
});
```

- [ ] **Step 2: 跑集成测试**

Run: `npm test`
Expected: 所有 describe 通过(若 fixture 缺失则 skip,需要在 `test/fixtures/` 准备 PDF)

**fixture 准备**(若 `window.getTestPDFPath` 不存在):在 `test/fixtures/` 放两个不同的小 PDF(可以是任意两份不同的 PDF,几 KB 即可),修改 spec 用相对路径读取。或者向 Leadero 的 test scaffold 注册 `window.getTestPDFPath` helper(看 `test/` 现有 spec 是否有类似机制)。

- [ ] **Step 3: 手动验证清单(Zotero 7/8 真实环境)**

按 spec §5 的"手动验证"清单逐项跑:

1. **基本流程**:创建 item,拖入两个相同 PDF,在新 PDF 上加几个高亮/笔记,右键 → Leadero → 检测/清理重复 PDF → 期望:旧 PDF 有标注、新 PDF 进回收站
2. **多组重复**:同 item 内两组不同 MD5 重复,验证两组都处理
3. **3+ PDF 同 MD5**:验证只保留最旧一个
4. **冲突标注**:在两份相同 PDF 上手动加同位置高亮,验证跳过逻辑
5. **大 PDF 性能**:50MB+ PDF,扫描时间可接受(<5s)且不卡 UI
6. **跨语言 UI**:zh-CN / en-US / zh-TW 切换,验证无裸 key
7. **取消 confirm**:点取消,验证不执行任何操作
8. **从回收站恢复**:trash 后从 Zotero 回收站恢复新 PDF,验证标注和 PDF 都回来

每项跑完在 commit message 或 PR 描述中记录结果。

- [ ] **Step 4: 类型检查 + lint 最终确认**

Run: `npm run lint:fix && npx tsc --noEmit`
Expected: 无错误

- [ ] **Step 5: Commit**

```bash
git add test/duplicate-pdf.spec.js
git commit -m "$(cat <<'EOF'
✅ test(dedupe): add multi-group, 3+ PDF, and conflict-skip cases

End-to-end specs for the three edge cases called out in the design:
- Multiple groups with different MD5 in same item
- 3+ PDFs with same MD5 (only oldest kept)
- Annotation position conflict → skip + trash with new PDF

Co-Authored-By: z.ai <noreply@z.ai>
EOF
)"
```

---

## Self-Review Checklist(plan 写完后自检)

**Spec 覆盖**:

- ✅ §1 三级筛选 → Task 1 纯函数 + Task 2 scan
- ✅ §2 多组重复 → Task 2 scan 用嵌套循环 + Task 8 测试
- ✅ §3 保留 dateAdded 最早 → Task 1 `pickKeepByDateAdded`
- ✅ §4 标注先迁移后 trash → Task 3 `executeDedupePlan`
- ✅ §5 冲突跳过 → Task 1 `partitionAnnotationsByConflict` + Task 3 用 + Task 8 测试
- ✅ §6 三层架构(adapter / handler / definition / shortcut / menu) → Task 2/3/4/5/6
- ✅ §7 XUL confirm 流程 → Task 5
- ✅ §8 边界(regular item 检查、文件丢失跳过、多组、失败隔离) → Task 2/3
- ✅ §9 i18n 三层同步 → Task 7
- ✅ §10 测试策略 → Task 1 单元 + Task 2/3/8 集成

**类型一致性**:

- `DedupePlan`、`DedupePlanSet`、`AnnotationCandidate` 在 Task 1/2/3 定义和使用一致
- `scanDuplicatePdfsInItem`、`executeDedupePlan` 函数名在 Task 2/3 定义,Task 4/5 引用,一致
- `batchDeduplicatePdfs` handler 名在 Task 4 定义,Task 5 通过 `ctx.executeTool.batchDeduplicatePdfs` 调用,一致
- `deduplicatePdfs` shortcut 名在 Task 5 定义,Task 6 MENU_ITEMS action 引用,一致
- `menuitem-deduplicate-pdfs` 等 i18n key 在 Task 6 引用,Task 7 定义,一致

**无 placeholder**:所有步骤含具体代码或命令,无 TBD/TODO。

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-06-30-duplicate-pdf-detection.md`. Two execution options:**

**1. Subagent-Driven (recommended)** - 每个 Task 派一个新 subagent,两阶段 review,快速迭代

**2. Inline Execution** - 当前 session 内执行,带 checkpoint

**Which approach?**
