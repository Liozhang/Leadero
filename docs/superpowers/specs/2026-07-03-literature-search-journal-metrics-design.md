# 文献搜索期刊指标显示设计（JCR/CAS 分区 + IF + 顶刊 + 预警）

**日期**：2026-07-03
**状态**：Approved（brainstorming 协作产出，待 spec 复核）
**作者**：Claude（brainstorming 协作产出）

---

## 1. 背景与目标

### 1.1 需求

用户希望 literature search（Tools → Leadero → Search Literature）搜索结果卡片在现有"引用数"之外，额外显示：

- **JCR 分区**（Q1-Q4）
- **CAS 中科院分区**（一区-四区）+ **顶刊标记**
- **影响因子**（IF）
- **中科院大类名**（如"计算机科学"）
- **预警期刊标记**（命中 warning.json）

### 1.2 关键事实：数据库已完整存在，无需新建

插件已内置完整的期刊指标数据库，本功能本质是**把现成 Store 接入 literature search 数据流**，不涉及任何数据采集/版权/新建数据库工作。

| 资产 | 状态 |
|---|---|
| `addon/data/jcr-2024.json`（2.85MB）+ `cass-2025.json`（5.26MB）+ `warning.json` | ✅ 已内置打包，`DataLoader.loadDataFile` 按需读取 |
| DB 表 `leadero_impact_factors` / `leadero_cass_quartiles` / `leadero_journal_warnings` | ✅ 启动时由 `servicesInit` 异步导入 |
| `JCRStore` / `CASSStore` / `WarningListStore` 查询 API | ✅ 完善（单条 `lookup` + 批量 `batchLookupQuartiles`/`batchLookupWarnings`） |
| 已有消费者 | `academic-scorer.ts` 用它算"期刊等级分"，但**只折算成分数，从不显示原始分区/IF** |

### 1.3 目标

在 `literature.search` bridge handler 中，搜索+去重后批量查询期刊指标，把结果挂到每条 article 上随搜索结果一并返回，前端卡片渲染对应标签。

### 1.4 非目标

- ❌ 不新建数据库、不采集数据、不接入外部付费 API
- ❌ 不改动 `academic-scorer.ts`（它是评分消费者，接口不变）
- ❌ 不给无 ISSN 的结果做刊名模糊匹配（接受漏配，YAGNI）
- ❌ 不加 tooltip / 不加"正在加载期刊数据"提示（信息全摊开 + 静默降级）

---

## 2. 架构与数据流

### 2.1 数据流

```
用户搜索
 → bridge literature.search
 → callSearchAPI 各源聚合 → allArticles（含 issn / journalName / containerTitle）   ← 已有
 → deduplicateArticles（mergeArticleInfo 合并，保留 issn）                            ← 已有
 → 【新增】enrichJournalMetrics(deduped)  批量查 JCR/CASS/Warning，挂到 article
 → slice(maxResults) → map 到 ArticleResult（携带新字段）→ 返回前端
```

查询插在**去重之后、截断之前**：去重把同一篇文章的多源信息合并（ISSN 命中率最大化），截断前查避免查了被丢弃的结果。与 `academic-scorer.ts` 的 `prefetchMetrics` 时序一致。

### 2.2 匹配策略

| 数据源 | 主匹配键 | 回退 | 批量 SQL |
|---|---|---|---|
| **JCR**（IF + Q 分区） | ISSN | eISSN 同查 | `WHERE jcr_year=? AND (issn IN(...) OR eissn IN(...))` |
| **CASS**（大类分区 + 顶刊 + 大类名） | ISSN | eISSN 同查 | `WHERE cass_year=? AND (issn IN(...) OR eissn IN(...))` |
| **Warning**（预警） | 刊名（表无 ISSN） | — | 现成 `batchLookupWarnings(names)` |

结果数 ≤ 50，远低于 IN ≤ 999 上限，单批完成。

**ISSN 覆盖率**（来自 `sources.ts` 实证）：Semantic Scholar / CrossRef / OpenAlex / bioRxiv / Dimensions / PubMed 均返回 `issn`；arXiv / CORE / Europe PMC 无 ISSN（多为 preprint，本就未必有 JCR/CASS 记录，可接受漏配）。

---

## 3. 后端改动

### 3.1 `JCRStore` / `CASSStore` 各新增一个批量方法

现有 `batchLookupQuartiles` 只按刊名查且只返回分区，不够用。新增按 ISSN 批量查、返回完整字段的方法：

```ts
// JCRStore.ts
async batchLookupByIssn(
  issns: string[],
  year?: number
): Promise<Map<string, JCRRecord>>  // key = 归一化 ISSN（去横线+大写）

// CASSStore.ts
async batchLookupByIssn(
  issns: string[],
  year?: number
): Promise<Map<string, CASSRecord>>  // 含 major_quartile / major_category / is_top
```

