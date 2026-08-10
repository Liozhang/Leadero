# 已修复的关键 Bug（2026-05 ~ 2026-07）

## Literature Search（2026-07-02）
- **FTL 纯 value 清空 XUL window 子节点 → iframe 容器丢失 → 无 UI**: `leadero-literature-search-window = Search Literature` 用了纯 value，导致 Fluent `translateRoot()` 把 `<window>` 的 textContent 设为该值，**清空 window 所有子节点**（含 `leadero-literature-iframe-container` 容器 div）。而 `literatureSearchWindow.js` 的 `translateRoot()`（行162）在 `createLiteratureSearchIframe()`（行182）**之前**执行 → 容器已被清空 → `getElementById("leadero-literature-iframe-container")` 返回 null → `if(!container) return` 静默退出 → 窗口只剩标题文本"Search Literature"，无 iframe 无 UI。**根因：其他 7 个独立窗口（tracking/brain/research/discovery/usage/pipeline/semantic）全部用 `.title` 属性形式（`key =\n    .title = xxx`），只有 literature 用了纯 value。** 修复：三 locale 改为 `.title` 属性形式，zh-TW 一并补全缺失的 key。**规则：XUL `<window>` 上的 `data-l10n-id` 必须用 `.title` 属性形式，禁止纯 value（Fluent 会把纯 value 写入元素的 textContent，对 `<window>` 这类容器即清空所有子节点）。新增独立窗口时务必 grep 对照已有窗口的 FTL 形式。** 现象（无报错却无 UI）极具迷惑性——`if(!container) return` 静默失败、无任何日志，需从 Fluent DOM 协议层面才能定位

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
- **ai@7 升级 — `_globalThis is not defined`(2026-07-03)**: 项目代码大量用 `_globalThis`（src/index.ts/hooks.ts/servicesInit.ts/AIProviderRegistry.ts 等核心启动代码）但**无任何声明**。v3 时 esbuild 打包 ai@3 时作为**副作用**生成了 `var _globalThis` helper，项目隐式依赖了这个第三方 bundle 副作用变量。ai@7 重写后不再触发该 helper → bundle 中 `_globalThis` 未定义 → Zotero bootstrap startup 抛 ReferenceError → addon 加载失败 → scaffold 报 `Plugin awaiting timeout`。**修复: esbuild banner 显式 `var _globalThis = globalThis;`(zotero-plugin.config.ts)。教训: 永远不要依赖跨包 bundle 泄漏的变量; tsc/build 看不到这类运行时隐式依赖,只有 Zotero 实测(npm test)暴露。诊断手段: waitForPlugin timeout 时,写诊断 spec(loadSubScript reload bundle + 读 Services.console / nsIScriptError)拿 bootstrap 真实错误,scaffold fail handler 会吞 assertion message 必须写 pref/文件绕过**
- **ai@7 升级 — `TransformStream is not defined`(2026-07-03)**: ai@7 依赖 eventsource-parser(SSE 解析),其 `EventSourceParserStream extends TransformStream` 在**模块顶层 class 定义**时即解析父类。Zotero SpiderMonkey 缺 Web Streams API(TransformStream/ReadableStream/WritableStream) → 模块加载即抛 ReferenceError。**修复: src/index.ts 顶部 `import "web-streams-polyfill/polyfill"`(必须先于 ai@7 加载,ESM 初始化顺序保证入口第一个 import 的无依赖 polyfill 先执行)。** 即使项目用自建 StreamingFetch 绕过 ai streamText,模块加载阶段的 class 定义也无法绕开。**规则: Zotero SpiderMonkey 缺 Web Streams API,任何依赖它(即使仅 import 链上)的库都需 polyfill; 类 `extends NativeClass` 在模块顶层定义时,父类在加载时即解析,无法靠"不调用"规避**
- **deep research 空输出 — ZoteroFetch mock Response.headers 缺迭代接口(2026-07-13)**: deep research 每个阶段立即"暂停"、无任何内容输出、仅新建几个空笔记和集合；**chat 聊天却完全正常**。控制台反复 `Can't queue event outside of a transaction`（无关噪声，被多层 catch 吞）。**根因**：`AIProviderRegistry.ts` 的 `ZoteroFetch.fetch`（Zotero.HTTP→fetch SDK 适配器）构造的 mock `Response.headers`（旧 :123-131）只有 `get`/`has`/`forEach`，**缺 `[Symbol.iterator]`/`entries`/`keys`/`values`**；而 `@ai-sdk/provider-utils/dist/index.js:815` 用 `Object.fromEntries([...response.headers])` **spread** headers。mock 不可迭代 → 抛 `response.headers is not iterable`。deep research 的 agent.execute **无 onStream → 走非流式 ZoteroFetch**，每个 phase 都崩；chat 传 onStream → 走流式 `StreamingFetch`（直接 Zotero.HTTP + SSE 解析，**不构造 Response**）→ 不触发。错误字符串被当成 report content → effectiveContent 非空但全是 "Error:..." → Bridge 兜底 emit paused → UI 显示"暂停"（吞错链，用户无感知）。**修复**：给 mock headers 补全 `entries`/`keys`/`values`/`[Symbol.iterator]`/`getSetCookie`（AIProviderRegistry.ts :135-144）。**教训**：①"X 崩 Y 正常"是路径分叉的破案钥匙——chat 流式 vs deep research 非流式，应第一时间沿分叉查适配层，而非查消费端（serper credits / AI 模型能力 / 事务错误全排除了但都没命中，绕了大圈）；②适配层 mock 必须实现完整接口（SDK 假设标准 Web API，会 spread/iterate/entries），手写 mock 只补用到的 get/has/forEach 会埋雷；③吞错链（失败被伪装成 paused、错误 content 被当 report）让根因难定位——错误必须透出 UI；④纯代码分析能定位的别绕大圈（curl 测单组件 / 运行时探针是兜底，先沿代码链推）

