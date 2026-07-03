# 文献搜索期刊指标显示 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 literature search 结果卡片上显示 JCR/CAS 分区、影响因子、顶刊标记、大类名、预警标记（引用数已有）。

**Architecture:** 复用现成 `JCRStore`/`CASSStore`/`WarningListStore`，在 `literature.search` bridge handler 去重后批量查询（按 ISSN，并发），把指标挂到 article 随搜索结果返回；前端卡片渲染对应标签。指标是"增强"，查询失败/无 ISSN/数据未导入均静默降级，不拖垮主搜索。

**Tech Stack:** TypeScript + React (iframe) + SQLite (Zotero.DB) + Fluent i18n + mocha/chai (scaffold)

**Spec:** `docs/superpowers/specs/2026-07-03-literature-search-journal-metrics-design.md`

---

## 文件结构

| 文件 | 责任 | 操作 |
|---|---|---|
| `src/core/data/JCRStore.ts` | 新增 `batchLookupByIssn`（按 ISSN/eISSN 批量查 JCR 完整记录） | Modify |
| `src/core/data/CASSStore.ts` | 新增 `batchLookupByIssn`（同上，CASS） | Modify |
| `src/types/literatureSearch.ts` | `ArticleResult` 加 7 个 optional 指标字段 | Modify |
| `src/ui/literature-search/LiteratureSearchWindowBridge.ts` | 新增 `enrichJournalMetrics` named export + 修 journal bug + handler 调用 + map 新字段 | Modify |
| `src/hooks/servicesInit.ts` | testAccess 暴露 `enrichJournalMetrics`（仅测试用） | Modify |
| `test/lit-search-metrics.spec.js` | `enrichJournalMetrics` 集成测试 | Create |
| `test/datasource-stores.spec.js` | `batchLookupByIssn` 单元测试（JCR + CASS describe 块） | Modify |
| `addon/locale/zh-CN/addon.ftl` | 新增 11 个 locale keys | Modify |
| `addon/locale/zh-TW/addon.ftl` | 新增 11 个 locale keys | Modify |
| `addon/locale/en-US/addon.ftl` | 新增 11 个 locale keys | Modify |
| `src/react/components/LiteratureSearch/LiteratureSearchDashboard.tsx` | meta 行加 IF + 新建 `.lit-result-metrics` 区渲染分区/大类/顶刊/预警 | Modify |
| `addon/content/chat/react/leadero-literature-search.css` | 分区徽章 alpha 阶梯 + IF + 大类 + 顶刊 + 预警样式 | Modify |

`typings/i10n.d.ts` 和 `src/locale-keys.generated.ts` 由 build 自动生成，**不手动编辑**。

---

## Task 1: JCRStore.batchLookupByIssn

**Files:**
- Modify: `src/core/data/JCRStore.ts`（在 `batchLookupQuartiles` 方法后、`getCount` 方法前插入）
- Test: `test/datasource-stores.spec.js`（在 `JCRStore new API` describe 块末尾插入）

- [ ] **Step 1: 写失败测试**

在 `test/datasource-stores.spec.js` 的 `describe('JCRStore new API', ...)` 块内（`importRows` 测试之后）插入：

