# Leadero 原子能力审计报告

**项目**: Leadero - Zotero AI 插件
**审计日期**: 2026-04-19
**审计范围**: `src/core/skill/builtin/atomic/` 目录下的所有原子能力

---

## 📋 执行摘要

Leadero 采用 **原子能力 (Atomic Abilities)** 架构模式，将细粒度的可复用能力封装为独立的模块，供技能处理器 (skill handlers) 调用。本次审计覆盖 **13 个原子能力文件**，分析其引用链、测试覆盖、架构一致性和错误处理。

**关键发现**:
- ✅ 架构清晰，职责分离良好
- ⚠️ **测试覆盖严重不足** - 0 个原子能力专属单元测试
- ⚠️ 部分原子能力存在隐藏的全局依赖
- ⚠️ 错误处理模式不统一
- ✅ 依赖注入模式使用得当

---

## 🎯 原子能力清单

| 原子能力 | 文件 | 类型 | 用途 |
|---------|------|------|------|
| **code-executor** | `code-executor.ts` | 工具执行器 | 安全执行代码，权限检查 |
| **figure-caption-extractor** | `figure-caption-extractor.ts` | 文本提取 | 从 PDF 文本提取图表标题 |
| **image-generator** | `image-generator.ts` | 图像缓存 | 管理 AI 生成图像的缓存 |
| **keyword-extractor** | `keyword-extractor.ts` | NLP 基础 | TF-IDF 关键词提取 (无 AI) |
| **memory-observer** | `memory-observer.ts` | 记忆管理 | 读写用户长期记忆 (facts/profile) |
| **mineru-pdf-parser** | `mineru-pdf-parser.ts` | PDF 解析 | 包装 MinerUClient 提供 Zotero 接口 |
| **paper-scorer** | `paper-scorer.ts` | 论文评估 | 启发式 + AI 论文评分 |
| **pdf-image-extractor** | `pdf-image-extractor.ts` | PDF 提取 | 使用 pdf-lib 提取 JPEG 图像 |
| **pdf-text-extractor** | `pdf-text-extractor.ts` | PDF 提取 | 从 GROBID 缓存提取分页文本 |
| **profile-observer** | `profile-observer.ts` | 记忆管理 | 记录用户画像观察 |
| **reference-extractor** | `reference-extractor.ts` | 文献处理 | 正则提取参考文献 |
| **skill-creator** | `skill-creator.ts` | 技能管理 | 创建自定义技能文件 |
| **skill-editor** | `skill-editor.ts` | 技能管理 | 编辑/删除自定义技能 |

---

## 🔗 引用链分析

### 1. code-executor (代码执行器)

**位置**: `src/core/skill/builtin/atomic/code-executor.ts`

**调用链**:
```
SkillManager.executeToolCall (技能调用)
  └─> code-executor.executeCodeSkill
       ├─> PermissionManager.checkPermission (权限检查)
       └─> CodeExecutor.execute (实际执行)
            ├─> JavaScript: evalInSandbox
            └─> 外部语言: nsIProcess
```

**被引用位置**:
- `registry.ts` - `executeCode` handler (直接引用)
- `SkillManager.ts` - 代码技能后备执行 (动态导入)
- `ClaudeSkillExecutor.ts` - shell 命令执行 (动态导入)

**依赖**:
- `Security/PermissionManager.ts` - 白名单/会话许可
- `Security/CodeExecutor.ts` - 执行引擎
- `utils/prefs.ts` - 配置读取

**⚠️ 注意**: 此文件是 **handler 而非纯原子能力**，它编排了权限检查和执行。实际的执行逻辑在 `CodeExecutor` 类中。

---

### 2. figure-caption-extractor (图表标题提取)

**位置**: `src/core/skill/builtin/atomic/figure-caption-extractor.ts`

**调用链**:
```
registry.ts: analyzePaperFigures handler
  └─> import("./atomic/figure-caption-extractor")
       ├─> extractAllCaptions(pageTexts)
       └─> matchCaptionsToImages(captions, imagePageNumbers)
```

**被引用位置**:
- `registry.ts:172-208` - `analyzePaperFigures` handler

**依赖**:
- 无外部依赖 (纯正则，零成本)

**✅ 优点**: 零依赖、纯函数、易于测试

**❌ 测试缺失**: 无单元测试覆盖正则匹配逻辑

---

### 3. image-generator (图像生成缓存)

**位置**: `src/core/skill/builtin/atomic/image-generator.ts`

**调用链**:
```
(未见直接引用 - 可能是预留能力或已迁移)
```

**功能**: 管理 AI 生成图像的 base64 缓存，避免上下文 token 浪费

**依赖**: 无

**⚠️ 注意**: 此文件**未被任何 handler 引用**，可能是遗留代码或计划中功能。建议检查是否应该删除。

**缓存策略**:
- LRU: 最多 20 个条目
- TTL: 30 分钟自动清理
- 线程安全: 每次操作前调用 `cleanup()`

