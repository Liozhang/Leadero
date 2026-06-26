# 已修复的关键 Bug（2026-05 ~ 2026-06）

## Usage Dashboard（2026-06-22）
- **React #310 — Hooks 在 JSX 属性条件分支内调用**: 提取共享 Heatmap 组件时，`<Heatmap data={useMemo(...)} />` 写在 `stats != null ?` 三元分支内。loading→loaded 切换时 hook 数量变化导致 React 内部状态错乱。**教训：hooks 必须在组件顶层无条件调用，提取共享组件时要特别注意数据映射 useMemo 的位置**
- **iframe Fluent 复数不可用**: `getString('reading-sessions')` 用 Fluent `{ $count -> [one] ... }` 选择器，但 iframe 的 locale 缓存通过 `formatMessagesSync` 批量解析，**不解析选择器语法**，缓存永远是 `*[other]` 分支。**解决方案：拆成两个独立 key（`xxx-one`/`xxx-other`），调用方手动判断 count**
- **i18n LOCALE_KEYS 遗漏非主 Bridge**: 修改 reading-sessions 时只改了 UsageWindowBridge，漏了 ChatWindowBridge。**教训：i18n key 变更必须 grep 所有 Bridge 文件**
- **confirm/alert 在 iframe 中不可靠**: ProfileDashboard 用原生 `confirm()`/`alert()`，XUL iframe 下行为不一致。**解决方案：复用已有的 feedback/error-card 内联 UI 模式**
- **`export default` vs named export 不匹配**: Heatmap 用 `export default` 但调用方用 `{ Heatmap }` named import，webpack 构建不报错但运行时找不到

## Brain / Knowledge
- **Brain extraction 全部失败**: 12个文件共20处调了不存在/不可靠的 Zotero API。全部迁移到已验证原子工具(PdfTextProvider + items.ts handlers)。maxTokens 从 2000→4096 解决 finish=length 截断
- **Brain storeKnowledge 竞态**: INSERT+SELECT 非原子，并发时返回 ID=0。改为事务包裹
- **exportKnowledge 不分批**: IN 子句超 999 静默返回空。添加 BATCH_SIZE 分批
- **Brain 窗口初始化失败**: brainWindow.js catch 块永久放弃，加重试逻辑
- **clear all knowledge 无反馈**: 加 confirm() + alert()

## Preferences / Settings
- **XUL checkbox 在 html:div 中不可见**: preferences.xhtml 中 XUL `<checkbox native="true">` 在 `<html:div>` 容器中零尺寸渲染。改用 `<html:input type="checkbox">` + `<html:label>`
- **`__addonRef__` 不替换 JS**: preferenceScript.ts 和 prefDict.ts 中 `__addonRef__` 在构建后不被替换，导致 getElementById 返回 null。必须用 `config.addonRef`
- **prefs 时序竞争**: `initAgentUI` 调用 `AgentStore.listAgents()` 时 `leadero_agents` 表可能不存在。需先 `AgentStore.initialize()`
- **Settings UI 多处缺 await**: AITab/ChatTab/ModelSelectionButton 中同步调用 async API
- **TokenUsageDisplay 同步调用 async API**

## AI / Model
- **StepFun 图片 URL `../` 未解析** + 非 StepFun 缺 response_format
- **setActiveProvider key 格式缺 `"model:"` 前缀**
- **诊断工具无 per-tool timeout**: 加 withTimeout + 10s limit
- **XUL+HTML 事件绑定错误(2026-05-28)**: `html:input[type=checkbox]` 绑定 XUL `"command"` 事件而非 HTML `"change"` 事件，导致 11 个 checkbox 的实时保存从不触发。影响：模型能力(thinking/vision/imageGen/imageEdit)、功能分配(7个feature)。根因：XUL+HTML 混合架构中事件类型不匹配
- **getActive() fallback 链静默绕过用户意图(2026-05-28)**: 9处代码在 feature-specific 查找失败后 fallback 到 `getActive()`，使用户禁用的功能仍能通过 chat/agent provider 工作。修复：移除 fallback，无配置即报错
- **setModelForFeature 不触发 invalidateRegistryCache(2026-05-28)**: 切换 feature 分配后 provider 缓存不失效，React UI 切模型无效果
- **ImageAnalyzer/DiscoveryEngine provider 永久缓存(2026-05-28)**: 单例首次解析后不再重新评估，用户改配置不生效
- **removeProvider/removeModel 级联重分配到 models[0](2026-05-28)**: 删除模型后 feature 被分配给可能不支持该能力的首个模型。改为清空
- **EmbeddingsManager legacy OpenAI fallback(2026-05-28)**: 移除 embedding 配置后仍从旧 `ai.openai.apiKey` pref 读 key 静默重新启用
- **handleEditModelSave 测试顺序(2026-05-28)**: 测试连接时读 model 对象旧值，DOM checkbox 值在测试后才读取。修复：测试前先从 DOM 读取最新值

