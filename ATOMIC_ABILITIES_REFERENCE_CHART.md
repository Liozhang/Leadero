# Leadero 原子能力引用链可视化

## 1. 完整依赖关系矩阵

```
                    ┌─────────────────────────────────────────────────────────────┐
                    │                 Handlers (技能处理器)                       │
├────────────────────┼───────────────┬───────────────┬─────────────────────────┤
│  analysis.ts       │  reader.ts    │  pdf.ts       │  generation.ts          │
├────────────────────┼───────────────┼───────────────┼─────────────────────────┤
│ • suggestTags      │ • explainText │ • findAndAttach│ • draft-peer-review     │
│ • recommendPapers  │ • summarize   │   PDF         │   (workflow skill)      │
│ • summarizePaper   │   Section     │ • download    │                         │
│ • buildRelGraph    │ • clipboard   │   PDF from    │                         │
│ • fulltextQA       │   Read        │   URL         │                         │
└─────────┬──────────┴───────┬───────┴───────┬─────┴───────────┬─────────────┘
          │                  │               │                 │
          │  imports         │  imports      │  imports        │  imports
          ▼                  ▼               ▼                 ▼
    ┌─────────────────────────────────────────────────────────────────────────┐
    │                Atomic Abilities (13 modules)                            │
    ├─────────────────────────────────────────────────────────────────────────┤
    │  keyword-    figure-     pdf-      pdf-      paper-    reference-        │
    │  extractor  caption     text      image     scorer    extractor         │
    │  (TF-IDF)   (regex)     (GROBID)  (pdf-lib) (S2+AI)  (regex bib)       │
    │      │         │           │          │          │          │            │
    │      │  ┌─────┴─────┐     │          │          │          │            │
    │      │  │           │     │          │          │          │            │
    │      │  │  Used by  │     │          │          │          │            │
    │      │  │ analyze-  │     │          │          │          │            │
    │      │  │ paper-    │     │          │          │          │            │
    │      │  │ figures   │     │          │          │          │            │
    │      │  │ handler   │     │          │          │          │            │
    │      │  │           │     │          │          │          │            │
    │      └──┤ (registry)│     │          │          │          │            │
    │         │           │     │          │          │          │            │
    │         │  ┌───────▼─────▼──┐    │          │          │            │
    │         │  │  extractPaper  │    │          │          │            │
    │         │  │  Keywords      │    │          │          │            │
    │         │  │  (registry)    │    │          │          │            │
    │         │  └───────┬───────┬┘    │          │          │            │
    │         │          │       │      │          │          │            │
    │  ┌──────▼──────┐   │  ┌────▼──────▼─┐   │  ┌───────▼───────┐  │         │
    │  │ suggestTags │   │  │ summarize-  │   │  │ extractPaper  │  │         │
    │  │ (analysis)  │   │  │ Paper       │   │  │ References    │  │         │
    │  └─────────────┘   │  │ (analysis)  │   │  │ (registry)    │  │         │
    │                    │  └─────────────┘   │  └───────────────┘  │         │
    │                    │                   │                     │         │
    │  memory-          │                   │                     │         │
    │  observer         │                   │                     │         │
    │  (facts/profile)  │                   │                     │         │
    │      │            │                   │                     │         │
    │      │  ┌─────────┴───────────────────┴─────────────────────┐          │
    │      │  │         Cross-cutting concerns                    │          │
    │      │  │  (called by multiple handlers via AI tools)       │          │
    │      │  └────────────────────────────────────────────────────┘          │
    │      │                                                                │
    │  ┌───▼────────────────────────────────────────────────────────────────┐ │
    │  │                Core Services Layer                                 │ │
    │  ├─────────────────────────────────────────────────────────────────────┤ │
    │  │ MemoryManager  ProfileManager  EmbeddingsManager  ModelRouter      │ │
    │  │ (facts/rules)  (user profile)  (vectors)        (AI routing)       │ │
    │  └─────┬──────────┴──────┬─────────┴──────┬──────────┴───────┬─────────┘ │
    │        │                 │                │                  │           │
    │  ┌─────▼──────┐  ┌───────▼──────┐  ┌──────▼──────┐  ┌────────▼────────┐ │
    │  │ MemoryStore│  │ ChatHistory  │  │ Embedding   │  │ AIProvider      │ │
    │  │ (SQLite)   │  │ Store        │  │ Store       │  │ Registry        │ │
    │  └────────────┘  └──────────────┘  └─────────────┘  └─────────────────┘ │
    └─────────────────────────────────────────────────────────────────────────┘
```