---

### 4. keyword-extractor (关键词提取器)

**位置**: `src/core/skill/builtin/atomic/keyword-extractor.ts`

**调用链**:
```
1. registry.ts: extractPaperKeywords handler (AI 失败时 fallback)
2. handlers/analysis.ts: suggestTags (关键词标签建议)
3. handlers/analysis.ts: recommendPapers (关键词策略)
4. handlers/analysis.ts: summarizePaper (extractive 模式)
```

**被引用位置**:
- `registry.ts:341` - `extractPaperKeywords` (heuristic fallback)
- `handlers/analysis.ts:21` - `suggestTags`
- `handlers/analysis.ts:251` - `recommendPapers`
- `handlers/analysis.ts:331` - `summarizePaper`

**依赖**: 无

**✅ 优点**:
- 纯函数实现
- 中英文停用词表
- TF-IDF 简化版评分
- 多场景复用

**⚠️ 注意**: `extractPaperKeywords` 函数重复实现了 `extractKeywords` 的加权逻辑，可以抽取为公共函数。

---

### 5. memory-observer (记忆观察器)

**位置**: `src/core/skill/builtin/atomic/memory-observer.ts`

**调用链**:
```
Skill Manager (AI Agent 调用)
  └─> memory-observer.rememberFact / searchMemory / getProfileSummary
       ├─> MemoryManager (facts)
       └─> ProfileManager (profile)
```

**被引用位置**:
- 由 AI Agent 通过 `toAITools()` 暴露为 `remember-fact`, `search-memory`, `forget-fact`, `get-profile-summary` 工具

**依赖**:
- `memory/MemoryManager.ts`
- `memory/ProfileManager.ts`
- `memory/textSimilarity.ts`

**关键特性**:
- **临时事实检测**: 使用正则识别 "has 5 papers" 这类快照数据，阻止存入长期记忆
- **相似性去重**: 0.5 阈值，相似内容静默更新，不同内容自动重命名 (`key-2`, `key-3`...)
- **TTL 支持**: `30d`, `90d`, `1y` 预设
- **多源搜索**: facts + profile + session summaries

**⚠️ 问题**:
```typescript
// 第 115 行: 类型断言绕过了类型检查
const obs = (profile as any)[dim]?.observations;
// ProfileManager.getProfile() 返回的 profile 结构已知，应使用正确类型
```

---

### 6. mineru-pdf-parser (MinerU PDF 解析器)

**位置**: `src/core/skill/builtin/atomic/mineru-pdf-parser.ts`

**调用链**:
```
registry.ts 或 handlers (未来)
  └─> parseItemPdfToMarkdown
       └─> pdf/MinerUClient.parsePdfToMarkdown
            ├─> POST /tasks (提交异步任务)
            └─> GET /tasks/{id}/result (轮询结果)
```

**被引用位置**:
- 暂**未被直接引用**，为未来功能预留

**依赖**:
- `pdf/MinerUClient.ts` - 实际 API 客户端
- `utils/prefs.ts` - 开关检查 (`pdfParser.mineru.enabled`)

**⚠️ 注意**:
- 文件仅 101 行，但 `MinerUClient` 有 364 行
- 此文件仅做**适配层**：检查开关 → 解析 PDF 附件路径 → 委托给 MinerUClient
- **设计模式**: Facade (门面模式)

---

### 7. paper-scorer (论文评分器)

**位置**: `src/core/skill/builtin/atomic/paper-scorer.ts`

**调用链**:
```
registry.ts: scorePaper handler
  ├─> heuristicScorePaper (默认)
  │    └─> fetchPaperMetadata (S2 + OpenAlex API)
  └─> aiScorePaper (useAI=true)
       └─> ModelRouter.resolve("bg.paper-scorer")
```

**被引用位置**:
- `registry.ts:392-443` - `scorePaper` handler

**依赖**:
- `ai/ModelRouter.ts` (AI 模式)
- `Zotero.HTTP.request` (外部 API 调用)

**外部 API**:
1. **Semantic Scholar**: `https://api.semanticscholar.org/graph/v1/paper/DOI:...`
   - 字段: `citationCount`, `openAccessPdf`
   - 头部: `X-Plugin-Name`, `X-Leadero-Version`, `X-Addon-ID`
2. **OpenAlex**: `https://api.openalex.org/works/doi:...`
   - 字段: `primary_location.source.cited_by_count`
   - 可选 `mailto` 头 ( Polite Pool )

**⚠️ 问题**:
1. **硬编码权重** (第 36-43 行):
   ```typescript
   const CITATION_WEIGHT = 0.20;  // 引用计数
   const RECENCY_WEIGHT = 0.15;  // 时效性
   const VENUE_WEIGHT = 0.15;    // 发表类型
   const ABSTRACT_WEIGHT = 0.10; // 摘要长度
   const OA_WEIGHT = 0.10;       // 开放获取
   const IMPACT_WEIGHT = 0.30;   // 期刊影响
   // 总和 = 1.0，但修改权重需深入代码
   ```
   **建议**: 移至 `prefs.js` 或配置文件

