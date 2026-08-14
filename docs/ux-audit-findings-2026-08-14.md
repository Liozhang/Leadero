# LeadeRo 前端 / UI 用户体验审计清单（已核实）

> **日期**：2026-08-14　**范围**：`src/react`（226 tsx）+ `addon/content`（35 CSS ≈1.9 万行）+ Zotero 集成点（menuManager / shortcuts / windowLifecycle）。
> **方法**：5 路并行维度扫描（聊天对话 / Hub 设置 / 长时任务 / 可访问性与一致性 / 入口与导航）→ 主 agent 对全部 High 项及最反直觉断言亲验复核（主题媒体查询、citation-picker 作用域、排序闭包、错误消息渲染均已实锤）。
> **用法**：每项有稳定 ID 与复选框，修完打勾并注明 commit。行号为 2026-08-14 快照，代码移动后请按符号搜索。
> **对照**：本文只收 UX/UI 问题；架构与正确性问题见 `docs/audit-findings-2026-08-14.md`（4C/19H/38M/43L）。两文无重复收录。
> **修复进度（2026-08-14 第二轮）**：已修 21 项（H2-H7、H11、H13、H14 除外见各条、M2/M14/M18/M19/M21/M24/M29、L4/L11/L12/L14/L23，L1 部分修复）。UX-H1 经 Zotero 一手源码裁定部分为误报，见该条更正。

---

## 🔴 HIGH（14）

### - [x] UX-H1　主题链路（2026-08-14 二轮裁定：子问题 1/2 为误报，3/4 已修）
- **裁定更正（对照 Zotero 一手源码 `chrome/content/zotero/xpcom/uiProperties.js` + `preferences_general.xhtml`）**：
  1. ~~"自有 token 绑定 OS prefers-color-scheme，与 Zotero uiTheme 分裂"~~ **误报**。Zotero 7 无 `uiTheme` pref，主题 pref 是 `browser.theme.toolbar-theme`，Gecko 对 **chrome 文档**（leadero 的 `chrome://` iframe 全部是）将该 pref 映射到 `prefers-color-scheme`——Zotero 自身 SCSS 也全靠该媒体查询实现暗色。因此 tokens.css 媒体查询与注入变量**同源跟随 Zotero 主题**，不会分裂。侧栏/reader 是 XUL 主窗口直接挂载（原生级联），同样一致。
  2. ~~"theme-fallback 暗色修复块缺 :not(.theme-injected) 守卫"~~ **误报**。该块故意引用注入的 Zotero 变量做暗色修复，加守卫反而会破坏它；首块（fallback 变量定义）已有守卫。
  3. **真实问题（已修）**：注入是一次性快照，运行期切主题/字号后过期。修复：chatWindow.js / hubWindow.js 注入幂等化（`leadero-theme-inject` class 标记、重注入前移除旧 style），并监听 `matchMedia('(prefers-color-scheme: dark)')` change（chrome 文档下覆盖手动切换+auto 跟随 OS 两种情况）与 `UIPropertiesChanged`（字号/密度）实时重注入。注意：hub 原有的 MutationObserver 在主题切换时**不会触发**（Zotero 主题无任何属性级信号），只覆盖字号变化，已补 matchMedia。
  4. **真实问题（已修）**：chat 窗口注入列表缺 `--material-background`（`leadero-layout.css:110`、`leadero-brain.css:495` 引用，且 `.theme-injected` 使 fallback 失效）且与 hub 列表不一致。修复：chat 列表与 hub 完整列表对齐（含 accent 全系/brand/typography）。

### - [x] UX-H2　引用消歧 picker：CSS 作用域失效 + XUL 侧栏完全不可用 + 前景色误用当背景
  （已修 2026-08-14：挂载点改 `.leadero-root` 优先 + documentElement 兜底修复 XUL 场景、背景改 `--material-sidepane`——由并行会话完成；补 `if (!root) return` 判空）
- **位置**：`src/react/components/Markdown/MarkdownRenderer.tsx:183`、`addon/content/chat/react/leadero-markdown.css:160-166`
- **症状**：picker 挂到 `doc.body`，但样式全是 `.leadero-root .citation-picker` 后代选择器 → chat 窗口中样式整体不生效（页面底部无样式裸列表）；Zotero 主窗口 XUL 挂载时 `doc.body` 为 undefined 直接 return → **(作者, 年份) 消歧在侧栏完全不可用**；`markdown.css:165` 用 `var(--fill-primary)`（正文文字色）当背景，即使作用域修好也深底深字。
- **修复要点**：picker 挂到 `.leadero-root` 内或选择器改 `.citation-picker` 顶层作用域；XUL 场景 fallback 到主 document.documentElement；背景改 `--material-sidepane`。
- **核实**：✅（appendChild body 与 :165 实测确认）

### - [x] UX-H3　聊天 API 失败几乎不可见；带重试按钮的 RunErrorDisplay 是死代码
  （已修 2026-08-14：移除 MessageList 对 error 的拦截、错误 run 不再渲染用户气泡、`isLastRun` 语义与 `isRunning` 解耦）