```js
  it('batchLookupByIssn returns Map keyed by both issn and eissn', async function () {
    const store = await getStore();
    await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Batch A`,
      issn: '0200-0200',
      eissn: '0200-0201',
      jif: 5.5,
      jif_quartile: 'Q1',
    });
    const map = await store.batchLookupByIssn(['0200-0200']);
    expect(map.has('02000200')).to.equal(true);
    expect(map.has('02000201')).to.equal(true);
    const rec = map.get('02000200');
    expect(rec.jif).to.equal(5.5);
    expect(rec.jif_quartile).to.equal('Q1');
  });

  it('batchLookupByIssn normalizes hyphens and case', async function () {
    const store = await getStore();
    await store.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} Batch Norm`,
      issn: '0200-0202',
      jif: 2.0,
    });
    const map = await store.batchLookupByIssn(['0200-0202']);
    expect(map.has('02000202')).to.equal(true);
  });

  it('batchLookupByIssn returns empty Map for empty input', async function () {
    const store = await getStore();
    const map = await store.batchLookupByIssn([]);
    expect(map.size).to.equal(0);
  });
```

- [ ] **Step 2: 跑测试确认失败**

主对话执行：`npm test`
Expected: 3 个新测试 FAIL（`store.batchLookupByIssn is not a function`）

- [ ] **Step 3: 实现 batchLookupByIssn**

在 `src/core/data/JCRStore.ts` 的 `batchLookupQuartiles` 方法之后、`getCount` 方法之前插入：

```ts
  /**
   * Batch lookup full JCR records by ISSN/eISSN. Each DB record is keyed by
   * BOTH its normalized issn and eissn so callers can look up using whichever
   * identifier an article carries. Used by literature search enrichment.
   * Returns Map<normalizedIssn, JCRRecord>.
   */
  async batchLookupByIssn(
    issns: string[],
    year?: number
  ): Promise<Map<string, JCRRecord>> {
    const result = new Map<string, JCRRecord>();
    if (!issns || issns.length === 0) return result;

    const targetYear = year ?? await this.getLatestYear();
    if (!targetYear) return result;

    const normalized = [...new Set(issns.map(s => normalizeISSN(s)).filter(Boolean))];
    if (normalized.length === 0) return result;

    for (let i = 0; i < normalized.length; i += BATCH_SIZE) {
      const batch = normalized.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map(() => '?').join(',');
      const rows = await queryPlain(
        `SELECT * FROM leadero_impact_factors
         WHERE jcr_year = ? AND (issn IN (${placeholders}) OR eissn IN (${placeholders}))`,
        [targetYear, ...batch, ...batch],
      );
      for (const row of rows) {
        const rec = row as JCRRecord;
        if (rec.issn) result.set(normalizeISSN(rec.issn), rec);
        if (rec.eissn) result.set(normalizeISSN(rec.eissn), rec);
      }
    }
    return result;
  }
```

- [ ] **Step 4: 跑测试确认通过**

主对话执行：`npm test`
Expected: 3 个新测试 PASS

- [ ] **Step 5: 提交**

```bash
git add src/core/data/JCRStore.ts test/datasource-stores.spec.js
git commit -m "✨ feat(jcr-store): batchLookupByIssn 按 ISSN/eISSN 批量查 JCR 记录

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 2: CASSStore.batchLookupByIssn

**Files:**
- Modify: `src/core/data/CASSStore.ts`（在 `batchLookupQuartiles` 方法后、`getCount` 方法前插入）
- Test: `test/datasource-stores.spec.js`（在 CASSStore describe 块末尾插入）

- [ ] **Step 1: 写失败测试**

在 `test/datasource-stores.spec.js` 的 CASSStore describe 块内末尾插入（CASSStore 块结构与 JCRStore 块同构；若 CASSStore 块的 `getStores` 解构名为 `cassStore`，沿用之。先用 `getStores().cassStore` 访问以匹配现有模式）：

```js
  it('batchLookupByIssn returns Map with cass fields keyed by issn/eissn', async function () {
    const cassStore = (await Zotero.Leadero.testAccess.getStores()).cassStore;
    await cassStore.insert({
      cass_year: 2025,
      journal_name: `${TEST_PREFIX} Cass Batch`,
      issn: '0200-0300',
      eissn: '0200-0301',
      major_category: '测试类',
      major_quartile: 1,
      is_top: true,
    });
    const map = await cassStore.batchLookupByIssn(['0200-0300']);
    expect(map.has('02000300')).to.equal(true);
    expect(map.has('02000301')).to.equal(true);
    const rec = map.get('02000300');
    expect(rec.major_quartile).to.equal(1);
    expect(rec.major_category).to.equal('测试类');
    expect(rec.is_top).to.equal(true);
  });

  it('batchLookupByIssn returns empty Map for empty input', async function () {
    const cassStore = (await Zotero.Leadero.testAccess.getStores()).cassStore;
    const map = await cassStore.batchLookupByIssn([]);
    expect(map.size).to.equal(0);
  });
```

- [ ] **Step 2: 跑测试确认失败**

主对话执行：`npm test`
Expected: 2 个新测试 FAIL（`batchLookupByIssn is not a function`）

- [ ] **Step 3: 实现 batchLookupByIssn**

在 `src/core/data/CASSStore.ts` 的 `batchLookupQuartiles` 方法之后、`getCount` 方法之前插入：

```ts
  /**
   * Batch lookup full CASS records by ISSN/eISSN. Each DB record is keyed by
   * BOTH its normalized issn and eissn. Returns Map<normalizedIssn, CASSRecord>.
   * Used by literature search enrichment.
   */
  async batchLookupByIssn(
    issns: string[],
    year?: number
  ): Promise<Map<string, CASSRecord>> {
    const result = new Map<string, CASSRecord>();
    if (!issns || issns.length === 0) return result;

    const targetYear = year ?? await this.getLatestYear();
    if (!targetYear) return result;

    const normalized = [...new Set(issns.map(s => normalizeISSN(s)).filter(Boolean))];
    if (normalized.length === 0) return result;

    for (let i = 0; i < normalized.length; i += BATCH_SIZE) {
      const batch = normalized.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map(() => '?').join(',');
      const rows = await queryPlain(
        `SELECT * FROM leadero_cass_quartiles
         WHERE cass_year = ? AND (issn IN (${placeholders}) OR eissn IN (${placeholders}))`,
        [targetYear, ...batch, ...batch],
      );
      for (const row of rows) {
        const rec = this.toRecord(row);
        if (rec.issn) result.set(normalizeISSN(rec.issn), rec);
        if (rec.eissn) result.set(normalizeISSN(rec.eissn), rec);
      }
    }
    return result;
  }
```

- [ ] **Step 4: 跑测试确认通过**

主对话执行：`npm test`
Expected: 2 个新测试 PASS

- [ ] **Step 5: 提交**

```bash
git add src/core/data/CASSStore.ts test/datasource-stores.spec.js
git commit -m "✨ feat(cass-store): batchLookupByIssn 按 ISSN/eISSN 批量查 CASS 记录

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 3: ArticleResult 类型扩展

**Files:**
- Modify: `src/types/literatureSearch.ts`

- [ ] **Step 1: 扩展类型**

把 `src/types/literatureSearch.ts` 的 `ArticleResult` 接口替换为：

```ts
export interface ArticleResult {
  title: string;
  authors: string;
  journal: string;
  year: string;
  doi: string;
  issn?: string;
  citationCount?: number;
  pdfUrl?: string;
  isOpenAccess: boolean;
  abstract?: string;
  source: string;
  // 期刊指标（来自内置 JCR/CASS/Warning DB，匹配失败则全 undefined，UI 静默不显示）
  jif?: number;             // 影响因子
  jcrQuartile?: string;     // JCR Q1-Q4
  cassQuartile?: number;    // 中科院大类 1-4
  cassCategory?: string;    // 中科院大类名
  cassIsTop?: boolean;      // 顶刊
  warningLevel?: string;    // 命中预警时的等级；前端仅作 truthy 信号，文案走 lit-warning
}
```

- [ ] **Step 2: tsc 验证**

```bash
npx tsc --noEmit
```
Expected: 无新增错误

- [ ] **Step 3: 提交**

```bash
git add src/types/literatureSearch.ts
git commit -m "🔀 refactor(types): ArticleResult 扩展期刊指标字段

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 4: enrichJournalMetrics + bridge 改动 + journal bug 修复

**Files:**
- Modify: `src/ui/literature-search/LiteratureSearchWindowBridge.ts`
- Modify: `src/hooks/servicesInit.ts`（testAccess 暴露 enrichJournalMetrics）
- Test: `test/lit-search-metrics.spec.js`（新建）

- [ ] **Step 1: 写失败测试（新建文件）**

创建 `test/lit-search-metrics.spec.js`：

```js
/**
 * Literature search journal metrics enrichment integration test.
 *
 * Verifies enrichJournalMetrics attaches JCR/CASS/Warning fields to articles
 * by ISSN, and silently no-ops on failure / missing data.
 *
 * Zotero 7 SQL safety: cleanup uses bound LIKE params.
 */
const expect = window.expect;

describe('literature search metrics enrichment', function () {
  this.timeout(30000);
  const TEST_PREFIX = 'TestLitMetrics';

  afterEach(async function () {
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        [`${TEST_PREFIX}%`]
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_cass_quartiles WHERE journal_name LIKE ?`,
        [`${TEST_PREFIX}%`]
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_journal_warnings WHERE journal_name LIKE ?`,
        [`${TEST_PREFIX}%`]
      );
    } catch (_e) { /* ignore */ }
  });

  async function getEnrich() {
    return Zotero.Leadero.testAccess.getEnrichJournalMetrics();
  }

  it('attaches jif/quartile/cass/top fields by ISSN', async function () {
    const stores = await Zotero.Leadero.testAccess.getStores();
    await stores.jcrStore.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} J`,
      issn: '0200-0400',
      jif: 9.5,
      jif_quartile: 'Q1',
    });
    await stores.cassStore.insert({
      cass_year: 2025,
      journal_name: `${TEST_PREFIX} J`,
      issn: '0200-0400',
      major_category: '计算机科学',
      major_quartile: 1,
      is_top: true,
    });
    const enrich = await getEnrich();
    const articles = [{ issn: '0200-0400', journalName: `${TEST_PREFIX} J` }];
    await enrich(articles);
    expect(articles[0].jif).to.equal(9.5);
    expect(articles[0].jcrQuartile).to.equal('Q1');
    expect(articles[0].cassQuartile).to.equal(1);
    expect(articles[0].cassCategory).to.equal('计算机科学');
    expect(articles[0].cassIsTop).to.equal(true);
  });

  it('attaches warningLevel when journal name matches warning list', async function () {
    const stores = await Zotero.Leadero.testAccess.getStores();
    await stores.warningStore.insert({
      journal_name: `${TEST_PREFIX} PREDATORY`,
      warning_year: 2025,
      warning_level: '论文工厂',
    });
    const enrich = await getEnrich();
    const articles = [{ journalName: `${TEST_PREFIX} Predatory` }];
    await enrich(articles);
    expect(articles[0].warningLevel).to.equal('论文工厂');
  });

  it('silently no-ops when article has no issn and no journalName', async function () {
    const enrich = await getEnrich();
    const articles = [{ title: 'No identifiers' }];
    await enrich(articles);
    expect(articles[0].jif).to.be.undefined;
    expect(articles[0].jcrQuartile).to.be.undefined;
  });

  it('does not throw and leaves article intact when nothing matches', async function () {
    const enrich = await getEnrich();
    const articles = [{ issn: '9999-9999', journalName: `${TEST_PREFIX} NoMatch` }];
    await enrich(articles);
    expect(articles[0].jif).to.be.undefined;
    expect(articles[0].issn).to.equal('9999-9999');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

主对话执行：`npm test`
Expected: FAIL（`getEnrichJournalMetrics is not a function` / `enrichJournalMetrics is not a function`）

- [ ] **Step 3: 实现 enrichJournalMetrics（bridge 文件 named export）**

在 `src/ui/literature-search/LiteratureSearchWindowBridge.ts` 顶部 import 区之后、`export class LiteratureSearchWindowBridge` 之前插入：

```ts
/**
 * Enrich articles with journal quality metrics (JCR/CASS/Warning) from the
 * builtin DB. Mutates each article in place, attaching jif / jcrQuartile /
 * cassQuartile / cassCategory / cassIsTop / warningLevel when matched.
 *
 * Lookup key: ISSN (normalized) for JCR/CASS, journal name (normalized) for
 * Warning (warning table has no ISSN). Articles without issn are skipped for
 * JCR/CASS (accepted miss rate, see spec §2.2).
 *
 * Failure is silent: metrics are an enhancement and must never break the main
 * search. All store errors are swallowed.
 *
 * Exported + exposed via testAccess for integration testing.
 */
export async function enrichJournalMetrics(articles: any[]): Promise<void> {
  try {
    const { default: JCRStore } = await import('../../core/data/JCRStore');
    const { default: CASSStore } = await import('../../core/data/CASSStore');
    const { default: WarningListStore } = await import('../../core/data/WarningListStore');

    const normIssn = (s: string) => s.replace(/[-\s]/g, '').toUpperCase();
    const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase();

    const issns = articles.map(a => a?.issn).filter(Boolean);
    const names = articles
      .map(a => (a?.journalName || a?.containerTitle || '').trim())
      .filter(Boolean);
    if (issns.length === 0 && names.length === 0) return;

    const [jcrMap, cassMap, warningMap] = await Promise.all([
      issns.length ? JCRStore.batchLookupByIssn(issns) : Promise.resolve(new Map()),
      issns.length ? CASSStore.batchLookupByIssn(issns) : Promise.resolve(new Map()),
      names.length ? WarningListStore.batchLookupWarnings(names) : Promise.resolve(new Map()),
    ]);

    for (const a of articles) {
      if (!a) continue;
      const issnKey = a.issn ? normIssn(a.issn) : '';
      const nameKey = normName(a.journalName || a.containerTitle || '');

      const jcr = issnKey ? jcrMap.get(issnKey) : undefined;
      const cass = issnKey ? cassMap.get(issnKey) : undefined;
      const warn = nameKey ? warningMap.get(nameKey) : undefined;

      if (jcr) {
        a.jif = jcr.jif ?? undefined;
        a.jcrQuartile = jcr.jif_quartile ?? undefined;
      }
      if (cass) {
        a.cassQuartile = cass.major_quartile ?? undefined;
        a.cassCategory = cass.major_category ?? undefined;
        a.cassIsTop = cass.is_top === true;
      }
      if (warn) a.warningLevel = warn.warning_level ?? undefined;
    }
  } catch {
    // metrics are enhancement; never fail the search
  }
}
```

- [ ] **Step 4: 在 servicesInit testAccess 暴露 enrichJournalMetrics**

在 `src/hooks/servicesInit.ts` 的 testAccess IIFE（约 line 160-246，`(async () => { const { default: auditSchema } = ...`）内：

(a) 在动态 import 列表（含 `import("../core/data/JCRStore")` 等的位置，约 line 165-192）末尾加一行：

```js
      const litSearchBridgeMod = await import("../ui/literature-search/LiteratureSearchWindowBridge");
```

(b) 在 `testAccess` 对象（`getStores` 之后，约 line 198-203 附近）加一项：

```js
        getEnrichJournalMetrics: () => litSearchBridgeMod.enrichJournalMetrics,
```

- [ ] **Step 5: 跑测试确认通过**

主对话执行：`npm test`
Expected: 4 个新测试 PASS

- [ ] **Step 6: 修 journal bug + handler 调用 enrichJournalMetrics + map 新字段**

在 `src/ui/literature-search/LiteratureSearchWindowBridge.ts` 的 `literature.search` case 内：

(a) 在 `const deduped = deduplicateArticles(allArticles);` 之后加一行：

```ts
          await enrichJournalMetrics(deduped);
```

(b) 把紧跟其后的 `result = deduped.slice(0, maxResults).map((a: any) => ({ ... }))` 整块替换为：

```ts
          result = deduped.slice(0, maxResults).map((a: any) => ({
            title: a.title || '',
            authors: a.authors || '',
            journal: a.journalName || a.containerTitle || '',
            year: a.year || '',
            doi: a.doi || '',
            issn: a.issn || '',
            citationCount: a.citationCount ?? a.citations ?? 0,
            pdfUrl: a.pdfUrl || a.pdf_url || '',
            isOpenAccess: a.isOpenAccess || a.openAccess || false,
            abstract: a.abstract || '',
            source: a.source || '',
            jif: a.jif,
            jcrQuartile: a.jcrQuartile,
            cassQuartile: a.cassQuartile,
            cassCategory: a.cassCategory,
            cassIsTop: a.cassIsTop,
            warningLevel: a.warningLevel,
          }));
```

注意：`journal: a.journalName || a.containerTitle || ''` 是修正——原 `a.journal` 永远 undefined（所有 source 产出的是 journalName/containerTitle），导致卡片期刊名一直空白。

- [ ] **Step 7: tsc 验证**

```bash
npx tsc --noEmit
```
Expected: 无错误

- [ ] **Step 8: 提交**

```bash
git add src/ui/literature-search/LiteratureSearchWindowBridge.ts src/hooks/servicesInit.ts test/lit-search-metrics.spec.js
git commit -m "✨ feat(lit-search): bridge 批量挂载期刊指标 + 修复 journal 字段映射 bug

enrichJournalMetrics 按 ISSN 并发查 JCR/CASS/Warning，挂到 article 随搜索结果返回。
顺手修 a.journal → a.journalName||a.containerTitle（原永远 undefined）。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 5: i18n locale keys

**Files:**
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`
- Modify: `addon/locale/en-US/addon.ftl`

`typings/i10n.d.ts` + `src/locale-keys.generated.ts` 由 build 自动生成。

- [ ] **Step 1: zh-CN 加 keys**

在 `addon/locale/zh-CN/addon.ftl` 的 `lit-tag-oa = OA`（约 line 2186）之后插入：

```ftl
lit-quartile-jcr-q1 = Q1
lit-quartile-jcr-q2 = Q2
lit-quartile-jcr-q3 = Q3
lit-quartile-jcr-q4 = Q4
lit-quartile-cass-1 = 一区
lit-quartile-cass-2 = 二区
lit-quartile-cass-3 = 三区
lit-quartile-cass-4 = 四区
lit-top = 顶
lit-warning = 预警
lit-if-label = IF
```

- [ ] **Step 2: en-US 加 keys**

在 `addon/locale/en-US/addon.ftl` 对应位置（`lit-tag-oa = OA` 之后）插入：

```ftl
lit-quartile-jcr-q1 = Q1
lit-quartile-jcr-q2 = Q2
lit-quartile-jcr-q3 = Q3
lit-quartile-jcr-q4 = Q4
lit-quartile-cass-1 = CAS Q1
lit-quartile-cass-2 = CAS Q2
lit-quartile-cass-3 = CAS Q3
lit-quartile-cass-4 = CAS Q4
lit-top = Top
lit-warning = Warning
lit-if-label = IF
```

- [ ] **Step 3: zh-TW 加 keys**

在 `addon/locale/zh-TW/addon.ftl` 对应位置插入：

```ftl
lit-quartile-jcr-q1 = Q1
lit-quartile-jcr-q2 = Q2
lit-quartile-jcr-q3 = Q3
lit-quartile-jcr-q4 = Q4
lit-quartile-cass-1 = 一區
lit-quartile-cass-2 = 二區
lit-quartile-cass-3 = 三區
lit-quartile-cass-4 = 四區
lit-top = 頂
lit-warning = 預警
lit-if-label = IF
```

- [ ] **Step 4: 重新生成 + 验证 keys 已注册**

```bash
npm run build
```
Expected: build 成功；`typings/i10n.d.ts` 含 `lit-quartile-jcr-q1` 等 11 个新 key；`src/locale-keys.generated.ts` 含同样 keys。

- [ ] **Step 5: 提交**

```bash
git add addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl addon/locale/en-US/addon.ftl typings/i10n.d.ts src/locale-keys.generated.ts
git commit -m "🌐 i18n(lit-search): 新增分区/IF/顶刊/预警 locale keys

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 6: 前端 UI 标签渲染 + CSS

**Files:**
- Modify: `src/react/components/LiteratureSearch/LiteratureSearchDashboard.tsx`（meta 行加 IF；meta 后新建 `.lit-result-metrics` 区）
- Modify: `addon/content/chat/react/leadero-literature-search.css`

- [ ] **Step 1: meta 行加 IF + 新建 metrics 区**

在 `src/react/components/LiteratureSearch/LiteratureSearchDashboard.tsx`：

(a) 把 `<div className="lit-result-meta">` 块（约 line 527-535）替换为：

```tsx
                    <div className="lit-result-meta">
                      <span className="lit-result-journal">{article.journal}</span>
                      <span className="lit-result-year">({article.year})</span>
                      {article.jif != null && (
                        <span className="lit-result-if">
                          {getString('lit-if-label')} <strong>{article.jif}</strong>
                        </span>
                      )}
                      {article.citationCount != null && (
                        <span className="lit-result-citations">
                          {getString('lit-citations', { args: { count: article.citationCount } })}
                        </span>
                      )}
                    </div>
                    {(article.warningLevel || article.jcrQuartile || article.cassQuartile || article.cassIsTop || article.cassCategory) && (
                      <div className="lit-result-metrics">
                        {article.warningLevel && (
                          <span className="lit-tag lit-tag-warning">⚠ {getString('lit-warning')}</span>
                        )}
                        {article.jcrQuartile && (
                          <span className={`lit-tag lit-tag-jcr lit-tag-q${article.jcrQuartile.slice(1)}`}>
                            {getString(`lit-quartile-jcr-q${article.jcrQuartile.slice(1)}`)}
                          </span>
                        )}
                        {article.cassQuartile && (
                          <span className={`lit-tag lit-tag-cass cass-${article.cassQuartile}`}>
                            {getString(`lit-quartile-cass-${article.cassQuartile}`)}
                          </span>
                        )}
                        {article.cassIsTop && (
                          <span className="lit-tag lit-tag-top">{getString('lit-top')}</span>
                        )}
                        {article.cassCategory && (
                          <span className="lit-result-category">{article.cassCategory}</span>
                        )}
                      </div>
                    )}
```

(b) 该块插在 `<div className="lit-result-authors">` 之后、`{article.doi && (` 之前（即 meta 行下方紧跟 metrics 区，再下面才是 DOI）。

- [ ] **Step 2: 加 CSS 样式**

在 `addon/content/chat/react/leadero-literature-search.css` 的 `.lit-result-citations` 规则（约 line 244-246）之后插入：

```css
.leadero-root .lit-result-if {
  font-weight: 500;
}

.leadero-root .lit-result-if strong {
  color: var(--fill-primary);
  font-weight: 600;
}

.leadero-root .lit-result-metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1-5);
  margin-bottom: var(--space-1);
}

/* JCR/CAS 分区徽章 —— 蓝色 alpha 阶梯，Q1/一区最深 → Q4/四区最浅 */
.leadero-root .lit-tag-jcr.lit-tag-q1,
.leadero-root .lit-tag-cass.cass-1 {
  background: var(--accent-blue);
  color: var(--text-on-accent);
}

.leadero-root .lit-tag-jcr.lit-tag-q2,
.leadero-root .lit-tag-cass.cass-2 {
  background: var(--accent-blue-strong);
  color: var(--accent-blue-dark);
}

.leadero-root .lit-tag-jcr.lit-tag-q3,
.leadero-root .lit-tag-cass.cass-3 {
  background: var(--accent-blue-medium);
  color: var(--accent-blue-dark);
}

.leadero-root .lit-tag-jcr.lit-tag-q4,
.leadero-root .lit-tag-cass.cass-4 {
  background: var(--accent-blue-soft);
  color: var(--accent-blue-dark);
}

.leadero-root .lit-tag-top {
  background: var(--accent-orange-bg);
  color: var(--accent-orange);
}

.leadero-root .lit-tag-warning {
  background: var(--accent-red-bg);
  color: var(--accent-red);
}

.leadero-root .lit-result-category {
  font-size: var(--text-xs);
  color: var(--fill-secondary);
  opacity: var(--opacity-secondary);
}
```

- [ ] **Step 3: tsc 验证**

```bash
npx tsc --noEmit
```
Expected: 无错误

- [ ] **Step 4: 构建验证产物含改动**

```bash
npm run build
```
Expected: 构建成功；`.scaffold/build/addon/content/chat/react/leadero-literature-search.css` 含 `.lit-tag-warning`，react bundle 已重建。

- [ ] **Step 5: 提交**

```bash
git add src/react/components/LiteratureSearch/LiteratureSearchDashboard.tsx addon/content/chat/react/leadero-literature-search.css
git commit -m "✨ feat(lit-search): 卡片显示分区/IF/大类/顶刊/预警标签

IF 进 meta 行；分区/大类/顶刊/预警进新建 .lit-result-metrics 区。
分区用蓝色 alpha 阶梯（Q1 最深 → Q4 最浅），全部 design tokens。

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

## Task 7: 全量验证 + 独立审核

**Files:** 无新改动（验证 + 审核）

- [ ] **Step 1: 全量测试**

主对话执行：`npm test`
Expected: 全部 PASS（含 Task 1/2/4 新增的 9 个测试）

- [ ] **Step 2: tsc 全量**

```bash
npx tsc --noEmit
```
Expected: 无错误

- [ ] **Step 3: 构建产物校验**

```bash
npm run build
```
Expected: 成功；CSS 产物含新标签类；i10n.d.ts 含新 locale keys。

- [ ] **Step 4: 手动验证 4 场景**（用户在 Zotero 里操作）

打开 Tools → Leadero → Search Literature：

1. **高 IF 期刊**：搜 "nature reviews microbiology" → 卡片应显示 `[Q1] [一区] [顶] IF 100+` + 大类名 + 期刊名（验证 journal bug 修复）
2. **arXiv preprint**：搜一个 arXiv 结果 → 无 ISSN，**不显示分区标签且不报错**
3. **预警期刊**：搜 warning.json 里的期刊名（如 "Wireless Personal Communications"）→ 期刊名旁显示红色 `⚠ 预警`
4. **期刊名显示**：所有结果卡片的期刊名应正确显示（之前 bug 导致空白）

- [ ] **Step 5: 独立审核（不同子 agent）**

派发一个 code-reviewer 子 agent 审核：
- 问题真实性：journal bug 是否真实（核对 sources.ts 各 source 产出 journalName 而非 journal）
- 代码正确性：batchLookupByIssn 的 IN 占位符双用（issn/eissn）、enrichJournalMetrics 的归一化与 store 内 `normalizeISSN`/`normalizeJournalName` 一致、降级 try-catch 完整、design tokens 全部真实存在、i18n 三语言 key 一致

---

## Self-Review 清单（计划作者已执行）

- **Spec 覆盖**：spec §2.2 匹配策略 → Task 1/2/4；§3 后端三改动 → Task 1/2/3/4；§4 UI → Task 6；§5 降级 → Task 4 try-catch + 测试 case 3/4；§6 i18n → Task 5；§8 测试 → Task 1/2/4/7
- **Placeholder 扫描**：无 TBD/TODO，所有代码完整
- **类型一致**：`batchLookupByIssn` 签名（Task 1/2 定义）与 `enrichJournalMetrics` 调用（Task 4）一致；`ArticleResult` 字段名（Task 3）与 bridge map（Task 4 Step 6b）及 Dashboard 渲染（Task 6）一致
- **spec 修正已同步**：spec §6/§7/§10 的 i18n 自动生成说明已更正（i10n.d.ts/locale-keys.generated.ts 不手动编辑）