2. **启发式 fallback 风险** (第 338-340 行):
   ```typescript
   } catch (e: any) {
     return heuristicScorePaper(itemId); // 静默 fallback
   }
   ```
   AI 失败时不会通知用户，可能导致评分不一致。

3. **动态导入开销** (第 294 行):
   ```typescript
   const { default: modelRouter } = await import("../../../ai/ModelRouter");
   ```
   每次 AI 评分都重新导入，应缓存引用。

---

### 8. pdf-image-extractor (PDF 图像提取器)

**位置**: `src/core/skill/builtin/atomic/pdf-image-extractor.ts`

**调用链**:
```
1. registry.ts: extractPaperImages handler
2. registry.ts: analyzePaperFigures handler (使用 extractImagesFromPdf)
```

**被引用位置**:
- `registry.ts:152-171` - `extractPaperImages`
- `registry.ts:173-295` - `analyzePaperFigures`

**依赖**:
- `pdf-lib` (npm 依赖)
- `files/FileManager.ts` (文件读取)
- `utils/encoding.ts` (Base64 转换)
- `utils/prefs.ts` (`vision.maxImageSizeKB`)

**核心技术**:
- 使用 `pdf-lib` 的 `context.enumerateIndirectObjects()` 枚举 PDF 对象
- 筛选 `PDFRawStream` + `Subtype=Image` + `Filter=DCTDecode` (JPEG only)
- 通过 `page.Resources.XObject` 映射图像到页面

**⚠️ 限制**:
- **仅支持 JPEG** (`DCTDecode`)，跳过 PNG/FlateDecode
- 学术论文绝大多数图片是 JPEG，但仍有漏损

**建议增强**:
```typescript
// 可选的 FlateDecode (PNG) 支持
if (filterStr === "DCTDecode") {
  // 当前路径
} else if (filterStr === "FlateDecode") {
  // 需 zlib 解压后转换为 PNG
  // const zlib = await import("pako");
  // const pngBuffer = convertFlateToPNG(rawStream.contents);
}
```

---

### 9. pdf-text-extractor (PDF 文本提取器)

**位置**: `src/core/skill/builtin/atomic/pdf-text-extractor.ts`

**调用链**:
```
1. registry.ts: analyzePaperFigures (提取 captions)
2. registry.ts: extractPaperReferences (提取参考文献)
3. handlers/analysis.ts: summarizePaper (extractive 模式)
4. handlers/reader.ts: explainText / summarizeSection
```

**被引用位置**:
- `registry.ts:194` (figure captions)
- `registry.ts:359` (references)
- `handlers/analysis.ts:326` (summarizePaper)
- `handlers/reader.ts` (预计)

**依赖**:
- 直接访问 Zotero 数据库: `SELECT content FROM fulltextItems WHERE itemID = ?`

**核心逻辑**:
1. 优先使用 **GROBID 全文缓存** (`fulltextItems` 表)
2. 按 **5000 字符/页** 启发式切分 (GROBID 不存储页码)
3. fallback 到 `Fulltext.getContent` API (通常未建索引)

**⚠️ 问题**:
- **页码近似**: 使用固定 5000 字符分割，可能错位
- **无错误恢复**: 如果全文缓存损坏直接失败
- **SQL 类型断言**: `(Zotero.DB as any).queryAsync` 绕过类型检查

**改进方向**:
- 检测分页标记 (如 `\f` 或页眉/页脚模式)
- 提供 `forceRebuild` 选项触发 GROBID 重新索引

---

### 10. profile-observer (画像观察器)

**位置**: `src/core/skill/builtin/atomic/profile-observer.ts`

**调用链**:
```
ProfileManager.extractFromSession
  └─> ProfileExtractor (AI 提取维度观察)
       └─> addObservation(dimension, observation)
            └─> ProfileManager.addObservation
```

**被引用位置**:
- 由 `ProfileManager` 调用 (非直接暴露给 AI)

**依赖**:
- `memory/ProfileManager.ts`

**⚠️ 设计问题**:
此文件**仅导出单个函数**，且**仅被一处使用**。建议内联到 `ProfileManager.ts`，除非未来计划扩展。

---

### 11. reference-extractor (参考文献提取器)

**位置**: `src/core/skill/builtin/atomic/reference-extractor.ts`

**调用链**:
```
registry.ts: extractPaperReferences handler
  └─> extractReferences(fullText)
```

**被引用位置**:
- `registry.ts:366` - `extractPaperReferences`

**依赖**:
- 无 (纯正则)