- **位置**：`src/react/components/MessageList/MessageList.tsx:272-290` vs `src/react/components/AgentRun/AgentRunView.tsx:71-78`
- **症状**：error 角色消息在进入 AgentRunView 之前被拦截，渲染为居中、斜体、`text-xs` 小字（原始错误文本直过 MarkdownRenderer）；带友好文案 + Retry 按钮的 `RunErrorDisplay` 实际永不渲染。用户注意不到失败，也无重试入口。
- **修复要点**：error run 走 RunErrorDisplay 渲染路径；`locale.ts:131` 归类失败时避免拼接原始 error 前 120 字符（技术栈/JSON 泄漏）。
- **核实**：✅

### - [x] UX-H4　会话内搜索高亮把 `<mark>` 注入 markdown 源码，毁代码块与文档结构
  （已修 2026-08-14：高亮改为保护区感知——跳过围栏/行内代码、HTML 标签、链接目标、数学公式；PreHandler 对非字符串 children 递归提取纯文本兜底）
- **位置**：`src/react/components/Markdown/MarkdownRenderer.tsx:266-273` + `Markdown/components.tsx:34-36`
- **症状**：高亮作用于原始 markdown：命中代码块内文字后 `PreHandler` 收到的 children 非字符串 → `code = ""` 渲染成**空白代码块**；命中链接 URL / 表格分隔符 / HTML 属性时破坏文档结构。
- **修复要点**：高亮下沉到渲染后 DOM（或仅对段落纯文本节点生效），不要改写 markdown 源。
- **核实**：🔶

### - [x] UX-H5　推荐面板数据冻结：切换 Zotero 选中条目后新数据全被丢弃
  （已修 2026-08-14：`recommendations_loaded` 改为 latest-wins（后端每轮请求先取消旧轮询+emit 前查 cancel 标志，最新事件必然最新）；新增 2.5s 选区轮询驱动跟随刷新；头部显示源文献标题）
- **位置**：`src/react/components/CrossLink/PaperRecommendPanel.tsx:40-44`
- **症状**：`activeItemId` 仅首次加载捕获，之后 `data.itemId !== activeItemId.current` 把所有刷新数据丢弃 → 面板静默冻结在第一次打开时的文献上，且标题不显示当前源文献名，用户无从察觉。
- **修复要点**：itemId 变化时更新 ref 并重新加载；面板头部显示源文献标题。
- **核实**：🔶

### - [x] UX-H6　API Key 保存失败零反馈
  （已修 2026-08-14：ApiKeyInput 失败 toast `hub-settings-save-failed`，ApiKeysSection 保持 rethrow 单点提示）
- **位置**：`src/react/components/Hub/settings/ApiKeyInput.tsx:123-127` + `ApiKeysSection.tsx:112-116`
- **症状**：保存失败只 `console.error` 并回滚输入框，无 toast/红字；用户以为已保存但值悄悄变回旧值（两层 catch 均吞错）。
- **修复要点**：失败时 toast `hub-settings-save-failed`（FTL key 已存在）并保持编辑态高亮。
- **核实**：🔶

### - [x] UX-H7　mask 态"显示明文"眼睛按钮点击无效
  （已修 2026-08-14：revealed 时渲染明文 + font-mono）
- **位置**：`src/react/components/Hub/settings/ApiKeyInput.tsx:178-198`
- **症状**：已配置 key 的掩码行点 eye 只切换图标，`maskKey(value)` 恒渲染掩码，`revealed` 状态无显示效果——点"显示"永远看不到明文。
- **修复要点**：非编辑态 revealed 时渲染明文（可加短暂自动隐藏）。
- **核实**：🔶

### - [x] UX-H8　向导之后无处测试 Provider 连接；后台健康检查结果不回显
  （部分修复 2026-08-14 三轮：ProviderDetailPage 加测试连接按钮+结果徽章（复用 provider.testConnection）；健康徽章未做——ProviderHealthChecker 与 AI Provider 无关、AIProviderHealthChecker 无 RPC 暴露）
- **位置**：`src/react/components/Hub/settings/AiModelsSection.tsx:366-573`（无 test 按钮）、`ApiKeysSection.tsx:14`
- **症状**：`provider.testConnection` 仅 QuickStartWizard 调用；完成后用户再无入口验证 key/endpoint，只能等聊天报错。ProviderHealthChecker 在跑但卡片 UI 无健康标记。
- **修复要点**：ProviderDetailPage 加"测试连接"按钮 + 健康状态徽章（复用 healthChecker 结果）。
- **核实**：🔶

### - [x] UX-H9　右键菜单项永远可点，空选区时静默失败
  （已修 2026-08-14 三轮：共享 ensureSelection 守卫推广 17 处（含审计外同病）；菜单 popupshowing 动态 disabled，5 个不依赖选区的 action 豁免）
