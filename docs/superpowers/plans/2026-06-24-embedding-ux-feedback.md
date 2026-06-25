# Embedding UX 反馈改进 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为嵌入子系统的所有操作提供统一的、详细的进度和错误反馈。

**Architecture:** 扩展 ProgressWindowManager 新增 `showEmbeddingProgress` 方法（支持阶段、速率、ETA、取消），所有嵌入相关场景统一调用。Agent 工具内部用 `showProgressNotification` 避免焦点冲突。

**Tech Stack:** TypeScript, Zotero ProgressWindow API, FTL i18n

**Design spec:** `docs/superpowers/specs/2026-06-24-embedding-ux-feedback-design.md`

---

### Task 1: 增强 ProgressWindowManager

**Files:**
- Modify: `src/core/progress/ProgressWindowManager.ts`
- Modify: `typings/i10n.d.ts` (添加新 locale key 类型)

- [ ] **Step 1: 添加 EmbeddingProgressHandle 接口和 showEmbeddingProgress 方法**

在 `src/core/progress/ProgressWindowManager.ts` 末尾（`closeAll` 方法之后，`createForOperation` 之前）添加：

```typescript
// ==================== Embedding Progress ====================

export type EmbeddingPhase = "init" | "embedding" | "done" | "error";

export interface EmbeddingProgressHandle {
  /** 切换阶段，自动更新 ProgressWindow 标题和描述 */
  updatePhase(phase: EmbeddingPhase): void;
  /** 更新进度，自动计算速率和预估剩余时间 */
  updateProgress(current: number, total: number, fileName?: string): void;
  /** 切换到错误阶段并显示消息 */
  setError(message: string): void;
  /** 关闭 ProgressWindow */
  close(): void;
  /** 检查用户是否通过点击 X 取消了操作 */
  isCancelled(): boolean;
}
```

在 `showBatchProgress` 方法之后添加 `showEmbeddingProgress` 方法：

```typescript
showEmbeddingProgress(options?: {
  title?: string;
}): EmbeddingProgressHandle | null {
  const windowID = this.create({
    title: options?.title || "Leadero",
    canClose: true,
  });
  if (!windowID) return null;

  let cancelled = false;
  let phase: EmbeddingPhase = "init";
  let startTime = 0;
  let currentCount = 0;
  let totalCount = 0;

  const handle: EmbeddingProgressHandle = {
    updatePhase(newPhase: EmbeddingPhase) {
      phase = newPhase;
      if (newPhase === "init") {
        startTime = performance.now();
        currentCount = 0;
        totalCount = 0;
        try {
          const win = this.getActiveWindow(windowID);
          if (win) win.changeHeadline("Leadero");
        } catch { /* ignore */ }
        progressWindowManager.addLines(windowID, getString("embedding-progress-init"));
      } else if (newPhase === "embedding") {
        startTime = startTime || performance.now();
      } else if (newPhase === "done") {
        const elapsed = ((performance.now() - (startTime || performance.now())) / 1000).toFixed(1);
        progressWindowManager.showSuccess(
          windowID,
          getString("embedding-progress-done").replace("{count}", String(totalCount)).replace("{elapsed}", elapsed),
        );
      }
    },

    updateProgress(current: number, total: number, fileName?: string) {
      currentCount = current;
      totalCount = total;
      const elapsed = (performance.now() - (startTime || performance.now())) / 1000;
      const rate = elapsed > 0 ? (current / elapsed) : 0;
      const eta = rate > 0 ? Math.round((total - current) / rate) : 0;

      const parts = [
        fileName ? `${fileName}` : "",
        `(${current}/${total})`,
        `${rate.toFixed(1)} items/s`,
        eta > 0 ? `${getString("embedding-progress-eta").replace("{eta}", String(eta))}` : "",
      ].filter(Boolean);

      try {
        progressWindowManager.addLines(windowID, parts.join(" · "));
        progressWindowManager.setProgress(windowID, total > 0 ? (current / total) * 100 : 0);
      } catch { /* ignore */ }
    },

    setError(message: string) {
      phase = "error";
      progressWindowManager.showError(windowID, message);
    },

    close() {
      progressWindowManager.close(windowID);
    },

    isCancelled() {
      // If window was externally closed, windowID is no longer active
      return cancelled || !progressWindowManager.isActive(windowID);
    },
  };

  // Handle external close (user clicks X)
  this.onWindowClose(windowID, () => {
    cancelled = true;
  });

  handle.updatePhase("init");
  return handle;
}
```