**正则模式** (第 30-47 行):
```typescript
const BIBLIOGRAPHY_MARKERS = [
  /^\s*References?\s*$/i,
  /^\s*Bibliography\s*$/i,
  // ...
];
const REFERENCE_ENTRY_PATTERNS = [
  /^\s*\[\d+\]/,      // [1], [2]
  /^\s*\d+\.\s/,       // 1. 2.
  /^\s*\(\d+\)\s/,     // (1), (2)
  /^\s*\[\w+\d{4}\]/, // [Smith2020]
];
```

**✅ 优点**:
- 多格式支持 (中英文)
- DOI/年份/标题提取
- 密度检测回退 (第 89-99 行)

**⚠️ 风险**:
- `extractTitle` 正则 (第 131-150 行) 过于简化，可能误提取
- 假设参考文献**连续排列**，若文档结构特殊会失败

---

### 12. skill-creator (技能创建器)

**位置**: `src/core/skill/builtin/atomic/skill-creator.ts`

**调用链**:
```
registry.ts: create-skill handler
  └─> createSkill(args)
       ├─> buildSkillMarkdown (code-based)
       └─> buildWorkflowSkillMarkdown (workflow)
```

**被引用位置**:
- `registry.ts` - `createSkill` handler

**依赖**:
- `files/FileManager.ts` (文件写入)
- `utils/path.ts` (`resolveHomeDir`)
- `utils/prefs.ts` (customDir 配置)
- `skill/SkillManager.ts` (reload)

**功能**:
- 创建代码技能 (code-based)
- 创建工作流技能 (workflow)
- 自动创建目录、写入文件、重载 SkillManager

**⚠️ 注意**:
- 使用 **Zotero XPCOM** 直接写文件 (第 69-76 行)，而非 `FileManager`
- 应统一为 `FileManager` 以保持跨平台一致性

---

### 13. skill-editor (技能编辑器)

**位置**: `src/core/skill/builtin/atomic/skill-editor.ts`

**调用链**:
```
registry.ts: get-skill / edit-skill / delete-skill handlers
```

**被引用位置**:
- `registry.ts` - 三个 handler

**依赖**:
- `files/FileManager.ts` (读写删)
- `skill/SkillParser.ts` (格式验证)

**安全限制**:
- ✅ 内置技能禁止编辑/删除
- ✅ 修改后调用 `SkillManager.reload()` 立即生效

---

## 🧪 测试可用性评估

### 测试覆盖现状

| 原子能力 | 单元测试 | 集成测试 | E2E 测试 | 总计 |
|---------|---------|---------|---------|------|
| code-executor | ❌ | ❌ | ❌ | 0% |
| figure-caption-extractor | ❌ | ❌ | ❌ | 0% |
| image-generator | ❌ | ❌ | ❌ | 0% |
| keyword-extractor | ❌ | ❌ | ❌ | 0% |
| memory-observer | ❌ | ❌ | ❌ | 0% |
| mineru-pdf-parser | ❌ | ❌ | ❌ | 0% |
| paper-scorer | ❌ | ❌ | ❌ | 0% |
| pdf-image-extractor | ❌ | ❌ | ❌ | 0% |
| pdf-text-extractor | ❌ | ❌ | ❌ | 0% |
| profile-observer | ❌ | ❌ | ❌ | 0% |
| reference-extractor | ❌ | ❌ | ❌ | 0% |
| skill-creator | ❌ | ❌ | ❌ | 0% |
| skill-editor | ❌ | ❌ | ❌ | 0% |

**整体测试覆盖率: 0%**

### 现有测试架构

项目有完整的测试框架:
```
leadero/
├── tests/unit/           # 单元测试 (mocha + chai)
│   ├── skill-parser.test.ts   ✅ 存在
│   ├── agent-engine.test.ts
│   └── ...
├── test/                 # 集成/E2E 测试
│   ├── team-integration.test.ts
│   └── team-e2e-ai.test.ts
└── package.json
    "test": "mocha"
    "test:unit": "mocha tests/unit/*.test.ts"
```

**测试约束** (来自 MEMORY.md):
> 测试与插件是独立 bundle，模块 singleton 不共享。测试应:
> - 测试无状态函数 (如 `executeSkill`)
> - 直接实例化类 (如 `ClaudeProvider`)
> **不要测试**: AgentEngine/AIProviderRegistry/SoulManager 等 singleton 依赖

### 原子能力测试策略建议

由于原子能力大多是**纯函数或轻量级包装**，测试应聚焦:

#### 可测试的原子能力 (高优先级)

| 能力 | 测试类型 | 关键用例 |
|-----|---------|---------|
| `keyword-extractor` | 单元测试 | - 英文/中文停用词过滤<br>- n-gram 提取 (1-3 词)<br>- 评分排序一致性 |
| `figure-caption-extractor` | 单元测试 | - 多格式标题正则 (`Fig. 1:`, `图 1.`)<br>- 跨页边界处理<br>- caption-image 匹配 |
| `reference-extractor` | 单元测试 | - 参考文献节检测<br>- DOI/年份提取<br>- 非标准格式容错 |
| `image-generator` | 单元测试 | - LRU 缓存淘汰<br>- TTL 过期清理<br>- 并发访问安全 |