- **位置**：`src/modules/menuManager.ts:78-85`、`src/shortcuts/batch.ts:9,35,59,78`、`copy.ts:8`、`analysis.ts:8,33,80,95,129`
- **症状**：未选条目时菜单不灰显，点击后 `if (ids.length === 0) return;` 无任何提示，用户以为功能坏了。`MenuRegistration.ts:80-86` 集合菜单取不到选中集合也静默跳过。对照：`tracking.ts:15-17` 有"请先选择一条"守卫通知，是正确范式但未推广。
- **修复要点**：菜单按选区动态 disabled；空选区统一走提示通知（推广 tracking 范式）。
- **核实**：🔶

### - [x] UX-H10　右键菜单分析功能结果全部硬编码英文
  （已修 2026-08-14 三轮：analysis.ts/MenuRegistration 全部 getString 化，27 个 ux3-menu-* key）
- **位置**：`src/shortcuts/analysis.ts:28,54,62,86,89,190,200`、`src/ui/MenuRegistration.ts:83,109`
- **症状**：标签建议/反链/趋势/智能推荐输出 "**Tag Suggestions**"、"**Research Trends**"、"Smart Recommend: No similar papers found." 等英文，绕过 i18n；进度窗 "Linking failed:"、"Error: …" 同样英文。
- **修复要点**：全部走 `getString()`，补 FTL key。
- **核实**：🔶

### - [x] UX-H11　中文硬编码 UI 文案（英文用户会看到中文）
  （已修 2026-08-14：三处均 FTL 化——chat-citation-nav-*、ui-combobox-no-match、hub-settings-model-not-downloaded）
- **位置**：`src/react/components/ui/BackendEventToastBridge.tsx:35-36`（"该文献未找到 PDF 附件…"）、`ui/combobox.tsx:111`（"无匹配项"）、`Hub/settings/AiModelsSection.tsx:1277`（"(未下载)"）
- **症状**：全库字面中文用户可见串仅这 3 组，但均未走 i18n。
- **修复要点**：改 `getString()` + 三语言 FTL。
- **核实**：🔶

### - [x] UX-H12　编辑消息用 window.prompt 原生弹窗，且不触发重新生成
  （已修 2026-08-14 三轮：行内编辑器替换 prompt——原位 textarea + 取消/保存/保存并重新生成，Esc/Ctrl+Enter；顺带修 iframe 模式 updateMessage 丢参 bug）
- **位置**：`src/react/hooks/useSessionManager.ts:765-787`
- **症状**：iframe 环境 prompt 可能被宿主禁用；长文编辑体验极差；只改文本不重新生成后续回复，编辑后上下文不一致。另外编辑失败被静默吞（:784）。
- **修复要点**：改行内/对话框编辑器；编辑后提供"重新生成"选项。
- **核实**：🔶

### - [x] UX-H13　研究 Cancel/Resume 失败后按钮永久 disabled
  （已修 2026-08-14：await + finally 复位 actionLoading）
- **位置**：`src/react/components/Research/ActiveResearchView.tsx:76-84`
- **症状**：`actionLoading` 置 true 后本组件无复位逻辑；后端 cancel 失败（错误只在 Hub Banner）→ 按钮永久停留在 loading 态，无法重试取消或恢复。
- **修复要点**：finally 复位 + 失败 toast + 重试。
- **核实**：🔶

### - [x] UX-H14　证据收集失败在无论证时完全不可见
  （已修 2026-08-14 三轮：anatomy 条件加 evidenceErrors>0 + 红色徽标计数；空态不再吞掉仅有错误的情况）
- **位置**：`src/react/components/Research/CompletedResearchView.tsx:163-172, 556-565`
- **症状**：唯一展示 `evidenceErrors`（PDF 解析失败、抓取错误）的 "anatomy" 标签页仅在 `toulminArgCount || uncertaintySignalCount > 0` 时渲染；只有证据失败而论证提取为 0 的研究，部分失败上下文完全不可见。
- **修复要点**：渲染条件加上 `evidenceErrors.length > 0`，并对该 tab 加错误徽标。
- **核实**：🔶

---

## 🟠 MEDIUM（41）

### 交互与状态

- [x] **UX-M1**　无语言标注且 ≤20 行的代码块没有复制按钮（模型常输出无标注代码块）——`Markdown/CodeBlock.tsx:61`。头部栏条件改为恒渲染复制按钮。
  （已修：头部栏恒渲染，复制按钮常驻）
- [x] **UX-M2**　粘贴超 50,000 字符静默截断，无任何提示（字数计数器 80% 才出现）——`Input/ChatInput.tsx:386-389`。截断时 toast 提示。
  （已修 2026-08-14：toast `chat-input-truncated` + 去重 ref 防边界连弹）