## Discovery
- **createDomain 超时 + 表单丢失(2026-06-05)**: DiscoveryDashboard handleCreateDomain catch 块 setError 触发顶级 error 视图，卸载 wizard 导致表单状态丢失。修复：re-throw 让 wizard 本地 catch 处理
- **Bridge setTimeout(0) 是必要的安全模式**: DiscoveryWindowBridge 移除 setTimeout 后与其他 6 个 bridge 不一致。ChatWindowBridge 注释说明目的：将 async Promise 拒绝与 message 事件处理器解耦。所有 bridge 必须保留此模式
- **DISCOVERY_LOCALE_KEYS 不完整(2026-06-05)**: Bridge 预取列表只注册了 70 个 key，但 React 组件实际用了 6 个未注册的 key，另有 46 个 locale/i10n 中已存在但未注册。**反复出现的模式**：新增 UI 组件时 locale 文件和 i10n.d.ts 都补了，但 Bridge 的 XXX_LOCALE_KEYS 数组漏了

## i18n 反复模式（重要）
- **三层一致性**: locale 文件(en-US/zh-CN/zh-TW) + typings/i10n.d.ts + Bridge XXX_LOCALE_KEYS 数组必须同步
- 最常见的遗漏是 Bridge LOCALE_KEYS 数组，因为它是独立维护的预取列表
- 每次添加新 UI 组件或新 getString key 时，必须检查三层是否都覆盖
- **2026-06-25 根本解决**: 通过 `scripts/gen-locale-keys.cjs` 从 typings/i10n.d.ts 自动派生 `ALL_LOCALE_KEYS`，废弃全部 7 个 Bridge 的手工 XXX_LOCALE_KEYS 数组。三层一致性降级为两层（FTL ↔ i10n.d.ts，scaffold 保证）。新增 getString key 只需保证 FTL 和 i10n.d.ts 有定义，Bridge 自动覆盖。
- **window.js formatValueSync 不自动加前缀(2026-06-29)**: window.js 用 `document.l10n.formatValueSync("leadero-window-init-failed")`（带前缀），但 FTL 定义是 `window-init-failed`（无前缀）。`formatValueSync` 是 Zotero/Firefox 原生 Fluent API，**不像 Leadero 的 `getString` 自动加 `leadero-` 前缀**，调用方必须用 FTL 完整 key 名。后果：key 找不到返回 null → `||` 兜底走英文 → "声称修复却无变化"。**规则：FTL 多数业务 key 无前缀（multi-agent-*/brain-*/window-init-failed 等），只有 `leadero-xxx-window` 这类 window title key 有前缀。window.js 调用方必须和 FTL 定义完全一致**。此 bug 由修复后独立审核发现，印证"修改完成后必须用不同子 agent 审核"——第一轮实施+自检都漏了。
- **三层 agent 压力测试方法论(2026-06-29)**: 排查任务用三轮 agent，每轮角色不同：① Explore 排查（倾向多报）→ ② 审核问题真实性（倾向证伪，本轮推翻了 3 个误报 + 补漏 2 个真 P1）→ ③ 审核修复正确性（发现 key 前缀真 bug）。跳过任何一轮都会出错：只做①会过度工程（修假问题），只做①②会 ship 失效修复（key 不匹配）。审核必须用不同 agent，禁止自写自审。

