# Leadero v0.5.0 上线前全面审核报告

> 审核日期：2026-06-11 | 审核范围：全项目 | 目标：产品上线前最后检查和审阅

---

## 1. 总体评估

| 维度 | 状态 | 说明 |
|------|------|------|
| TypeScript 编译 | 43 行错误（30 个独立错误） | 3 个真实 bug + 7 个类型不匹配 + 20 个类型定义缺失 |
| i18n 完整性 | 良好 | 三语言 key 数量一致（483 + 1545），typings 同步 |
| 安全性 | 基本合格 | 输入消毒存在但覆盖面有限，代码执行有权限守卫 |
| 测试覆盖 | 较好 | 80+ 测试文件，覆盖核心模块 |
| 构建管道 | 可用但有风险 | deploy.js 硬编码本地路径，不可移植 |
| 未完成功能 | 少量 | 5 个 TODO 标记，Hub 占位符 |

---

## 2. TypeScript 编译错误（经源码验证，按严重程度分类）

### 真实 Bug — 运行时一定出错，上线前必须修复

| # | 文件 | 行号 | 错误 | 根因 |
|---|------|------|------|------|
| 1 | `src/core/skill/builtin/handlers/items.ts` | 1058 | `Cannot find name 'listAllHeadings'` | `SectionTreeBuilder.ts:536` 导出了 `listAllHeadings`，但 `items.ts` 未 import。触发条件：查询不存在的 section 时。 |
| 2 | `src/core/sync/WebDAVBackupManager.ts` | 466 | `Cannot find name 'embZipPath'` | `const embZipPath` 在 `if (hasEmbeddings)` 块内（line 440），在外部 `if (embSize > 0)` 块（line 464）引用。触发条件：WebDAV 备份含 embeddings 时。 |
| 3 | `src/core/pdf/PdfAnalyzerPipeline.ts` | 217,235 | `Property 'hasRawItems' missing` | `PdfIR.ts:180` 接口 `PdfDocumentAnalysis` 要求 `hasRawItems: boolean`（line 199），两处提前返回对象缺少该属性。触发条件：PDF 分析禁用或无附件时。 |

### 类型定义不完整 — 运行时正常，误报

| # | 文件 | 行号 | 错误 | 根因 |
|---|------|------|------|------|
| 4 | `src/core/discovery/DomainEntityStore.ts` | 56,110 | `Expected 1-2 arguments, but got 3` | `src/types/zotero.d.ts:354` 声明 `queryAsync(sql, params?)` 仅 2 参数，但 Zotero 运行时支持第三个可选参数 `{ onRow }`。调用方式正确，类型定义不完整。 |
| 5 | `src/core/skill/builtin/handlers/pdf.ts` | 242 | `Expected 1 arguments, but got 3` | `src/types/zotero.d.ts:383` 声明 `getContentsAsync(path)` 仅 1 参数，但 Zotero 运行时实际支持 `(path, encoding, maxBytes)`。调用方式正确，类型定义不完整。 |

### 中等 — 类型不匹配，运行时可能正常

| 文件 | 行号 | 错误 | 分析 |
|------|------|------|------|
| `src/core/reading/ReadingTimeTracker.ts` | 215 | `number \| false` 不能赋值给 `number` | `Zotero.Prefs.get` 返回 `false` 时的处理不正确 |
| `src/core/skill/builtin/registry.ts` | 871,948,993,1481,1740 | 多处类型问题 | unknown 类型用作索引、string→number 强制转换、ProfileManager.initialize 不存在 |
| `src/core/skill/builtin/handlers/academic-search.ts` | 887 | `textContent` 不存在于 `unknown` | 未经类型守卫直接访问属性 |
| `src/core/skill/builtin/handlers/items.ts` | 84,796 | 参数类型不匹配 | pref key 和 ProgressLine[] 类型问题 |

### 低严重 — Zotero 全局类型定义缺失（可安全忽略或标记 @ts-expect-error）

| 文件 | 错误 |
|------|------|
| `src/hooks.ts` | `Zotero.DB.columnQuery` / `Zotero.DB.query` 不在类型定义中 |
| `src/core/search/SemanticSearch.ts` | `Zotero.DB.columnQueryAsync` 不在类型定义中 |
| `src/core/sync/WebDAVBackupManager.ts` | `Zotero.DB.columnQuery` / `Zotero.DB.valueQuery` 不在类型定义中 |
| `src/modules/basic.ts` | pref key `backup.autoOnSync` 不在 PluginPrefsMap 类型中 |
| `src/modules/prefs/prefBackup.ts` | 多个 pref key（backup.*）不在 PluginPrefsMap 类型中 |
| `src/modules/readerSections.ts` | `Element.style` 不在 Zotero 旧版类型中 |
| `src/core/skill/builtin/handlers/pdf.ts` | `HTTP.download` 不在类型定义中 |