- [x] **UX-M3**　切换会话时附件（图片/条目/文件/引文/集合）无条件清空且无警告，而输入文本却保留，行为不一致——`ChatInput.tsx:118-136`。清空前确认或提示。
  （已修：附件改为与文本一致地跨会话保留；仅跨 PDF 的 quote 因 itemId 不匹配才丢弃）
- [x] **UX-M4**　任何消息无法删除单条（只能整个 undo 或清空会话）——`AgentRun/UserRequest.tsx:146`、`ModelResponse.tsx:199`。
  （已修：新增 deleteMessage bridge handler（chatHistoryStore.deleteMessage）+ 消息操作区删除按钮；乐观删+失败自动恢复，无 undo——后端无按原 id 重插 API）
- [x] **UX-M5**　"存为笔记" fire-and-forget 立即弹"保存成功"，后端失败也显示成功——`useSessionManager.ts:800-805`。
  （已修：await saveNote 按结果分别 toast）
- [x] **UX-M6**　清空消息/新建会话失败静默吞错（注释自述"错误提示已被移除"）——`useSessionManager.ts:650-652, 694-696`。
  （已修：清空/新建失败 toast）
- [x] **UX-M7**　会话重命名只能双击标题触发，悬停操作区无入口，不可发现——`Sidebar/SessionItem.tsx:58-62`。
  （已修：hover 操作区加重命名铅笔按钮，双击保留）
- [x] **UX-M8**　会话列表无未读标记：后台完成的回复在其他会话项上无任何指示。
  （已修：execution_end 带 sessionId——非当前会话完成即标未读圆点，打开清除）
- [x] **UX-M9**　首页建议卡片发送 slash 命令的**描述文本**作为普通消息，未选条目时语义落空——`HomePage.tsx:84-90`。
  （部分修复：改为发送前守卫——无选中条目 toast 提示且不发送；未改发 slash 命令：SLASH_COMMANDS 与后端均无 /summarize 解释器，发送命令字符串会更糟）
- [x] **UX-M10**　模型长思考只显示静态"正在生成"，无耗时计时、无心跳差异，无法区分思考中/卡死——`AgentRun/RunStatusIndicator.tsx:43-55`。
  （已修：思考态加 mm:ss 计时器，从挂载起算）
- [x] **UX-M11**　reader 侧栏一打开就为每个 PDF 自动创建空会话（从不对话也留痕），会话列表被噪声填满——`Sidebar/ChatSidebar.tsx:99-137`。延迟到首条消息再建。
  （已修：空会话不再 prepend 进会话列表——内存会话首条消息时才持久化，列表 DB 驱动自然过滤）

### 设置（Hub）

- [x] **UX-M12**　Provider 详情页 API Key `type="text"` 明文裸露（未复用 ApiKeyInput 掩码）——`AiModelsSection.tsx:512-521`。
  （已修：详情页 apiKey 换 ApiKeyInput 组件，获得 mask/eye/复制/校验全套）
- [x] **UX-M13**　button 嵌套 button 非法 DOM（Provider 卡片头内嵌 edit/delete），ApiKeyInput.tsx:159 注释明知故犯——`AiModelsSection.tsx:1046-1101`。外层改 div[role=button] 或用卡片布局。
  （已修：外层改 div role=button + 键盘处理，内层按钮 stopPropagation）
- [x] **UX-M14**　首次进入设置默认落在 "API Keys"（22 个密钥字段）而非设计注释声称的 QuickStartWizard——`SettingsPane.tsx:407-408`。
  （已修 2026-08-14：默认分区改 "ai-models"）
- [x] **UX-M15**　MCP / 自定义 PDF 源行删除无确认无撤销（与 Agent/Tracker 删除有 confirm 不一致）——`McpSection.tsx:140,200-218`、`CustomPdfSourcesSection.tsx:136-138,197-215`。
  （已修：useConfirm + 成功 toast）
- [x] **UX-M16**　API Keys 表单仅挂载时读一次 pref，无 `prefChanged` 订阅（对照 SecuritySection.tsx:81-101 有），外部改 key 后本窗口永久陈旧——`ApiKeysSection.tsx:71-98`。
  （已修：leadero:prefChanged 订阅增量刷新）
- [x] **UX-M17**　JSON 校验失败静默阻止保存且 `editing` 永不复位（外部 pref 变更不再同步），仅行内小红字且未 i18n——`PrefFields.tsx:334-342`。
  （已修：editing 复位恢复外部同步，红字 FTL 化）
- [x] **UX-M18**　ModelDetailPage 数字字段无 clamp，清空 blur 提交 `v ?? 0`，contextWindow/temperature 可静默写成 0——`AiModelsSection.tsx:232,246-253`。
  （已修 2026-08-14：committedRef 快照 + blur 校验回滚，temperature [0,2]、contextWindow/maxOutputTokens 正整数）
- [x] **UX-M19**　OAuth 登出确认框复用 `hub-settings-delete-confirm`（"确定删除 {name} 吗?"），误导用户以为删整个 Provider——`AiModelsSection.tsx:434-437`。
  （已修 2026-08-14：新 key `hub-settings-oauth-logout-confirm`）
