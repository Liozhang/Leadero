# Zotero Plugin — Detailed Memory

## Build & Deploy

**何时用哪个命令**（按改动范围选，避免每次全量 rebuild）：

| 命令 | 做什么 | 何时用 |
|---|---|---|
| `npm run update` | build:react:dev（dev webpack）+ restart | 只改 React 组件/TSX，**最快**；跳过 tsc/addon/mermaid/katex |
| `npm run update:xul` | addon build + gen-locale + fix-console + build:react:dev + mermaid + restart | 改了 XUL / locale(FTL) / CSS / addon scripts |
| `npm run rebuild` | 全量 10 步 build + restart | 改了类型 / 新增文件 / 最终验证；最慢 |

**rebuild 为什么慢**（全量 + 全串行，约 1–3 min）：
- tsc 跑两次全量类型检查（主 + tsconfig.react，项目大）—— 最大头，数十秒 ×2
- webpack production minify（713 modules）、zotero-plugin build（esbuild，~6s）
- mermaid bundle（3.3 MB）/ katex（361 KB）重建
- deploy restart Zotero（stop → start，Zotero 启动要加载全部插件，30s+）
- 10 步 `&&` 串行，无并行

**Zotero 进程**：rebuild 的 deploy 会自动 stop → start Zotero，**无需手动关**（2026-07-10 实测 Zotero 运行中 rebuild 成功：build 写 `.scaffold/build` 不锁，deploy 先 stop Zotero 再 copy 到 profile）。仅当 deploy 报 profile 锁定时才需手动关。

- `npm run build` = 全量 build 链（不 restart）：check-css-scope + continents + zotero-plugin build + gen-locale + tsc×2 + katex + build:react + fix-console + mermaid
- `npm run build:react` = 仅 webpack 打包 React，**不复制静态资源**（chatWindow.js, CSS 等）
- 部署后缓存清理：`addonStartup.json.lz4`, `startupCache`（deploy 自动做）

## React UI — iframe 架构 (2026-04-30 迁移)

### 架构概要
- **聊天窗口**: React 运行在 HTML iframe (`chat.html`)，通过 PostMessageBridge 与 XUL 通信
- **侧边栏**: React 仍直接运行在 XUL 窗口中（legacy 模式），通过 BridgeTransport 通信
- `runningInIframe()` (`src/react/utils/bridge.ts`) 检测当前模式

### 关键文件
- `src/bridge/PostMessageBridge.ts` — 结构化 request/response over postMessage
- `src/ui/chat/ChatWindowBridge.ts` — 双模式桥接，路由 iframe 消息到 handler
- `addon/content/chat/chat.html` — iframe HTML 文档，CDN 加载 KaTeX + mermaid
- `addon/content/chat/chatWindow.js` — 创建 iframe + postMessage 路由

### 双模式编码模式
所有 hook/组件必须支持两种模式，模式检测方式：
```ts
if (runningInIframe()) {
  // 通过 bridge.request('method', payload) 异步调用
} else {
  // 直接调用 window.leaderoAPI.method() 同步调用
}
```

### Bridge 通信性能陷阱
- **PostMessage undefined 丢失**: 结构化克隆将 undefined → null，PostMessageBridge 用 `UNDEFINED_SENTINEL` (`__leadero_undefined__`) 标记保真
- **progress 事件必须节流 200ms**: 高频 postMessage 触发 React re-render 风暴导致 iframe OOM
- **stream token 必须批量 30ms**: 逐 token 的 content_delta 事件开销巨大，ChatWindowBridge 用定时器批量合并
- **destroy 必须清理所有 listener**: ChatWindowBridge 用 `destroyCallbacks[]` 收集注册，destroy() 时统一移除防内存泄漏
- **窗口/iframe destroy 必须清定时器**: 需清除 progressThrottleTimer、streamThrottleTimer 等，否则回调引用已销毁对象

### Firefox postMessage 陷阱
- chrome:// 特权上下文中 `e.source` 返回 XPCNativeWrapper，**永远不等于** `iframe.contentWindow`
- **不要用** `e.source === iframe.contentWindow` 验证消息来源
- **改用** 消息 type 前缀验证（如 `data.type === 'leadero-req'`）

### CSS 作用域变化
- iframe 模式：`.leadero-root .leadero-chat-root`（后代选择器）
- 旧 XUL 模式是 `.leadero-root.leadero-chat-root`（链式选择器），已废弃

## React Bundle — Legacy Sidebar 通信（侧边栏专用）
- 侧边栏 React 仍直接加载在 XUL 窗口中
- `ChatWindowBridge` 把 `__bridgeTransport`、`leaderoAPI` 设置在聊天窗口
- `dangerouslySetInnerHTML` 在 XUL 中失败（NS_ERROR_FAILURE）