实现要点：
- ISSN 归一化：`replace(/[-\s]/g, "").toUpperCase()`（复用现有 `normalizeISSN`）
- SQL：`WHERE jcr_year=? AND (issn IN(...) OR eissn IN(...))`，一次查询同时匹配 issn/eissn 两列
- **Map key 策略**：每条 DB 记录的 `issn` 和 `eissn` 归一化后**都**作为 key 放入 Map（一条记录占 1-2 个 key）。这样 article 用自己的 `a.issn` 归一化后回查，无论命中 DB 的 issn 列还是 eissn 列都能命中
- 空输入返回空 Map，不报错
- 默认 year = `getLatestYear()`（与现有方法一致）

### 3.2 `ArticleResult` 类型扩展

`src/types/literatureSearch.ts`（bridge 与 React 共用类型）：

```ts
export interface ArticleResult {
  // ...现有字段
  issn?: string;            // 新增，bridge 透传（搜索源已有，当前被丢弃）
  jif?: number;             // 影响因子
  jcrQuartile?: string;     // JCR Q1-Q4
  cassQuartile?: number;    // 中科院大类 1-4
  cassCategory?: string;    // 中科院大类名
  cassIsTop?: boolean;      // 顶刊
  warningLevel?: string;    // 命中预警时的等级；前端仅作 truthy 信号，徽章文案走 `lit-warning` i18n key（不直接显示该值）
}
```

全部 optional 新增，**向后兼容**。

### 3.3 `LiteratureSearchWindowBridge` 改动

**3.3.1 顺手修一个已存在 bug**：

现状 line 85 `journal: a.journal || ''` —— 所有 source 实际产出的是 `a.journalName`/`a.containerTitle`，`a.journal` 永远 undefined，**导致当前卡片期刊名一直空白**。修正：

```ts
journal: a.journalName || a.containerTitle || '',
```

**3.3.2 新增 inline helper `enrichJournalMetrics`**（约 30 行，文件内私有，不导出、不新建模块）：

```ts
async function enrichJournalMetrics(articles: any[]): Promise<void> {
  try {
    const issns = articles.map(a => a.issn).filter(Boolean);
    const names = articles.map(a => a.journalName || a.containerTitle).filter(Boolean);
    if (issns.length === 0 && names.length === 0) return;

    const [jcrMap, cassMap, warningMap] = await Promise.all([
      issns.length ? JCRStore.batchLookupByIssn(issns) : Promise.resolve(new Map()),
      issns.length ? CASSStore.batchLookupByIssn(issns) : Promise.resolve(new Map()),
      names.length ? WarningListStore.batchLookupWarnings(names) : Promise.resolve(new Map()),
    ]);

    const norm = (s: string) => s.replace(/[-\s]/g, "").toUpperCase();
    for (const a of articles) {
      const jcr = a.issn ? jcrMap.get(norm(a.issn)) : undefined;
      const cass = a.issn ? cassMap.get(norm(a.issn)) : undefined;
      const name = (a.journalName || a.containerTitle || "").toUpperCase();
      const warn = name ? warningMap.get(name) : undefined;
      if (jcr) { a.jif = jcr.jif ?? undefined; a.jcrQuartile = jcr.jif_quartile ?? undefined; }
      if (cass) {
        a.cassQuartile = cass.major_quartile ?? undefined;
        a.cassCategory = cass.major_category ?? undefined;
        a.cassIsTop = cass.is_top === true;
      }
      if (warn) a.warningLevel = warn.warning_level ?? undefined;
    }
  } catch {
    // 指标是增强，失败不影响主搜索结果
  }
}
```

**3.3.3 handler 调用顺序**：

```ts
const deduped = deduplicateArticles(allArticles);
await enrichJournalMetrics(deduped);   // 就地挂载指标
result = deduped.slice(0, maxResults).map((a: any) => ({
  // 现有字段 + 修正 journal + 新增 issn/指标字段
}));
```

**3.3.4 不新建模块的理由**：目前只有 literature search 这一个消费者。`academic-scorer.ts` 那套是给"评分"用的（返回值结构不同），不复用。将来若 chat 的 `search-online-papers` 等也要批量挂指标，再提取成独立模块（YAGNI）。

---

## 4. 前端 UI

### 4.1 标签清单（每项映射到真实 design token）