- [x] **UX-M20**　⌘K 命令面板仅 9 个导航命令，26 个设置分区一个搜不到——`hubCommands.ts:50-65`。把设置分区/常见操作注册进 palette。
  （已修：26 个设置分区注册进 ⌘K 面板，深链 focusSettingsSection；修了 HubShellV2 面包屑覆盖坑）
- [x] **UX-M21**　OAuth 状态未知（null）与 false 渲染相同"未连接"，误导——`AiModelsSection.tsx:560-564`。
  （已修 2026-08-14：null 显示 `hub-settings-oauth-checking`）

### 长时任务

- [x] **UX-M22**　取消数分钟的研究运行单击立即生效、无二次确认（对照删除按钮反而有 ConfirmButton）——`Research/ActiveResearchView.tsx:255-264`；聊天内 `Agent/ResearchProgressView.tsx:135-143` 同。
  （已修：Cancel 走 useConfirm（danger），Resume 不确认；聊天内视图同步）
- [x] **UX-M23**　文献检索 60s 内只有无文字 spinner 空态，无逐源进度（"正在检索 Crossref…3/5"）——`LiteratureSearchDashboard.tsx:572-573`；期刊检索同——`JournalSearchDashboard.tsx:265-266`。
  （部分修复：检索态显示源数量+已耗时+不定进度条；逐源进度未做——后端检索循环零事件 emit，改后端一行 notify 即可升级）
- [x] **UX-M24**　排序下拉 `setSortBy(v)` 后立即 `onSearch()`，闭包捕获旧值，需切换两次才生效（功能 bug）——`JournalSearchDashboard.tsx:249-253`。
  （已修 2026-08-14：onSearch 接受 nextSort 覆盖参数）
- [x] **UX-M25**　发起检索先 `setResults([])` 清空旧结果，新检索超时/失败后旧结果不可恢复——`LiteratureSearchDashboard.tsx:98`。失败时保留旧结果 + 横幅。
  （已修：旧结果保留+置灰+检索中横条，仅新请求成功才替换；竞态守卫兼容）
- [x] **UX-M26**　任务列表任一错误（含"取消任务失败"）整体替换渲染为错误横幅，运行中任务卡片全部消失——`Agent/TaskListPanel.tsx:255-258`。
  （已修：错误横幅叠加在列表顶部，任务卡片不再消失）
- [x] **UX-M27**　终态任务 hover 即标记 notified，60s 后 fade-out 驱逐；鼠标扫过列表后已完成卡片阅读中途消失——`TaskListPanel.tsx:59,169,223-234`。
  （已修：驱逐 60s→10 分钟，hover 中卡片跳过驱逐）
- [x] **UX-M28**　失败子 agent 任务无重试按钮、无产物查看入口，唯一出路是整体 regenerate——`Agent/TaskCard.tsx:156-160`。
  （部分修复：失败卡片错误详情展开+复制；重试按钮未做——tasks RPC 仅 list/cancel/markNotified，dispatch 未暴露）
- [x] **UX-M29**　校验面板默认折叠，即使 citation/claim 标红，具体错误引用默认不可见——`AgentRun/VerificationPanel.tsx:75`。有错误时自动展开或加徽标。
  （已修 2026-08-14：flagged/degraded > 0 时默认展开）
- [x] **UX-M30**　"矛盾"识别靠英文启发式（warning 须同时含 "supports"+"contradicts"），非英文 warning 时矛盾永远归零——`Research/EvidenceMapTab.tsx:57-60`。改结构化元数据。
  （部分修复：启发式加 [beliefrevisor] 前缀直判+中文关键词成对匹配；根治需后端把 Conflict[] 结构化进 report（现仅 string[] warnings））
- [x] **UX-M31**　全流程无总体进度百分比/ETA；最长的 exploration/deep-dive 阶段只有 spinner 点——`ActiveResearchView.tsx:142-157`、`active/StageCard.tsx:123-139`。
  （已修：总览条 x/5 阶段+总耗时 mm:ss；聊天内视图同步；ETA 未做（无各阶段历史时长数据））
- [x] **UX-M32**　检索结果无导出/复制清单（只有导入 Zotero）、50 条硬截断无分页——`LiteratureSearchDashboard.tsx:580-803`。
  （部分修复：复制清单+CSV 导出（RFC4180+BOM）+上限提示；分页未做——后端 slice(0,maxResults) 截断，前端无全量数据）

### 入口与导航

- [x] **UX-M33**　两套 Toast 系统并行：jotai 版（无去重、无上限、顶部右侧）与 Base UI 版（limit=5、action、底部右侧）并存，视觉行为不一致——`atoms/chat.ts:50-57` vs `ui/Toast.tsx`。合并到 Base UI 版。
  （部分修复：jotai Toast 加去重/上限 5/error 6s/hover 暂停，行为与 Base UI 版对齐；双系统合并为长期项（并入 L26））