## i18n System (Zotero)
- `getString(key)` — 自动加 `config.addonRef` 前缀 ("leadero-")，返回翻译值
- `getLocaleID(key)` — 自动加前缀，返回完整键名
- FTL 源文件: `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl`（键无前缀）
- **`document.l10n.formatValueSync(key, args)`** — XUL 文档级 Fluent 同步 API，window.js 可直接用（各窗口已在用取 title 如 `formatValueSync("leadero-brain-window.title")`）。**不自动加 `leadero-` 前缀**（与 getString 的关键区别），调用方必须用 FTL 完整 key 名。返回 `string | null`，key 找不到返回 null（falsy，可用 `|| fallback` 兜底）。window.js 的英文硬编码兜底页可用此 API i18n。注意：FTL 多数业务 key 无前缀（window-init-failed/multi-agent-*/brain-* 等），只有 `leadero-xxx-window` 这类 title key 有前缀。

## Zotero 8 API Pitfalls (2026-04-16)

### MenuManager API — 已废弃，改用直接 XUL DOM
**结论：不要使用 `MenuManager.registerMenu()` 注册 item context menu。改用直接 XUL DOM 操作。**
- `label` 属性不被支持 → 静默失败
- `l10nID` 无法解析插件 FTL 键 → 只注册到私有 Localization
- `popupshowing DOM patching` → 后续右键失败
- `_updateMenuEvents()` listener 泄漏 → `requestIdleCallback` 延迟清理
- **最终方案**: `doc.createXULElement()` 直接创建 + `appendChild` 到 `zotero-itemmenu`

### 其他陷阱
- `Zotero.Items.getByLibrary()` 不存在 → 用 `new Zotero.Search()` + `addCondition()`
- `RetractionAdapter.ensureReady()` 是 private
- 异步 onCommand 需要 `.catch()`

## Auto Actions (Zotero)
- `src/core/AutoActions.ts` — LLM-free 自动触发，三个动作全部默认 OFF
- Debounce: `setTimeout` + `Map<key, timer>` + `Set<pending>`

## Claude Skill System (Zotero)
- `src/core/skill/ClaudeSkillExecutor.ts` — prompt skill 执行器
- **检测策略**: frontmatter 无 `id` 但有 `description` → Claude prompt skill；有 `id` → Leadero 原生
- `loadCustomSkills()` 三路分发：prompt skill → workflow (allowed-tools) → code skill

## Debugging 经验 (Zotero)
- `Uncaught (in promise) undefined` 每次 +1 → 几乎一定是异步 listener 泄漏
- 诊断顺序: 构建语法 → 排除 Zotero 内部错误 → 二分法隔离 → 读 Zotero 源码
- 区分"写入问题"和"生成问题"
- **从事件源头追踪**: 调试事件链路时，先读事件发送方（如 reader iframe 如何构造 event data），不要只看消费方文档。Zotero API 文档的 example 可能只覆盖一种场景（如 annotation 已创建），漏掉另一种（纯文本选择）
- **AI 分析必须人工交叉验证**: Opus 第一轮误判 `registerEventListener` 不存在（实际在 reader.js:2581），第二轮才找到真正根因。永远不要只信任 AI 的单次分析结论

## Zotero Reader Integration (PDF 引用注入)
- `ReaderIntegration.ts` → `registerEventListener('renderTextSelectionPopup')` → 自动注入引用到侧边栏
- **`params.text` vs `params.annotation.text`**: 纯文本选择用 `params.text`（annotation 为 null），创建高亮/注释后才用 `params.annotation.text`。reader.js:129 确认
- **`cloneInto` 不保留闭包**: `Components.utils.cloneInto(args, win, { cloneFunctions: true })` 不保留 `addEventListener` 回调闭包。`append(DOM)` 注入的按钮无法点击，`append({ label, onCommand })` 数据模式才行
- **`registerEventListener` 是静态方法**: `Zotero.Reader.registerEventListener` → `_registeredListeners.push()`，`_dispatchEvent` 遍历调用。单例 `Zotero.Reader = new Reader()` (reader.js:2888)
- **React bundle 隔离**: webpack entry 是 `./src/react/index.tsx` → `reactBundle.js` (UMD)，ReaderIntegration 在另一个 bundle，不能跨 bundle import。但 `Zotero.__leaderoJotaiStore` 全局共享 Jotai store
- **对比模式**: `leadero:readerAction`（annotation context menu）和 `leadero:textSelected`（text selection）用完全相同的 CustomEvent 模式。前者先调 `ensureSidebarVisible()`，后者不需要（用户已在 reader 视图）