还需要添加两个辅助方法到 `ProgressWindowManager` 类中：

```typescript
private onWindowClose(windowID: number, callback: () => void): void {
  const check = () => {
    if (!this.activeWindows.has(windowID)) {
      callback();
      return;
    }
    (globalThis as any).setTimeout(check, 500);
  };
  check();
}

isActive(windowID: number): boolean {
  return this.activeWindows.has(windowID);
}

private getActiveWindow(windowID: number): any {
  return this.activeWindows.get(windowID) || null;
}
```

- [ ] **Step 2: 删除未使用的 showBatchProgress 方法**

删除 `showBatchProgress` 方法（约 30 行），因为代码库中无调用方，属于死代码。

- [ ] **Step 3: 添加 getString import**

在文件顶部添加：
```typescript
import { getString } from "../../utils/locale";
```

- [ ] **Step 4: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误（仅检查 ProgressWindowManager 相关）

- [ ] **Step 5: Commit**

```bash
git add src/core/progress/ProgressWindowManager.ts
git commit -m "feat(progress): add showEmbeddingProgress with phase, rate, ETA and cancel support"
```

---

### Task 2: 添加 i18n locale keys

**Files:**
- Modify: `addon/locale/en-US/addon.ftl`
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`
- Modify: `typings/i10n.d.ts`

- [ ] **Step 1: 在 en-US/addon.ftl 末尾添加 key**

```ftl
# Embedding Progress
embedding-progress-init = Preparing embeddings...
embedding-progress-done = Completed: {count} items in {elapsed}s
embedding-progress-eta = ETA {eta}s

# Embedding fallback notifications
embedding-fallback-keyword = Embedding unavailable, fell back to keyword search
embedding-fallback-semantic-memory = Semantic memory retrieval unavailable, fell back to keyword matching
embedding-not-indexed = PDF content not indexed, semantic search unavailable
embedding-index-init = Preparing collection index...
embedding-index-done = Collection index complete: {count} items
```

- [ ] **Step 2: 在 zh-CN/addon.ftl 末尾添加 key**

```ftl
# Embedding Progress
embedding-progress-init = 正在准备嵌入...
embedding-progress-done = 嵌入完成：共 {count} 篇，耗时 {elapsed}s
embedding-progress-eta = 预估剩余 {eta}s

# Embedding fallback notifications
embedding-fallback-keyword = 嵌入模型不可用，已降级为关键词搜索
embedding-fallback-semantic-memory = 语义记忆检索不可用，已降级为关键词匹配
embedding-not-indexed = PDF 内容尚未建立索引，语义搜索不可用
embedding-index-init = 正在准备集合索引...
embedding-index-done = 集合索引完成：共 {count} 篇
```

- [ ] **Step 3: 在 zh-TW/addon.ftl 末尾添加 key**

```ftl
# Embedding Progress
embedding-progress-init = 正在準備嵌入...
embedding-progress-done = 嵌入完成：共 {count} 篇，耗時 {elapsed}s
embedding-progress-eta = 預估剩餘 {eta}s