## Agent / Research / Session
- **ResearchClarification tag 选择无 re-render**: 加 forceUpdate
- **ImageAnalyzer initPromise 失败后永久缓存**: 初始化失败后所有后续调用都返回缓存的失败 Promise
- **handleLoadSession 不清除 activeResearchSessionId**: 切 session 时 research 状态泄漏

## Window Manager 设计原则（重要）
- **Gecko openDialog 同名窗口复用 + reload 清除 window 属性(2026-06-30,真正机制)**: `mainWindow.openDialog(url, name, ...)` 当 name 已存在时(如 'leadero-brain-window'),Gecko **复用同名窗口**并在其中**异步 reload** xhtml。reload 完成时**清除 window 对象的所有 expando 属性**(包括 Manager 注入的 `__brainBridge`)。即使 Manager 在 openDialog 返回后立即 `bridge.initialize(win)` 设置了 `__brainBridge`,reload 完成时仍会清除它 → iframe 的 `_bridge = window.__brainBridge || null` 拿到 null → createBrainIframe 重试 5s 拿不到 bridge → loading 卡死。**诊断关键**: `firstWin === reopenedWin`(同一 window 引用,Gecko 复用)但 `firstWin.__brainBridge` 在行 62 后 10ms 内从 bridgeB 变 undefined(reload 清除)。marker 实验证实所有 expando 都丢失(不是特定清除 `__brainBridge`)。
- **修复方案(2026-06-30):唯一 window name**: 7 个 WindowManager 的 openDialog name 从固定值('leadero-xxx-window')改为 `` `leadero-xxx-window-${Date.now()}` ``。每次 openDialog 用新 name,Gecko 不复用(没同名窗口),强制创建全新窗口 → 无 reload → `__bridge` 被设置后不会被清除。nsIWindowMediator 仍通过 `windowtype='leadero:xxx'` 查找,不受 name 变化影响。
- **Chat 的修复(2026-06-30)**: Chat 不走 _initFailed 路径,但每次 openChat 生成新 sessionId → findWindowBySession 找不到 → 总是 openDialog 固定 name → 同样触发 Gecko 复用 race。修复:openChat 加 findAnyOpenWindow + focus+return(用户不需要多开 Chat),命中已有窗口时若 sessionId 不同则 switchSession(保护 sidebar.ts:107 等)。
- **Gecko openDialog 同名窗口 unload 分发(2026-06-26,早期理解)**: Gecko 在复用同名窗口时也会分发 unload 事件。4afb89c4 修复了 unload handler 中的 `bridge.destroy()` 误杀(裸 key bug)。但 unload handler 中 `this.bridge = null` 这一行不是主要 race 源头——真正 race 是 reload 清除 window 属性。target 检查(`if this.xxxWin === xxxWin`)作为防御性保护保留。
- **bridge.destroyed=true 导致 iframe 裸 key(2026-06-26)**: `BaseWindowBridge.handleIframeMessage` 首行 `if (this.destroyed) return;` 静默丢弃 iframe 请求(包括 locale.getAll),iframe 的 `_localeCache` 永远为 null → getString 返回 key 本身(裸 key)。
- **正确模式**: Manager 的 unload handler 只清空 Manager 状态(`this.xxxWin = null; this.bridge = null`),**不调 destroy**。bridge.destroy 由 XUL 入口文件的 onUnload 用**模块级 `_bridge` 变量**处理(不跨窗口混淆)。**所有 openDialog 用唯一 name**(`leadero-xxx-window-${Date.now()}`),避免 Gecko 同名窗口复用 reload。新增 Manager 必须遵循此模式。
- **dashboard 重复打开:openDialog 返回引用变 Gecko dead wrapper(2026-07-01)**: 用户报告多次点击 tools→leadero 的 dashboard 菜单(研究/发现/跟踪/语义/用量/方法/学术脑)会重复打开多个窗口,而 chat 只 focus、cron 靠固定 name 走 Gecko 同名复用也不重开。**真正根因**:7 个 dashboard Manager 的 focus 保护 `if (this.xxxWin && !this.xxxWin.closed)` 依赖 `this.xxxWin`(`openDialog()` 返回的 JS wrapper 引用),但该引用在 Gecko 下会变 **dead wrapper**,`.closed`/`._initFailed` 访问失真 → 保护误判跳过 → 重复 `openDialog`(唯一 name 不复用,每次新建)。诊断证据(test/window-reopen-race.spec.js 的 Dashboard focus+return describe):countAfterFirst=1 但 countAfterSecond=2,firstWinClosed=false(旧窗口没关),firstBridgeDestroyedAfter=false(unload 没触发),firstFocusError=null(用 fresh 引用 focus 不抛)。**关键区分**:`firstWin`(`getWindowByType` 返回的 fresh 引用)≠ `this.xxxWin`(`openDialog` 返回的引用,可能 dead)——两者表面都是同一窗口,行为却不同。中间还排查过 focus catch 抛异常假设(改后无效,排除)和 _initFailed 假设(window._initFailed 实际是 researchWindow.js 的 `var _initFailed` 挂全局,但 fallback timer 10s 未触发,值为 false)。
- **修复方案 3(2026-07-01):nsIWindowMediator 替代 openDialog 引用**: 7 个 Manager 的 focus 保护从 `if (this.xxxWin && !this.xxxWin.closed)` 改为 `const existing = wm.getMostRecentWindow('leadero:xxx'); if (existing && !existing.closed) { existing.focus(); return; }`。`nsIWindowMediator` 从原生窗口表查询,返回 fresh live XPConnect wrapper,`.closed` 准确,绕过 openDialog JS wrapper 的 dead 问题。**同时去掉 `_initFailed` 的 close+reopen 路径**(close 失败 + openDialog = 多窗口)。窗口存在就 focus(失败也只 Zotero.debug + return),绝不主动重开。chat 不受影响(chat 的 findAnyOpenWindow 检查 `nativeWindow.closed`,chat 窗口生命周期未复现 dead wrapper;且 chat focus 失败只 debug 不重开,行为更稳)。方案 1(只改 focus catch 不清状态)无效,因为根因不在 focus catch 而在 `.closed` 误判。
- **教训:防御性 close+reopen 反模式 + nsIWindowMediator 是 chrome window 单例识别的正确原语**: Gecko 下 `this.xxxWin.close()` 也依赖同一 dead wrapper,会同样失败。本意"窗口 stale 就重开"变成"旧窗口残留 + 新窗口 = 多窗口",比不做防御更糟。识别 chrome window 是否已打开,应该用 **nsIWindowMediator.getMostRecentWindow(windowtype)**(原生窗口表,跨 wrapper 权威),而非持有 `openDialog` 返回的 JS wrapper 字段去读 `.closed`。诊断时注意 `getWindowByType` 返回的 fresh 引用与 Manager 持有的 openDialog 引用是**两个 wrapper**,不能用一个的行为推断另一个(fresh 引用 focus 不抛 ≠ dead 引用 focus 不抛)。
- **诊断方法**: 用集成测试 hook `BaseWindowBridge.prototype.initialize`(记录每次调用的 win/this) + 多时间点 timeline 检查 + marker 实验(设置 `__testMarker` 区分"window 属性被重置" vs "特定属性被清除")。scaffold stdout 不抓 Zotero.debug 输出,但抓测试 `debug()` 调用。stdout buffer 有限,前面 spec 的 debug 输出可能被截断,需把诊断放在最后运行的 spec 中。