## 2. 按引用关系分类

### A. 纯计算原子能力 (零依赖)

| 能力 | 被引用次数 | 引用者 |
|------|-----------|--------|
| `keyword-extractor` | 4 | suggestTags, recommendPapers, summarizePaper, extractPaperKeywords |
| `figure-caption-extractor` | 1 | analyzePaperFigures |
| `reference-extractor` | 1 | extractPaperReferences |
| `image-generator` | 0 | (死代码) |

**特点**: 可直接单元测试，无需 mocking

---

### B. 轻量级 I/O 原子能力 (1-2 层依赖)

| 能力 | 直接依赖 | 被引用次数 |
|------|---------|-----------|
| `pdf-text-extractor` | `Zotero.DB` (SQL) | 4 |
| `pdf-image-extractor` | `FileManager`, `pdf-lib` | 2 |
| `mineru-pdf-parser` | `MinerUClient`, `FileManager` | 0 |

---

### C. 服务层原子能力 (多层依赖)

| 能力 | 依赖链 | 被引用次数 |
|------|--------|-----------|
| `memory-observer` | MemoryManager → MemoryStore<br>ProfileManager → MemoryStore | 1 (AI tools) |
| `paper-scorer` | `Zotero.HTTP` → S2/OpenAlex<br>ModelRouter (动态) | 1 |

---

### D. 管理型原子能力 (文件系统)

| 能力 | 依赖 | 被引用次数 |
|------|------|-----------|
| `skill-creator` | FileManager, SkillManager | 1 |
| `skill-editor` | FileManager, SkillParser, SkillManager | 1 |
| `profile-observer` | ProfileManager | 1 (内部) |

---

## 3. 调用深度分析

### 最深调用链 (5 层)

```
AI Agent 调用 "score-paper" skill
  └─> SkillManager.executeToolCall()
       └─> registry.scorePaper()  [handlers/analysis.ts:392]
            ├─> import("./atomic/paper-scorer").aiScorePaper()
            │    └─> import("../../../ai/ModelRouter")  ← 动态导入
            │         └─> AIProviderRegistry.getActive()
            │              └─> provider.execute() → 网络请求
            │
            └─> heuristicScorePaper()  [fallback]
                 └─> fetchPaperMetadata()
                      ├─> Zotero.HTTP.request(S2 API)  → 网络
                      └─> Zotero.HTTP.request(OpenAlex) → 网络
```

**性能影响**: AI 评分路径最长，涉及 2 次外部 HTTP 调用

---

## 4. 循环依赖检查

**✅ 无循环依赖**。所有依赖均为单向:

```
atomic → core/services (单向)
handlers → atomic (单向)
SkillManager → handlers (单向)
```

**⚠️ 潜在风险**: `paper-scorer.ts` 内部:
```typescript
// 第 256 行: heuristic 路径
const { heuristicScorePaper } = await import("./atomic/paper-scorer");
// 当前文件就是 paper-scorer.ts，这是自引用?
// 实际: 这段代码在 registry.ts 中，不是 paper-scorer 内部
```
**澄清**: `registry.ts:422` 中的 `import("./atomic/paper-scorer")` 是合法的动态导入，无循环。

---

## 5. 动态导入热图