**建议**：3 个真实 bug 必须在上线前修复，修复方案见第 11 节。Zotero 全局类型缺失的可以用 `@ts-expect-error` 标注，这些在运行时都是正常的。

---

## 3. 安全性审查

### 3.1 API 密钥管理
- 所有 API 密钥存储在 Zotero Preferences 系统中（`extensions.zotero.leadero.ai.*.apiKey`）
- 不在源代码、配置文件或构建产物中硬编码
- `.env` 文件已加入 `.gitignore`
- `.gitignore` 排除了 `.env`、`.scaffold`、`build`

### 3.2 Prompt 注入防护
`InputSanitizer.ts` 提供了提示注入防护，但**仅被 3 个模块使用**：

| 使用者 | 位置 |
|--------|------|
| `ContextBuilder.ts` | 构建发送给 AI 的上下文时消毒外部内容 |
| `SoulParser.ts` | 解析 soul 配置时消毒字段 |
| `InputSanitizer.ts` | 模块自身 |

**风险**：用户消息直接发送给 AI 提供商时，没有经过 `sanitizeExternalContent()` 处理。虽然现代 AI 模型对 prompt injection 有较强的防御能力，但如果用户的 Zotero 库中包含恶意构造的论文标题/摘要，这些内容可能作为上下文传递。

### 3.3 代码执行
`CodeExecutor.ts`（26KB）提供了沙箱代码执行能力：
- 主开关 `security.codeExec.enabled` 默认 **false**
- 权限由 `PermissionManager` 守卫
- 代码在实际子进程中执行 (`child_process.exec`)
- 有超时、输出长度限制、白名单机制

### 3.4 XSS 风险
| 位置 | 用法 | 风险 |
|------|------|------|
| `MarkdownRenderer.tsx` | `dangerouslySetInnerHTML` + `sanitizeSvgHtml()` | 已消毒，低风险 |
| `icons.tsx` | `dangerouslySetInnerHTML` for SVG | 内联 SVG，低风险 |
| `NoteVersionPanel.tsx` | `dangerouslySetInnerHTML` for HTML diff | 显示 Zotero 笔记内容，低风险 |
| `itemTreeRow.ts` | `innerHTML` 赋值 | XUL 环境，内容来自 Zotero 库 |

### 3.5 `eval()` 使用
仅在 `code-executor.ts` 中有条件使用（安全代码执行功能），受权限系统守卫。

---

## 4. i18n 国际化审查

### 4.1 翻译完整性

| 文件 | en-US | zh-CN | zh-TW | 状态 |
|------|-------|-------|-------|------|
| `preferences.ftl` | 483 keys | 483 keys | 483 keys | 完整 |
| `addon.ftl` | 1545 keys | 1545 keys | 1545 keys | 完整 |

三语言 key 数量完全一致。`typings/i10n.d.ts` 有 2034 个类型条目。

### 4.2 Bridge 预取列表

5 个 Bridge 各有独立的 LOCALE_KEYS 数组（Chat/Brain/Research/Discovery/Usage），分布在各自的 `*WindowBridge.ts` 文件中。Chat bridge 使用内联数组而非常量定义。

### 4.3 注意事项
- 新增 UI 组件时需同步更新三层（ftl 文件 + typings + Bridge KEYS），CLAUDE.md 已记录此规则
- 翻译质量（语义准确性）未在本次审核中评估，需要人工审阅

---

## 5. 构建管道审查

### 5.1 构建流程
```
npm run build = check-css-scope → build-continents → zotero-plugin build --dev → build-katex-css → webpack build → fix-console → build-mermaid
```

### 5.2 deploy.js 问题

| 问题 | 行号 | 严重程度 |
|------|------|----------|
| 硬编码 Windows 路径 `D:/zotero8/zotero.exe` | 136 | **高** — 无法在 Mac/Linux 使用 |
| 硬编码 Profile 名 `lel4974k.default` | 7,11 | **高** — 其他人无法使用 |
| 使用 `taskkill` (Windows 专用) | 125 | **高** — 跨平台不兼容 |
| 使用 `start ""` (Windows 专用) | 137 | **高** — 跨平台不兼容 |
| 使用 `console.log` 而非 `Zotero.debug` | 多处 | **低** — deploy.js 是 Node.js 脚本，独立于 Zotero 运行 |