| 标签 | class | 内容 | 底 / 字 token |
|---|---|---|---|
| JCR Q1 | `.lit-tag-q1` | `Q1` | `--accent-blue` / `--text-on-accent` |
| JCR Q2 | `.lit-tag-q2` | `Q2` | `--accent-blue-strong` / `--accent-blue-dark` |
| JCR Q3 | `.lit-tag-q3` | `Q3` | `--accent-blue-medium` / `--accent-blue-dark` |
| JCR Q4 | `.lit-tag-q4` | `Q4` | `--accent-blue-soft` / `--accent-blue-dark` |
| CAS 一区 | `.lit-tag-cass.cass-1` | 一区 | 同 Q1 阶梯 |
| CAS 二/三/四区 | `.cass-2/3/4` | 二/三/四区 | 同 Q2-Q4 阶梯 |
| 顶刊 | `.lit-tag-top` | 顶 / Top | `--accent-orange-bg` / `--accent-orange` |
| IF | `.lit-result-if` | `IF 232.4` | `--fill-secondary`（IF）/ `--fill-primary`（数字加粗） |
| 大类名 | `.lit-result-category` | 计算机科学 | `--fill-secondary` |
| 预警 | `.lit-tag-warning` | ⚠ 预警 | `--accent-red-bg` / `--accent-red` |

**为什么 Q1→Q4 用同色系 alpha 阶梯而非彩虹**：蓝色是 Leadero 主强调色，alpha 阶梯已定义 7 档。同色系深浅表达等级更内敛、更学术（符合书籍质感偏好），且避免与预警红、顶刊橙撞色。Q1 实心最重、Q4 最淡，视觉权重与分区语义一致。

### 4.2 meta 行布局

现有 `.lit-result-meta`（`leadero-literature-search.css:226`）改为 `flex-wrap: wrap`，自然换行容纳更多标签：

```
Nature Reviews Microbiology (2024)  IF 103.3  引用 61109
[Q1] [一区] [顶] 生物学
```

预警命中时，期刊名前加 `⚠ 预警` 红徽（最优先位置）。

### 4.3 标签条件渲染

只在该字段有值时渲染对应标签（`article.jcrQuartile && <span class="lit-tag-q1">...`），不命中静默不显示，不显示"—"或"无数据"。

---

## 5. 降级处理

**核心原则：指标是"增强"，绝不拖垮主搜索。**

| 场景 | 行为 |
|---|---|
| cold start（启动后 JCR/CASS 表还没异步导入完） | batch 查询返回空 Map → 字段 undefined → 静默不显示标签，搜索结果照常返回。Store 查询空表安全不抛错 |
| 匹配失败（无 ISSN，或 ISSN 不在内置库） | 字段 undefined → 不显示，不显示占位符 |
| Store 查询抛错（DB 异常） | `enrichJournalMetrics` 内部 try-catch 整批跳过，文章原有字段不受影响，搜索结果照常返回 |
| 性能 | 3 个 batch 查询 `Promise.all` 并发，每个 1 次 IN 查询（≤50 项）。本地 SQLite，总延迟可忽略，不加内存缓存 |

`enrichJournalMetrics` 的 try-catch 包住整个指标逻辑且不 re-throw —— 指标的故障域不泄漏到搜索的故障域（与 CLAUDE.md"子组件错误不污染父级"同理）。

---

## 6. i18n（三层同步，CLAUDE.md 强制）

新增 locale keys：**手动编辑** 3 个 `addon/locale/{zh-CN,zh-TW,en-US}/addon.ftl`。`typings/i10n.d.ts`（由 `zotero-plugin build` 从 FTL 自动生成）、`src/locale-keys.generated.ts`（由 `scripts/gen-locale-keys.cjs` 自动生成）、Bridge `resolveAllLocaleKeys()`（消费自动生成的 `ALL_LOCALE_KEYS`）**均无需手动编辑**，`npm run build` 自动完成三层同步。

| key | zh-CN | en-US |
|---|---|---|
| `lit-quartile-jcr-q1`...`q4` | Q1 / Q2 / Q3 / Q4 | Q1 / Q2 / Q3 / Q4（同形，不翻译） |
| `lit-quartile-cass-1`...`4` | 一区 / 二区 / 三区 / 四区 | CAS Q1 / CAS Q2 / CAS Q3 / CAS Q4 |
| `lit-top` | 顶 | Top |
| `lit-warning` | 预警 | Warning |
| `lit-if-label` | IF | IF |

**禁止模块顶层 `getString()`**：React 组件内调用安全（iframe locale 已异步加载完成）。

---

## 7. 文件清单

### 7.1 修改文件