## Cleanup / Notifier 时序（重要）
- **Zotero 删除 regular item 时先递归删子 items 再触发父 delete 通知(2026-06-28)**: `zotero/xpcom/data/item.js:5538-5548` 显示 erase regular item 时先用 SQL 查所有子 notes/attachments itemID，递归调用每个子的 `erase()`（每个子触发独立 delete 通知），最后才删父 item + 触发父 delete 通知。**后果**：Leadero 的 `basic.ts:111-124` 在收到父 delete 通知时调 `item.getNotes()` 想拿子 noteID 来清版本，但此时子 notes 已从 DB 删除，`getNotes()` 返回空数组，**笔记版本清理静默失效**，`leadero_note_versions` 累积孤儿。第 124 行 `catch { /* item may be unloaded on delete */ }` 静默吞错掩盖了问题。
- **修复方案（orphan sweep 兜底）**: 模仿 `PdfChunkStore.deleteOrphans`，给 `NoteVersionStore` 加 `deleteOrphans()` 方法（`DELETE FROM ... WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`），在 item delete 处理末尾扫一次。即使 per-note 清理因时序竞争失效，orphan sweep 也能兜底。**新代码遇到依赖 Zotero 数据完整性的清理时，必须配 orphan sweep，不能假设 `getNotes()`/`getAttachments()` 在 delete 事件里还能正常工作**。
- **Notifier 监听选择（trash vs delete）**: `Zotero.Items.trashTx()` 触发 `'trash'` 事件 + `'modify'` 事件，`eraseTx()` 触发 `'delete'` 事件。Leadero 的 `basic.ts:71` 只监听 `event === "delete"`（不监听 trash）——用户从垃圾桶恢复时不会因提前清理丢数据。`ItemMetricsTracker` 监听 `delete || trash` 是例外（metrics 是缓存，可以更激进清）。**新加清理逻辑默认监听 delete-only**，除非有明确理由提前到 trash。

