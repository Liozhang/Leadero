# Leadero 引用与证据流：断裂点静态分析

> **日期**：2026-08-12　**分支**：`feat/hub-frontend-cleanup`　**方法**：静态代码分析（Leadero `src/` + Zotero 主仓库 `D:/github_code/zotero` 交叉验证）
> **状态**：本文档于 2026-08-12 经过一次全量引用审核（见[附录 B](#audit)），已修正行号与归因偏差。
> **分析范围**：`src/`（Leadero）+ `D:/github_code/zotero`（Zotero 主仓库）

---

<a id="overview"></a>

## 0. 执行摘要与跨切面根因

> 本节是整篇文档的"索引页"。五个独立分析（§1–§11）共享同一条架构裂缝，先在此点明，再分章展开。

### 0.1 一句话结论

Leadero 内部拥有完整的结构化能力——CSL 引擎、证据链、三层验证、Paper Anatomy——但这些结构**在每一个输出边界处都坍缩为纯文本**：Markdown 报告、Zotero note、DOCX、跨设备的 Zotero 库。本文档五个看似独立的问题，本质是同一裂缝的五种表现。

### 0.2 五个分析的主题映射

| 章节 | 主题 | 断裂发生在 |
|---|---|---|
| §1–§7 | 引用格式不能动态切换 | 预处理阶段把 `[[itemId:N]]` 硬编码成 `[N]`，绕过 CSL 引擎 |
| §8 | 跨设备引用未命中 | 文档只存裸 `itemId`，不嵌入任何证据元数据 |
| §9 | 输出无法追溯验证边界 | `buildResult()` 主动清除所有内部验证标记 |
| §10 | 引用与文献库松耦合 | `BibliographyEntry.citation` 单字段承担双重职责，Layer 2 开放格式完全缺失 |
| §11 | DOCX 导出"富文本黑洞" | 导出入口只接收 `content: string`，结构化元数据在入口即被丢弃 |

### 0.3 三条跨切面反模式

1. **`[[itemId:N]]` 是一切问题的中心**。这个自定义中间表示只携带 `itemId`，不携带 CSL 渲染所需的完整 citation JSON，导致：样式无法切换（§4）、跨设备失活（§8）、卸载即死链（§10）、DOCX 退化（§11）。它同时是 §3、§8、§10、§11 的共同病灶。

2. **单字段双重职责（`citation: string`）**。`BibliographyEntry.citation` 同时承担"Zotero 运行时导航"（Layer 1，必须保留）与"开放格式书目信息"（Layer 2，完全缺失）。这是结构性设计问题，不是 bug——详见 §10.3 的双层诊断。

3. **验证/结构只算不存**。§9（验证标记被 strip）、§11（confidence / warnings 不进 DOCX）、§8（证据笔记只在 Zotero DB 不进文档）是同一模式的不同切面：**计算了结构化语义，但没有序列化到任何持久化输出**。

### 0.4 关键判断：是"接线缺口"，不是"能力缺失"

文档最有价值的结论是——修复主要是把**已存在但未接入的能力连起来**，而非重写：

| 能力 | 现状 | 缺的接线 |
|---|---|---|
| CSL 引擎 `makeInTextCitation`（author-date / numeric / note） | ✅ 已实现（`CiteManager.ts:142`） | ❌ 未接入 Markdown 渲染管线（§4.4） |
| `itemToCSLJSON()` 开放格式转换 | ✅ Zotero 原生，已有调用点（`notes.ts:461`） | ❌ `buildResult` 从不调用（§10.8） |
| BibTeX 导出 `exportBibtex` | ✅ 手动工具可用（`export.ts:123`） | ❌ 报告不自动生成（§10.4） |
| `EvidenceChain` claim-evidence 双向链接 | ✅ 数据结构完整（`EvidenceChain.ts`） | ❌ 未进 DOCX / 前端无侧边栏（§11.9） |
| `hashClaim()` 稳定哈希 | ✅ 已用于 claimId（`claimIdHash.ts:14`） | ❌ 未升级为文档级 SHA-256 边界（§9.7） |
| Zotero 原生 `data-citation` span 实时渲染 | ✅ `add-citation-to-note` 走这条路 | ❌ `[[itemId:N]]` 不走这条路（§2.6） |

> 跨五个分析的统一修复优先级见文末[统一修复路线图](#roadmap)。

---

## 1. 用户诉求

用户在撰写中文综述时要求 **GB/T 7714**，投稿英文期刊时要求 **APA** —— 插件作为宿主的一部分，必须能：

1. **即时切换 CSL 样式**（无需重启、无需重建数据库）；
2. **切换后文档内所有引用自动重排**，不残留旧格式痕迹。

---

## 2. 已有基础能力盘点

### 2.1 CSL 引擎集成

| 能力 | 文件 | 关键函数 |
|---|---|---|
| 单条引用格式化 | `src/core/citation/CiteManager.ts` | `makeCitation(itemID, style)` |
| 参考文献列表生成 | 同上 | `makeBibliography(itemIDs, style)` |
| 文内引用（author-date / numeric / note） | 同上 | `makeInTextCitation(itemIDs, format)` |
| 预览（同步版本） | 同上 | `previewCitation` / `previewBibliography` |
| 列出可用样式 | 同上 | `getAvailableStyles()` |
| 自定义样式安装 | 同上 | `addCustomStyle(name, cslContent)` / `removeCustomStyle(name)` |
| Fallback（Zotero CSL 不可用时） | 同上 | `formatCitationFallback(item, style)` — 内置 apa / mla / chicago / harvard1 / vancouver / ieee / gb7714-2015 / gb7714-2015-numeric / gb7714-2015-author-date |

### 2.2 模板 → CSL 映射

`src/core/tool/builtin/atomic/format-spec-loader.ts`

| 模板 ID | CSL Style ID |
|---|---|
| `ieee` | `ieee` |
| `apa` | `apa` |
| `springer` | `springer-basic-author-date` |
| `elsevier` | `elsevier-with-titles` |
| `gb-t7714` | `gb7714-2015-numeric` |

### 2.3 数字编号分配 + 参考文献聚合

`src/core/citation/InlineCitationFormatter.ts`

- `assignCitationNumbers(results)` — 按段落首次出现顺序分配 `[1]` `[2]` …；
- `aggregateBibliography(citedItemIds, style)` — 调用 `CiteManager.makeBibliography` 生成 CSL 参考文献块。

### 2.4 AI 辅助写作中的引用检索

`src/core/writing/CitationAdvisor.ts`

- `findInlineCitations(text, { style, ... })` — 分段落语义检索 → 分配数字编号 → 生成 CSL bibliography；
- `suggestCitations(text)` — AI 推荐引用；
- `checkCitations(text, existingCitationIds)` — AI 完整性检查。

### 2.5 格式化审校工作流

`src/core/tool/builtin/workflows.ts` 中的 `format-review` 流程（`workflows.ts:214`），高层可分为 4 个阶段（实现展开为 9 个子步骤，`L238-273`）：

1. **准备**：加载 format spec → 确定 `cslStyleId`；
2. **三轮审校**：依次检查论文元数据、章节格式、引用格式（对应实现的 Pass 1/2/3）；
3. **确认**：用户确认后，用 `generate-bibliography(itemIds, cslStyleId)` 重新生成参考文献；
4. **导出**：导出修正后的 DOCX（`export-formatted-docx`）。

### 2.6 Zotero 原生引用 span（对比基准）

`src/core/tool/builtin/handlers/notes/notes.ts` 第 480 行：

```ts
const formatted = Zotero.EditorInstanceUtilities?.formatCitation({
  citationItems: [{ uris: [uri], itemData }],
  properties,
});
```

这是 **Zotero 原生 CSL 渲染管线**：`data-citation` JSON + CSL 引擎 → 显示文本随当前样式自动变化。Word / LibreOffice 插件中的引用就是走这条路径。

---

## 3. `[[itemId:N]]` 的当前生命周期

```
用户输入                    预处理阶段                    渲染结果
[[itemId:123]]  ──→  <span class="citation-link"
                        data-item-id="123">[123]</span>
```

关键问题：

1. **`[[itemId:N]]` 是 Leadero 自定义的中间表示**，只携带 `itemId`（以及可选的 `page=` / `ann=` 后缀），不携带 CSL 渲染所需的完整 citation JSON（uri、locator、itemData）。
2. **预处理阶段把它展开成了纯静态文本 `[N]`**，绕过了 Zotero 的 CSL 渲染管线。无论 CSL 样式如何切换，显示永远是 `[itemId]`。
3. 与之对比，`add-citation-to-note` 工具插入的是 `<span class="citation" data-citation="{...}">`，由 Zotero 实时渲染——这才是"样式切换自动生效"的正确路径。

---

## 4. 核心缺失（为什么"动态切换 + 自动重排"尚未实现）

### 4.1 没有样式持久化

- **没有** `prefs.setPref("citationStyle", ...)` 或类似机制；
- **没有** note-level / document-level / collection-level 的 `citationStyle` 元数据；
- `style` 只是工具调用时的临时参数，默认写死为 `"apa"`（CiteManager 类内私有属性 `DEFAULT_STYLE`，`CiteManager.ts:54`）。

### 4.2 没有批量重渲染管线

不存在这样一个函数：

```
readAllNotes()
  → 解析所有 [[itemId:...]] 和 data-citation span
  → 按当前样式生成内文标注（numeric / author-date / note）
  → 重新排序 bibliography
  → writeBack()  — 无残留旧格式
```

现有的 `findInlineCitations` 会**重新跑语义搜索**，不是纯重渲染，不适合作为轻量切换操作。

### 4.3 渲染层未接入 CSL 引擎

- `src/react/components/Markdown/preprocess/citations.ts` 把 `[[itemId:N]]` 硬编码为 `[N]`；
- `src/core/export/AcademicDocConverter.ts` 中的 `FORMAT_PRESETS`（ieee / apa / springer / elsevier / gb-t7714）仅控制**文档版式**（字体、页边距、悬挂缩进），不驱动 CSL 参考文献格式化；
- `CiteManager.makeInTextCitation`（支持 author-date / numeric / note）**未接入 markdown 渲染管线**。

### 4.4 `makeInTextCitation` 的能力未被利用

```ts
// CiteManager.ts
makeInTextCitation(itemIDs: number[], format: "author-date" | "numeric" | "note")
```

这个函数已经能根据 CSL 样式输出正确的内文标注文本，但当前没有任何调用方把它集成到文档显示流程中。

---

## 5. 架构层面的根因

```
┌─────────────────────────────────────────────────────────┐
│                    当前架构                              │
│                                                         │
│  [[itemId:N]]  ──→  preprocessCitations()               │
│                       → 硬编码 [N]                       │
│                       → 绕过 CSL 引擎                    │
│                                                         │
│  无 citationStyle 持久化                                 │
│  无 re-render-all-citations 工具                         │
│  渲染层与 CSL 引擎解耦                                   │
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│                    目标架构                              │
│                                                         │
│  note.citationStyle = "gb7714-2015-numeric"             │
│                                                         │
│  [[itemId:N]]  ──→  resolveItem(N)                      │
│                       → CiteManager.makeInTextCitation() │
│                       → 当前样式下的内文标注              │
│                                                         │
│  切换样式 → 触发 reRender() → 全文自动重排               │
└─────────────────────────────────────────────────────────┘
```

---

## 6. 结论

**当前不支持"切换 CSL 样式后文档内所有引用自动重排、不残留旧格式"。**

已有的能力只覆盖了：

- 手动调用 `makeCitation` / `makeBibliography` 时**可按 style 参数**输出正确格式；
- `format-review` 工作流在审校时可以**重新生成 bibliography**；
- Zotero 原生 `data-citation` span **随样式自动变化**（但 Leadero 自有的 `[[itemId:N]]` 不走这条路径）。

要实现用户诉求，至少需要补齐以下模块（按优先级）：

| 优先级 | 缺失模块 | 说明 |
|---|---|---|
| P0 | 文档级 `citationStyle` 持久化 | 存在哪一层（note metadata / prefs / collection）需产品决策 |
| P0 | `[[itemId:N]]` → CSL 渲染管线接入 | 预处理或渲染阶段用 `CiteManager.makeInTextCitation` 替代硬编码 `[N]` |
| P1 | 批量重渲染工具 | 解析现有 note 中所有引用标记 → 按新 style 重写内文标注 + bibliography → 写回 |
| P1 | 样式切换 UI + 触发机制 | 用户在设置中切换样式后自动触发全文档重渲染 |
| P2 | 旧格式残留清理 | 确保重渲染后不遗留手动写入的旧 bibliography 条目 |

---

## 7. 涉及的关键文件索引

| 文件 | 作用 |
|---|---|
| `src/core/citation/CiteManager.ts` | CSL 引擎封装，核心格式化能力所在 |
| `src/core/citation/InlineCitationFormatter.ts` | 数字编号分配 + bibliography 聚合 |
| `src/react/components/Markdown/preprocess/citations.ts` | `[[itemId:N]]` → HTML span，当前硬编码 `[N]` |
| `src/core/tool/builtin/handlers/notes/notes.ts` | `add-citation-to-note`，展示 Zotero 原生 CSL 渲染路径 |
| `src/core/tool/builtin/atomic/format-spec-loader.ts` | 模板 → CSL style ID 映射 |
| `src/core/tool/builtin/workflows.ts` | `format-review` 工作流 |
| `src/core/export/AcademicDocConverter.ts` | DOCX 导出，`FORMAT_PRESETS` 仅控制版式 |
| `src/core/writing/CitationAdvisor.ts` | `findInlineCitations` 等 AI 辅助引用工具 |
| `src/utils/prefs.ts` | 偏好存储，当前无 citationStyle 相关 key |

---

## 8. 跨设备引用未命中问题分析

### 8.1 问题场景

用户在办公室电脑通过插件插入引用并完成证据评分，回家打开笔记本（插件尚未同步 Zotero 索引）：
- 文档内容本身显示正常；
- 但点击引用时，用户感知到"文献未找到"或类似的无响应/失败提示。

要求：
1. 文档内必须内嵌**最小证据包**（至少包含 citekey、标题、URL/DOI、核验时间戳），确保在索引未同步的设备上仍能只读展示证据摘要；
2. 索引同步后应能**自动补全完整元数据**，不破坏文档已有内容。

---

### 8.2 根因 1：文档只存裸 ID，不嵌入任何证据元数据

**代码证据：** `src/react/components/Markdown/preprocess/citations.ts:19-31`

```ts
result = result.replace(
  /\[\[itemId:(\d+)(?::([\w=]+))?\]\]/g,
  (_match, itemId: string, extra: string | undefined) => {
    let dataAttrs = `data-item-id="${itemId}"`;
    // ... 仅附加 page / ann 信息
    return `<span class="citation-link" ${dataAttrs}>[${itemId}]</span>`;
  },
);
```

当前 `[[itemId:123]]` 在文档中展开后只携带 `data-item-id="123"`，**没有** `data-title`、`data-doi`、`data-url`、`data-verified-at` 等字段。

一旦笔记本上的 Zotero 数据库（或插件内存索引）里没有这个 `itemId`，前端就**完全无法还原任何证据摘要信息**。

---

### 8.3 根因 2：引用"找不到"时静默失败

**前端点击处理：** `src/react/components/Markdown/MarkdownRenderer.tsx`（itemId 分支 `116-127`，完整 click handler `111-136`）

```tsx
const itemId = citationLink.getAttribute('data-item-id');
if (itemId) {
  sendToBackend('navigateToPdf', payload);
  return;   // ← 没有错误处理，没有 fallback
}
```

前端只负责把 `data-item-id` 转发给后端，**不处理任何失败情况**。

**后端处理：** `src/bridge/handlers/sharedActions.ts:148-150`

```ts
const item = Zotero.Items.get(itemId);
if (!item) return;   // ← 静默返回，不向用户展示任何提示
```

后端在 `item` 不存在时直接 `return`，**不通知、不报错、不展示 tooltip/popover**。

特别说明：`"文献未找到"` 这个字符串在代码库中 **并不存在**。用户在笔记本上看到的提示，更可能是：
- Zotero 自身在 PDF reader 中跳转失败时的原生提示；
- 或者插件空操作后没有任何视觉反馈，用户自行推断为"未找到"。

---

### 8.4 根因 3：证据笔记在 Zotero 数据库中，不在文档内容里

**代码证据：** `src/core/research/EvidenceNoteBuilder.ts:15-33`

```ts
export function buildNoteHtml(title, source, type, content, ...): string {
  const timestamp = new Date().toISOString().slice(0, 19).replace("T", " ");
  const header = `<h1>${escapedTitle}</h1>` +
    `<p><b>Source:</b> ${escapedSource} | <b>Type:</b> ${escapedType} | <b>Archived:</b> ${timestamp}</p><hr/>`;
  // ...
}
```

证据笔记 HTML 确实包含标题、来源、类型、归档时间戳。但这些笔记作为 **Zotero 独立 note item** 存储在 Zotero 数据库中，**并没有随引用一起内嵌到文档内容里**。

笔记本上索引未同步时，这些证据信息完全不可达。

---

### 8.5 差距总结

| 需求 | 当前状态 | 代码位置 |
|---|---|---|
| 文档内嵌最小证据包（citekey / title / URL / DOI / 核验时间戳） | ❌ 不存在 | `citations.ts:22` 仅生成 `data-item-id` |
| 索引未同步时只读展示证据摘要 | ❌ 点击静默失败 | `sharedActions.ts:150` / `MarkdownRenderer.tsx:125` |
| 索引同步后自动补全完整元数据 | ❌ 无事后补全机制 | — |
| 不破坏文档已有内容 | ⚠️ 不做任何事自然不破坏，但也没有增强 | — |

---

### 8.6 修复方向建议

| 优先级 | 建议 | 说明 |
|---|---|---|
| P0 | `preprocessCitations()` 增加 `data-*` 嵌入能力 | 写入文档时可选携带 `data-title`、`data-doi`、`data-url`、`data-verified-at`，例如 `[[itemId:123|title=xxx|doi=10.xxx|verified=2026-08-12]]` |
| P0 | `MarkdownRenderer` 点击处理增加 fallback | `navigateToPdf` 失败时，读取元素上的 `data-*` 属性，构建 tooltip/popover 展示只读证据摘要 |
| P1 | `PendingRefMatcher` 加入"索引同步后补全"逻辑 | 检测到新 item 导入时，不仅匹配 pending refs，还要扫描文档中的 `[[itemId:N]]` 引用，将完整元数据补写回文档的 `data-*` 属性 |

---

### 8.7 涉及的关键文件索引

| 文件 | 作用 |
|---|---|
| `src/react/components/Markdown/preprocess/citations.ts` | `[[itemId:N]]` → HTML span，当前仅生成 `data-item-id` |
| `src/react/components/Markdown/MarkdownRenderer.tsx` | Markdown 渲染 + `.citation-link` 点击委托处理 |
| `src/bridge/handlers/sharedActions.ts` | `handleNavigateToPdf`，`item` 不存在时静默返回 |
| `src/core/research/EvidenceNoteBuilder.ts` | 证据笔记 HTML 构建（存储在 Zotero DB，不在文档中） |
| `src/core/citation/PendingRefMatcher.ts` | 新 item 导入时的自动匹配（当前仅处理 pending refs） |
| `src/core/verification/CitationVerifier.ts` | 引用验证，`[INVALID]` 标注（当前只在创建时验证） |

---

## 9. 输出可追溯性 / 验证边界问题分析

### 9.1 问题场景

用户完成 Deep Research 后得到一份经过五阶段管线 + 三层验证的报告。随后：

- 用户自己在报告末尾追加了笔记；
- 或另一个 Zotero 插件（如"AI 写作助手"）触发了续写/补全逻辑，在 Leadero 输出后追加了一段带伪造引用的文本。

**用户诉求**：打开文档时，能一眼区分：
1. 哪些段落经过了 Leadero 的证据链校验（已验证区域）；
2. 哪些是后续自由追加的文本（未验证区域）。

这不是安全攻防场景，而是**输出透明度和可追溯性**问题。

---

### 9.2 Leadero 已有的内部校验能力

| 模块 | 文件 | 作用 |
|------|------|------|
| `hashClaim()` | `src/core/research/claimIdHash.ts` | 对 claim 文本做稳定哈希，用作 EvidenceChain 的 `claimId` |
| `AgentVerifier` | `src/core/agent/AgentVerifier.ts` | 三层验证：Citation / Claim-Source / Metadata |
| `verifyCitations()` | `src/core/pipeline/presets/research-task/citation-verification.ts` | R8/R9/P1/R10 四层引用校验 |
| `EvidenceChain` | `src/core/research/EvidenceChain.ts` | claim-evidence 双向链接、矛盾检测 |
| `SourceProvenance` | `src/core/research/SourceProvenance.ts` | primary/secondary/tertiary 来源分层 |

README 明确声明：
> *"If verification flags anything, the problematic content is marked and surfaced as a warning. You always know what is verified and what is not."*

---

### 9.3 当前缺口：验证痕迹在输出阶段被主动清除

**代码证据：** `src/core/pipeline/presets/research-task/result-builder.ts:105-107`

```ts
effectiveContent = (effectiveContent || '')
  .replace(/<!-- claim-evidence-links -->[\s\S]*?<!-- \/claim-evidence-links -->\s*/g, '')
  .replace(/<!-- self-review:\s*\w+\s*-->\s*/g, '');
```

`buildResult()` 在将 `effectiveContent` 写入 Zotero note 之前，**主动 strip 了所有内部验证标记**。

同时，对 `verified-by-harness`、`content-signature`、`trusted-region` 等概念在整个 `src/` 目录下 **grep 结果为 0**；`sha256` 有 2 处命中，但位于 `src/core/embedding/ModelDownloadManager.ts:23,24`（模型下载完整性校验字段），与内容/结果签名无关。因此**不存在任何内容级或结果级的签名方案**。

**结果**：最终输出到前端的 Markdown/HTML 中**不留任何验证边界痕迹**。

---

### 9.4 为什么这是一个真实问题

即便不考虑"其他插件恶意续写"这种极端场景，以下日常情况同样存在：

1. **用户手动追加内容**：用户在 Leadero 报告末尾继续写作，新增段落没有经过任何证据链校验，但视觉上与已验证内容完全混在一起。
2. **多工具协作**：用户先用 Deep Research 生成报告，再用另一个工具（翻译插件、笔记插件）处理同一份笔记，追加的内容同样没有验证标记。
3. **版本回溯困难**：一周后用户回看报告，无法区分"哪些是管线定型时的内容"、"哪些是后续补充"。

核心矛盾：**Leadero 的验证发生在 pipeline 内部，但输出是纯 Markdown，验证状态没有序列化到文档中。**

---

### 9.5 提议方案评估

#### 方案 A：边界哈希标记（内容快照声明）

在 `buildResult()` 定型 `effectiveContent` 之后、写入 note 之前，对整个已验证内容计算 SHA-256，追加到文档末尾：

```html
<!-- leadero-verified-boundary: sha256:<digest> -->
```

**解决什么问题**：
- 给输出一个**可审计的快照边界**；
- 前端、脚本、其他插件均可检测该标记是否存在、是否被篡改；
- 用户可直观看到"从文档开头到这个注释为止，是 Leadero 验证过的内容"。

**实现位置**：`src/core/pipeline/presets/research-task/result-builder.ts`

#### 方案 B：可信区域高亮（视觉区分）

前端 `MarkdownRenderer` 或 `CompletedResearchView` 识别 `<!-- leadero-verified-boundary:... -->`，将标记之前的区域渲染为"已验证区块"（例如浅色背景 + 左侧边框 + 小图标）。

**解决什么问题**：
- 用户**肉眼识别**，无需工具辅助；
- 追加内容（在标记之后）自动保持默认样式，形成视觉对比。

**实现位置**：`src/react/components/Markdown/MarkdownRenderer.tsx` 或 `src/react/components/Research/CompletedResearchView.tsx`

---

### 9.6 粒度选择

| 粒度 | 实现成本 | 效果 |
|------|---------|------|
| **整篇报告一个哈希** | 低（改 `result-builder.ts` 一处） | 用户能判断"文档是否被整体修改过"，但无法定位具体章节 |
| **每章节一个哈希** | 中（需按 `## ` 分割后逐段计算） | 用户能看到"哪几章被改过" |
| **每个 claim 一个哈希** | 高（需借用 `EvidenceChain` + `hashClaim` 基础设施） | 最细粒度，但实现成本和渲染复杂度剧增 |

**建议起步用"整篇报告一个哈希"**，与 `hashClaim()` 现有基础设施对齐，改动最小、收益明确。

---

### 9.7 与现有基础设施的对齐

`src/core/research/claimIdHash.ts` 中已有的 `hashClaim()` 函数提供了稳定哈希能力：

```ts
export function hashClaim(claim: string): string {
  const normalized = (claim ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  let hash1 = 5381, hash2 = 52711;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    hash1 = ((hash1 << 5) + hash1 + c) | 0;
    hash2 = ((hash2 << 5) + hash2 + c) | 0;
  }
  return Math.abs(hash1).toString(36) + '-' + Math.abs(hash2).toString(36);
}
```

该函数目前用于 `EvidenceChain` 的 `claimId` 生成。将其升级为**文档级哈希**（对整个 `effectiveContent` 做 SHA-256，而非 djb2）即可支撑方案 A。

---

### 9.8 结论

**当前 Leadero 生成的报告无法区分"已验证内容"和"后续追加内容"。**

这不是一个功能缺失（verification 本身已存在），而是一个**可追溯性缺失**——验证状态没有序列化到输出文档中。

补齐这个缺口不需要重新实现验证逻辑，只需要在输出边界处增加：
1. **一个哈希注释**（声明快照）；
2. **前端的可视化识别**（高亮已验证区域）。

---

### 9.9 涉及的关键文件索引

| 文件 | 作用 |
|---|---|
| `src/core/pipeline/presets/research-task/result-builder.ts` | 组装最终报告，当前 strip 所有内部标记后输出 |
| `src/core/research/claimIdHash.ts` | 已有稳定哈希函数，可复用为文档级哈希基础 |
| `src/core/research/EvidenceChain.ts` | claim-evidence 双向链接，`serialize()`/`deserialize()` 可用于持久化验证状态 |
| `src/react/components/Markdown/MarkdownRenderer.tsx` | Markdown 渲染入口，可在此处增加边界注释识别 |
| `src/react/components/Research/CompletedResearchView.tsx` | 研究报告展示组件，可在此处增加可信区域高亮 |
| `src/core/agent/AgentVerifier.ts` | 三层验证入口（citation / claim-source / metadata） |
| `src/core/pipeline/presets/research-task/citation-verification.ts` | Deep Research 管线专用 citation 校验 |

---

## 10. 引用与文献库松耦合问题分析

### 10.1 用户诉求

用户的核心担忧是：**插件卸载、换电脑、或 Zotero 库未同步时，文档中的引用全部变成死链**。

具体要求三项能力：

1. **文献库索引支持导出为开放格式**（BibTeX / CSL-JSON / RDF）；
2. **文档内嵌 bibliography**，实现"文档自带证据库"；
3. **相对路径引用**，Git 仓库内迁移时路径不崩。

---

### 10.2 引用元数据实际存储在哪里（核实结果）

**结论：引用元数据没有存在插件私有的 SQLite 文件中。**

| 存储层 | 位置 | 存的内容 | 源码证据 |
|---|---|---|---|
| **证据正文** | Zotero Notes（`new Zotero.Item("note")` + `saveTx()`） | PDF文本、网页内容、搜索结果等证据正文 | `src/core/research/EvidenceNoteBuilder.ts:39-60` |
| **会话检查点** | `ResearchPhaseState.evidenceSerialized`（JSON 字符串） | 证据条目索引 + 去重键 + 搜索查询 | `src/core/research/EvidenceStore.ts:320-338` |
| **运行时索引** | `EvidenceArchiver.entries`（内存 `EvidenceEntry[]`） | 进程内证据条目数组，不落盘 | `src/core/research/EvidenceStore.ts:292` |
| **Brain 知识图谱** | Zotero SQLite 自定义表 `leadero_academic_knowledge` | 概念知识（concept / description / level），**不是引用元数据** | `src/core/brain/BrainKnowledgeStore.ts:48-49` |

`EvidenceStore` 是 facade，内部委托 `EvidenceArchiver`（归档/去重） + `EvidenceNoteBuilder`（HTML + Zotero I/O）完成工作。持久化全部通过 Zotero API 写入 Zotero 自身的 `zotero.sqlite`，插件不持有独立的 `.sqlite` 文件。

---

### 10.3 引用格式的双层结构（诊断核心发现）

当前 `BibliographyEntry` 只有一个 `citation: string` 字段，但它实际上承载了两层**生命周期完全不同**的引用职责：

#### Layer 1：Zotero 运行时导航（Zotero 内阅读和定向所必需）

| 格式 | 位置 | 作用 | 生命周期 |
|---|---|---|---|
| `[[itemId:123]]` | 报告正文 | 插件渲染为可点击 citation span；Zotero 内定向到 item | 绑定 Zotero 运行时 |
| `zotero://select?itemId=123` | `ResearchReport.bibliography[].citation` | Markdown 链接，Zotero 内点击跳转到条目 | 绑定 Zotero 安装 |

**这两层不能删除。** Zotero 源码证实：

- `zotero://select` 是 Zotero 原生协议。`chrome/content/zotero/zoteroPane.js:4947-4956` 专门处理 `zotero:` 链接：
  ```js
  // Handle no-content zotero: URLs (e.g., zotero://select) without opening viewer
  if (uri.startsWith('zotero:')) {
      let nsIURI = Services.io.newURI(uri, null, null);
      let handler = Services.io.getProtocolHandler("zotero").wrappedJSObject;
      let extension = handler.getExtension(nsIURI);
      if (extension.noContent) {
          extension.doAction(nsIURI);
          return;
      }
  }
  ```
- `Zotero.activateStandalone()` 使用 `zotero://select` 唤起 Zotero 窗口（`chrome/content/zotero/xpcom/zotero.js:1998`）。
- `[[itemId:123]]` 在写入 Zotero Note 前被替换为 Zotero 原生 citation span（`src/utils/markdown.ts:215-292`）。在 Zotero 源码中，`Zotero.Utilities.Item.itemToCSLJSON(item)` 被大量用于生成 citation 所需的 `itemData`（`editorInstance.js:521,802,888,1345,1697`；`cite.js:661`）。

#### Layer 2：开放格式书目元数据（当前完全缺失）

| 格式 | 位置 | 作用 | 当前状态 |
|---|---|---|---|
| author / year / journal / doi / url | `BibliographyEntry` 字段 | 生成标准引用，脱离 Zotero 后仍可识别 | **缺失** |
| BibTeX | 导出 | LaTeX 写作、长期存档 | 手动工具有，**报告不自动生成** |
| CSL-JSON | 导出 | Pandoc / 其他 CSL 处理器消费 | **缺失** |
| RDF | 导出 | 语义网 / 知识图谱链接 | **缺失** |
| YAML `bibliography:` | 报告 Markdown 头部 | 单文件自带证据库，Git 迁移不丢 | **缺失** |
| 相对路径引用 | 文档间 cross-reference | Git 仓库内迁移时路径不崩 | **缺失** |

`src/core/research/types.ts:20-28` 的类型定义证明了这一缺失：

```ts
export interface BibliographyEntry {
  itemId?: number;
  noteId?: number;
  citation: string;      // 只有一个格式化字符串，同时承载 Layer 1 和 Layer 2
  type?: string;
  excerpt?: string;
}
```

没有 `author`、`year`、`title`、`doi`、`url`、`bibtex`、`csljson` 等字段。`citation` 字段同时承担了 Zotero 跳转链接和人类可读书目信息——这是结构性的单一字段双职责问题。

---

### 10.4 与三项要求的对照

| 要求 | 当前状态 | 缺口 |
|---|---|---|
| **导出 BibTeX / CSL-JSON / RDF** | BibTeX 手动导出工具存在（`src/core/tool/builtin/handlers/export/export.ts:123-193`），优先使用 `Zotero.QuickCopy.getContentFromItems(items, "biblatex", "bib")`；`Zotero.Utilities.Item.itemToCSLJSON(item)` 工具函数也存在（`notes.ts:461`） | **报告不会自动生成这些格式**；没有 CSL-JSON / RDF 导出器；`buildResult` 不调用任何开放格式生成逻辑 |
| **文档内嵌 YAML `bibliography:`** | 不存在。文献列表只在 `ResearchReport.bibliography`（JSON 字段）和 Zotero Note HTML 中 | 需要在 `effectiveContent` 顶部/尾部追加 YAML front-matter block |
| **相对路径引用** | 不存在。`zotero://select` 是绝对 URI，`[[itemId:N]]` 是全局 ID | 需要 `refs/` 目录或 `.leadero-refs.json` 映射文件做间接层 |

---

### 10.5 `buildResult` 中 bibliography 构建的完整链路

`src/core/pipeline/presets/research-task/result-builder.ts:109-142`：

```ts
const bibliography = evidenceEntries.map((e: any) => {
    if (e.parentItemId) {
      return {
        itemId: e.parentItemId,
        citation: `[${e.title || 'Untitled'}](zotero://select?itemId=${e.parentItemId})`,
        type: e.type,
        excerpt: e.excerpt,
      };
    }
    if (e.type === 'webpage') {
      return {
        noteId: e.noteId,
        citation: `[${e.title || 'Untitled'}](${e.source || ''})`,
        type: e.type,
        excerpt: e.excerpt,
      };
    }
    // ... academic-search / other
});
```

这段代码只做了字段映射，**没有调用任何开放格式生成逻辑**。每个条目的 `citation` 字段要么是 `zotero://` 链接，要么是原始 URL，没有任何结构化书目数据。