| 原子能力文件 | 被动态导入位置 | 频次估算 | 建议 |
|-------------|---------------|---------|------|
| `keyword-extractor` | `handlers/analysis.ts` (3处) | 高 | 缓存引用 |
| `figure-caption-extractor` | `registry.ts` | 中 | 缓存引用 |
| `reference-extractor` | `registry.ts` | 中 | 缓存引用 |
| `paper-scorer` | `registry.ts` (2处) | 中 | 缓存引用 |
| `pdf-text-extractor` | `registry.ts` (2处), `handlers/analysis.ts` | 高 | 缓存引用 |
| `pdf-image-extractor` | `registry.ts` (2处) | 中 | 缓存引用 |
| `mineru-pdf-parser` | (无) | 0 | 删除或集成 |
| `code-executor` | `SkillManager.ts`, `ClaudeSkillExecutor.ts` | 高 | 移至 handlers |

**动态导入开销** (Chrome V8):
- 模块解析: ~0.5ms
- 依赖解析: ~0.3ms
- 代码执行: ~0.2ms
- **总计**: ≈ 1ms/次 (频繁调用时累积明显)

**缓存方案**:
```typescript
// 在 registry.ts 顶部
import { extractKeywords } from "./atomic/keyword-extractor";  // 静态导入

// 或惰性缓存 (首次 import 后保存)
const atomicCache = new Map<string, any>();
async function getAtomic(module: string) {
  if (!atomicCache.has(module)) {
    atomicCache.set(module, await import(`./atomic/${module}`));
  }
  return atomicCache.get(module);
}
```

---

## 6. 引用链风险矩阵

| 原子能力 | 风险等级 | 风险来源 | 缓解措施 |
|---------|---------|---------|---------|
| `pdf-image-extractor` | 🟡 中 | pdf-lib 枚举 PDF 对象可能内存泄漏 | 已限制 `maxImages=20` |
| `paper-scorer` | 🟡 中 | 外部 API 速率限制 (S2/OpenAlex) | 10 分钟缓存 |
| `memory-observer` | 🟡 中 | MemoryStore 锁竞争 (`extractionLocks`) | 已实现锁，但未设超时 |
| `pdf-text-extractor` | 🟢 低 | 全文缓存缺失时静默失败 | 返回明确错误消息 |
| `code-executor` | 🔴 高 | 执行任意代码的安全风险 | 权限检查 + 白名单 + 用户确认 |
| `skill-creator/editor` | 🟡 中 | 文件系统写入覆盖风险 | 内置技能只读保护 |

---

## 7. 引用链优化建议

### 7.1 减少动态导入开销

**当前模式** (registry.ts):
```typescript
async extractPaperKeywords(args) {
  const { extractPaperKeywords: heuristicExtract } = await import("./atomic/keyword-extractor");
  const keywords = heuristicExtract(title, abstract, undefined, maxKeywords);
  return { ... };
}
```

**优化 A: 静态导入** (如果包体积可接受)
```typescript
import { extractPaperKeywords as heuristicExtract } from "./atomic/keyword-extractor";
// 所有 handler 顶部统一导入
```

**优化 B: 模块级缓存** (折中)
```typescript
const atomicModules = {
  "keyword-extractor": null as typeof import("./atomic/keyword-extractor") | null,
  "pdf-text-extractor": null,
  // ...
};

async function getKeywordExtractor() {
  if (!atomicModules["keyword-extractor"]) {
    atomicModules["keyword-extractor"] = await import("./atomic/keyword-extractor");
  }
  return atomicModules["keyword-extractor"];
}
```

### 7.2 统一错误传播

**不一致模式**:
```typescript
// pdf-text-extractor.ts - 返回结构化错误对象
return { success: false, error: "Full-text content not available" };

// keyword-extractor - 无错误 (纯函数)
// memory-observer - catch 后返回 false 或 null
```

