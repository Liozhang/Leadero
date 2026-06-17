# Leadero 插件全面审计报告

> 审计日期: 2026-06-15
> 代码规模: 691 源文件 (98 .ts + 593 .tsx)，约 40.8% 文件有测试覆盖 (282 个测试文件)

---

## 一、项目架构概览

| 层级 | 模块数 | 主要职责 |
|------|--------|----------|
| **入口** | 1 | `index.ts` / `hooks.ts` — Zotero 生命周期管理 |
| **Bridge** | 7 | 6 个 WindowBridge + PostMessageBridge — iframe/XUL 通信 |
| **Core** | 35+ | Agent、AI、Memory、Search、Citation、Research、Skill 等 |
| **React UI** | 80+ | iframe 中的聊天界面、Research Dashboard、Discovery 等 |
| **Modules** | 15+ | XUL 侧 UI 逻辑 (prefs、sidebar、itemTree 等) |
| **Utils** | 15+ | 配置、locale、余弦相似度、logger 等 |

---

## 二、发现的问题

### [P0] SQL 注入 — ExperienceStore 表名拼接

**文件**: `src/core/experience/ExperienceStore.ts:39`

```typescript
await Zotero.DB.queryAsync(`ALTER TABLE ${oldName} RENAME TO ${newName}`);
```

`oldName`/`newName` 通过模板字面量直接拼入 SQL。虽然当前值来自硬编码数组 `renames`，但这种模式一旦 future 维护者改为接受动态输入就会产生注入漏洞。

**注意**: SQLite 的 ALTER TABLE (DDL) 不支持参数绑定（`?` 占位符会被当作字面量），因此参数化查询方案不可行。

**建议**: 使用白名单校验：
```typescript
const VALID_RENAMES = new Map(renames);
const target = VALID_RENAMES.get(oldName);
if (!target) continue;
```
同类问题也存在于 `src/core/data/ItemMetricsSchema.ts:74` 的 `ADD COLUMN ${colName} ${colType}`，应一并加固。

---

### [P1] Bridge notify 事件处理不一致

**文件**: `src/ui/discovery/DiscoveryWindowBridge.ts:173-174`、`src/ui/research/ResearchWindowBridge.ts:123-124`、`src/ui/brain/BrainWindowBridge.ts:111-113`

```typescript
// DiscoveryWindowBridge — 直接同步调用，无 setTimeout(0)
} else if (type === 'leadero-notify') {
    this.handleNotify(data.event, restoreUndefined(data.payload));
}

// ResearchWindowBridge — 同上
} else if (type === 'leadero-notify') {
    this.handleNotify(data.event, restoreUndefined(data.payload));
}

// BrainWindowBridge — 同上
} else if (type === 'leadero-notify') {
    this.handleNotify(data.event, restoreUndefined(data.payload));
}
```

对比 `ChatWindowBridge.ts:170-180` (使用 `setTimeout(0)` + `Promise.resolve` 包裹)。

CLAUDE.md 规定：所有 bridge 的 `handleIframeMessage` 必须用 `setTimeout(() => {...}, 0)` 包裹 async 操作，以将 Promise 拒绝与 Gecko 消息事件处理器解耦。虽然 `handleNotify` 是同步的，但如果未来改为 async，缺少 `setTimeout(0)` 会导致异常被静默吞掉。

**建议**: DiscoveryWindowBridge、ResearchWindowBridge 和 BrainWindowBridge 的 notify 路径也加上 `setTimeout(0)`，与 ChatWindowBridge 保持一致。

**补充说明**: 上述三个 Bridge 的 `handleNotify` 当前均为空 stub（Fire-and-forget notifications），此修复为预防性加固——若未来改为 async，缺少 `setTimeout(0)` 会导致异常被 Gecko 事件处理器静默吞掉。

---

### [P2] i18n — getString 在模块执行上下文中调用

**文件**: `src/react/components/Brain/BrainDashboard.tsx:55-58`

```typescript
const TYPE_NAMES = (type: string): string => {
  const val = getString(`brain-knowledge-type-${type}` as any);
  return val.startsWith('leadero-brain-knowledge-type-') ? type : val;
};
```

