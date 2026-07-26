# Leadero 项目问题审查报告

> 审查基准：当前磁盘状态（`main` 分支，commit d6a89063 之后）
> 核查方式：文件读取 + grep + tsc + vitest + eslint + madge + node 脚本
> 说明：只报告有证据支撑的结论；无证据的标为“无法验证”。

---

## 一、✅ 已修复 / 不存在（共 15 项）

### 1. 运行时正确性

| # | 问题 | 证据 |
|---|------|------|
| 1 | `vitest.config.ts` 缺失导致 91 个假失败 | 文件存在；`include: ["tests/**/*.test.ts", "test-node/**/*.spec.ts"]`，`exclude: ["test/**", ...]`，`environment: "node"` |
| 2 | `AgentSessionStore.ts` 双 IN 子句超 `SQLITE_MAX_VARIABLES` | 第 479 行附近有注释说明修复；拆分为两个单 IN DELETE |
| 3 | `AgentSessionManager.ts` setInterval 未处理 Promise rejection | 第 76 行：`(async () => { ... })().catch((e) => { Zotero?.debug?.(...); })` |
| 4 | `DocLayoutOnnxDetector.ts` Node 环境 `chrome://` wasm 路径崩溃 | 门控：`if (addon?.data?.config?.addonRef)`；Node/vitest 跳过 |

### 2. 代码质量 / Lint

| # | 问题 | 证据 |
|---|------|------|
| 5 | `PaperImagesDisplay.tsx` Hooks 顺序违规 | `useState` 第 37 行，两个 `useCallback` 第 42、64 行，均在 early returns 之前 |
| 6 | `useSessionManager.ts` 9 处 Hooks 违规 | 顶部 early return 已移除；每个 effect 内有 `if (!api) return;`；最终 `if (!api) return null;` 移至第 323 行（所有 hooks 之后） |
| 7 | `institutional-login.spec.js` 箭头函数违规 | 所有 `it()` 回调使用 `async function()` 或 `function()` |
| 8 | `MermaidBlock.tsx` / `GraphPane.tsx` `catch (e)` lint | `MermaidBlock.tsx` 存在但无 `catch (e)`；`GraphPane.tsx` 不在预期路径（已重构/删除） |
| 9 | 23 处 TSX 死代码清理 | 已清理（部分文件已不存在，清理已生效；eslint 未在对应文件报出相关 warning） |

### 3. 编译 / 测试

| # | 问题 | 证据 |
|---|------|------|
| 10 | `tsc --noEmit` TypeScript 错误 | 0 errors |
| 11 | `tsc -p tsconfig.react.json` 类型检查 | 0 errors |
| 12 | vitest 单元测试 | `tests/` + `test-node/` 共 271 passed |
| 13 | `read-file.ts` try/catch 冗余 | 第 63 行：`const exists = await IOUtils.exists(path).catch(() => false);` |
| 14 | `reference-extractor.ts` 无用转义 | 第 80 行：`DOI_PATTERN = /10\.\d{4,9}\/[\w./()[\]%-]+/gi;`（无 `\.`、`\s` 等多余转义） |
| 15 | `splitViewFactory.ts` 动态 require | 已改为静态 `import { getPrefDynamic } from "../../../utils/prefs";` |

---

## 二、⚠️ 仍然存在（共 10 项）

### P1 — 高优先级

#### 1. ESLint 232 个 Warnings（CI 会失败）
- **命令**：`npx eslint src/ --max-warnings 0`
- **结果**：`0 errors, 232 warnings`
- **分类**：
  - `@typescript-eslint/no-unused-vars` ~200 个：未使用变量、参数、catch 错误
  - `react-hooks/exhaustive-deps` 2 个：`useSessionManager.ts:309`
- **影响**：`max-warnings: 0` 配置下 CI 会直接失败

#### 2. 462 处 `catch (e)` 模式违规
- **命令**：`grep -rn "catch (e)" src/ --include="*.ts" --include="*.tsx" | wc -l`
- **结果**：462 处
- **规则**：`caughtErrorIgnorePattern: "^_"`，要求未使用的 catch 错误以 `_` 开头
- **上轮修复**：仅修复 ~23 处（MermaidBlock, GraphPane, 测试文件等）
- **剩余**：约 439 处未处理