**建议统一**:
```typescript
type AtomicResult<T> =
  | { success: true; data: T }
  | { success: false; error: string; code?: ErrorCode };

enum ErrorCode {
  DEPENDENCY_UNAVAILABLE = "DEPENDENCY_UNAVAILABLE",
  INVALID_INPUT = "INVALID_INPUT",
  EXTERNAL_API_FAILED = "EXTERNAL_API_FAILED",
}
```

### 7.3 暴露内部状态

部分原子能力有内部状态 (如 `image-generator` 的 `Map` 缓存)，但未暴露管理接口:

```typescript
// image-generator.ts
const imageCache = new Map<string, CachedImage>();  // 私有，无法清理

// 建议增加
export function clearImageCache(): void {
  imageCache.clear();
}
export function getCacheStats(): { size: number; oldestAgeMs: number } {
  // ...
}
```

---

## 8. 引用链测试策略

### 单元测试 (推荐 70% 覆盖)

**目标**: 纯函数原子能力

```typescript
// tests/unit/atomic/keyword-extractor.test.ts
describe("keyword-extractor", () => {
  describe("extractKeywords", () => {
    it("should filter English stopwords", () => {
      const text = "The neural network uses deep learning techniques";
      const kw = extractKeywords(text, 5);
      expect(kw.map(k => k.keyword)).to.not.include("the");
      expect(kw.map(k => k.keyword)).to.not.include("uses");
    });

    it("should handle Chinese text", () => {
      const text = "本研究采用深度学习方法来分析数据";
      const kw = extractKeywords(text, 5);
      expect(kw.some(k => k.keyword.includes("深度"))).to.be.true;
    });
  });
});
```

### 集成测试 (推荐 30% 覆盖)

**目标**: I/O 密集型原子能力

```typescript
// tests/integration/atomic/pdf-extractor.test.ts
describe("pdf-image-extractor (integration)", () => {
  it("should extract images from a real PDF", async () => {
    // 使用 tests/fixtures/academic_paper_simple.pdf
    // 需在测试前导入到 Zotero 测试库
    const itemId = await importTestPDF("academic_paper_simple.pdf");
    const result = await extractImagesFromPdf(itemId, 10);
    expect(result.success).to.be.true;
    expect(result.images.length).to.be.greaterThan(0);
    // 清理测试数据
  });
});
```

---

## 9. 引用链健康指标

| 指标 | 当前值 | 目标值 | 说明 |
|------|-------|-------|------|
| **平均引用深度** | 2.1 层 | < 3 层 | 依赖链过长增加耦合 |
| **跨模块调用** | 4 个 handler 调用 keyword-extractor | 鼓励复用 | ✅ 优秀 |
| **死代码比例** | 1/13 ≈ 7.7% | < 2% | image-generator 应移除 |
| **动态导入占比** | 60% | < 30% | 建议静态导入或缓存 |
| **测试覆盖** | 0% | > 60% | 最需改进的指标 |

---

## 10. 引用链重构路线图

### Phase 1: 清理 (1 天)
- [ ] 删除 `image-generator.ts` 或实现 `generate-image` skill
- [ ] 删除 `profile-observer.ts` 并内联到 `ProfileManager`
- [ ] 将 `code-executor.ts` 移至 `handlers/utilities.ts`

### Phase 2: 优化 (2 天)
- [ ] 将 `paper-scorer` 拆分为 3 个文件 (heuristic/ai/relevance)
- [ ] 为所有高频动态导入添加模块级缓存
- [ ] 统一错误返回格式 (AtomicResult<T>)

### Phase 3: 测试 (3 天)
- [ ] 建立 `tests/fixtures/` 目录
- [ ] 为 6 个纯原子能力添加单元测试
- [ ] 为 pdf-image/text extractor 添加集成测试
- [ ] 添加性能测试 (提取 50 页 PDF 的耗时)

---

**生成时间**: 2026-04-19
**文档版本**: v1.0
**下次审计**: 建议 1 个月后