---

### 10.6 死链场景的精确描述

用户说的"死链"实际上有两种不同的失效模式：

| 场景 | 失效的表现 | 失效的引用成分 |
|---|---|---|
| **换电脑 / 重装 Zotero** | `zotero://select?itemId=123` 无法跳转 | Layer 1（Zotero URI 协议）失效，因为目标 Zotero 库中不存在该 item |
| **卸载 Leadero 插件** | `[[itemId:123]]` 显示为无意义文本 | Layer 1（插件私有语法）失效，因为替换为 citation span 的渲染管线随插件卸载而消失 |
| **文档放入 GitHub / Notion / VSCode 预览** | 同上，`[[itemId:123]]` 是纯文本 | Layer 1 完全依赖插件运行时 |
| **需要 LaTeX / Pandoc / 其他工具消费引用** | 无法提取 author-year 或生成 reference list | Layer 2 完全缺失 |

**关键点：** Layer 1 的失效是**预期之内**的——`zotero://` 和 `[[itemId:]]` 本就是在 Zotero 运行时内使用的。真正的问题是 Layer 2 从未被生成，导致文档**没有自包含的书目元数据**，一出 Zotero 生态就变成"信息黑洞"。

---

### 10.7 修复方向（保留 Layer 1，补全 Layer 2）