## Note Export — .doc/.docx (Zotero, 十次迭代)
- `MarkdownToDocConverter.ts` — Markdown → DOCX Uint8Array
- **文件写入**: `nsIArrayBufferInputStream` + `NetUtil.asyncCopy`
- **❌ 不可用**: IOUtils, nsIBinaryOutputStream, pako DEFLATE (SpiderMonkey 损坏), Buffer polyfill
- **docx 压缩**: `Packer.compiler.compile(doc)` 改用 `compression: "STORE"` (私有 API)
- **.doc 格式**: Word-compatible HTML + Office XML namespace

## XUL DOM 安全层级（仅 Legacy Sidebar 模式）
**注意**: iframe 模式下标准 HTML DOM 操作正常，以下限制仅适用于 XUL 文档。
**从安全到危险**: CSS 属性 > 模板预渲染+CSS切换 > `importNode` > `adoptNode`(SecurityError) > `innerHTML`(NS_ERROR_FAILURE)
- `adoptNode()` 跨 docgroup 禁止
- **最佳实践**: 预渲染所有变体，只用 `style.display` 切换

## XUL+HTML 命名空间混合陷阱 (prefs pane, 2026-05)
- **XUL `<checkbox native="true">` 在 `<html:div>` 容器中可能零尺寸不可见** — Zotero 7 (Firefox 115 ESR) 的 XUL box model 与 CSS flexbox 交互不稳定
- **结论**: preference XHTML 中所有表单控件优先用 HTML 原生元素 (`<html:input type="checkbox">` + `<html:label>`)，不要用 XUL `<checkbox>`
- **`__addonRef__` 只替换 XHTML，不替换 JS** — JS/TS 中必须用 `import { config } from "package.json"` 的 `config.addonRef`
- **`initAgentUI` 需要先 `AgentStore.initialize()`** — prefs window 可能在主启动流程完成前打开，DB 表可能不存在
- **HTML checkbox 禁用样式需手动添加 CSS** — `input[disabled] { opacity:0.5; pointer-events:none; }`

## AI SDK 集成陷阱 (Zotero)
- `generateText()` 的 `system` 参数必须是 `string`，不能传数组
- `Zotero.HTTP.request` 不设 `responseType` 默认 `"document"` 模式 → 大页面卡死
- `textContent` getter 是 O(subtree) → 限制扫描数量
- 大字符串 regex 先截断再处理
- **`finish_reason=length` 表示 maxTokens 太小**：Vercel AI SDK 截断信号，需要增大 maxTokens（如 Brain 从 2000→4096）

## React / iframe 编码陷阱
- **Toast in iframe**：用 Jotai `addToastAtom` 直接操作，不走 bridge
- **Jotai atom 用于本地状态**，bridge event 用于后端交互
- **新 locale key** 必须在对应 Bridge 的 `locale.getAll` 数组列出，否则 iframe 内无法获取翻译
- **`ensureSessionPersisted`**：所有执行路径都需要，防止消息丢失到未持久化的会话
- **`useLeaderoAPI()` 返回 Promise**：useEffect 中不能同步调用，必须 await 或 .then()
- **禁止模块顶层调用 `getString()`**：iframe 中 locale 缓存是异步加载的（`initLocaleCache`），模块在 JS 加载时立即求值，此时缓存为空。`getString()` 找不到 key 返回 key 本身（非 undefined），导致 `|| fallback` 回退永远不触发。所有 i18n 调用必须在组件/函数体内（locale 就绪后执行）

## Provider 路由规则
- 使用 `getProviderForFeature(feature)` 获取 provider，不用 `getActive()`
- `setModelForFeature` 必须调 `invalidateRegistryCache()`，否则 React UI 切模型无效果
- 单例类不缓存 provider 引用：每次通过 `getProviderForFeature()` 动态解析
- `removeProvider/removeModel` 清空 feature 分配（`""`），不重分配到 `models[0]`
- 禁止 legacy pref fallback（`ai.openai.apiKey` 等旧配置不作为新系统回退）
- `cancelStream` 使用存储的 provider 引用，不用 `getActive()`（避免恢复后 abort 错误 provider）

## 复用已验证原子工具
- `PdfTextProvider`：3 层 PDF fallback（text layer → OCR → 逐页提取）
- `items.ts` handlers：`getItem`/`getPdfText`/`getAnnotations`/`getNotes`
- `getFirstPdfAttachment(itemId)`：PDF attachment 获取统一入口
- `isPDFAttachment()` > 字符串比较：官方 API 更可靠
- `getAnnotations()` 返回类型不确定：防御性写法 `typeof x === "number" ? x : x.id`

