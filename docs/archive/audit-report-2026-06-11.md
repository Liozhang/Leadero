# Leadero v0.5.0 上线前审核报告

> 生成日期：2026-06-11
> 审核范围：全部 `src/` 核心代码（30+ 文件深度阅读 + 全量模式扫描）

---

## 一、严重问题（P0 — 必须修复）

### 1. 版本号硬编码 "0.1.0" — 45 处 / 15 文件

**影响**：所有 HTTP 请求的 `X-Leadero-Version` 头部、MCP 客户端版本、Crossref/PubMed/MinerU 客户端标识均发送硬编码的 `"0.1.0"`。构建系统通过 `define: { buildVersion: pkg.version }` 注入了正确的版本号，但源代码中从未引用它。

**实际分布**：

- `src/utils/httpHeaders.ts`：唯一集中定义处（7 个文件正确 import 它）
- **14 个文件有内联硬编码**，绕过集中定义：

| 文件 | 出现次数 |
|------|---------|
| `core/search/ProviderHealthChecker.ts` | 10 |
| `core/skill/builtin/handlers/academic-search.ts` | 13 |
| `core/auth/CodexAuth.ts` | 4 |
| `core/auth/CopilotAuth.ts` | 4 |
| `core/ai/AIProviderRegistry.ts` | 1 |
| `core/ai/EmbeddingsManager.ts` | 1 |
| `core/metadata/CrossrefClient.ts` | 1 |
| `core/metadata/MetadataExtractor.ts` | 2 |
| `core/metadata/PubMedCentralClient.ts` | 1 |
| `core/pdf/MinerUClient.ts` | 2 |
| `core/search/scoring/web-content-fetcher.ts` | 1 |
| `core/skill/builtin/atomic/paper-quality-scorer.ts` | 2 |
| `core/skill/builtin/feedSkills.ts` | 1 |
| `core/skill/builtin/handlers/items.ts` | 2 |

**根因**：`buildVersion` 在构建时被 define 注入，但源码中零引用——esbuild 的 define 只替换已存在的标识符，不创建新变量。

**修复方案**：
1. 在 `src/utils/httpHeaders.ts` 中使用 `buildVersion` 常量（由构建系统注入）
2. 将 14 个文件的内联硬编码改为 `import { LEADERO_HTTP_HEADERS } from '...'`

---

### 2. `_dom.ts` setHtmlContent 无 HTML 净化 — XSS 入口

**位置**：`src/modules/_dom.ts:18-37`

**问题**：`setHtmlContent()` 使用 DOMParser 解析 HTML 后直接注入 XUL 容器，不做任何净化。函数签名接受任意 `html: string`，是一个公开的 XSS 入口。

```typescript
export function setHtmlContent(container: HTMLElement, html: string): void {
  // ... DOMParser 解析后直接注入，无净化
}
```

**当前安全度**：目前调用方是受控的 XUL 模板（CSS 类名、图标等），不直接暴露用户输入。但函数设计本身存在安全缺口。

**调用方**（3 个，均受控）：
- `src/modules/noteEditSection.ts:84` — 硬编码 HTML 模板
- `src/modules/noteEditSection.ts:141` — getString 返回的受控文本

**修复方案**：在 `setHtmlContent` 中调用 `sanitizeSvgHtml` 或类似净化逻辑。

---

## 二、重要问题（P1 — 建议修复）

### 3. `recommendCancelFn` 模块级全局 — 多窗口竞态

**位置**：`src/bridge/handlers/index.ts:26`

```typescript
let recommendCancelFn: (() => void) | null = null;  // 模块级，跨所有窗口实例
```

**问题**：当多个 Zotero 窗口打开推荐面板时，后一个窗口会覆盖前一个的取消函数，导致关闭一个窗口时意外取消另一个窗口的轮询。

**修复方案**：将 `recommendCancelFn` 移到 `BridgeContext` 中，使每个窗口/桥接实例独立管理。

---

### 4. CodeExecutor Node.js 沙箱包含 `setInterval`

**位置**：`src/core/security/CodeExecutor.ts:219`

```javascript
setTimeout, clearTimeout, setInterval, clearInterval,
```

**问题**：沙箱允许用户代码创建 `setInterval(() => {}, 1)` 进行 CPU 消耗攻击。虽然排除了 `require`/`process`/`fs`/`net`/XMLHttpRequest，但定时器可以消耗 CPU 资源。

**修复方案**：移除 `setInterval`/`clearInterval`，或实现定时器数量/频率限制。

---

### 5. `resetAllData` 无事务保护

**位置**：`src/hooks.ts:687-698`

```typescript
const tables = Zotero.DB.columnQuery(
  "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'leadero_%'"
);
for (const table of tables) {
  Zotero.DB.query(`DROP TABLE IF EXISTS "${table}"`);
}
Services.prefs.deleteBranch(`${config.prefsPrefix}.`);
```

