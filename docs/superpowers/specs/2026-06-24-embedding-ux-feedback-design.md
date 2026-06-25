# Embedding UX 反馈改进设计

日期：2026-06-24
状态：已确认

## 目标

为嵌入子系统的所有操作提供统一的、详细的进度和错误反馈，消除静默执行和静默降级。

## 范围

覆盖 5 个 UX 反馈缺口：

1. 增量 PDF 索引 — 零反馈
2. Agent 工具关键词降级 — 静默切换
3. SemanticMemoryRetriever 降级 — 静默降级
4. 集合索引 ProgressWindow — 缺少取消按钮和阶段标签
5. PDF 未索引错误 — 缺少提示

## 设计决策

- **反馈权道**：以 ProgressWindow 为主，Agent 内部用 `showProgressNotification`（避免焦点冲突）
- **详细程度**：显示每文件进度、处理速率、预估剩余时间
- **错误处理**：显示错误信息，不提供操作按钮

## 核心改动：ProgressWindowManager 增强

### 新增接口

```typescript
interface EmbeddingProgressHandle {
  updatePhase(phase: "init" | "embedding" | "done" | "error"): void;
  updateProgress(current: number, total: number, fileName?: string): void;
  setError(message: string): void;
  close(): void;
  isCancelled(): boolean;
}
```

### 新增方法

`ProgressWindowManager.showEmbeddingProgress(options?)` 返回 `EmbeddingProgressHandle`。

- 标题栏显示取消按钮
- `isCancelled()` 供调用方轮询
- 内部计算处理速率和预估剩余时间

### 阶段标签

| 阶段 | 文本 | 示例 |
|------|------|------|
| `init` | "正在准备嵌入..." | — |
| `embedding` | "正在嵌入: {fileName} ({current}/{total}) · {rate} items/s · 预估剩余 {eta}" | "正在嵌入: paper.pdf (3/25) · 2.1 items/s · 预估剩余 10s" |
| `done` | "嵌入完成: 共 {total} 篇，耗时 {elapsed}s" | "嵌入完成: 共 25 篇，耗时 12s" |
| `error` | "嵌入失败: {message}" | "嵌入失败: 模型未下载" |

## 五个场景

### 场景 1：增量 PDF 索引

- **文件**：`src/modules/basic.ts:164-173`
- **渠道**：ProgressWindow
- **行为**：
  - Zotero 启动时自动执行
  - `init` → 检查需要嵌入的文献数量，为 0 则跳过
  - `embedding` → 逐个 chunk 嵌入，更新进度
  - `done` → 显示统计（新增篇数、耗时）
  - `error` → 显示错误
  - 支持取消（每隔 1 项检查）

### 场景 2：Agent 工具嵌入降级

- **涉及文件**：
  - `src/core/tool/builtin/handlers/synthesis.ts` — crossPaperQA、clusterAnnotations
  - `src/core/tool/builtin/handlers/research.ts`
  - `src/core/tool/builtin/feedTools.ts` — rss-score-relevance
  - `src/core/tool/builtin/atomic/paper-relevance-scorer.ts`
  - `src/core/search/PdfChunkIndexer.ts`
- **渠道**：`showProgressNotification`（5s 自动关闭）
- **行为**：嵌入失败时弹出 "嵌入模型不可用，已降级为关键词搜索"
- **不阻塞** Agent 继续执行

### 场景 3：SemanticMemoryRetriever 降级

- **文件**：`src/core/memory/SemanticMemoryRetriever.ts`
- **渠道**：`showProgressNotification`
- **行为**：`UnifiedAIProvider.embedText` 失败时通知 "语义记忆检索不可用，已降级为关键词匹配"
- **注意**：此模块使用 `UnifiedAIProvider`（远程 API），非 `EmbeddingsManager`，是独立问题

### 场景 4：集合索引 ProgressWindow 增强

- **文件**：`src/ui/MenuRegistration.ts:22-52`
- **渠道**：ProgressWindow
- **改进**：
  - 替换现有 `showBatchProgress` 为 `showEmbeddingProgress`
  - `init` → "正在准备集合索引..."
  - `embedding` → 每篇文献进度 + 速率 + 预估
  - `done` → 完成统计
  - 新增取消按钮

### 场景 5：PDF 未索引错误

- **触发**：`PDF_CHUNKS_NOT_INDEXED` 错误条件
- **渠道**：ProgressWindow error 阶段
- **行为**："PDF 内容尚未建立索引，语义搜索不可用"

## 影响评估

- **ProgressWindowManager**：增加 ~80 行（新方法 + 接口）
- **basic.ts**：增量索引循环增加进度回调
- **各 fallback 分支**：增加一行 `showProgressNotification` 调用
- **MenuRegistration.ts**：替换进度调用
- **i18n**：新增 ~8 个 locale key（中/英/繁）
- **无破坏性改动**：所有新增均为附加行为