#### 10.7.1 扩展 `BibliographyEntry` 类型

在 `src/core/research/types.ts` 中为 `BibliographyEntry` 新增可选字段：

```ts
export interface BibliographyEntry {
  itemId?: number;
  noteId?: number;
  citation: string;           // Layer 1: 保留，Zotero 内跳转必需
  type?: string;
  excerpt?: string;

  // Layer 2: 开放格式书目元数据（新增）
  author?: string;
  year?: string;
  title?: string;
  journal?: string;
  doi?: string;
  url?: string;
  bibtex?: string;            // 完整 BibTeX entry
  csljson?: Record<string, any>;  // CSL-JSON 对象
}
```

**不删除** `citation` 字段——它在 Zotero 内阅读和定向到 item 是必需的。

#### 10.7.2 在 `buildResult` 中生成开放格式字段

在 `result-builder.ts:111-142` 的 bibliography 构建逻辑中，对每个有 `parentItemId` 的条目：

1. 调用 `Zotero.Utilities.Item.itemToCSLJSON(item)` 获取 CSL-JSON（已有工具函数，Zotero 源码中广泛使用）；
2. 复用 `exportBibtex`（`export.ts:146-186`）的手动生成逻辑，构造 BibTeX entry；
3. 提取 `author`、`year`、`title`、`doi` 等结构化字段。