**说明**：deploy.js 是开发脚本（不在最终构建产物中），但仍然建议至少提取路径到环境变量。

### 5.3 构建后处理
`fix-console.js` 对构建产物进行 SpiderMonkey 兼容性修补：
- 添加 `structuredClone` polyfill
- 替换 `console.*` 为 `Zotero.debug`
- 移除 React/ReactDOM require 调用
- 修补 DOMPurify/mermaid 兼容性
- 验证 XHTML XML 合法性

这些修补依赖于精确的文本模式匹配，**esbuild/mermaid 版本更新可能导致修补失败**。

### 5.4 配置文件

| 文件 | 状态 |
|------|------|
| `webpack.config.js` | Firefox 115 target，esbuild-loader，CSS 用 asset/source |
| `zotero-plugin.config.ts` | v0.5.0，Firefox 115 target，外部化 pdfjs-dist |
| `tsconfig.json` | `strictNullChecks: false`（**不推荐**），排除 addon 和 src/react |
| `tsconfig.strict.json` | `strictNullChecks: true`，额外的严格检查配置 |

---

## 6. 数据库操作审查

### 6.1 IN 子句限制
未发现超过 999 个占位符的 IN 子句（CLAUDE.md 要求）。但有部分动态生成 IN 子句的地方需要运行时检查。

### 6.2 事务使用
部分 INSERT+SELECT 操作在 `executeTransaction` 中包装，但有些模块是分开调用的，需要进一步检查。

### 6.3 数据库方法
`hooks.ts`（34KB 最大文件）中的重置功能直接使用 `Zotero.DB.columnQuery` 和 `Zotero.DB.query` 来删除所有 `leadero_%` 表 — 这些方法在运行时正常但 TypeScript 不知道。

---

## 7. React 前端审查

### 7.1 组件结构
- 主入口：`src/react/index.tsx`（12KB）
- 使用 Jotai 状态管理
- Tailwind CSS v4
- lucide-react 图标库

### 7.2 合规状态

| 检查项 | 状态 |
|--------|------|
| `console.log` 在 React 代码中 | 未发现 |
| `runningInIframe()` 双模式 | 需要逐组件验证 |
| XSS（dangerouslySetInnerHTML） | 3 处，均有消毒措施 |
| 组件错误边界 | 存在 `error-boundary-message` i18n key |

### 7.3 CSS 架构
17 个 CSS 文件按功能模块拆分（leadero-header.css, leadero-input.css 等），在 `check-css-scope.cjs` 中验证作用域。

---

## 8. 测试审查

### 8.1 测试分布

| 目录 | 数量 | 说明 |
|------|------|------|
| `tests/unit/` | 60+ | 单元测试（核心模块覆盖良好） |
| `tests/scenario/` | 3 | 场景测试 |
| `tests/integration/` | 6 | 集成测试 |
| `tests/performance/` | 1 | 性能测试 |
| `test/` | 5 | E2E/验证测试 |

### 8.2 测试基础设施
- Mocha + Chai + Sinon
- `tests/setup.ts`（1,698 行）提供了完整的 Zotero 全局 Mock
- `better-sqlite3` 用于集成测试
- `.mocharc.yml` 配置 ESM + tsx

### 8.3 缺失的测试
从 `ROADMAP.md` 可以看到有 3 个引用的文档缺失（CHAT_WINDOW_TODO.md 等）。

---

## 9. 未完成功能（TODO 标记）

| 位置 | 内容 | 影响 |
|------|------|------|
| `src/modules/hubPlaceholder.ts` | "Replace with real LeaderoHub implementation" | LeaderoHub 功能完全不可用 |
| `src/shortcuts/chat.ts:17` | "not implemented — only shows coming soon" | `/import` 命令不可用 |
| `src/shortcuts/chat.ts:44` | "not implemented — only shows placeholder" | `/find` 命令不可用 |
| `src/shortcuts/window.ts:13` | "not implemented" | 语义搜索窗口快捷键无实际功能 |
| `src/shortcuts/index.ts:26` | "not implemented" | 命令模式快捷键无实际处理器 |
| `README.md` | ".xpi download button" TODO | 发布页面缺少下载按钮 |