#### 需模拟依赖的原子能力 (中优先级)

| 能力 | 依赖模拟 | 测试策略 |
|-----|---------|---------|
| `pdf-text-extractor` | `Zotero.DB`, `Zotero.Items` | 模拟 SQL 返回全文缓存 |
| `pdf-image-extractor` | `Zotero.Items`, `FileManager` | 提供测试 PDF 字节流 |
| `paper-scorer` | `Zotero.HTTP.request` | 模拟 S2/OpenAlex API 响应 |

#### 集成测试建议 (高优先级)

**场景**: `analyzePaperFigures` 完整流程
```
1. 准备测试 PDF (小型学术论文, 含 2-3 张图)
2. 调用 extractImagesFromPdf
3. 验证提取的图像数量、格式、大小
4. 调用 figure caption extractor
5. 验证 caption 文本匹配
```

**实现建议**:
```typescript
// tests/unit/atomic/pdf-image-extractor.test.ts
import { extractImagesFromPdf } from "../../src/core/skill/builtin/atomic/pdf-image-extractor";

describe("pdf-image-extractor", () => {
  it("should extract JPEG images from a simple PDF", async () => {
    // Arrange: 使用 fixture PDF (tests/fixtures/simple.pdf)
    const itemId = 12345;

    // Act
    const result = await extractImagesFromPdf(itemId, 10);

    // Assert
    expect(result.success).to.be.true;
    expect(result.images).to.have.length(2);
    expect(result.images[0].format).to.equal("jpeg");
    expect(result.images[0].dataUrl).to.match(/^data:image\/jpeg;base64,/);
  });
});
```

**⚠️ 测试障碍**:
1. **Zotero XPCOM 全局对象**: 测试需 `Zotero` mock
   ```typescript
   // tests/setup.ts
   global.Zotero = {
     Items: { getAsync: stub(), get: stub() },
     DB: { queryAsync: stub() },
     HTTP: { request: stub() },
   };
   ```
2. **文件系统依赖**: `getFilePath()` 需模拟
3. **异步导入**: 动态 `import()` 在 mocha 中需要 `ts-node/register`

---

## 🏗️ 架构一致性审查

### 设计模式总结

Leadero 原子能力采用 **Facade Pattern (门面模式)**:

```typescript
// 外部 (handlers)
import { extractKeywords } from "./atomic/keyword-extractor";
const keywords = extractKeywords(text, 10);

// 内部 (原子能力)
export function extractKeywords(text: string, max: number = 10) {
  // 纯函数实现，无副作用
}
```

### 一致性检查

| 能力 | 导出模式 | 状态 | 问题 |
|-----|---------|------|------|
| figure-caption-extractor | Named exports (函数) | ✅ 一致 | - |
| image-generator | Named exports (函数) | ✅ 一致 | - |
| keyword-extractor | Named exports (函数) | ✅ 一致 | - |
| memory-observer | Named exports (函数) | ✅ 一致 | - |
| mineru-pdf-parser | Named exports (函数) + re-export | ✅ 一致 | - |
| paper-scorer | Named exports (函数) | ✅ 一致 | - |
| pdf-image-extractor | Named exports (函数) | ✅ 一致 | - |
| pdf-text-extractor | Named exports (函数) | ✅ 一致 | - |
| profile-observer | Named exports (函数) | ✅ 一致 | - |
| reference-extractor | Named exports (函数) | ✅ 一致 | - |
| skill-creator | Named exports (函数) | ✅ 一致 | - |
| skill-editor | Named exports (函数) | ✅ 一致 | - |
| code-executor | Named exports (函数) | ✅ 一致 | - |

**✅ 所有原子能力均使用 `export function` 命名导出**，符合约定。

### 单一职责检查

**✅ 良好实践**:
- `figure-caption-extractor.ts`: 仅处理标题提取与匹配 (132 行)
- `keyword-extractor.ts`: 仅处理关键词提取 (193 行)
- `reference-extractor.ts`: 仅处理参考文献 (251 行)

**⚠️ 混合职责**:
- `paper-scorer.ts` (398 行):
  - `heuristicScorePaper()` - 启发式评分
  - `aiScorePaper()` - AI 评分
  - `scoreRelevance()` - 相关性评分
  - `fetchPaperMetadata()` - 外部 API 调用

  **建议**: 拆分为:
  ```
  paper-scorer/
  ├── heuristic.ts    (启发式算法)
  ├── ai-scorer.ts    (AI 调用)
  ├── relevance.ts    (相关性计算)
  └── metadata.ts     (S2/OpenAlex fetcher)
  ```

- `code-executor.ts` (97 行):
  - 职责: 编排权限检查 + 执行
  - **应该**是 handler，但放在 atomic 目录
  - **建议**: 移至 `src/core/skill/builtin/handlers/utilities.ts`

---

## 🛡️ 错误处理审查