这是一个模块顶层定义的函数，内部调用 `getString()`。虽然函数本身不立即执行（只在 render 时调用），但 CLAUDE.md 明确禁止"模块顶层调用 `getString()`"。

**风险**: 低。函数只是定义、不在模块加载时执行，仅在 React render 时调用。但若在 `useMemo` 初始化或 locale 缓存未就绪时被调用，`getString` 会返回 key 本身，用户看到裸 key 而非翻译文本。

**建议**: 将 `TYPE_NAMES` 改为组件内函数或在 `useMemo` 中延迟调用。

---

### [P2] i18n — DOM 选择器依赖翻译文本

**文件**: `src/ui/semantic/SemanticSearchPanel.ts:657`

```typescript
const button = this.panel.querySelector(`button[label="${getString('semantic-btn-search')}"]`);
```

使用翻译后的文本作为 DOM 选择器，如果 i18n 改变（如中文 → 英文），选择器失效导致功能损坏。

**建议**: 改用 `data-*` 属性选择器，如 `button[data-action="semantic-search"]`。

---

### [P3] UX 不一致 — React 中使用 `window.confirm`

**文件**: `src/react/hooks/useSessionManager.ts:517`

```typescript
if (!window.confirm(getString('chat-sidebar-delete-confirm'))) return;
```

项目中其他地方使用 `Services.prompt.confirm()` (Zotero 原生对话框)，但 React iframe 中无法直接使用 Zotero API，所以 `window.confirm` 是务实的选择。只是样式和体验与 Zotero 原生对话框不一致。

**建议**: 若追求 UX 一致性，可用自定义 React Dialog 组件替换 `window.confirm`。

---

### [P3] ID 生成碰撞风险

**文件**: 多处使用 `Date.now() + Math.random()` 生成 ID

```
src/core/ai/RequestQueue.ts:23       — req_${Date.now()}_${Math.random()...}
src/ui/chat/ChatWindowManager.ts:87  — session_${Date.now()}_${Math.random()...}
src/core/discovery/DomainEntityStore.ts:132 — dom_${Date.now()}_${Math.random()...}
src/core/task/TaskStore.ts:146       — task_${Date.now()}_${Math.random()...}
src/core/agent/AgentSessionStore.ts:601 — agent_${Date.now()}_${Math.random()...}
```

在同一毫秒内生成多个 ID 时，仅依赖 8 字符随机后缀（36^8 ≈ 2.8 万亿种组合）。碰撞概率极低但在极端并发场景下理论上可能。

**建议**: 可考虑使用递增计数器（如 PostMessageBridge 的 `_idCounter`）替代 `Math.random()`，或使用 `crypto.randomUUID()`（如果 Zotero 环境支持）。

---

### [P4] PostMessageBridge wildcard 双重通知

**文件**: `src/bridge/PostMessageBridge.ts:165-180`

```typescript
if (data.type === 'leadero-notify' && data.event) {
    const handlers = this.handlers.get(data.event);
    if (handlers) {
        // 先发送给特定事件处理器
        for (const handler of handlers) { handler(payload); }
    }
    // 再发送给 wildcard 处理器（即使已通过特定处理器发送过）
    const wildcard = this.handlers.get('*');
    if (wildcard) {
        for (const handler of wildcard) { handler(data); }
    }
}
```

如果某个处理器同时注册了特定事件和 `*` wildcard，它会收到两次通知。

**建议**: 文档注释说明此行为，或在 wildcard 处理时跳过已处理的特定事件。

---

## 三、CLAUDE.md 合规检查