- [x] **UX-M34**　错误 toast 也 4 秒消失且悬停不暂停，长消息读不完——`Toast/ToastItem.tsx:23,35-41`。
  （已修：并入 M33）
- [x] **UX-M35**　推荐的外部（未入库）文献点击是 no-op，但仍渲染 `role="button" tabIndex=0`，Enter 毫无反应——`CrossLink/RecommendItem.tsx:31-36`。应打开 DOI/URL。
  （已修：外部条目开 doi.org/url，失败复制+toast；无链接字段时移除 role=button）
- [x] **UX-M36**　推荐无"为什么推荐"解释、无 dismiss/反馈通道；DOI 显示为常量文字 "DOI"（实际号码藏在 tooltip）——`RecommendItem.tsx:68-99`。
  （部分修复：显示真实 DOI+confidence 百分比徽章+dismiss/撤销；文本化解释未做——数据无 reason 字段）
- [x] **UX-M37**　推荐分类默认全折叠，打开只见 "Citations 12 / Similar 8" 行；加载中仅 12px spinner 无骨架屏——`RecommendCategory.tsx:28`。
  （已修：首个分类自动展开+3 行 shimmer 骨架）
- [x] **UX-M38**　CrossLink 唯一入口是会话列表头部一个小按钮，ChatPane/Hub 均无入口；进入后侧栏整体替换，关闭只有 "×" 无返回语义——`SessionPane.tsx:255-261`、`ChatSidebar.tsx:205-212`。
  （已修：ChatPane 工具栏加入口；recommend 视图 Escape+sr-only 返回按钮）
- [x] **UX-M39**　12 个 preset 角色中 8+ 个仅在独立窗口 AgentRail 可达，library/reader 侧栏硬编码锁定 reader-copilot——`AgentRail.tsx:5-6`、`src/modules/sidebar.ts`。
  （部分修复：可发现性提示（首页 ux3-misc-sidebar-agents-hint）；不加第三个 soul 选择器——library SessionPane 已有下拉+Toolbar 已有入口，审计前提部分过期）
- [x] **UX-M40**　`batch.ts:50` 把内部指令 "To merge, use: batch-merge-duplicates with dryRun=false" 直接泄漏给用户——`src/shortcuts/batch.ts:50`。
  （已修：友好提示替代内部命令名）
- [x] **UX-M41**　文献检索结果全量渲染无虚拟化（对照组 SessionList 已用 useVirtualizer、MessageList 已窗口化）——`LiteratureSearchDashboard.tsx:581`。
  （已修：visibleCount 窗口化 30/批+加载更多）

---

## 🟡 LOW（26）

- [x] **UX-L1**　英文硬编码兜底/文案约 25 处未走 i18n（全部修复 2026-08-14：settings 区/检索区/任务区/能力徽章/图例/aria-label 均已 FTL 化；最后 4 处 sr-only（dialog/sheet "Close"、breadcrumb "More"、sidebar "Toggle Sidebar"）以 ux3-misc-sr-* 三语收尾）：`AiModelsSection.tsx:427,803,828,852,872,893,905`、`BackupSection.tsx:165,168,193,196,219,222`、`ShortcutsSection.tsx:119,132,163`、`AgentSection.tsx:307,330,351`、`ChatSection.tsx:32,49`、`PrefFields.tsx:378`、`ChatInputToolbar.tsx:26,62`、`LiteratureSearchDashboard.tsx:460,704`、`JournalSearchDashboard.tsx:92,143`、`TaskListPanel.tsx:97,144,218`、能力徽章原始枚举 `AiModelsSection.tsx:1162-1169`、图例 "papers · edges" `Brain/PaperGraph.tsx:364,379`、`Hub/GraphPane.tsx:91,97,103`、sr-only 英文 `ui/dialog.tsx:112`/`sheet.tsx:82`/`breadcrumb.tsx:109`/`sidebar.tsx:264`、aria-label `TaskListPanel.tsx:247`/`TaskCard.tsx:92,96`/`ModelResponse.tsx:211`/`UserRequest.tsx:154`。
- [x] **UX-L2**　`getString(key) || "英文兜底"` 模式永不生效（缺 key 返回 key 本身恒真值），缺翻译时用户看到裸 key——`ChatInput.tsx:244-246`、`HomePage.tsx:159`。
  （已修：死兜底删除）
- [x] **UX-L3**　日期格式双轨制：`format.ts` 走 Zotero locale，但 `BrainConceptsTab.tsx:709`、`ChangeLogView.tsx:178`、`ChangeTimeline.tsx:158`、`ProfileDashboard.tsx:235`、`formatTime.ts:28`、`sessionHelpers.ts:15` 直接 `toLocaleDateString()` → 同屏两种风格。
  （已修：全部走 format.ts 的 formatDate/formatDateTime；diff 模板 FTL 化）