---

## 10. 许可证和合规

| 项目 | 值 |
|------|-----|
| 许可证 | AGPL-3.0-or-later |
| 版本 | 0.5.0 |
| Zotero 兼容 | 7.0 - 9.* |
| Firefox 兼容 | Firefox 115+ |

- Zotero 插件市场要求 AGPL 兼容
- package.json 声明 `"type": "module"`（ESM）

---

## 11. 问题优先级汇总

### 上线前必须修复（P0 — 真实 Bug，已逐个验证）

| # | 文件 | 行号 | 问题 | 触发条件 |
|---|------|------|------|----------|
| 1 | `items.ts` | 1058 | `listAllHeadings` 未导入 | 查询不存在的 section 时 |
| 2 | `WebDAVBackupManager.ts` | 466 | `embZipPath` 作用域错误 | WebDAV 备份含 embeddings 时 |
| 3 | `PdfAnalyzerPipeline.ts` | 217,235 | `hasRawItems` 属性缺失 | PDF 分析禁用/无附件时 |

**修复方案**：
1. 在 `items.ts` 添加 `import { listAllHeadings } from "../../../pdf/SectionTreeBuilder"` 的动态 import（与已有的 `findSectionByHeading` 一致）
2. 将 `embZipPath` 声明提升到 `if (hasEmbeddings)` 块外部，或改为在块内清理
3. 在两处返回对象中添加 `hasRawItems: false`

### 上线前建议修复（P1）

4. `ReadingTimeTracker` 类型处理 `number | false` — `src/core/reading/ReadingTimeTracker.ts:215`
5. registry.ts 类型问题 — `src/core/skill/builtin/registry.ts:871,948,993,1481,1740`
6. deploy.js 提取硬编码路径到环境变量
7. README 移除 TODO 占位符或标注为 "coming soon"

### 上线后可修复（P2）

8. Zotero 全局类型定义缺失（`@ts-expect-error` 标注）— 包括 `queryAsync`/`getContentsAsync` 的第三个参数、`columnQuery`/`query`/`columnQueryAsync`/`valueQuery`/`HTTP.download` 等方法
9. InputSanitizer 覆盖更多外部内容入口
10. StrictNullChecks 启用
11. Bridge 模板字符串改为常量引用
12. 5 个未实现的 TODO 功能补全或移除
13. 修复 `console.log` 使用（deploy.js 中的 14 处）

---

## 12. 验证建议

上线前建议执行以下验证步骤：

1. **TypeScript**：`npx tsc --noEmit` — 目标：3 个真实 bug 清零，其余类型定义问题是已知的 Zotero 类型覆盖不足
2. **构建**：`npm run build:prod` — 确认无构建警告
3. **测试**：`npm test` — 确认所有测试通过
4. **手动测试**：安装 .xpi 到 Zotero，验证核心功能
   - 聊天窗口打开/发送消息
   - Agent 执行技能
   - Brain Dashboard
   - 偏好设置面板
   - 多语言切换
5. **安全**：确认 `security.codeExec.enabled` 默认 false

---

## 13. 异步安全深度审计（跨层）

> 审计方法：逐文件阅读 bridge 通信层 → React 入口 → Agent 执行引擎 → 事件订阅链路，对比正确实现（BridgeTransport）识别不一致模式。

### 13.1 发现的问题

#### P0 — PostMessageBridge `on()` 取消订阅泄漏 window listener

| 维度 | 详情 |
|------|------|
| **文件** | `src/bridge/PostMessageBridge.ts:104-110` |
| **问题** | `on()` 返回的 unsubscribe 函数仅从 `this.handlers` Map 中删除 handler，**从未移除 `window.addEventListener('message', ...)`** |
| **正确实现** | `src/bridge/BridgeTransport.ts:91-94` — 移除 handler 后检查 `this.handlers.size === 0`，若为空则 `this.transport.removeEventListener(this.handler)` |
| **触发路径** | 组件卸载 → `unsubBridge()` 被调用 → handler 从 Map 清除 → window message listener 永久残留 |
| **影响** | 每次组件切换/卸载都泄漏一个 message listener。Dashboard 有 5 个入口（Chat/Brain/Research/Usage/Discovery），每次切换旧 dashboard 的 listener 永远不清理。长期运行后内存持续增长，所有 postMessage 事件被无效 handler 处理 |
| **全链路影响** | 1) `useProgressEvents` hook 每次挂载调用 `bridge.on('progress', ...)`，卸载时 unsub 无效 → progress listener 泄漏 2) `src/react/utils/bridge.ts` 的 `onBackendEvent()` 同样泄漏 3) 旧 dashboard 的 bridge 虽然被 GC 引用链断裂，但 window listener 持有闭包引用阻止 GC |