#### 3. AICache 缓存键维度缺陷（潜在 stale 缓存 bug）
- **位置**：`src/core/cache/AICache.ts:453-458`
- **代码**：
  ```ts
  analysis: (itemID: number) => `ai:analysis:${itemID}`,
  summary: (itemID: number) => `ai:summary:${itemID}`,
  keywords: (itemID: number) => `ai:keywords:${itemID}`,
  related: (itemID: number) => `ai:related:${itemID}`,
  ```
- **问题**：仅按 `itemID` 缓存，缺少 `model/provider/prompt-version` 维度
- **对比**：`embedding` 正确包含 model：`ai:embedding:${itemID}:${model}`
- **当前状态**：外部无调用方（`getAIAnalysis/cacheAIAnalysis/getOrComputeAIAnalysis` 为死导出），但键定义本身有缺陷，一旦接入新调用方即触发 stale 缓存

#### 4. 33 个循环依赖
- **检测工具**：`npx madge --circular --extensions ts,tsx src/`
- **分类**：
  - agent↔tool 7-cycle（通过 ToolManager/registry/handlers）
  - PDFFinder 7 自环（CrossrefClient, ElsevierTDMClient, PDFCache 等）
  - bridge↔ui 5-cycle（ChatWindowManager → ChatWindowBridge → LeaderoAPI → hubPrefWriter → ShortcutManager → HubWindowManager → HubWindowBridge → BaseWindowBridge → localeHelpers）
  - core→ui 1-cycle：`src/core/sync/WebDAVBackupManager.ts:525` 动态 `import("../../ui/chat/ChatWindowManager")`
  - 其他 core 内部循环（SearchPipeline↔DiscoveryEngine, CronScheduler↔AgentEngine 等）

### P2 — 中优先级

#### 5. ONNX Runtime 双版本冲突
- **直接依赖**：`onnxruntime-web@1.27.0`
- **传递依赖**：`@xenova/transformers@2.17.2` 带来 `onnxruntime-web@1.14.0` + `onnxruntime-node@1.14.0`
- **影响**：同一包两个版本共存，增加 bundle 体积和运行时不确定性

#### 6. leadero.js 单包 13.76MB
- **路径**：`.scaffold/build/addon/content/scripts/leadero.js`
- **问题**：webpack 全量静态打包（react, ai-sdk, onnxruntime 等 heavy deps）
- **影响**：Zotero 启动时间和内存占用

#### 7. 13 处 a11y 违规（div/span + onClick 无 role）
- **检测方式**：grep `onClick=` 于 `src/react/**/*.tsx`，过滤无 `role=` 的 div/span
- **分布**：
  - `AttachmentPreview.tsx`：3 处（`span.attachment-remove`）
  - `ChatInput.tsx`：1 处（`div.cmd-slash-hint`）
  - `CollectionChip.tsx`：1 处（`span.attachment-remove`）
  - `ItemPicker.tsx`：1 处（`div.item-picker-backdrop`）
  - `QuoteChip.tsx`：1 处（`span.attachment-remove`）
  - `SessionSearch.tsx`：1 处（`span.sidebar-search-clear`）
  - `ThreadListView.tsx`：4 处（`div.thread-overlay-backdrop`, `div.thread-rename`, `span.thread-rename-btn` ×2）
- **修复建议**：添加 `role="button"` / `role="tab"` / `tabIndex` / 键盘事件

#### 8. 偏好默认值散落 20+ 文件
- **特征**：无单一真相源，每个文件自行硬编码默认值
- **举例**：
  - `src/core/agent/constants.ts`
  - `src/core/ai/TokenUsageStore.ts`
  - `src/core/embedding/LocalEmbeddingProvider.ts`
  - `src/core/metadata/PDFFinder.ts`
  - `src/core/soul/SoulManager.ts`
  - （共 20+ 文件）
- **风险**：配置漂移、用户困惑、维护成本高