- [x] **UX-L4**　消息操作按钮 `opacity-0` 仅 hover 可见，键盘 Tab/触屏难发现——`ModelResponse.tsx:209`、`UserRequest.tsx:152`。
  （已修 2026-08-14：容器加 focus-within:opacity-100）
- [x] **UX-L5**　光标在开头按 ArrowUp 直接替换当前输入为历史记录，多行编辑误触丢内容——`Input/useInputKeyboard.ts:64-76`。
  （已修：多行内容时 ArrowUp 不进历史）
- [x] **UX-L6**　"加载更多"每次仅 50 run，无"加载全部"——`MessageList.tsx:230-254`。
  （已修：加载全部按钮）
- [x] **UX-L7**　`ThreadListView.tsx` 死代码（无引用），与 SessionPane 形成两套并存交互，应删。
  （已修：ThreadListView 已删除）
- [x] **UX-L8**　"新内容"浮动条仅 `isExecuting` 时显示，落库间隙短暂空白——`MessageList.tsx:329-351`。
  （已修：条件扩为 isExecuting || pending）
- [x] **UX-L9**　链接点击 `window.open` 失败无提示（iframe 宿主行为不定）——`Markdown/components.tsx:85-99`。
  （已修：openExternalLink 统一入口，失败复制地址+toast）
- [x] **UX-L10**　"Pick data file" 硬编码英文 fallback；曲别针与加号两个相邻按钮都用于附加，语义区分度低——`ChatInputToolbar.tsx:26,62-65`。
  （已修：死 fallback 删除；tooltip 语义区分 attach-zotero-item vs pick-data-file）
- [x] **UX-L11**　备份恢复/删除成功 toast 复用 "已保存"，不知道执行了什么——`BackupSection.tsx:191,217`。
  （已修 2026-08-14：专用 key hub-settings-backup-restored/deleted）
- [x] **UX-L12**　快捷键 Reset All 确认框标题=正文（同一 key），且不说明后果——`ShortcutsSection.tsx:151-156`。
  （已修 2026-08-14：标题/正文拆分 + 说明后果）
- [x] **UX-L13**　`saving` 状态从未渲染：无保存中指示、无防重复提交——`ApiKeyInput.tsx:86,119,279`。
  （已修：saving 态渲染+防重复提交）
- [x] **UX-L14**　数字输入 NaN 静默丢弃，draft 与 pref 不一致挂着——`PrefFields.tsx:167`。
  （已修 2026-08-14：NaN 时回滚 draft 到当前 pref 值）
- [x] **UX-L15**　Readiness 清单 RPC 失败时 `catch { setItems([]) }` 静默消失，新用户失去配置指引——`Hub/HomePane.tsx:150-163`。
  （已修：失败显示错误行）
- [x] **UX-L16**　向导 preset 列表加载失败时空 select：点"测试"提示"请填 key"（误导）、点"完成"无响应——`QuickStartWizard.tsx:183,207-209`。
  （已修：presetsFailed 提示+三按钮禁用）
- [x] **UX-L17**　自定义 PDF 源用原生裸控件，与全站 Toggle/NumberField 风格割裂；"×" 删除无 aria-label 未本地化——`CustomPdfSourcesSection.tsx:100-135`。
  （已修：Toggle+BaseNumberField+aria-label）
- [x] **UX-L18**　搜索态下分区内重复渲染"无结果"（与全局"N 个分区匹配"叠加）——`ApiKeysSection.tsx:136-142`。
  （已修：搜索态留白）
- [x] **UX-L19**　报告 warnings 静默截断 10 条无 "+N more"——`CompletedResearchView.tsx:250`；子时间线截 50 条无展开——`Agent/LiveProgress.tsx:115-121`。
  （已修：warnings +N 展开；LiveProgress 子时间线展开按钮）
- [x] **UX-L20**　历史错误的重试入口缺失（Retry 仅展开态且 isLastRun）——`AgentRun/RunErrorDisplay.tsx:29,60-66`。
  （已修：Retry 不再限 isLastRun）
- [x] **UX-L21**　library 模式期刊检索输入框禁用无解释——`JournalSearchDashboard.tsx:64,209`；collections 加载失败静默吞、选择器直接消失——`NewResearchForm.tsx:60-62`；starting 5s 兜底复位存在双击窗口——`:86`；createdAt 缺失 fallback Date.now() 导致已用时间重挂载归零——`ActiveResearchView.tsx:94`；"已暂停"用绿色 success 通知——`useResearchHub.ts:203`。
  （已修：collections 失败提示；starting 兜底 15s；createdAt 缺失显示—；暂停通知改 info 中性色）
- [x] **UX-L22**　菜单文案死键：en-US/addon.ftl:66-76,94-110 定义的 Summarize/Find related 等未注册进实际菜单；未知 action 被有意静默忽略（漂移时点了无反应）——`menuManager.ts:81-84`、`shortcuts/index.ts:38-44`。
  （已修：未知 action Zotero.debug；20 个死文案注册进菜单；menuitem-generate-notes/find-related 无 handler 不注册）