### 错误处理模式汇总

| 原子能力 | 错误处理策略 | 问题 |
|---------|-------------|------|
| `keyword-extractor` | 无 (纯函数) | ✅ 无需错误处理 |
| `figure-caption-extractor` | 无 (纯函数) | ✅ 无需错误处理 |
| `reference-extractor` | 无 (纯函数) | ✅ 无需错误处理 |
| `image-generator` | 无 (纯函数) | ✅ 无需错误处理 |
| `pdf-text-extractor` | Try-catch + 结构化错误对象 | ⚠️ 缺少用户友好消息 |
| `pdf-image-extractor` | Try-catch + 错误字段 | ⚠️ 同上 |
| `mineru-pdf-parser` | Try-catch + 错误消息传递 | ✅ 良好 |
| `paper-scorer` | Try-catch + fallback | ⚠️ 静默 fallback 可能误导 |
| `memory-observer` | Try-catch  swallowing | ❌ 静默失败 |
| `profile-observer` | 无 (仅转发) | ✅ 可接受 |
| `skill-creator` | Try-catch + 返回 `error` 字段 | ✅ 良好 |
| `skill-editor` | Try-catch + 返回 `error` 字段 | ✅ 良好 |
| `code-executor` | Try-catch + 结构化返回 | ✅ 良好 |

### 具体问题

#### 1. memory-observer: 静默失败 (第 100-107 行)

```typescript
export async function forgetFact(id: string): Promise<boolean> {
  try {
    await MemoryManager.removeFact(id);
    return true;
  } catch {
    return false;  // ❌ 吃掉错误详情，无法调试
  }
}
```

**改进**:
```typescript
export async function forgetFact(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    await MemoryManager.removeFact(id);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}
```

#### 2. paper-scorer: 静默 Fallback (第 337-340 行)

```typescript
} catch (e: any) {
  // Fallback to heuristic on AI failure
  return heuristicScorePaper(itemId);  // ❌ 用户不知道用了启发式
}
```

**改进**: 返回 `method: "ai-fallback"` 并附带 `fallbackReason`

#### 3. pdf-text-extractor: 错误信息模糊

```typescript
return {
  success: false,
  error: `Extraction failed: ${e.message}`,  // ⚠️ e.message 可能是堆栈，不友好
};
```

**建议**: 分类错误:
```typescript
if (e instanceof DatabaseError) {
  error = "Full-text index not built. Re-index PDF in Zotero.";
} else if (e instanceof FileNotFoundError) {
  error = "PDF attachment not accessible.";
}
```

---

## 🔄 依赖关系图

```
┌─────────────────────────────────────────────────────────────┐
│                     Skill Manager                           │
│              (registry.ts + SkillManager.ts)                │
│  executeSkill  │  toAITools()  │  executeToolCall()         │
└─────────┬───────┴───────┬───────┴────────┬──────────────────┘
          │               │                │
    ┌─────▼──────┐  ┌────▼──────┐  ┌─────▼────────────┐
    │  Handlers  │  │  Builtin  │  │   ClaudeSkill    │
    │(analysis/  │  │Tool Defs  │  │   Executor       │
    │ reader/...)│  │(definitions│  │(prompt skills)   │
    └─────┬──────┘  └─────┬──────┘  └────────┬─────────┘
          │               │                   │
          └───────┬───────┴───────────────────┘
                  │
        ┌─────────▼───────────────────────────┐
        │    Atomic Abilities (13 modules)    │
        ├─────────┬───────────┬───────────────┤
        │ PDF     │ Text      │ Memory        │
        │ •extractor│ •keyword │ •memory-      │
        │ •image   │ •refs    │  observer     │
        │ •mineru  │ •figures │ •profile-     │
        │          │          │  observer      │
        └─────────┴───────────┴───────────────┘
                  │
        ┌─────────┴───────────────────────────┐
        │      Core Services                  │
        ├─────────┬───────────┬───────────────┤
        │ File    │ DB/Cache  │ AI/Embedding  │
        │ Manager │ Memory    │ ModelRouter   │
        │         │ Store     │               │
        └─────────┴───────────┴───────────────┘
```

### 依赖注入点

原子能力通过 **动态导入 (dynamic import)** 避免循环依赖:

```typescript
// registry.ts - 惰性加载
const { extractKeywords } = await import("./atomic/keyword-extractor");

// paper-scorer.ts - 按需加载 AI 组件
const { default: modelRouter } = await import("../../../ai/ModelRouter");
```

**✅ 优点**:
- 打破循环依赖
- 减小初始包体积

**⚠️ 缺点**:
- 每次调用都重新导入 (应缓存)
- 无法静态分析依赖图

**性能影响**:
```typescript
// 当前: 每次执行都导入
async function scorePaper() {
  const { heuristicScorePaper } = await import("./atomic/paper-scorer");
  // ... 每次 import 都有模块解析开销
}

// 建议: 模块顶层缓存
import { heuristicScorePaper } from "./atomic/paper-scorer";
// 或
const paperScorer = await import("./atomic/paper-scorer");
const cachedHeuristic = paperScorer.heuristicScorePaper;
```