**问题**：DROP TABLE 和 `deleteBranch` 之间没有事务包裹。Zotero.DB 在中间断开会导致部分表残留或 prefs 残留。

**缓解因素**：双重 confirm（confirm + 输入 RESET）已提供操作层防护。

---

## 三、轻微问题（P3 — 建议关注）

### 6. `itemTreeRow.ts` getString 未转义注入 innerHTML

**位置**：`src/modules/itemTreeRow.ts` 多处

```typescript
`${getString("itemtree-reading-progress")}:`
`${getString("itemtree-reading-stats", { args: { annotations: progress.annotationCount } })}`
```

**当前风险**：极低——参数是硬编码 locale key 和纯数字，不涉及用户输入。

**建议**：作为设计债务，统一对注入 innerHTML 的 `getString()` 返回值使用 `escapeHtml()`。

---

### 7. `readerStateManager.cleanup()` 和 `progressWindowManager.closeAll()` 无 try/catch

**位置**：`src/hooks.ts:492-493`

```typescript
readerStateManager.cleanup();       // line 492 — 无 try/catch
progressWindowManager.closeAll();   // line 493 — 无 try/catch
```

**实际风险**：极低——`cleanup()` 仅遍历 Map 删除过期条目，不涉及 I/O；`closeAll()` 仅遍历关闭窗口。

---

### 8. `as any` casts 共 919 处

**影响**：类型安全的大面积放弃。部分因 XPCOM/Zotero 类型系统不完整（不可避免），其余应逐步改善。

**高频位置**：
- `src/modules/prefs/prefProvider.ts`
- `src/bridge/`
- `src/core/security/CodeExecutor.ts`

---

## 四、正面设计

1. **安全架构分层清晰**：InputSanitizer（输入层）→ PermissionManager（权限层）→ CodeExecutor（执行层）三层防护
2. **沙箱隔离合理**：Node.js vm 沙箱显式列出允许的全局变量，排除了 `require`/`process`/`fs`/`net`/XMLHttpRequest
3. **清理逻辑全面**：`onShutdown` 覆盖了 MCP、Cron、HookManager、AgentSessionManager、AgentRouter、MathRenderer、ClipboardManager、BackupManager 等
4. **React 组件正确清理**：所有 `window.addEventListener` / `document.addEventListener` 都在 useEffect cleanup 中移除
5. **ReadingTimeTracker 对称管理**：`attachWindowListeners` 和 `removeWindowListeners` 成对出现
6. **Bridge 通信有 destroy 方法**：PostMessageBridge 和 BridgeTransport 都正确实现了 `removeEventListener` + pending 清理
7. **temp 文件 always cleanup**：CodeExecutor 的 try/finally 确保 temp 文件在成功和失败路径都被清理
8. **无 console.log 残留**：全源码搜索 `console.` 零命中
9. **无 eval() / new Function()**：全源码搜索零命中
10. **dangerouslySetInnerHTML 均有对应 sanitizeSvgHtml 保护**

---

## 五、修复优先级总表

| 优先级 | 问题 | 文件数 | 预估改动量 |
|--------|------|--------|-----------|
| **P0** | 版本号硬编码 "0.1.0" | 15 | 改 1 处定义 + 14 处引用 |
| **P0** | `_dom.ts` 无 HTML 净化 | 1 | 加 sanitize 调用 |
| **P1** | `recommendCancelFn` 全局泄漏 | 1 | 移到 BridgeContext |
| **P1** | 沙箱包含 `setInterval` | 1 | 移除一行 |
| **P2** | `resetAllData` 无事务 | 1 | 调整操作顺序 |
| **P3** | `itemTreeRow.ts` 未转义 | 1 | 加 escapeHtml |
| **P3** | cleanup 无 catch | 1 | 加 try/catch |
| **P3** | 919 处 `as any` | 全项目 | 长期改善 |

---

## 六、结论

项目整体架构健康，安全分层合理，清理逻辑全面。上线前**必须修复 P0 的两个问题**（版本号、DOM 净化），P1 建议一并修复。其余为长期改善项。

无阻塞上线的致命缺陷，但版本号硬编码会导致外部服务（Crossref、PubMed 等）无法正确识别插件版本，建议作为 release blocker。

---

`★ Insight ─────────────────────────────────────`
1. **硬编码版本号是"define 幽灵"**：`buildVersion` 被 define 注入但源码从未引用——esbuild 的 define 只替换已存在的标识符，不创建新变量。这是"以为做了但其实没生效"的典型。
2. **_dom.ts 的 XSS 入口是架构性的**：它被命名为"安全的 innerHTML 替代方案"，实际只是绕过了 XUL 限制而未解决 XSS。用错误的方式解决了一个真实的问题。
3. **推荐功能的多窗口竞态**：`recommendCancelFn` 的全局性质意味着用户在两个窗口同时打开推荐面板时，关闭一个窗口会意外取消另一个窗口的轮询。这种"幽灵交互"很难复现但会严重影响用户体验。
`─────────────────────────────────────────────────`