#### 10.7.3 在报告 Markdown 中追加 YAML `bibliography:` 块

在 `effectiveContent` 顶部追加：

```markdown
---
bibliography:
  - id: 123
    title: "Paper Title"
    author: "Smith, John"
    year: "2023"
    doi: "10.1234/example"
    bibtex: |
      @article{smith2023,
        title = {Paper Title},
        author = {Smith, John},
        year = {2023},
        doi = {10.1234/example}
      }
    csljson:
      type: "article-journal"
      title: "Paper Title"
      author:
        - family: Smith
          given: John
      issued:
        date-parts:
          - - 2023
      DOI: "10.1234/example"
---
```

实现位置：`result-builder.ts` 中 `effectiveContent` 定型后、保存 note 前。

#### 10.7.4 相对路径引用（独立课题，暂不展开）

需要设计一个间接层（如 `refs/<citekey>.json` 或 `.leadero-refs.json` 映射文件），文档内用 `refs/smith2023.json` 而不是 `itemId:123` 定位证据。这是三项要求中最复杂的一个，涉及前端渲染、后端解析、以及 Zotero item 到文件路径的映射约定，建议单独规划。

---

### 10.8 与 Zotero 原生能力的对齐

Zotero 本身已经具备完整的开放格式支持：

| 能力 | Zotero 源码位置 | 说明 |
|---|---|---|
| `itemToCSLJSON(item)` | `editorInstance.js` / `cite.js` 多处使用 | 将 Zotero Item 转为 CSL-JSON，是 Zotero citation 引擎的输入 |
| `itemFromCSLJSON(item, data)` | `editorInstance.js:1291,1385` | 从 CSL-JSON 恢复/更新 Zotero Item |
| `Zotero.QuickCopy.getContentFromItems(items, "biblatex", "bib")` | 用于 BibTeX 导出 | Leadero `exportBibtex` 已调用此 API |
| `Zotero.URI.getItemURI(item)` | `uri.js:147-148` | 生成 `http://zotero.org/users/.../items/ABC123` 格式 URI |
| `zotero://select` 协议 | `zoteroPane.js:4947-4956` / `zotero.js:1998` | Zotero 原生外部协议，处理 select 跳转 |