---

## ⚠️ 关键问题汇总

### 🔴 严重问题 (需立即修复)

| # | 文件 | 问题 | 影响 | 建议 |
|---|------|------|------|------|
| 1 | `image-generator.ts` | 未被任何地方引用 | 死代码，增加包体积 | 删除或实现 `generate-image` skill |
| 2 | `mineru-pdf-parser.ts` | 未被引用 | 同上 | 在 `reader` 或 `pdf` handler 中集成 |

### 🟡 中等问题 (需计划修复)

| # | 文件 | 问题 | 影响 | 建议 |
|---|------|------|------|------|
| 3 | `paper-scorer.ts` | 硬编码权重 | 无法用户配置 | 移至 preferences |
| 4 | `paper-scorer.ts` | 每次动态导入 `ModelRouter` | 性能损耗 (≈ 1-2ms/次) | 缓存导入引用 |
| 5 | `code-executor.ts` | 位置错误 (应在 handlers/) | 架构不一致 | 移动到 `handlers/utilities.ts` |
| 6 | `profile-observer.ts` | 单函数文件过度拆分 | 文件碎片化 | 合并入 `ProfileManager.ts` |
| 7 | `skill-creator.ts` | 混用 `FileManager` 和 XPCOM | 不一致的 I/O 层 | 统一为 `FileManager` |

### 🟢 轻微问题 (可选优化)

| # | 文件 | 问题 | 建议 |
|---|------|------|------|
| 8 | `pdf-image-extractor.ts` | 仅支持 JPEG | 可选支持 PNG (FlateDecode) |
| 9 | `pdf-text-extractor.ts` | 固定 5000 字符/页 | 自适应检测分页 |
| 10 | `reference-extractor.ts` | `extractTitle` 正则弱 | 增强为 NLP 标题识别 |

---

## 📊 测试缺口与优先级

### 高优先级 (必须测试)

1. **`keyword-extractor`** - 核心 NLP 能力，多技能复用
   - 测试用例: 15-20 个 (中英文混合、学术文本)
2. **`pdf-image-extractor`** - 涉及二进制解析，易错
   - 测试用例: 提供测试 PDF fixture，验证提取完整性
3. **`paper-scorer`** - 启发式算法需验证加权正确性
   - 测试用例: 覆盖 edge cases (缺失 DOI、非年份日期)

### 中优先级 (建议测试)

4. **`figure-caption-extractor`** - 正则边界情况
5. **`reference-extractor`** - 多格式参考文献
6. **`memory-observer`** - 相似性去重、TTL 计算

### 低优先级 (按需测试)

7. `code-executor` - 依赖 Zotero 环境，适合集成测试
8. `skill-creator/editor` - 文件 I/O，集成测试即可

---

## 🎯 行动建议

### 短期 (1-2 天)

1. **删除死代码**: `image-generator.ts` 未被引用，确认后删除
2. **统一错误处理**: `memory-observer.forgetFact()` 返回错误详情
3. **缓存动态导入**: `paper-scorer.ts` 的 `ModelRouter` 移到文件顶层

### 中期 (1 周)

4. **增加单元测试**: 为 6 个核心原子能力添加测试 (见上文)
5. **权重配置化**: `paper-scorer` 权重移至 `prefs.js`
6. **代码重构**:
   - 将 `code-executor` 移至 `handlers/utilities.ts`
   - 合并 `profile-observer` 到 `ProfileManager.ts`

### 长期 (1 月)

7. **增强 PDF 图像提取**: 支持 PNG/FlateDecode
8. **自适应分页**: `pdf-text-extractor` 检测真实页眉/页脚
9. **测试基础设施**: 建立 `tests/fixtures/` 目录存放测试 PDF/文本样本
10. **性能监控**: 为 `extractImagesFromPdf` 添加进度回调 (大 PDF 可能 >30s)

---

## 📈 引用链健康度评分

| 维度 | 评分 | 说明 |
|------|------|------|
| **清晰度** | 8/10 | 大多数引用链明确，但 `paper-scorer` 混合了多种职责 |
| **可测试性** | 3/10 | 严重依赖全局 `Zotero` 对象，需大量 mocking |
| **耦合度** | 7/10 | 通过动态导入解耦，但部分文件仍隐式依赖 |
| **一致性** | 7/10 | 命名和导出模式统一，但位置分类有误 |
| **错误处理** | 5/10 | 模式不一，部分静默失败 |
| **文档** | 6/10 | 文件头部有注释，但缺少 JSDoc 参数/返回值说明 |

**综合评分: 6.0/10** - 架构基础良好，但测试覆盖和错误处理需加强。

---

## 📝 附录: 原子能力详细签名

### 导出函数清单