## Cleanup / 统计数据保留（重要）
- **`DELETE FROM ... WHERE item_id IN (...)` 会追溯改写历史统计(2026-06-28)**: `TokenUsageStore.getStats` 用 `SELECT SUM(total_tokens) FROM leadero_token_usage WHERE created_at BETWEEN ...` 实时聚合现存记录。删 item 时 `DELETE FROM leadero_token_usage WHERE item_id = ?` 物理删除行 → 历史月份的"本月 token 用量"立刻减少。`ReadingTimeStore` 同模式,`getHeatmapData` 也会出现历史日期变空白。**用户直觉**：账单 = 历史事实，不应被追溯改写（电信/信用卡/云服务账单都是只追加）。
- **修复方案（UPDATE NULL 替代 DELETE）**: 改名 `deleteByItemIds → clearItemIds`，SQL 改为 `UPDATE ... SET item_id = NULL WHERE item_id IN (...)`。行保留，SUM 不变，只是 `byItem` breakdown 多一个"未知条目"分桶。**规则：账单/统计类数据（token 用量、阅读时间、引用数）必须保留行；索引/缓存类数据（embedding、pdf chunks、metrics）可以物理删除**。
- **SQLite NOT NULL → NULL 必须 CREATE-new + INSERT + DROP + RENAME(2026-06-28)**: `leadero_reading_time.item_id` 是 NOT NULL（旧 schema），要支持 UPDATE NULL 必须先改 nullable。SQLite 不能直接 ALTER NOT NULL，标准迁移：CREATE TABLE _v2 (nullable) → INSERT INTO _v2 SELECT 所有字段 FROM 旧表 → DROP TABLE 旧表 → ALTER TABLE _v2 RENAME TO 旧表名 → 重建索引。整个流程必须在 `executeTransaction` 内（失败回滚不丢数据）。用 `if (currentVersion === 1)` 守护，fresh install（currentVersion=0）直接 CREATE v2 schema 跳过重建。
- **清理指针 vs 清理内容**：itemID 是"指针"，description/excerpt/消息是"内容"。删除 item 时，**只清指针，保留内容**。概念跨 item 共享时尤其重要——`leadero_academic_knowledge.source_item_ids` JSON 数组里只移除被删 itemID，concept 本身保留（因为同一概念被 N 篇论文共享）。`DomainEntityStore.related_item_ids`、`entity_evidence.parent_item_id`、`chat_sessions.context.itemId` 都遵循此模式。参照 `AcademicBrainStore.cleanupForItems`（已正确实现）作为模板。
- **JSON 数组里的 itemID 不能用 SQL LIKE 删除(2026-06-28)**: `LIKE '%"itemId":123%'` 会误匹配字符串内容里的相同数字。正确做法：`SELECT 所有候选行 → 应用层 JSON.parse + Array.filter + Set.has → 事务批量 UPDATE`。损坏 JSON 的行 try/catch 跳过，不"修复"用户数据。`AcademicBrainStore.cleanupForItems`、`DomainEntityStore.removeItemReferences`、`SessionRepo._scrubContextFields` 都是此模式。