# Embedding fallback notifications
embedding-fallback-keyword = 嵌入模型不可用，已降級為關鍵詞搜尋
embedding-fallback-semantic-memory = 語意記憶檢索不可用，已降級為關鍵詞匹配
embedding-not-indexed = PDF 內容尚未建立索引，語意搜尋不可用
embedding-index-init = 正在準備集合索引...
embedding-index-done = 集合索引完成：共 {count} 篇
```

- [ ] **Step 4: 在 typings/i10n.d.ts 添加类型声明**

在 `_ZoteroTypes.I18n.LocaleKeys` 接口中添加：
```typescript
"embedding-progress-init": string;
"embedding-progress-done": string;
"embedding-progress-eta": string;
"embedding-fallback-keyword": string;
"embedding-fallback-semantic-memory": string;
"embedding-not-indexed": string;
"embedding-index-init": string;
"embedding-index-done": string;
```

- [ ] **Step 5: Commit**

```bash
git add addon/locale/en-US/addon.ftl addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl typings/i10n.d.ts
git commit -m "feat(i18n): add embedding progress and fallback notification locale keys"
```

---

### Task 3: 增强集合索引（MenuRegistration.ts + CollectionIndexer）

**Files:**
- Modify: `src/ui/MenuRegistration.ts` (build-index action, 约 line 22-52)
- Modify: `src/core/search/CollectionIndexer.ts` (buildIndex 回调签名, line 28-31)

- [ ] **Step 1: 扩展 CollectionIndexer.buildIndex 的 progress 回调签名**

在 `src/core/search/CollectionIndexer.ts` 第 30 行，将回调类型从：
```typescript
onProgress?: (current: number, total: number) => void,
```
改为：
```typescript
onProgress?: (current: number, total: number, fileName?: string) => void,
```

在循环体中第 62 行、第 73 行、第 149 行的 `onProgress?.(i + 1, total)` 调用处，传入 fileName：
```typescript
const title = item.getField("title") || "";
// 在每个 onProgress 调用中传入 title
onProgress?.(i + 1, total, title);
```

- [ ] **Step 2: 替换 MenuRegistration.ts 中的 raw ProgressWindow**

将 `src/ui/MenuRegistration.ts` 中 `build-index` action（约第 22-52 行）替换为：

```typescript
{
  id: "build-index",
  l10n: "menu-build-qa-index",
  action: async (collection) => {
    const { default: progressWindowManager } = await import("../core/progress/ProgressWindowManager");
    const handle = progressWindowManager.showEmbeddingProgress({
      title: "Leadero",
    });
    if (!handle) {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("embedding-index-init"));
      return;
    }

    try {
      handle.updatePhase("init");

      const { default: CollectionIndexer } = await import("../core/search/CollectionIndexer");
      const result = await CollectionIndexer.buildIndex(
        collection.id,
        (current, total, fileName) => {
          if (handle.isCancelled()) return;
          handle.updatePhase("embedding");
          handle.updateProgress(current, total, fileName);
        },
      );

      handle.updatePhase("done");
      // Auto-close after 4s
      (globalThis as any).setTimeout(() => handle.close(), 4000);
    } catch (e: any) {
      handle.setError((e as Error).message || String(e));
      // Auto-close after 5s
      (globalThis as any).setTimeout(() => handle.close(), 5000);
    }
  },
},
```

注意：需要确保 `NULL_WIN` 和 `getString` 在 MenuRegistration.ts 中已导入（检查现有 imports）。

- [ ] **Step 3: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误

- [ ] **Step 4: Commit**

```bash
git add src/core/search/CollectionIndexer.ts src/ui/MenuRegistration.ts
git commit -m "feat(progress): enhance collection index with showEmbeddingProgress"
```

---

### Task 4: 增量 PDF 索引添加 ProgressWindow（basic.ts）

**Files:**
- Modify: `src/modules/basic.ts` (约 line 153-175, item add handler)

- [ ] **Step 1: 在 basic.ts 增量索引处添加 ProgressWindow**

在 `src/modules/basic.ts` 中，将 `setTimeout` 内的异步 IIFE（约第 162-172 行）替换为带 ProgressWindow 的版本：

```typescript
if (item && item.isPDFAttachment() && item.parentID) {
  const parentId = item.parentID;
  const itemTitle = (() => {
    const parent = Zotero.Items.get(parentId);
    return parent ? (parent.getField("title") || "Untitled") : "Unknown";
  })();
  setTimeout(() => {
    (async () => {
      try {
        const { default: progressWindowManager } = await import('../core/progress/ProgressWindowManager');
        const handle = progressWindowManager.showEmbeddingProgress({ title: "Leadero" });
        if (handle) {
          handle.updatePhase("embedding");
          handle.updateProgress(0, 1, itemTitle);
        }

        const { default: PdfChunkIndexer } = await import('../core/search/PdfChunkIndexer');
        const result = await PdfChunkIndexer.buildIndexForItem(parentId);

        if (handle) {
          if (handle.isCancelled()) {
            handle.close();
            return;
          }
          handle.updateProgress(1, 1, itemTitle);
          handle.updatePhase("done");
          (globalThis as any).setTimeout(() => handle.close(), 3000);
        }
      } catch (e) {
        Zotero.debug(`[Leadero] incremental chunk index failed: ${e}`);
      }
    })();
  }, 5000);
}
```

- [ ] **Step 2: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误

- [ ] **Step 3: Commit**

```bash
git add src/modules/basic.ts
git commit -m "feat(progress): add ProgressWindow to incremental PDF index"
```

---

### Task 5: Agent 工具嵌入降级通知（4 个文件）

**Files:**
- Modify: `src/core/tool/builtin/handlers/synthesis.ts` (crossPaperQA fallback ~line 33, clusterAnnotations fallback ~line 127)
- Modify: `src/core/tool/builtin/handlers/research.ts` (sortPapers fallback ~line 197, searchAnnotations fallbacks ~line 297, 327)
- Modify: `src/core/tool/builtin/feedTools.ts` (rss-score-relevance fallback ~line 395, 412)
- Modify: `src/core/tool/builtin/atomic/paper-relevance-scorer.ts` (catch block ~line 47)

**每个文件的模式相同：在嵌入 fallback 的 catch 块中添加一行 `showProgressNotification` 调用。**

- [ ] **Step 1: synthesis.ts — crossPaperQA fallback**

在 `src/core/tool/builtin/handlers/synthesis.ts` 约第 33 行，`crossPaperQAKeywordFallback` 调用之前添加：

```typescript
import { showProgressNotification } from "../../../tracking/NotificationHelper";
```

在文件顶部添加 import（如果尚不存在），然后在第 33-34 行的 fallback 之前添加：
```typescript
try { showProgressNotification("Leadero", getString("embedding-fallback-keyword")); } catch { /* ignore */ }
```

- [ ] **Step 2: synthesis.ts — clusterAnnotations fallback**

在约第 127 行，`clusterAnnotationsKeywordFallback` 调用之前添加同样的一行通知。

- [ ] **Step 3: research.ts — sortPapers fallback**

在 `src/core/tool/builtin/handlers/research.ts` 约第 197 行（`embedText` 失败的 catch）中添加通知。注意 research.ts 的 catch 块可能已经有 `Zotero.debug` 日志，在日志之后添加通知。

同时在约第 207 行（`getEmbeddingsForItems` 失败的 catch）中添加。

- [ ] **Step 4: research.ts — searchAnnotations fallbacks**

在约第 297 行和第 327行的两个 searchAnnotations fallback catch 块中添加通知。

- [ ] **Step 5: feedTools.ts — rss-score-relevance fallbacks**

在 `src/core/tool/builtin/feedTools.ts` 约第 395 行和第 412 行的两个 catch 块中添加通知。

- [ ] **Step 6: paper-relevance-scorer.ts — catch block**

在 `src/core/tool/builtin/atomic/paper-relevance-scorer.ts` 约第 47 行的 bare `catch {}` 中改为：
```typescript
catch {
  try { showProgressNotification("Leadero", getString("embedding-fallback-keyword")); } catch { /* ignore */ }
}
```

同时在文件顶部添加 import：
```typescript
import { showProgressNotification } from "../../../tracking/NotificationHelper";
```

**注意**：需要检查每个文件中 `getString` 和 `showProgressNotification` 的 import 路径是否正确。有些文件可能没有 `getString`，此时使用硬编码英文字符串或从 locale 获取。

对于没有 `getString` 的文件（如 paper-relevance-scorer.ts），使用：
```typescript
try { showProgressNotification("Leadero", "Embedding unavailable, fell back to keyword search"); } catch { /* ignore */ }
```

- [ ] **Step 7: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误

- [ ] **Step 8: Commit**

```bash
git add src/core/tool/builtin/handlers/synthesis.ts src/core/tool/builtin/handlers/research.ts src/core/tool/builtin/feedTools.ts src/core/tool/builtin/atomic/paper-relevance-scorer.ts
git commit -m "feat(progress): add fallback notifications to agent tool embedding failures"
```

---

### Task 6: SemanticMemoryRetriever 降级通知

**Files:**
- Modify: `src/core/memory/SemanticMemoryRetriever.ts` (checkEmbeddingSupport ~line 236, embed ~line 270)

- [ ] **Step 1: 添加 import 和通知**

在 `src/core/memory/SemanticMemoryRetriever.ts` 文件顶部添加：
```typescript
import { showProgressNotification } from "../tracking/NotificationHelper";
```

在 `checkEmbeddingSupport()` 方法（约第 236 行）的 bare `catch {}` 中添加：
```typescript
catch {
  hasEmbeddingSupport = false;
  lastCheckTime = Date.now();
  try { showProgressNotification("Leadero", "Semantic memory retrieval unavailable, fell back to keyword matching"); } catch { /* ignore */ }
}
```

在 `embed()` 方法（约第 270 行）的 bare `catch {}` 中添加（注意：这里每次调用都可能触发通知，需要限频）：

```typescript
catch {
  try { showProgressNotification("Leadero", "Semantic memory retrieval unavailable, fell back to keyword matching"); } catch { /* ignore */ }
  return null;
}
```

**限频考虑**：`embed()` 可能被多次调用（每个文档一次），导致大量通知。添加限频逻辑：
```typescript
// 在类级别添加私有字段
private _embedFallbackNotified = false;