Leadero 的 `exportBibtex` 和 `itemToCSLJSON` 调用已经验证了这些能力的可用性。缺失的只是**在 `buildResult` 中自动调用它们**，将结果写入 `ResearchReport.bibliography` 和报告 Markdown。

---

### 10.9 结论

**问题存在，但性质是"Layer 2 完全缺失"，不是"Layer 1 错了"。**

- `zotero://` 和 `[[itemId:N]]` 是 Zotero 内阅读和定向所必需的导航设施，**不能删除，只应保留**；
- 当前 `BibliographyEntry` 只有一个 `citation: string` 字段，同时承担了 Zotero 运行时导航和开放格式书目信息的双重职责；
- 开放格式导出工具（BibTeX / CSL-JSON）在 Zotero API 层面已经可用，但 `buildResult` 从未调用它们；
- YAML `bibliography:` 内嵌和相对路径引用尚未实现。

**最小改动路径：** 在 `buildResult` 中为每个 `BibliographyEntry` 生成 `bibtex` / `csljson` / `author` / `year` 等字段，并在 Markdown 报告顶部追加 YAML `bibliography:` 块。这样单文件 Markdown 自带完整证据库，扔到 GitHub 上也完整可用，同时 Zotero 内的 `zotero://` 跳转能力不受影响。

---

### 10.10 涉及的关键文件索引

| 文件 | 作用 |
|---|---|
| `src/core/research/types.ts:20-28` | `BibliographyEntry` 类型定义，当前只含 `citation: string` |
| `src/core/pipeline/presets/research-task/result-builder.ts:109-142` | bibliography 构建，当前只做字段映射，不生成开放格式 |
| `src/core/research/EvidenceStore.ts` | EvidenceStore facade，证据持久化到 Zotero Notes |
| `src/core/research/EvidenceNoteBuilder.ts:39-60` | `saveNote()` 通过 Zotero API 写入 note |
| `src/utils/markdown.ts:35-58, 215-292` | `[[itemId:N]]` 前端渲染 / Zotero Note citation span 转换 |
| `src/core/tool/builtin/handlers/export/export.ts:123-193` | `exportBibtex`，已有 BibTeX 生成逻辑 |
| `src/core/tool/builtin/handlers/notes/notes.ts:461` | `itemToCSLJSON` 调用点 |
| `src/types/zotero.d.ts:409` | `itemToCSLJSON` 类型声明 |
| `src/core/brain/BrainKnowledgeStore.ts` | `leadero_academic_knowledge` 表（概念知识，非引用元数据） |
| `D:/github_code/zotero/chrome/content/zotero/xpcom/uri.js:28-30,147-148,248-249` | Zotero URI 生成（`http://zotero.org/...`） |
| `D:/github_code/zotero/chrome/content/zotero/zoteroPane.js:4947-4956` | Zotero 对 `zotero://` 协议的原生处理 |
| `D:/github_code/zotero/chrome/content/zotero/xpcom/zotero.js:1998` | `activateStandalone` 使用 `zotero://select` |
| `D:/github_code/zotero/chrome/content/zotero/xpcom/editorInstance.js:521,802,888,1345,1697` | Zotero citation 引擎对 `itemToCSLJSON` 的依赖 |
| `D:/github_code/zotero/chrome/content/zotero/xpcom/cite.js:661` | CSL citation 渲染入口 |