## Cleanup / 反复出现的模式（重要）
- **新加 itemID 关联数据时必须同步加 delete 清理**: 每次给 Leadero 加新表/字段引用 Zotero itemID 时，必须在 `basic.ts` 的 item delete `Promise.allSettled` 数组里同步加清理调用。否则就累积孤儿引用，长期导致 UI 跳转失败、统计错乱。`getUnifiedItemView` 这类视图会暴露悬空引用给用户。
- **清理方法必须失败容错**: 用 `Promise.allSettled`（不是 `Promise.all`）+ 每个 store 内部 try/catch + `Zotero.debug` log。一个 store 失败不能阻塞其他清理。但 fire-and-forget IIFE 的代价是失败被静默吞掉——配 orphan sweep 兜底，或加自检脚本定期扫描。
- **测试基础设施前置**: 新加 store 方法时，先在 `servicesInit.ts` 的 `(_globalThis as any).addon.<namespace>` 暴露（参照 tracking、cleanup 两个 namespace），集成测试通过 `Zotero.Leadero.<namespace>.<store>` 访问，不依赖 ES import（spec.js 在 Zotero 内不一定支持）。
- **commit 时 `git status` 自检**: subagent commit 时容易把工作区无关文件（如 tracking 修改）一起 commit。实施者必须 `git status` 确认只 add 本任务相关文件。本次 Task 0 implementer 把工作区遗留的 tracking 修改 split 成 2 个 commit 混入 feature branch——虽然内容是真实 bug fix 不算坏，但 branch 历史不纯净。