## Session ID 同步
- Bridge (`this.sessionId`) 和 React (`activeSession` atom) 各自维护一份
- 所有用 `this.sessionId` 发事件的 handler 都必须从 payload 同步
- `handleLoadSession` 必须清除 `activeResearchSessionId`

## Agent 执行规则
- `execution_end/error` 必须清除所有 UI 状态 atom（approval/continuation/reviewCard）
- `execute()` finally 必须重置 `state.status`
- research 取消用 `research_paused`：非 `execution_end`，保留恢复入口
- `cancelToken` 不跨执行继承：只有 `preserveCancel: true`
- `RequestQueue` 3 次重试 + 指数退避

## Research 系统架构 (Zotero, 2026-06 Pipeline)
- `PipelineEngine` → `research-task.ts` (Deep Research, 5-phase) / `research-project.ts` (Domain Discovery, 4+3-phase)
- `shared-hooks.ts` 提供 Phase 1-2 共享 hooks，`DimensionRegistry` 管理维度配置
- `AgentEngine` 有 `RequestQueue` 3次重试+指数退避

## VirtualList + Agent 执行 (六次迭代最终方案)

### 核心教训：不要在 VirtualList 外部维护 DOM 元素
- **Pinned 元素是万恶之源**: 高度模型不一致、DOM 顺序混乱、scrollTop 计算错误
- **正确做法**: 执行结束移除临时 DOM，数据放入 message metadata

### 最终方案
- **执行期间**: live progress 作为 pinned，`itemBoundary` 确保 items 不跳过
- **执行结束后**: `removeLiveElement()` 移除 pinned，数据放入 `timeline` metadata

### VirtualList 关键要点
- Pinned 高度不要加到 spacer (双重计算)
- getViewportState 始终读真实 scrollTop
- scrollTop 超出总高度 → startIndex 设为末尾
- renderRange 的 refNode 必须考虑 pinned

### Agent 数据流
- `AgentEngine.execute()` → `{ actions, thinkingSteps, content }`
- actions 增加 `iteration` 字段
- AgentExecutor 构建 `timeline` 数组 (thinking + tool calls 交替)

## Mermaid 渲染 (三次迭代最终方案)

### 教训：XUL document 与 mermaid 根本不兼容
- **方案1（失败）**: globalThis.document swap → mermaid 闭包在初始化时已捕获 XUL document
- **方案2（失败）**: off-screen iframe + document 注入 → d3 的 htmlConstant 通过 ownerDocument 访问，swap 无法影响
- **方案3（成功）**: mermaid 独立打包为 `mermaid-standalone.js`，在 iframe 内加载运行
  - `scripts/build-mermaid.cjs` → esbuild 打包
  - mermaid 模块初始化时自然捕获 HTML document，所有 DOM 操作正常
  - DiagramRenderer 通过 iframe contentWindow 调用渲染函数

### 经验总结
**当第三方库在初始化时闭包捕获了 document 引用时，运行时 swap globalThis.document 无效。必须让库在正确的 document 上下文中初始化。**

## Zotero 运行时模式
- **getPref vs getPrefDynamic**: `getPref(key)` 有类型安全（K extends keyof PluginPrefsMap），`getPrefDynamic(key)` 接受任意字符串用于动态 key（如 `scihub.mirrors`）
- **Notifier observer 必须注销**: `Zotero.Notifier.registerObserver` 返回 notifierID，插件卸载时必须 `unregisterObserver(notifierID)`，否则回调在插件卸载后仍触发
- **Notifier 事件类型要精确**: 注册时指定事件类型数组（如 `["item", "item-tag"]`），避免大库中不必要的回调触发

## 构建 & 运行时兼容性
- **SpiderMonkey 无 console**: fix-console.js 构建后自动替换 `console.log→Zotero.debug`、`console.error→Zotero.logError`
- **SpiderMonkey 无 structuredClone**: 构建时注入 `globalThis.structuredClone = (v) => JSON.parse(JSON.stringify(v))` polyfill
- **DOMPurify v3 沙箱初始化失败**: `createDOMPurify()` 在无 window 的沙箱中 isSupported=false，构建时 patch 为 identity function
- **CSS 必须加 .leadero-root 前缀**: `scripts/check-css-scope.cjs` 构建时强制检查
- **模板占位符构建替换**: install.rdf/manifest.json 中的 `__addonName__`、`__addonID__` 在构建时替换，JS 中用 `config.addonRef`
