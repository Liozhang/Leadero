# 向后兼容代码清理实施计划

## Context

Leadero 项目经过全面审计，识别出 15 项可清理的向后兼容设计。其中 9 项为零调用方死代码（P0），3 项需先迁移调用方（P1），3 项一次性迁移代码建议保留到 v2.0（P2，本次不处理），另有 4 处误导性注释需修正。

## 执行策略：3 个 Commit

```
Commit 1: P0 批量清理（9 项死代码删除）
Commit 2: P1 迁移+适配（3 项含调用方迁移和测试更新）
Commit 3: 注释修正（4 项纯文档修改）
```

---

## Commit 1: P0 — 删除零调用方或 No-op 代码

### 1.1 删除 `src/modules/keys.ts` 整个文件

**删除文件**：`src/modules/keys.ts`

**修改 `src/hooks.ts`**：
- L5：删除 `import { registerShortcuts } from "./modules/keys";`
- L324：删除 `registerShortcuts();`

### 1.2 删除 `src/react/components/Discovery/constants.ts` 中 4 个 @deprecated 导出

删除以下代码块（含注释）：

- L35-38：`/** @deprecated */ export const ENTITY_TYPE_LABELS = ...`
- L48-62：`/** @deprecated */ export const ENTITY_TABS = ...`
- L81-82：`/** @deprecated */ export const STATUS_LABELS = ...`
- L92-102：`/** @deprecated */ export const STATUS_COLORS = ...`（含 L92-95 注释块）

### 1.3 内联 `src/core/agent/ConversationCompactor.ts` 内部包装

- L57：`generateSummary(toSummarize)` → `generateResearchSummary(toSummarize)`
- 删除 L108-111：`async function generateSummary(...) { return generateResearchSummary(messages); }`

### 1.4 删除 `ResearchGraphTracker.setSeedTerms()` no-op stub

**`src/core/research/ResearchGraphTracker.ts`**：删除 L74-80

**`src/core/research/ResearchOrchestrator.ts`**：
- 删除 L261：`await researchGraphTracker.setSeedTerms(config.question);`
- 删除 L1634：`await researchGraphTracker.setSeedTerms(config.question);`

### 1.5 删除 `prefProvider.ts` 中 `showProviderInfo()` no-op

**`src/modules/prefs/prefProvider.ts`**：
- 删除 L394-397 函数定义（含 L392 注释行）
- 删除 L1094：`showProviderInfo(doc, providerId);`（含 L1093 注释）
- 删除 L1117：`showProviderInfo(doc, providerId);`（含 L1116 注释）

### 1.6 删除 `ChatInput.tsx` 中 `leadero:itemDrop` 死代码

**`src/react/components/Input/ChatInput.tsx`**：删除 L512-525 整个 useEffect 块

### 1.7 删除 `format-spec-loader.ts` 中无用 re-export

**`src/core/skill/builtin/atomic/format-spec-loader.ts`**：删除 L98-99（注释+export）

### 1.8 删除 `ProfileManager.getProfile()` 别名

**`src/core/memory/ProfileManager.ts`**：删除 L262-265（含注释）

### 1.9 删除 `renderChatWindow` 函数

**`src/react/index.tsx`**：删除 L107-120 整个函数定义

---

## Commit 2: P1 — 迁移调用方后删除

### 2.1 迁移 `getFirstPdfAttachmentId` re-export

**`src/core/pdf/PdfAnalyzerPipeline.ts`**：
- L22：从 PdfJsEngine import 中移除 `getFirstPdfAttachmentId`
- 新增 import：`import { getFirstPdfAttachment } from "./PdfTextProvider";`
- L233：`getFirstPdfAttachmentId(itemId)` → `getFirstPdfAttachment(itemId)`

**`src/core/pdf/PdfJsEngine.ts`**：删除 L164-168（注释+re-export）

### 2.2 迁移 `ContextBuilder.buildSystemPrompt()` 到 `buildSystemPromptStructured()`

**`src/core/agent/contextInfo.ts` L48**：
```typescript
// Before:
const systemPrompt = await contextBuilder.buildSystemPrompt(soulId, 'agent');
const systemChars = systemPrompt.length;

// After:
const promptResult = await contextBuilder.buildSystemPromptStructured(soulId, 'agent');
const systemPrompt = typeof promptResult === 'string'
  ? promptResult
  : promptResult.map(b => b.text).join('\n\n');
const systemChars = systemPrompt.length;
```

**`tests/integration/soul-memory-system.test.ts`** — 6 处调用（L328, L366, L367, L389, L390, L416）：
每处改为：
```typescript
// Before:
const prompt = await ContextBuilder.buildSystemPrompt('default');

// After:
const structured = await ContextBuilder.buildSystemPromptStructured('default');
const prompt = typeof structured === 'string'
  ? structured
  : structured.map((b: any) => b.text).join('\n\n');
```

**`src/core/agent/ContextBuilder.ts`**：删除 L43-50 的 `buildSystemPrompt()` 方法

### 2.3 删除 `useSessionManager.ts` 旧模型 ID 格式 fallback

**`src/react/hooks/useSessionManager.ts` L231-232**：
```typescript
// Before:
const model = modelList?.find?.((m: any) => m.modelId === modelId)
  || modelList?.find?.((m: any) => m.id === modelId);

// After:
const model = modelList?.find?.((m: any) => m.modelId === modelId);
```

---

## Commit 3: 注释修正

| 文件 | 行号 | 修改 |
|------|------|------|
| `src/core/agent/AgentEngine.ts` | L88 | `// ── Public API delegates (kept for backward compatibility) ───────` → `// ── Public API delegates ───────` |
| `src/react/utils/icons.tsx` | L186 | `// --- Public API (backward-compatible with existing consumers) ---` → `// --- Public API ---` |
| `src/core/memory/ProfileManager.ts` | L334 | `Clear all profile data, including legacy 5-dimension entries.` → `Clear all profile data.` |
| `src/core/security/InputSanitizer.ts` | L70 | `Sanitize a single text field (legacy wrapper for soul content).` → `Sanitize a single text field for soul content.` |

---

## 验证方法

### 每次 Commit 后

1. **编译检查**：`npx tsc --noEmit`
2. **测试**：`npm test`
3. **检查**：确保无新增 unused import 警告

### Commit 2 额外验证

- `contextInfo.ts` 的 `typeof` 类型收窄确保通过 strict 模式
- `soul-memory-system.test.ts` 的断言（如 `prompt.includes('Leadero Assistant')`）仍通过
- 状态栏模型名称显示正常（`useSessionManager.ts` 的模型查找）

### 手动验证重点

- `/context` 命令正常返回（Commit 2.2 仅改变内部实现）
- Conversation compact 功能正常（Commit 1.3 零行为变更）
- Research graph 展示正常（Commit 1.4 删除的是 no-op）
- 拖放 Zotero items 功能正常（Commit 1.6 只删除了无发送方的 dead listener）

## 风险点

1. **Commit 2.2**：`buildSystemPromptStructured()` 返回联合类型。当前 `contextInfo.ts` 的 active provider 通常为非 Anthropic（返回 string），但需 `typeof` 守卫确保类型安全
2. **Commit 2.2 测试**：`soul-memory-system.test.ts` 的 6 处调用需逐一适配，确保替代逻辑产生等价的字符串内容
3. **Commit 1.9**：`renderChatWindow` 使用 `ChatPane` 组件，但 `ChatPane` 仍被 iframe 渲染路径使用，不会有 unused import