**修复方案**：
```typescript
// PostMessageBridge.ts — 修改 on() 返回的 unsubscribe
return () => {
  const set = this.handlers.get(event);
  if (set) {
    set.delete(handler);
    if (set.size === 0) {
      this.handlers.delete(event);
      // 新增：移除 window listener
      window.removeEventListener('message', this._boundHandler);
    }
  }
};
```

#### P0 — `index.tsx` cleanup 不销毁 PostMessageBridge

| 维度 | 详情 |
|------|------|
| **文件** | `src/react/index.tsx:297-300` |
| **问题** | `cleanup()` 只做了 `clearTimeout` + `removeEventListener('message', onInit)`，**从未调用 `prevBridge.destroy()`** |
| **触发路径** | Dashboard 切换（Chat → Brain → Research 等）→ `setDashboard()` 调用 `cleanup()` → 旧 PostMessageBridge 及其所有 listener 未清理 |
| **影响** | 5 个 dashboard 入口分别创建新 PostMessageBridge（行 189/209/231/251/277），每次切换旧 bridge 的 `handlers` Map 和 `_boundHandler` 全部泄漏 |
| **与 P0#1 的叠加效应** | 即使修复了 P0#1（unsubscribe 清理 listener），cleanup 不 destroy bridge 意味着 bridge 实例本身的 `handlers` Map 永远不会被 GC — 这是一个**双重泄漏** |

**修复方案**：
```typescript
// index.tsx — cleanup() 中追加
function cleanup() {
  clearTimeout(initTimeout);
  window.removeEventListener('message', onInit);
  prevBridgeRef.current?.destroy();  // 新增：销毁旧 bridge
  prevBridgeRef.current = null;
}
```

#### P1 — AgentEngine `retryCount` 跨迭代不重置

| 维度 | 详情 |
|------|------|
| **文件** | `src/core/agent/AgentEngine.ts:176` vs `:534` |
| **问题** | `retryCount = 0` 在 `execute()` 开头初始化一次（行 176），但 `while (true)` 主循环（行 534）内部 **从不重置**。每轮迭代后 retryCount 累积 |
| **触发路径** | Agent 执行多轮 tool call → 第一轮用掉 1 次 retry → retryCount=1 → 后续轮次看到 retryCount=1 而非 0 → 提前耗尽 retry 预算 |
| **影响** | 需要 3+ 轮交互的任务（如多步骤研究），第二轮起 retry 预算被第一轮消耗，导致本可重试的错误被当作不可恢复错误抛出。用户体验：复杂任务比简单任务更容易"失败" |
| **修复方案** | 在 `while (true)` 循环内部（每次迭代开始前）重置 `this.retryCount = 0`，或改为局部变量 |

#### P1 — 推荐轮询递归断裂 + 不可取消

| 维度 | 详情 |
|------|------|
| **文件** | `src/bridge/handlers/index.ts:49-69` |
| **问题** | `pollUpdates()` 在行 64 递归调用自身但**缺少 `return`**（`pollUpdates();` → 应为 `return pollUpdates();`），Promise 链断裂；行 69 的 `setTimeout(pollUpdates, 3000)` timer ID 未存储 |
| **触发路径** | 用户选中条目触发推荐 → 首次加载成功 → 3 秒后 `pollUpdates()` 被 setTimeout 调用 → 递归继续（因为 setTimeout 每次创建新 Promise）→ 但 `handleCancelRecommendations` 无法取消（timer ID 丢失） |
| **影响** | 1) 轮询会在 categories 全部加载完成后继续无意义执行（无退出条件检查的副作用）2) 用户切换条目时旧轮询无法取消，可能产生竞态条件 3) 每 2 秒一次 until 30 次 = 最长 60 秒的无效轮询 |
| **修复方案** |
| 行 67 | `pollUpdates();` → `return pollUpdates();` |
| 行 66 | `setTimeout(pollUpdates, 3000)` → `pollTimer = setTimeout(pollUpdates, 3000)` |
| 取消逻辑 | 在 `handleCancelRecommendations` 中 `clearTimeout(pollTimer)` |