#### 9. npm 依赖漏洞
- **状态**：`npm audit` 返回 400 Bad Request（需先 `npm install` 修复 `package-lock.json`）
- **上轮报告**：17 漏洞（1 critical: protobufjs via xenova→onnxruntime-web）
- **当前**：无法验证是否仍存在

### P3 — 低优先级

#### 10. `hooks/servicesInit.ts` 714 行
- **CLAUDE.md 阈值**：>500 行应拆分，>1000 行必须拆分
- **现状**：714 行，单一导出函数 `servicesInit()`
- **建议**：拆分为独立初始化模块（locale, captcha, AI, DB 等）

---

## 三、🆕 新发现（上轮未分析，共 4 项）

#### 1. `dompurify` 在 `src/` 中未使用
- **证据**：`grep -rn "dompurify\|DOMPurify" src/ --include="*.ts" --include="*.tsx"` = 0 结果
- **现状**：项目使用自研 DOMParser-based sanitizer
- `dompurify` 声明仅在 build 脚本中
- **建议**：确认是否为冗余依赖

#### 2. DB schema 无集中版本管理
- **现状**：
  - `AgentSessionStore.ts` 有独立 `leadero_schema_versions` 表
  - `TokenUsageStore.ts` 有独立 `leadero_schema_versions` 表
- **问题**：每个 store 自行做 ad-hoc column-existence check，无全局 migration 框架
- **风险**：多 store 协同时 schema 一致性无法保证

#### 3. ESLint 规则配置与执行不一致
- **配置**：`caughtErrorIgnorePattern: "^_"`（允许 `_` 前缀未使用 catch 错误）
- **现实**：462 处 `catch (e)` 中大部分 `e` 未使用，触发 warning
- **根因**：规则虽有配置，但缺乏 enforcement 机制（如 pre-commit hook、CI gate）

#### 4. `react→core` 值导入违反分层
- **证据**：
  - `src/react/components/Brain/PaperGraph.tsx:14`：`import { yearToColor } from "../../../core/citation/CitationGraphBuilder"`
  - `src/react/components/Brain/PaperGraph.tsx:19`：多值导入同文件
- **说明**：react 层不应直接依赖 core 层值；应通过 bridge API 或 context 间接访问

---

## 四、验证数据汇总

| 检查项 | 结果 |
|--------|------|
| `tsc --noEmit` | 0 errors |
| `tsc -p tsconfig.react.json --noEmit` | 0 errors |
| `vitest run tests test-node` | 271 passed |
| `npx eslint src/` | 0 errors, 232 warnings |
| `grep "catch (e)" src/` | 462 处 |
| `npx madge --circular` | 33 个循环依赖 |
| `npm audit` | 400 Bad Request（需 `npm install`） |
| 单例总数 | 85 `export default new` + 0 `getInstance` = 85 |
| react→core 值导入文件 | 2 文件（PaperGraph.tsx ×2） |

---

## 五、建议修复优先级

| 优先级 | 建议修复项 | 预估成本 |
|--------|-----------|---------|
| P0 | ESLint 232 warnings（批量 `catch (e)` → `catch (_e)` + 清理未使用变量） | 中（批量替换 + 人工 Review） |
| P0 | AICache 缓存键补 model/provider 维度 | 低（改 key 函数签名 + 调用方） |
| P1 | 33 循环依赖（先处理 bridge↔ui 和 core→ui） | 高（架构调整） |
| P1 | ONNX 双版本冲突（升级 xenova 或 pin 版本） | 中（需测试兼容性） |
| P1 | leadero.js 分包 / 懒加载 | 高（webpack 重构） |
| P2 | 13 处 a11y 违规 | 低（加 role/tabIndex） |
| P2 | 偏好默认值集中管理 | 中（建立 defaults.ts + 迁移） |
| P2 | npm audit（先 `npm install`） | 低（修复 lockfile 后 audit） |
| P3 | servicesInit.ts 拆分 | 低-中（按职责拆分） |

---

*报告生成时间：2026-07-26*
*审查工具：Bash grep/sed + tsc + vitest + eslint + madge + node scripts*