- [x] **UX-L23**　空会话导出按钮无 disabled 态，点击 `sessionId: null` 无反馈；"附加条目"用旋转 180° 下载图标，语义反直觉——`SessionPane.tsx:386-409`。
  （已修 2026-08-14：disabled={!activeSessionId}）
- [x] **UX-L24**　Hub 侧栏 "Brain"/"Workspace"/"Following" 仅单词标签无描述 tooltip（tooltip 重复标签本身）——`hubCommands.ts:52-64`、`HubShellV2.tsx:243`；compact 图谱隐藏全部工具栏无 pan/zoom 提示——`Brain/PaperGraph.tsx:337-388`；force tick 全量重渲染无 canvas 降级（Hub 版有阈值）——`:233-234`；sidebar 切 recommend 视图卸载 ChatPane 丢滚动位置——`ChatSidebar.tsx:205-212`。
  （已修：9 个 tab 描述 tooltip；GraphPane/PaperGraph 图例 FTL；compact mini 工具条+操作提示；tick 2 帧合并）
- [x] **UX-L25**　`--text-3xs: 9px` 与 SVG 图表 9px 标签在 150% 缩放下低于可读下限；字号锁定依赖注入成功（失败时整体放大 ~23%）——`leadero-tokens.css:66,536`、`leadero-research-dash.css:961`；`leadero-markdown.css:162` z-index 逃逸值 2147483000；`leadero-hub-palette.css:50` 无边框输入框无焦点替代；`github.css:543` 锚点 outline:none 无替换；发送按钮 2s 无限 glow 常驻耗电——`leadero-input.css:319,326`；`leadero-research-dash.css:294`、`leadero-brain-concept.css` 缺 reduced-motion 豁免；brain-concept 绕过 type token 写 8 处 rgba——`:695-726`。
  （部分修复：text-3xs/SVG 9→10px；research-dash reduced-motion；glow 3 次；modality 徽章换 token（possible 色相不匹配保留并注释）；审计中 brain-concept shimmer 为误报——该文件无 animation，keyframes 在 animations.css）
- [ ] **UX-L26**　三套 UI 体系并存（旧 hub.css 3,404 行残留 + shadcn cn-* + 内联超长 Tailwind class，`LiteratureSearchDashboard.tsx:593` 单行 400+ 字符）；三种 spinner 实现（le-spin / animate-spin / 自定义）。长期迁移收敛到 shadcn + token。（**延后**：架构级多周迁移，非单批可完成；Toast 双系统合并（M33 遗留）一并纳入。2026-08-14 三轮已做行为对齐止血。）

---

## ✅ 做得好的（避免误伤，修复时不要退化）

- **无障碍基础远超同类平均**：0 处无 role 可点击 div、119 处 aria-label、32 处 Escape 处理、Base UI 对话框自带焦点陷阱/恢复/滚动锁、z-index 全 token 化、`transition: all` 为 0、CJK 换行策略完备。
- **设计 token 体系有纪律**：三层 token + 构建期校验 `scripts/check-tokens.cjs`。
- **研究管线透明度好**：5 阶段卡片墙 + 阶段耗时 + 子任务清单；LiveProgress 实时工具时间线 + 失败工具红框。
- **检索有竞态守卫（requestId）、可中途取消并通知后端、错误横幅带 Retry**。
- **Hub keep-alive 切页不丢状态；研究任务后端 fire-and-forget 关窗不中断**。
- **危险操作多数有确认**（备份/恢复/删除/清空/模型删除/bypass 开关）；字段保存统一 onBlur + "✓ 已保存" 微反馈。
- **HomePage 首跑体验完整**（问候 + 动作卡 + 命令面板入口）；EmptyState 基建广泛区分"未搜索/无结果/加载中"。
- **Chat 输入语义清晰**：Enter 发送 / Shift+Enter 换行 / 执行中插话（placeholder 切换）；stop/steer 可用；无模型时有"打开设置"横幅兜底。

---

## 修复优先级建议

1. **P0 正确性**：UX-H2（citation-picker）、UX-H3（错误不可见+死代码）、UX-H4（搜索毁代码块）、UX-H5（推荐冻结）、UX-M24（排序闭包）、UX-H7（眼睛按钮）。
2. **P0 系统性**：UX-H1（主题链路 4 子问题一并修）。
3. **P1 信任感**：UX-H6 + 全部静默失败（UX-M5/M6/L15/L16/L21 部分）、危险操作防护对齐（UX-M15/M19/M22）、UX-M33 Toast 双系统合并。
4. **P1 可发现性**：UX-H9（菜单守卫推广 tracking 范式）、UX-M11（空会话噪声）、UX-M14（默认落地页）、UX-H8（连接测试入口）。
5. **P2**：i18n 双向泄漏（UX-H10/H11/M-L1，量大但机械）、长任务进度透明度（UX-M23/M31）、UX-L26 UI 体系收敛（长期）。