## Discovery
- **createDomain 超时 + 表单丢失(2026-06-05)**: DiscoveryDashboard handleCreateDomain catch 块 setError 触发顶级 error 视图，卸载 wizard 导致表单状态丢失。修复：re-throw 让 wizard 本地 catch 处理
- **Bridge setTimeout(0) 是必要的安全模式**: DiscoveryWindowBridge 移除 setTimeout 后与其他 6 个 bridge 不一致。ChatWindowBridge 注释说明目的：将 async Promise 拒绝与 message 事件处理器解耦。所有 bridge 必须保留此模式
- **DISCOVERY_LOCALE_KEYS 不完整(2026-06-05)**: Bridge 预取列表只注册了 70 个 key，但 React 组件实际用了 6 个未注册的 key，另有 46 个 locale/i10n 中已存在但未注册。**反复出现的模式**：新增 UI 组件时 locale 文件和 i10n.d.ts 都补了，但 Bridge 的 XXX_LOCALE_KEYS 数组漏了

## i18n 反复模式（重要）
- **三层一致性**: locale 文件(en-US/zh-CN/zh-TW) + typings/i10n.d.ts + Bridge XXX_LOCALE_KEYS 数组必须同步
- 最常见的遗漏是 Bridge LOCALE_KEYS 数组，因为它是独立维护的预取列表
- 每次添加新 UI 组件或新 getString key 时，必须检查三层是否都覆盖
- **2026-06-25 根本解决**: 通过 `scripts/gen-locale-keys.cjs` 从 typings/i10n.d.ts 自动派生 `ALL_LOCALE_KEYS`，废弃全部 7 个 Bridge 的手工 XXX_LOCALE_KEYS 数组。三层一致性降级为两层（FTL ↔ i10n.d.ts，scaffold 保证）。新增 getString key 只需保证 FTL 和 i10n.d.ts 有定义，Bridge 自动覆盖。

## Agent / Research / Session
- **ResearchClarification tag 选择无 re-render**: 加 forceUpdate
- **ImageAnalyzer initPromise 失败后永久缓存**: 初始化失败后所有后续调用都返回缓存的失败 Promise
- **handleLoadSession 不清除 activeResearchSessionId**: 切 session 时 research 状态泄漏

## Window Manager 设计原则（重要）
- **Gecko openDialog 同名窗口机制(2026-06-26)**: `mainWindow.openDialog(url, name, ...)` 当 name 已存在时（如 'leadero-brain-window'），Gecko 会在新窗口创建过程中**同步分发** unload 事件。此时如果 Manager 的 unload handler 调 `this.bridge?.destroy()`，会 destroy 刚创建的新 bridge。
- **bridge.destroyed=true 导致 iframe 裸 key(2026-06-26)**: `BaseWindowBridge.handleIframeMessage` 首行 `if (this.destroyed) return;` 静默丢弃 iframe 请求（包括 locale.getAll），iframe 的 `_localeCache` 永远为 null → getString 返回 key 本身（裸 key）。Brain/Discovery/Research 三个窗口同时坏，Usage 不受影响。
- **正确模式（UsageWindowManager 一直对）**: Manager 的 unload handler 只清空 Manager 状态（`this.xxxWin = null; this.bridge = null`），**不调 destroy**。bridge.destroy 由 XUL 入口文件的 onUnload 用**模块级 `_bridge` 变量**处理（不跨窗口混淆）。新增 Manager 必须遵循此模式。
- **复制-演进反模式代价**: Brain/Discovery/Research 三个 Manager 从 Usage 复制，但复制时引入了 `bridge?.destroy()` 调用，导致 race。UsageWindowManager 的"正确设计"没有回流到其他三个。
- **诊断方法**: 用集成测试 hook `BaseWindowBridge.prototype.destroy`（capture stack trace），比 Zotero.debug 可靠——scaffold stdout 不抓 Zotero.debug 输出，但抓测试 `debug()` 调用。`test/i18n-flow.spec.js` 是本次定位的核心工具，未来类似 bug 可参考其 hook 模式。