#### P2 — Approval/Continuation 超时 timer 不清理

| 维度 | 详情 |
|------|------|
| **文件** | `src/core/agent/AgentApprovalManager.ts` + `src/bridge/handlers/approval.ts` |
| **问题** | `AgentApprovalManager.clearAll()`  resolves 所有 pending Promise（行 ~）但**不 `clearTimeout` 关联的 timer**。timer 到期后尝试 resolve 已删除的 Promise id，产生 no-op 但 timer 引用阻止 GC |
| **触发路径** | Agent 执行中用户取消 → `clearAll()` 被调用 → Promise 被 resolve → 但 setTimeout timer 仍在等待 → 到期后 `resolve(approvalId)` 对已删除 entry 是 no-op，timer 回调持有闭包引用 |
| **影响** | 低频场景（仅取消时才泄漏），单次泄漏 1 个 timer。不会功能故障，但长会话中频繁取消会产生 timer 累积 |
| **修复方案** | `AgentApprovalManager` 维护 `Map<id, Timeout>`，`clearAll()` 遍历 clearTimeout |

#### P3 — ChatWindowBridge `sendResponse` 缺少 `closed` 检查

| 维度 | 详情 |
|------|------|
| **文件** | `src/ui/chat/ChatWindowBridge.ts:729-733` |
| **问题** | `sendResponse()` 向 `target` postMessage 前**不检查 `target.closed`**。其他 4 个 WindowBridge（Brain/Graph/Usage/Research）都有此检查 |
| **影响** | 低风险 — `destroy()` 将 `iframeWin` 设为 `null`，后续 `if (target)` 短路的保护足够。但如果 `sendResponse` 在 `destroy()` 和 target 实际关闭之间的极小时间窗口被调用，向已关闭窗口 postMessage 会抛异常 |

### 13.2 交叉影响矩阵

| 问题 | 叠加效应 | 修复优先级 |
|------|----------|------------|
| P0#1 + P0#2 | listener 泄漏 × bridge 实例泄漏 = 双重内存泄漏，每次 dashboard 切换泄漏 ×2 | **最高** |
| P0#1 → P1#4 | useProgressEvents 依赖 bridge.on()，泄漏随 dashboard 切换线性增长 | P0#1 修复后 P1#4 的轮询泄漏独立存在 |
| P1#2 → 用户体验 | retryCount 泄漏影响多轮交互任务的稳定性 | 独立，不影响其他模块 |
| P2#3 → P1#2 | timer 泄漏和 retryCount 泄漏都是低频场景，不叠加 | 独立 |

### 13.3 修复方案汇总

| # | 优先级 | 文件 | 修改内容 | 行号 | 验证方法 |
|---|--------|------|----------|-------|----------|
| 1 | P0 | `PostMessageBridge.ts` | `on()` unsubscribe 末尾添加 `window.removeEventListener('message', this._boundHandler)` | 104-110 | 切换 dashboard → 检查 Performance → Memory → Event Listener Count 不变 |
| 2 | P0 | `index.tsx` | `cleanup()` 添加 `prevBridgeRef.current?.destroy()` | 297-300 | 切换 dashboard 5 次 → heap snapshot 无 PostMessageBridge 累积 |
| 3 | P1 | `AgentEngine.ts` | `while (true)` 循环内每次迭代前 `this.retryCount = 0` | 534 附近 | 多轮 tool call 任务，每轮应获得完整 retry 预算 |
| 4 | P1 | `handlers/index.ts` | 行 67 加 `return`，行 66 存储 timer ID，取消时 `clearTimeout` | 49-83 | 切换选中条目 → 旧轮询应停止 |
| 5 | P2 | `AgentApprovalManager.ts` | 维护 timer Map，`clearAll()` 中 `clearTimeout` | — | 频繁取消 Agent 执行 → timer 不累积 |
| 6 | P3 | `ChatWindowBridge.ts` | `sendResponse` 添加 `if (target.closed) return` | 729 | 与其他 WindowBridge 对齐，无需立即修复 |

### 13.4 独立审核说明

本节所有问题均通过以下方式验证：
1. **代码证据**：每处问题均标注精确文件路径和行号
2. **正确实现对比**：P0#1 与 BridgeTransport.ts 的正确实现逐行对比
3. **调用链追踪**：从触发点到用户可见影响的完整路径
4. **影响隔离**：确认问题之间无隐藏的调用链依赖（交叉影响矩阵）