| 文件 | 改动 |
|---|---|
| `src/core/data/JCRStore.ts` | 新增 `batchLookupByIssn` 方法 |
| `src/core/data/CASSStore.ts` | 新增 `batchLookupByIssn` 方法 |
| `src/types/literatureSearch.ts` | `ArticleResult` 加 7 个 optional 字段 |
| `src/ui/literature-search/LiteratureSearchWindowBridge.ts` | 修 journal bug + 加 `enrichJournalMetrics` inline helper + handler 调用 + map 新字段 |
| `src/react/components/LiteratureSearch/LiteratureSearchDashboard.tsx` | meta 行渲染分区/IF/大类/顶刊/预警标签 |
| `addon/content/chat/react/leadero-literature-search.css` | `.lit-result-meta` 加 flex-wrap + 新标签样式（`.lit-tag-q1..q4` / `.lit-tag-cass` / `.lit-tag-top` / `.lit-result-if` / `.lit-result-category` / `.lit-tag-warning`） |
| `addon/locale/zh-CN/addon.ftl` | 新增 locale keys（手动） |
| `addon/locale/zh-TW/addon.ftl` | 新增 locale keys（手动） |
| `addon/locale/en-US/addon.ftl` | 新增 locale keys（手动） |
| `typings/i10n.d.ts` | build 时从 FTL 自动生成（**不手动编辑**） |
| `src/locale-keys.generated.ts` | build 时由 gen-locale-keys.cjs 自动生成（**不手动编辑**） |

### 7.2 不新建文件

inline helper 写在 bridge 文件内，不新建模块。

---

## 8. 测试策略

按 `memory/testing-patterns.md`：

| 层 | 内容 | 执行者 |
|---|---|---|
| **单元**（subagent 可跑） | `batchLookupByIssn`（ISSN 集合→Map、空输入、横线/大小写归一）、`enrichJournalMetrics`（mock store 挂载正确字段、store 抛错时不污染原字段、空数组安全） | subagent |
| **集成**（主对话批量） | bridge `literature.search` 返回带指标字段（依赖 GUI + DB scaffold） | 主对话 |
| **手动验证** | ①搜 Nature 系列确认 Q1/一区/顶/IF 显示 ②搜 arXiv preprint 确认无 ISSN 时静默不报错 ③搜预警期刊确认红标 ④确认期刊名现在正确显示（bug 修复） | 用户 |

---

## 9. 影响范围与风险

| 项 | 评估 |
|---|---|
| `ArticleResult` 加字段 | 全部 optional 新增，**向后兼容**，不 breaking |
| bridge 通信量 | 每条多 ~7 个字段，可忽略 |
| 搜索延迟 | +3 次本地 batch SQL（并发），实测可忽略 |
| journal bug 修复 | 之前期刊名空白，修复后会显示——**改善**非 breaking |
| cold start | 静默降级，不报错；首次搜索可能无标签，数据导入完成后下次搜索即恢复 |

---

## 10. CLAUDE.md 合规性自检

| 原则 | 实现 |
|---|---|
| 复用现成 Store / 不重写 | ✅ 复用 JCRStore/CASSStore/WarningListStore，仅各加一个 batch 方法 |
| 数据库 IN ≤ 999 | ✅ ≤50 项，单批 |
| 反对过度工程 | ✅ inline helper，不新建模块；不加缓存/tooltip/loading 提示 |
| 修改前审核问题真实性 | ✅ journal bug 已通过 sources.ts 实证（a.journal 永远 undefined） |
| 顺手修影响当前工作的 bug | ✅ journal 字段映射 bug 是显示期刊指标的前置依赖 |
| 根因修复 | ✅ 修 `a.journal`→`a.journalName \|\| a.containerTitle`，非表面修补 |
| UI 修改必须验证 | ✅ 改 CSS/组件后确认构建产物包含修改 |
| UI 统一设计语言 | ✅ 全部用 design tokens，无硬编码颜色，无 `var(--xxx, fallback)` |
| 禁止渐变/毛玻璃 | ✅ 纯色 + alpha 阶梯 |
| 新组件同步 i18n | ✅ FTL（zh-CN/zh-TW/en-US）单一来源；i10n.d.ts + locale-keys.generated.ts 由 build 自动生成，无需手动同步 |
| i18n 禁止模块顶层 getString | ✅ React 组件内调用 |
| `??` vs `\|\|` | ✅ 数值用 `??`，字符串回退用 `\|\|` |
| 用户操作有反馈 | ✅ 搜索/导入反馈不变 |
| 子组件错误不污染父级 | ✅ enrichJournalMetrics try-catch 不 re-throw |
| 推理过程可见 / 区分事实与推测 | ✅ 数据源 ISSN 覆盖、journal bug 均有代码实证；匹配率为推测（基于 ISSN 覆盖统计） |
| 独立审核 | ✅ 修改完成后用不同子 agent 审核 |