---

## 11. DOCX 导出"富文本黑洞"问题分析

### 11.1 问题场景

Word 等富文本宿主会把结构化证据（如"该论断基于 3 篇 RCT，置信度高"）扁平化为无差别加粗文字。

具体表现：

1. `confidence`（0-1 置信度分数）、`warnings`（质量/覆盖/矛盾/风险警告）等结构化元数据在导出为 DOCX 时完全消失；
2. `[[itemId:N]]` 引用标记在 DOCX 中退化为普通文本，失去 Zotero 可点击性；
3. ` ```card ``` ` 结构化卡片（paper / progress / code / error）在 DOCX 中变为代码块，元数据（title / author / DOI）丢失；
4. Paper Anatomy 的 Toulmin 论证、不确定性信号等结构化数据只在 Brain 知识库和 JSON 中可见，DOCX 中完全不可达。

---

### 11.2 链路全景图与断裂点

```
AI Writing Phase (Phase 4)
    ↓ 产出 Markdown（含 [[itemId:N]]、<!-- claim-evidence-links --> 等）
    ↓
result-builder.ts: buildResult()
    ├── verifyCitations() → 3-tier 验证，剔除无效引用
    ├── strip 内部 emission blocks
    ├── noteMarkdownToHtml() → Zotero note HTML（含 citation spans）
    └── return {
          reportContent: string,          // ← 纯 Markdown，传入 DOCX 转换器
          data: { report: ResearchReport } // ← 结构化的 JSON，仅传入前端
        }
    ↓
用户调用 export-docx / export-formatted-docx 工具
    ↓
handlers/export/export.ts:
    ├── exportDocx(args.content)      → MarkdownToDocConverter.convert(content)
    └── exportFormattedDocx(args.content, args.formatSpec)
          → AcademicDocConverter.convert(content, formatSpec)
    ↓
marked.lexer(markdown) → token type switch → docx Paragraph/Table/TextRun
    ↓
Packer.toUint8Array() → .docx 文件
```

**核心断裂点**：`handlers/export.ts` 的函数签名只接收 `args.content`（纯 Markdown string），**完全不接收** `ResearchReport` 结构化对象。所有 `confidence`、`warnings`、`dimensionCoverage`、`hypothesisTree`、`bibliography`、`sourceTiers` 等元数据在 DOCX 生成入口处就被丢弃。

---

### 11.3 DOCX 转换器的扁平化行为

#### 11.3.1 `MarkdownToDocConverter.ts`

**文件**：`src/core/export/MarkdownToDocConverter.ts`

`convert()` 方法（`L51-261`；其中 token 循环 `L59-235`）使用 `marked.lexer(markdown)` 分词后，所有 token 都被 switch-case 扁平化为 `Paragraph` / `TextRun` / `Table`：

| Markdown Token | DOCX 输出 | 是否保留结构化语义 |
|---|---|---|
| `heading` | `Paragraph` + `heading()` 属性 | ❌ 仅视觉层级 |
| `paragraph` | `Paragraph` + `TextRun[]` | ❌ 扁平文本 |
| `code` | `Paragraph` × 行数 + Courier 字体 | ❌ 无语言标注 |
| `list` | `Paragraph` + `bullet` / `numbering` | ❌ 无 list 语义 |
| `table` | `Table` + `TableRow` + `TableCell` | ❌ 无数据语义 |
| `blockquote` | `Paragraph` + 左边框 + 左缩进 | ❌ 仅视觉 |
| `strong` | `TextRun({ bold: true })` | ❌ 仅视觉 |
| `em` | `TextRun({ italics: true })` | ❌ 仅视觉 |
| `link` | `ExternalHyperlink` | ❌ 仅 URL |
| `codespan` | `TextRun` + Courier + 灰色背景 | ❌ 仅视觉 |
| `del/strikethrough` | `TextRun({ strike: true })` | ❌ 仅视觉 |

**完全不处理**：

- `[[itemId:N]]` 引用标记 → 作为普通文本输出；
- `(Author, Year)` 引用 → 作为普通文本；
- ` ```card ... ``` ` 结构化卡片 → 按 `code` token 处理，输出为代码块；
- 任何 HTML comment（`<!-- ... -->`）。

#### 11.3.2 `AcademicDocConverter.ts`

**文件**：`src/core/export/AcademicDocConverter.ts`

相比 `MarkdownToDocConverter`，增加了：

- 5 种格式预设（`ieee` / `apa` / `springer` / `elsevier` / `gb-t7714`）；
- 字体族、CJK 字体、字号、行距、首行缩进、边距；
- 页眉页脚、页码；
- 参考文献悬挂缩进（`hangingIndent`）。

**但同样不存在**：

- Custom XML Part（`w:customXml`）；
- Structured Document Tags（`w:sdt` / Content Controls）；
- OOXML `<w:comment>` / `<w:commentRangeStart>`；
- `<w:bookmark>` 或 `<w:bookmarkStart>`；
- 任何 `data-*` 属性映射。

`buildInlineRuns()`（`L480-632`）是内联格式的处理核心，但没有任何 token 类型可以携带引用元数据或证据语义。

---

### 11.4 导出入口的参数丢弃

**文件**：`src/core/tool/builtin/handlers/export/export.ts`

两个 DOCX 相关 handler：

| Handler | 输入参数 | 调用路径 |
|---|---|---|
| `exportDocx` (L7-25) | `{ content: string; filename?: string }` | `MarkdownToDocConverter.convert(args.content)` |
| `exportFormattedDocx` (L27-52) | `{ content: string; formatSpec?: string; filename?: string }` | `AcademicDocConverter.convert(args.content, args.formatSpec)` |

两个 handler **只接收 `content: string`**。没有参数可以传入：

- `confidence` 分数；
- `warnings` 数组；
- `bibliography` 数组；
- `dimensionCoverage` 对象；
- `hypothesisTree` 对象；
- `evidenceEntries` 数组。

即使前端 / agent 有 `ResearchReport` 对象，也没有管道传给 DOCX 转换器。

对应的工具 schema 定义在 `src/core/tool/builtin/definitions/export.ts`，同样只有 `content` / `formatSpec` / `filename` 三个字段，没有 `includeConfidence` / `embedWarnings` / `bibliography` 等可选参数。

---

### 11.5 Zotero Note HTML 的扁平化 precedent

**文件**：`src/core/research/EvidenceNoteBuilder.ts:15-33`

```ts
export function buildNoteHtml(title, source, type, content, ...): string {
  const header = `<h1>${escapedTitle}</h1>` +
    `<p><b>Source:</b> ${escapedSource} | <b>Type:</b> ${escapedType} | <b>Archived:</b> ${timestamp}</p><hr/>`;
  // ...
}
```

`EvidenceStore.buildEvidenceIndexNote()`（L181-242）同样把 `highConfidence` / `mediumConfidence` / `contradictions` 数组写为扁平 HTML `<ul><li>` 列表。

这些笔记保存在 Zotero 数据库内，用户在 Zotero 中可以看到。但一旦复制到 Word / Notion / 飞书，宿主只会保留加粗样式，**"Source:" / "Type:" / "Archived:" 的字段语义完全丢失**。这是"富文本黑洞"在 Zotero note 层面的同一问题。

---

### 11.6 `noteMarkdownToHtml()` 的结构化能力未被 DOCX 路径消费

**文件**：`src/utils/markdown.ts:303-307`

`noteMarkdownToHtml()`（`markdown.ts:303-307`）生成 Zotero note HTML 时，具备以下结构化能力：