| 规则 | 状态 | 说明 |
|------|------|------|
| 禁止 `console.log/debug` | ✅ 通过 | 全项目 0 处 (已用 `Zotero.debug`) |
| 禁止 kill 进程 | ✅ 通过 | 未发现 |
| IN 子句 ≤ 999 | ✅ 通过 | 所有 IN 查询使用 900 分批，`AgentSessionStore` 使用 999 |
| INSERT+SELECT 事务包裹 | ✅ 通过 | 所有事务操作均使用 `Zotero.DB.executeTransaction` |
| 配置变更使缓存失效 | ✅ 通过 | `AICache.clear()` 在配置变更时调用 |
| Provider 路由 feature-specific | ✅ 通过 | `AIProviderRegistry.getProviderForFeature()` 按 feature 查找 |
| Bridge setTimeout(0) | ⚠️ 部分通过 | Chat 遵循，Discovery/Research/Brain 的 notify 未使用 |
| 禁止模块顶层 getString | ⚠️ 部分通过 | BrainDashboard TYPE_NAMES 在模块级定义 |
| 异步: setState 在 await 之前 | ✅ 通过 | React 代码遵循 |
| 失败 Promise 不永久缓存 | ✅ 通过 | AICache 只存值，不存 Promise |
| AI 结论交叉验证 | ✅ 通过 | CitationVerifier + ClaimSourceVerifier + MetadataVerifier |
| UI 修改必须验证 | ⚠️ 无法确认 | 需检查构建产物 |
| 新组件同步 i18n | ⚠️ 需抽查 | 132 个文件使用 getString，需验证 key 完整注册 |
| runningInIframe() 双模式 | ✅ 通过 | React 代码均通过 `runningInIframe()` 分支 |
| XUL/HTML 事件隔离 | ✅ 通过 | HTML 元素用 HTML 事件，XUL 用 XUL 事件 |

---

## 四、安全评估

| 类别 | 风险 | 说明 |
|------|------|------|
| SQL 注入 | **高** | `ExperienceStore.ts` 表名拼接 |
| XSS | **低** | 使用 `escapeHtml` + `rehype-sanitize`，无 `dangerouslySetInnerHTML` |
| postMessage 安全 | **中** | 使用 `*` origin (chrome:// 同源下合理)，消息类型有前缀校验 |
| 正则 ReDoS | **低** | `locale.ts:50` 的 `new RegExp(\`\\{\\s*\\$?\\s*${k}\\s*\\}\`)` 中 `k` 来自 AI 输出，理论上可构造灾难回溯 |
| 权限绕过 | **低** | PermissionManager 有三层防护 (whitelist → session cache → confirm) |
| API Key 泄露 | **低** | API Key 存储在 Zotero Prefs（加密存储），传输时通过 Zotero.HTTP |

---

## 五、测试覆盖评估

- **282 个测试文件**，涵盖 unit / integration / scenario / performance / e2e
- 测试总代码量约 **35,542 行**
- 关键模块有测试: AgentSessionStore、ChatHistoryStore、PDF、Citation、Research、Soul、Memory
- **测试缺口**:
  - `AIProviderRegistry` 无直接测试
  - `ModelDownloadManager` 无测试
  - `WebDAVBackupManager` 无测试
  - 多个 preference 模块 (prefProvider*) 无测试
  - Bridge 通信协议 (PostMessageBridge) 只有场景测试

---

## 六、架构亮点

1. **双模式兼容**: `runningInIframe()` 优雅处理 iframe/legacy 双模式
2. **异步 mutex**: `AgentEngine.execute()` 的 `executionLock` 防止并发执行
3. **Promise 归并**: `PDFRecognizer`、`AttachmentConverter`、`SectionTreeCache` 都用 Map 合并同 key 的并发请求
4. **三层权限**: PermissionManager 的 whitelist → session cache → confirm 递进
5. **AI 输出验证**: CitationVerifier + ClaimSourceVerifier + MetadataVerifier 交叉验证
6. **错误恢复**: `Promise.allSettled` + 逐服务状态跟踪 + 非关键服务降级继续

---

## 七、修复建议优先级

| 优先级 | 问题 | 影响 |
|--------|------|------|
| **P0** | SQL 注入 (ExperienceStore.ts) | 安全 |
| **P1** | Bridge notify 不一致 (Discovery/Research/Brain) | 预防性加固 |
| **P2** | i18n getString 模块级调用 | 用户看到裸 key |
| **P2** | DOM 选择器依赖翻译 | 功能损坏 |
| **P3** | window.confirm UX 不一致 | 体验 |
| **P3** | ID 碰撞 | 极低概率 |
| **P4** | wildcard 双重通知 | 逻辑 bug |