```typescript
// figure-caption-extractor.ts
export function extractCaptionsFromPage(pageText: string, pageNumber: number): ExtractedCaption[];
export function extractAllCaptions(pageTexts: string[]): ExtractedCaption[];
export function matchCaptionsToImages(captions: ExtractedCaption[], imagePageNumbers: number[]): (ExtractedCaption | null)[];
export function cleanCaption(text: string): string;

// keyword-extractor.ts
export function extractKeywords(text: string, maxKeywords?: number, minScore?: number): ExtractedKeyword[];
export function extractPaperKeywords(title: string, abstract: string, fullText?: string, maxKeywords?: number): ExtractedKeyword[];
export function scoreKeywordRelevance(text: string, keywords: string[]): number;

// memory-observer.ts
export async function rememberFact(key: string, content: string, ttl?: string): Promise<{ id: string; rejected?: string; autoRenamed?: boolean; newKey?: string }>;
export async function getFacts(): Promise<Array<{ id: string; key: string; content: string }>>;
export async function forgetFact(id: string): Promise<boolean>;
export async function getProfileSummary(): Promise<Record<string, string[]>>;
export async function searchMemory(keywords: string[], options?: { limit?: number; dimension?: string }): Promise<MemorySearchResult[]>;

// mineru-pdf-parser.ts
export async function parseItemPdfToMarkdown(itemId: number, options?: { startPage?: number; endPage?: number }): Promise<MinerUParseResult>;
export { checkHealth };

// paper-scorer.ts
export async function heuristicScorePaper(itemId: number): Promise<PaperScore>;
export async function aiScorePaper(itemId: number, dimensions?: ScoreDimension[], model?: string): Promise<PaperScore>;
export async function scoreRelevance(itemId: number, query: string, useEmbeddings?: boolean): Promise<{ score: number; method: "keyword" | "embedding" }>;

// pdf-image-extractor.ts
export async function extractImagesFromPdf(itemId: number, maxImages?: number): Promise<ExtractImagesResult>;
export async function canExtractImages(itemId: number): Promise<boolean>;

// pdf-text-extractor.ts
export async function extractPdfTextByPage(itemId: number, maxPages?: number): Promise<ExtractTextResult>;
export async function getPdfText(itemId: number, maxPages?: number): Promise<{ success: boolean; text: string; pageCount: number; error?: string }>;
export async function extractPageRange(itemId: number, startPage: number, endPage?: number): Promise<{ success: boolean; text: string; pageRange: string; error?: string }>;
export async function getPdfPageCount(itemId: number): Promise<number>;

// profile-observer.ts
export async function addObservation(dimension: ProfileDimension, observation: string): Promise<void>;

// reference-extractor.ts
export function extractReferences(fullText: string, pageSeparator?: string): ExtractedReference[];
export function hasReferencesSection(fullText: string): boolean;
export function countReferences(fullText: string): number;

// skill-creator.ts
export async function createSkill(args: CreateSkillArgs): Promise<{ success: boolean; skillId: string; filePath?: string; error?: string }>;

// skill-editor.ts
export async function getSkill(args: { skillId: string }): Promise<{ success: boolean; skillId: string; content?: string; isBuiltin?: boolean; error?: string }>;
export async function editSkill(args: { skillId: string; content: string }): Promise<{ success: boolean; skillId: string; error?: string }>;
export async function deleteSkill(args: { skillId: string }): Promise<{ success: boolean; skillId: string; error?: string }>;

// code-executor.ts
export async function executeCodeSkill(args: ExecuteCodeArgs): Promise<ExecutionResult & { displayCommand: string }>;
export function generateImageId(): string;
export function cacheImageId(imageId: string, data: { base64?: string; url?: string; revisedPrompt?: string }, prompt: string): void;
export function getCachedImage(imageId: string): CachedImage | undefined;
```

---

## 🎓 学习要点总结

### 为什么需要原子能力模式?

1. **复用性**: `keyword-extractor` 被 4 个不同的技能复用
2. **测试隔离**: 纯函数易于单元测试 (理论上，但未实施)
3. **职责分离**: 将复杂的 PDF 解析逻辑抽离到独立模块
4. **按需加载**: 动态导入减少初始加载时间

### Leadero 的特殊约束

Zotero 插件环境的特殊性:
- **无 npm**: 所有依赖必须预先打包 (esbuild)
- **XPCOM 全局对象**: `Zotero`, `Components`, `Ci`, `Cc`
- **沙箱限制**: XUL 环境缺少 Web API (如 `FormData`, `fetch`)
- **文件系统**: 需使用 `nsIFile` 而非 Node.js `fs`

原子能力需在这些约束下保持**可测试性**，建议:
1. 将所有 `Zotero.*` 调用封装到服务类
2. 原子能力只接受/返回纯数据对象
3. 测试时 mock 服务层而非全局对象

---

**报告完成** ✅

下一步: 实施高优先级测试覆盖，并清理死代码。