- `[[itemId:123]]` → `<span class="citation" data-citation="...">` + `<div data-citation-items="...">`（Zotero schema v2）；该转换由 note 管线的 `preprocessNoteCitations` / `postProcessCitations`（`markdown.ts:215-292`）完成；
- ` ```card ... ``` ` → `<div class="structured-card paper-card">` 等。

> **归因更正（见附录 B）**：`(Author, Year)` → `<span class="citation-link citation-author-year">` 的转换**不在** `noteMarkdownToHtml` 管线内，而在 `markdownToHtml()` 经 `replaceCitationLinks`（`markdown.ts:49-55`，于 `L61` 调用）完成。note 管线不处理 `(Author, Year)`。

这些能力**仅在 Zotero note 内有效**。DOCX 导出走的是原始 Markdown 路径（`handlers/export.ts` 直接接收 Markdown `content`），**不经过 `noteMarkdownToHtml()`**。因此 `data-citation-items` 等 Zotero 原生结构化元数据**从未有机会进入 DOCX**。

---

### 11.7 结构化元数据清单：存在但未进入 DOCX

按**对 Word 用户价值**排序：

| # | 元数据 | 类型 | 产生位置 | 当前存储位置 |
|---|---|---|---|---|
| 1 | `confidence`（0-1 置信度分数） | `number \| null` | `calculateConfidence()` | `data.report.confidence` |
| 2 | `warnings`（质量 / 覆盖 / 矛盾 / 风险警告） | `string[]` | `buildResult()` 聚合 | `data.report.warnings` |
| 3 | `bibliography`（书目条目） | `Array<{itemId, citation, type, excerpt}>` | `buildResult()` | `data.report.bibliography` |
| 4 | `dimensionCoverage`（维度覆盖雷达数据） | `DimensionCoverageSnapshot` | `checkDimensionCoverage()` | `data.report.dimensionCoverage` |
| 5 | `hypothesisTree`（假设演化树） | `ReportHypothesisTree` | `buildHypothesisSnapshot()` | `data.report.hypothesisTree` |
| 6 | `sourceTiers`（primary / secondary / tertiary 计数） | `{primary, secondary, tertiary}` | `checkDimensionCoverage()` | `data.report.dimensionCoverage.sourceTiers` |
| 7 | `toulminArgCount`（Toulmin 论证计数） | `number` | `linkAllPaperAnatomyLayers()` | `data.report.toulminArgCount` |
| 8 | `uncertaintySignalCount`（不确定性信号计数） | `number` | `linkAllPaperAnatomyLayers()` | `data.report.uncertaintySignalCount` |
| 9 | `evidenceErrors`（链接 / 解析错误） | `string[]` | 各 layer 的错误收集 | `data.report.evidenceErrors` |
| 10 | `EvidenceEntry[]`（证据条目明细） | `Array<EvidenceEntry>` | `EvidenceStore` | `state.evidenceStore.getEntries()` |
| 11 | `ClaimEvidenceLink[]`（主张 - 证据链接） | `Array<ClaimEvidenceLink>` | `EvidenceChain` | `state.mutable._evidenceChain` |
| 12 | `ContradictionRecord[]`（矛盾记录） | `Array<ContradictionRecord>` | `EvidenceChain.detectectContradictions()` | `buildResult()` 内 warning |
| 13 | `[[itemId:N]]` 引用标记的验证状态 | per-citation | `verifyCitations()` | 已从 `checkedContent` 中剔除无效项，但未记录剔除列表 |
| 14 | `CrossSoulReview` 评估 | `overallAssessment` | `review-hooks.ts` | `state.mutable._crossSoulReview` |

---

### 11.8 修复方向（三层协同）

#### 层 1：DOCX 转换器（`src/core/export/`）

需要新增对以下 Markdown 扩展 syntax 的识别与 OOXML 映射：

| Markdown 扩展 | 建议 OOXML 映射 |
|---|---|
| `[[itemId:N]]` | `<w:hyperlink>` 或 `<w:bookmark>` + 可选 `<w:comment>` |
| `(Author, Year)` | 同上 |
| ` ```card ... ``` ` | `<w:sdt>`（Structured Document Tag / Content Control）或至少带 `data-*` 的自定义 XML |
| `<!-- leadero-confidence:0.85 -->` | `<w:customXml>` 或 `<w:comment>` |
| `<!-- leadero-warning:... -->` | `<w:comment>` |
| `<!-- leadero-bibliography:... -->` | `<w:customXml>` |

同时需要在 `Document` 级别添加：

- `docx.CustomXml` — 存储 `ResearchReport` JSON 快照（机器可读）；
- `docx.Comment` — 为每条证据添加批注（"该论断基于 3 篇 RCT，置信度高"）。

#### 层 2：导出入口（`handlers/export/export.ts` + `definitions/export.ts`）

需要扩展工具参数，接受可选的 `ResearchReport` 结构化对象：

```ts
interface ExportDocxOptions {
  content: string;
  filename?: string;
  formatSpec?: string;
  // 新增：结构化元数据嵌入控制
  includeConfidence?: boolean;
  includeWarnings?: "inline" | "appendix" | "none";
  includeBibliography?: boolean;
  bibliographyStyle?: string;
  embedCustomXml?: boolean;   // 嵌入 ResearchReport JSON
  evidenceAnnotations?: Array<{ range: [number, number]; text: string }>;
}
```

#### 层 3：报告组装（`result-builder.ts`）

需要将结构化元数据**序列化回 Markdown 的扩展语法**（供 DOCX 转换器识别），或**直接传给 DOCX 转换器**（绕过 Markdown）。

例如，在 `effectiveContent` 定型后、保存 note 前，插入：

```markdown
<!-- leadero-confidence:0.85 -->
<!-- leadero-warning:[Coverage] Citations cover only 2/8 discovered dimensions -->
<!-- leadero-bibliography:{"itemId":123,"citation":"Smith, 2023","type":"journalArticle","doi":"10.1234/example"} -->
```

或在使用 `exportFormattedDocx` 工具时，直接传入 `data.report` 对象作为附加参数。

---

### 11.9 证据检查模式的接口设计

用户要求的"点击文档中任意论断，侧边栏展开其完整的证据树"功能，其数据基础已经在 `EvidenceChain` 中实现：

| 数据结构 | 字段 | 来源 |
|---|---|---|
| `ClaimEvidenceLink` | `claimId`, `evidenceId`, `relation`（supports / contradicts / qualifies）, `strength`, `source`, `createdAt` | `EvidenceChain.linkClaimToEvidence()` |
| `ClaimConfidence` | `supporting`, `contradicting`, `qualifying`, `netConfidence`, `evidenceCount` | `EvidenceChain.getConfidenceForClaim()` |
| `ContradictionRecord` | `evidenceIdA`, `evidenceIdB`, `type`（direct / medium_conflict）, `description` | `EvidenceChain.detectContradictions()` |

**缺失的是前端交互层和 DOCX 映射层**：

1. 需要一种方式将 Markdown 中的段落 / claim 映射到 `claimId`；
2. 侧边栏组件读取 `EvidenceChain` 数据并按 `claimId` 过滤；
3. DOCX 导出时将这些映射关系写入 `<w:bookmark>` 或 `<w:comment>`，使 Word 中也能建立关联。

---

### 11.10 结论

**当前 Leadero 的 DOCX 导出路径存在系统性的"富文本黑洞"。**

| 场景 | 黑洞表现 | 代码证据 |
|---|---|---|
| 用户把 AI 研究报告导出为 DOCX | confidence、warnings、bibliography、dimensionCoverage 全部消失 | `handlers/export.ts` 只传 `content` 字符串 |
| AI 生成带 `[[itemId:N]]` 的报告，用户导出 DOCX | 引用标记变为普通文本，失去 Zotero 可点击性 | `AcademicDocConverter.buildInlineRuns()` 不识别 `[[itemId:N]]` |
| AI 生成 ` ```card ``` ` 结构化卡片，用户导出 DOCX | 卡片变为代码块，元数据丢失 | `marked.lexer()` 将 card 标为 `code` type |
| Zotero 笔记复制到 Word | `<b>Source:</b>` 等加粗标签保留，但语义丢失 | `EvidenceNoteBuilder.buildNoteHtml()` 使用扁平 HTML |
| 用户看到 `[Coverage] ...` 等警告文本 | 这些警告只存在于 JSON / Zotero note，DOCX 中完全不可见 | `citation-verification.ts` 只输出 warning strings |
| Paper Anatomy 的 Toulmin 论证 / 不确定性信号 | 只在 Brain 知识库和 JSON 中，DOCX 中完全不可达 | `shared-helpers.ts:linkAllPaperAnatomyLayers()` → `ArgumentStore` / `UncertaintyStore` |