// 在 embed() 的 catch 中
catch {
  if (!this._embedFallbackNotified) {
    this._embedFallbackNotified = true;
    try { showProgressNotification("Leadero", "Semantic memory retrieval unavailable, fell back to keyword matching"); } catch { /* ignore */ }
  }
  return null;
}
```

同样对 `checkEmbeddingSupport()` 也添加限频（只需通知一次）。

- [ ] **Step 2: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误

- [ ] **Step 3: Commit**

```bash
git add src/core/memory/SemanticMemoryRetriever.ts
git commit -m "feat(progress): add fallback notification to SemanticMemoryRetriever"
```

---

### Task 7: PDF 未索引错误通知（semantic.ts）

**Files:**
- Modify: `src/core/tool/builtin/handlers/semantic.ts` (约 line 88-106)

- [ ] **Step 1: 添加 showProgressNotification 调用**

在 `src/core/tool/builtin/handlers/semantic.ts` 约第 94 行的 `if (e?.code === "PDF_CHUNKS_NOT_INDEXED")` 分支中，在 return 之前添加：

```typescript
if (e?.code === "PDF_CHUNKS_NOT_INDEXED") {
  try { showProgressNotification("Leadero", "PDF content not indexed, semantic search unavailable"); } catch { /* ignore */ }
  return {
    scope: "fulltext",
    total: 0,
    results: [],
    indexed: false,
    hint: "No full-text chunks indexed for the current embedding model. Open the semantic search panel and run 'Build Full-Text Index' first.",
  };
}
```

在文件顶部添加 import：
```typescript
import { showProgressNotification } from "../../../tracking/NotificationHelper";
```

**注意**：检查 `showProgressNotification` 是否已在 semantic.ts 中导入。

- [ ] **Step 2: TypeScript 类型检查**

Run: `npx tsc --noEmit`
Expected: 无新增错误

- [ ] **Step 3: Commit**

```bash
git add src/core/tool/builtin/handlers/semantic.ts
git commit -m "feat(progress): add notification for PDF not indexed error"
```

---

### Task 8: 最终验证和清理

- [ ] **Step 1: 全量 TypeScript 检查**

Run: `npx tsc --noEmit`
Expected: 零错误

- [ ] **Step 2: 检查 i18n 三层同步**

确认：
1. `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl` 包含所有 8 个新 key
2. `typings/i10n.d.ts` 包含所有 8 个类型声明
3. 所有 locale 文件的 key 名称和数量一致

- [ ] **Step 3: 检查无遗留死代码**

确认 `showBatchProgress` 已删除且无残留引用。

- [ ] **Step 4: 确认无未使用的 import**

检查每个修改文件，确保新增 import 均被使用。

---

## 任务依赖关系

```
Task 1 (ProgressWindowManager) ──┬──→ Task 3 (MenuRegistration + CollectionIndexer)
                                  └──→ Task 4 (basic.ts)
Task 2 (i18n) ──→ 所有后续 Task
Task 5 (Agent fallbacks) ── 独立
Task 6 (SemanticMemoryRetriever) ── 独立
Task 7 (semantic.ts) ── 独立
Task 8 (最终验证) ── 所有 Task 之后
```

可并行：Task 1 + Task 2 可同时进行；Task 5/6/7 可同时进行。