修复需要**三层协同**：DOCX 转换器增加 OOXML 结构化映射、导出入口扩展参数接受 `ResearchReport`、报告组装层将元数据序列化回 Markdown 扩展语法或直接传入转换器。

---

### 11.11 涉及的关键文件索引

| 文件 | 作用 |
|---|---|
| `src/core/export/MarkdownToDocConverter.ts` | 基础 Markdown → DOCX 转换器，所有 token 扁平化为 Paragraph / TextRun |
| `src/core/export/AcademicDocConverter.ts` | 学术格式 DOCX 转换器，增加格式预设但无结构化元数据映射 |
| `src/core/tool/builtin/handlers/export/export.ts` | DOCX 导出入口，只接收 `content: string` |
| `src/core/tool/builtin/definitions/export.ts` | 导出工具 schema，无结构化元数据参数 |
| `src/core/pipeline/presets/research-task/result-builder.ts` | 最终报告组装，`data.report` 含完整结构化字段但不传给 DOCX |
| `src/core/pipeline/presets/research-task/citation-verification.ts` | 3-tier 引文验证 + quality gates，输出 warning strings 和 `DimensionCoverageSnapshot` |
| `src/core/research/EvidenceStore.ts` | 证据归档 facade，`buildEvidenceIndexNote()` 写扁平 HTML |
| `src/core/research/EvidenceNoteBuilder.ts` | Zotero note HTML 构建，使用 `<p><b>Source:</b>...` 扁平结构 |
| `src/core/research/EvidenceChain.ts` | Claim-evidence 双向链接，数据结构完整但未接入 DOCX 路径 |
| `src/core/research/SourceProvenance.ts` | primary / secondary / tertiary 来源分层，仅用于内部检查 |
| `src/core/research/types.ts` | `ResearchReport` / `BibliographyEntry` / `DimensionCoverageSnapshot` 等类型定义 |
| `src/utils/markdown.ts` | `noteMarkdownToHtml()` 生成 Zotero 原生 citation span，但 DOCX 路径不经过此函数 |
| `src/core/pipeline/presets/research-task/shared-helpers.ts` | `linkAllPaperAnatomyLayers()` 将 Toulmin / uncertainty 数据写入 Brain，不进入 DOCX |

---

<a id="roadmap"></a>

## 统一修复路线图

> 合并 §1–§11 的所有修复建议，按依赖关系与用户可感知度排序。**P0 是地基**——不解决则 P1/P2 都建立在流沙上。

### P0 — 地基（结构性）

| 来源 | 动作 | 涉及文件 |
|---|---|---|
| §10.7.1 | 扩展 `BibliographyEntry`，新增 Layer 2 字段（author / year / title / doi / url / bibtex / csljson） | `src/core/research/types.ts:20` |
| §6 / §4.3 | `preprocessCitations()` 接入 CSL 引擎，用 `makeInTextCitation` 替代硬编码 `[N]` | `src/react/components/Markdown/preprocess/citations.ts` |
| §9.3 / §10.7.2 | `buildResult()` 生成开放格式字段；停止无差别 strip 验证标记（改为受控输出边界标记） | `result-builder.ts:105` |

### P1 — 用户可感知的核心诉求

| 来源 | 动作 | 涉及文件 |
|---|---|---|
| §6 | 文档级 `citationStyle` 持久化 + 样式切换 UI + 批量重渲染 | `src/utils/prefs.ts`（新增 key） |
| §8.6 | `preprocessCitations` 嵌入最小证据包（`data-title` / `data-doi` / `data-url` / `data-verified-at`） | `citations.ts:19` |
| §11.8 层 2 | 导出入口扩展参数，接收 `ResearchReport`（不再只传 `content`） | `handlers/export/export.ts`、`definitions/export.ts` |
| §10.7.3 | YAML `bibliography:` front-matter 内嵌（单文件自带证据库，Git 迁移不丢） | `result-builder.ts` |
| §9.5 方案 A | 输出边界追加 `<!-- leadero-verified-boundary: sha256:<digest> -->` | `result-builder.ts` |

### P2 — 体验增强

| 来源 | 动作 | 涉及文件 |
|---|---|---|
| §11.8 层 1 | DOCX 转换器增加 OOXML 结构化映射（`<w:sdt>` / `<w:customXml>` / `<w:comment>`） | `MarkdownToDocConverter.ts`、`AcademicDocConverter.ts` |
| §9.5 方案 B / §8.6 | 前端可信区域高亮 + 引用点击失败 fallback tooltip | `MarkdownRenderer.tsx`、`CompletedResearchView.tsx` |
| §8.6 P1 | `PendingRefMatcher` 增加"索引同步后扫描文档、回写 `data-*`"逻辑 | `PendingRefMatcher.ts` |
| §10.7.4 | 相对路径引用（`refs/<citekey>.json` 间接层）—— 文档标注"最复杂，建议单独规划" | 新增 |

---

<a id="audit"></a>

## 附录 B：引用审核勘误

> 2026-08-12 对全文代码引用做了一次全量审核（5 个并行核查 agent，逐条核对文件存在性、符号存在性、行号、行为描述）。共核对约 60 条引用，整体准确率高；以下为修正项与重点确认。

### B.1 已修正的偏差

| 位置 | 原文 | 实际 | 处理 |
|---|---|---|---|
| §9.3 | "`sha256` … grep 结果为 0" | `src/` 内有 2 处命中：`ModelDownloadManager.ts:23,24`（模型下载完整性校验，与内容/结果签名无关） | 措辞已收紧为"无内容/结果级签名方案" |
| §11.6 | 把 `(Author, Year) → citation-author-year` 归于 `noteMarkdownToHtml()` | 该转换实际在 `markdownToHtml()` 经 `replaceCitationLinks`（`markdown.ts:49-55`，`L61` 调用）完成；note 管线用 `preprocessNoteCitations`，不处理 `(Author, Year)` | 已更正归因并加更正注 |
| §2.5 | `format-review` "4 步" | 实现为 9 个子步骤（`workflows.ts:238-273`） | 已改述为 4 阶段 + 注明子步骤数 |
| §8.3 | `MarkdownRenderer.tsx:110-125` | itemId 分支为 `116-127`，完整 handler 为 `111-136` | 已更正行号 |
| §11.3.1 | `convert()` "L51-235" | 完整方法为 `L51-261`；`L59-235` 仅为 token 循环 | 已更正 |
| §11.3.2 | `buildInlineRuns()` "L480-631" | 实际 `L480-632` | 已更正 |
| §4.1 | `CiteManager.DEFAULT_STYLE`（似外部常量） | 为类内 `private readonly DEFAULT_STYLE`（`CiteManager.ts:54`） | 已调整措辞 |

### B.2 重点确认（zero-hit / 存在性断言）

| 断言 | 审核结果 |
|---|---|
| `文献未找到` 在 `src/` 不存在 | ✅ 确认 0 命中（§8.3 的诚实修正成立） |
| `verified-by-harness` / `content-signature` / `trusted-region` 为 0 命中 | ✅ 确认 |
| `leadero-verified-boundary`（§9 提案字符串）尚不存在 | ✅ 确认（属提案） |
| `[[itemId:N]]` 是实际引用语法 | ✅ 确认（80 处命中，规范定义见 `ContextBuilder.ts:205-206`） |
| `FORMAT_PRESETS` 恰为 ieee / apa / springer / elsevier / gb-t7714 五键 | ✅ 确认（`AcademicDocConverter.ts:71-156`） |
| `BibliographyEntry` 无 author / year / title / doi 等字段 | ✅ 确认（`types.ts:20-28`） |
| Zotero 仓库 `editorInstance.js` 在 L521 / 802 / 888 / 1345 / 1697 调用 `itemToCSLJSON` | ✅ 五行全部精确命中 |
| `zoteroPane.js:4947-4956` 处理 `zotero:` 协议、`cite.js:661` 为 CSL 渲染入口 | ✅ 确认 |

> 完整审核明细（含全部 VERIFIED 项的行号与代码引证）保留在分析会话记录中；本附录仅列出与原文有出入或需特别背书的条目。
