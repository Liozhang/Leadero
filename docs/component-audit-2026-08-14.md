# LeadeRo 组件级审计报告（2026-08-14）

> 范围：`src/react/components/`（24 域 / 218 tsx / ~45,600 行）+ `addon/content/chat/react/*.css`
> 方法：三路并行探查（复用性专项 / 视觉呈现专项）+ 前轮 Hub 页面级审计结论合并
> 状态标记：`[ ]` 待修 · `[x]` 已修（同日）· `[~]` 部分修复

## 总评分

| 维度 | 评分 | 一句话结论 |
|---|---|---|
| 样式 | ★★★★☆ | 令牌体系典范，但 tw.css 后加载必赢级联 + 组件内两代范式并存 |
| 布局 | ★★★☆☆ | 壳层合理，页面级模板缺失，响应式无统一策略 |
| 复用性 | ★★★☆☆ | ui/ 原语采纳率 ~100%，但跨域去重基建（hook/共享组件）采纳率低，存在整域死代码 |
| 视觉呈现 | ★★★☆☆ | 令牌覆盖率高，但有 2 处暗色模式真缺陷 + reduced-motion 全面缺失 |

---

## 一、复用性问题

### H-1 `Tracking/` 整域死亡 [x] 已删（-5 组件 -1,258 行 -leadero-tracking.css 436 行 -28 死 locale 键；2026-08-14）
- 5 组件（TrackingDashboard 218 / TargetDetail 328 / TargetList 285 / ChangeLogView 227 / ChangeTimeline 200 行）零外部引用者
- 已被 `Hub/following/TrackedEntitiesSection + TrackingEventsSection` 取代（读 `unifiedTracking.*`，旧域读 `tracking.*`）
- 证据：`Hub/FollowingPane.tsx:242-244` 注释"旧组件保留但不再暴露入口"；仅 `Sidebar/BackgroundTasksSection.tsx:147` 文档注释提及
- 可回收：**-1,258 行** + `leadero-tracking.css`（436 行，需验证孤儿状态）

### H-2 Usage 仪表盘复制粘贴漂移（~150 行）[x] 已抽 usageShared.tsx（useUsageHeatmapLabels/useUsageNames/useHeatmapColorPref/useUsageDashboardData/SegmentedBar/RangeBar）；UsageDashboard 803→688 行、ReadingTime 398→274 行
- `UsageDashboard.tsx` ↔ `ReadingTimeDashboard.tsx` 重复：DAY/MONTH 键数组（`:106-128` vs `:27-52`）、`fetchIdRef` 防抖 + fetch + Promise.all、条目/合集名称解析 effect、heatmap 颜色 localStorage、range 工具栏
- ReadingTimeDashboard 约 40% 为拷贝
- 三视图均未用 `hooks/useHubResource`（见 M-1）

### M-1 两个现成 hook 采纳率低 [x] 已修（2026-08-14 第三批）
- clipboard：实际 **13 处**裸调（审计数 9，另发现 Mermaid/Svg 各 2 处本地回退链 + useResearchHub 1 处 + ApiKeyInput 1 处）→ 全部收敛到新 utils/clipboard.ts 纯函数 copyText（useClipboard 委托之）；另发现并合并双份逐字重复的 openExternalLink（Markdown/components + CrossLink/RecommendItem）→ utils/openExternalLink.ts
- useHubResource：BrainGapsTab（顺带修掉 mount 双请求隐性 bug，timeoutMs 对齐 30s MEDIUM 档）+ CronManagerPanel（补上此前缺失的 stale 防抖）采纳；**LensContradictionView 有意不采纳**——切换 inquiry 显示 spinner 是刻意的切换反馈，hook 的静默刷新会劣化该 UX
- `useHubResource`（112 行，文档自述"消灭五件套复制粘贴"）：仅 3 消费者（HomePane/BrainPane/FollowingPane）；UsageDashboard/ReadingTimeDashboard/CronManagerPanel/LensContradictionView/BrainGapsTab 手写等价物（CronManagerPanel 无防抖守卫）——~250 行可回收
- `useClipboard`（Zotero.Clipboard→navigator→textarea 回退链）：仅 2 消费者；**9 文件裸调 `navigator.clipboard`**（Agent/TaskCard、GraphPane、ApiKeyInput、Markdown×4、TranslatePanel、RecommendItem）丢失 Zotero 环境回退

### M-2 `hub-settings-view-header` 惯例重复 ×30 [x] 已修：新 settings/SectionHeader.tsx，29/30 处替换（CustomTrackersSection 的 desc 嵌套在 header 内属结构 bug，替换时顺带归一为标准兄弟结构）
- 28 文件手写同构 `<header><h2/></header><p/>`（模板见 `AboutSection.tsx:30-34`），~180 行，无 SectionHeader 组件

### M-3 杂项重复 [~] 部分修复（2026-08-14 第三批）
- [x] 来源药丸 ×2（Lens/Gaps 逐字重复）→ Brain/SourcePills.tsx（含 max 溢出 "+N"）；PaperGraphSection 为不同形态（无药丸 UI），不属重复
- [x] ProfileDashboard 手写 confirm 卡 + 3s setTimeout 反馈 → useConfirm(danger) + useToast；删 profile-confirm-card/profile-feedback-card/profile-error-card(-text) 死 CSS
- [~] 状态→文案映射"三份"：**裁定误报**——Agent 与 Research 的状态词表（pending/running vs executing/paused）和键命名空间（multi-agent-* vs research-status-*）均不同，仅 2/5 键重合，共享是过度抽象
- [x] SegmentedControl：Usage 域 4 处已由 usageShared.tsx 的 SegmentedBar/RangeBar 收敛（第一批）；域外暂无再现
- [~] 加载态 4 习语：EmptyState busy 为主惯例（第一二批已统一 8 处）；骨架行/shimmer 为骨架屏语境保留
- `#id` 来源药丸 + `getActiveZoteroPane().selectItem()` 处理器三处逐字重复：`LensContradictionView.tsx:115-129` / `BrainGapsTab.tsx:148-162` / `PaperGraphSection.tsx:55-62`
- 状态→文案映射三份：`Agent/TaskCard.tsx:51-60` / `Research/TaskCard.tsx:31-46` + `:49-64`
- ProfileDashboard 手写 confirm 卡（`:179-210`，~30 行）绕过 ConfirmDialog；手写 3s setTimeout 反馈绕过 useToast
- 缺 SegmentedControl 原语：4+ 处局部按钮组分段控件（UsageDashboard×2、ReadingTime×2）
- 加载态 4 种习语并存（EmptyState busy / 自写骨架行 / shimmer 线 / pulse 进度条）；`ui/skeleton.tsx` 仅 1 消费者

### L-1 组织性 [~]
- [x] HubShellV2 直接 import lucide → 统一 *IconSvg 别名（与同壳兄弟文件一致）
- [ ] ui/DetailPanel 同名冲突 / BackendEventToastBridge 归层 / Search·Graph 单文件域 / SessionList 20 props —— 均为结构性搬移，留待专门批次（触碰面大、收益组织性）
- `ui/DetailPanel` 与 `Research/active/DetailPanel` 同名不同物 → 建议 GraphDetailOverlay
- `BackendEventToastBridge` 是应用级管线，应在 app root 层而非 ui/
- `Search/` 单消费者域（仅 ChatPane 浮层）；`Graph/` 单文件包装域
- `SessionList` 20 props 宽契约（SessionActionsContext 候选）；Research `progress` 上帝对象 ~20 字段双份声明（`useResearchHub.ts:65` vs `ActiveResearchView.tsx:27-63`）

### 干净区（无需动）
- Agent/TaskCard vs Research/TaskCard：实质不同（~10-15% JSX 重叠），仅状态映射可共享
- Graph/PaperGraphSection↔Brain/PaperGraph：正确的组合复用
- ConfirmDialog/ConfirmButton 采纳良好（16 文件）；formatDate 完全集中；无本地 Tooltip 复制品

---

## 二、视觉呈现问题

### V-H-1 `SUMMARY_PALETTE` 暗色近乎不可见 [x] 已修：tokens.css 新增 --chart-c1..c10（亮 600 档/暗 400 档），chartConstants 消费 var()
- `Usage/chartConstants.ts:20-22` 十个硬编码暗哑色（`#2c3e50`…）→ `UsageDashboard.tsx:506` 饼图
- Hub 暗色页底 `#161618`（tokens.css:602）→ 暗画暗；无 token 无暗色覆盖

### V-H-2 CoverageHeatmap 硬编码蓝 [x] 已修：color-mix(in srgb, var(--accent-blue) N%, transparent)
- `Brain/tabs/CoverageHeatmap.tsx:38` `rgba(59,130,246,…)`（blue-500）；令牌蓝 `--accent-blue`（暗色 `#5cc4f0`）
- alpha 0.08–0.55 格子在 `#222224` 上趋近隐形

### V-H-3 动画无 reduced-motion 保护 [~] 部分误报：shared.css:508-517 已有全局 kill 开关（animation-duration 0.01ms !important 可覆盖 inline style）。已额外加固：Spinner/skeleton/switch/pulse 站点加 motion-reduce:animate-none，OrbitRings 内置 matchMedia 冻结（优雅降级而非跳帧）
- `leadero-animations.css`（spin-orbit/spin-orbit-reverse/le-breathe）**0 个** `prefers-reduced-motion` 块（其余 css 共 18 个）
- `ui/Spinner.tsx:25` 全站 `animate-spin` 无 `motion-reduce:`；`animate-pulse` ×5（Badge/skeleton/switch/Literature/Journal）同样
- OrbitRings 默认 animated 且消费端不查媒体查询（LiveProgress:44,317,357 / RunStatusIndicator:71）；仅 GlobeSpinner 正确（`:116-121` matchMedia 冻结）

### V-H-4 Badge warning 色调 ~2.2:1 [x] 已修：改用 --accent-yellow-text（亮 #92400e/暗 #fbbf24）；顺手 text-[10px]→--text-3xs、pulse 加 motion-reduce
- `ui/Badge.tsx:53-66` warning：`text-[--accent-yellow]`（#f59e0b）压 10% amber 暖纸底，10px 字号；唯一无 `*-text` 明暗分支的色调

### V-M-1 无障碍标注缺口 [x] 已修：23 处补 aria-label（17 复用现有键 + 6 个新 ux3-aria-* 键×3 语言）；另 7 处经核实已有标注（原审计误计）
- 86 个 icon-only Button 中 **23 个无名**（AttachmentPreview:61,76,103；MermaidBlock:422,431,440；SvgBlock:388,396,404；MessageSearch 部分；ScrollToBottomButton:27；settings 簇 AgentSection:471 / AiModelsSection:1240,1253 / CustomTrackers:313,406 / PromptTemplates:129 / Shortcuts:241 / Tools:177；ArgumentDisplay:87,129；TaskContextPanel:156；ChatInput:346；CollectionChip:37；SearchBar:77,106；SearchResults:45；SelectionActionBar:105；Heatmap:162）
- 反例（好）：图渲染器 role="img"+aria-label 齐全（UnifiedGraphCanvas:293 / CanvasGraphCanvas:681）

### V-M-2 双 Tooltip 体系 [ ]
- 样式化 Tooltip 仅 3 文件用；9+ 交互元素用原生 `title`（TaskCard:129,191 / PaperRecommendPanel:123 / TaskContextPanel:176 / AttachmentPreview:98 / JournalListItem:57 / JournalMetricCard:191 / SelectionActionBar:68 / TargetList:257 / UsageDashboard:509）

### V-M-3 键盘焦点缺失 [~] 误报：shared.css:13-19 已有全局 focus-visible 环（button/[role=button]/[tabindex=0]/a/select 非 data-slot 全覆盖）。settings 导航是 Button（自带环）；session-item tabIndex=0 被毛毯覆盖。逐文件 grep 漏掉了全局规则
- `leadero-hub.css`（2900+ 行）0 条 `:focus-visible`；`leadero-sidebar.css:86` session-item:focus 仅背景色 + `outline: none`；`:87` 动作显现被任意 focus 触发（含鼠标）

### V-M-4 图标尺寸失控 [ ]
- 174 处 `ICON.*` 令牌 vs **131 处裸数字**（43×14、40×16、20×24、13×12、10×20）；`size={20}` 不在阶梯（18→24）却是事实 Spinner 标准尺寸（8+ 文件）
- 同壳混用 import 风格：HubShellV2 直接 lucide vs 兄弟文件 `*IconSvg` 别名

### V-M-5 字重/字号/时长令牌绕过 [~]（2026-08-14 第三批）
- [x] duration-150/200 → duration-[var(--transition-fast/normal)]（sheet/sidebar）
- [x] text-[10px] ×2 → text-[length:var(--text-3xs)]（Badge 第一批 + CompletedResearchView 本批）
- [~] 字重"分裂"：**裁定误报**——Cards 族是 font-mono+font-bold 的终端风动作卡（mono 与 bold 成对出现，是刻意设计族），与 Review/TaskList 的常规 font-semibold 分属两族，不强合
- 同级卡片标题 font-bold（GrillCard:84/ContinuationCard:36/ApprovalCard:93/ResearchResumeCard:37）vs font-semibold（ReviewCard:108/TaskListPanel:269）
- `text-[10px]` ×2（Badge:68 / CompletedResearchView:186）绕过 `--text-3xs`
- `duration-200/150`（sidebar:219 / sheet:40）vs 正确 `duration-[var(--transition-fast)]` 并存；MermaidBlock/SvgBlock 注入原始 transition

### V-L-1 低优先 [ ]
- ~12 处静态 inline style 应入类（RecommendItem:165-172 / EmptyResearchState:25 / SessionList:306 / BrainAnatomyTab:334 等）
- `h-[3px]` ×3、`w-[120px]` ×4 重复魔数；PaperGraph 年份色 `#dc2626` 恰是暗色被改写为 `#f87171` 的红
- PaperGraph:583 tooltip 标题无截断

### 干净区
- 62 处 inline style 中 ~40 为合法动态（图变换/数据驱动宽度）
- 两大图渲染器全令牌化（nodeRender.ts:87-143 映射 `--type-*/--level-*`）；tsX 硬编码色仅 4 处
- 图标合并已完成：89 个 `*IconSvg` 全为 lucide 再导出，0 手写 SVG

---

## 三、样式问题（组件内部范式）

- S-1 两代范式并存：1,276 `hub-*` vs ~108 Tailwind，按组件年龄分代；`@theme inline` 桥接颜色一致
- S-2 **机制陷阱**：tw.css 在 leadero-*.css 之后注入 → 冲突属性工具类必赢；自定义类保视觉须 twMerge 显式中和（范例：BrainGapsTab 药丸 className 写法，2026-08-14 验证）
- S-3 hub.css 46% 为 Settings 子系统（1,565 行），应拆 `leadero-hub-settings.css`

## 四、布局问题（组件级，承前轮）

- B-1 无页面级模板：30 处 settings 头部惯例化、TabBar 四种 wrapper、h1/h2/h3 混用（HomePane:321 全站唯一 h1）
- B-2 AiModelsSection.tsx 1,473 行巨石（内部路由 + QuickStartWizard + provider 卡 + 模型编辑器）
- B-3 响应式无统一策略：Workspace 聊天列 min-width:320px 无断点豁免（hub.css:3097-3099）；research 768 / settings 1024+768 / graph 无断点
- B-4 新增 pane 需改 4 处（HubFunc/HUB_FUNCS/HubMainArea if 链/HUB_COMMANDS）

---

## 修复批次（2026-08-14 执行）

| 批次 | 内容 | 状态 |
|---|---|---|
| P0 | V-H-1/2 令牌化 + V-H-4 Badge 对比度 | [x] 2026-08-14 |
| P0 | V-H-3 reduced-motion | [~] 毛毯规则本已存在（误报），已显式加固 |
| P1 | H-1 删 Tracking/ 死域 | [x] 2026-08-14 |
| P1 | H-2 Usage 去重 | [x] usageShared.tsx |
| P1 | V-M-1 23 个 aria-label | [x] 2026-08-14 |
| P1 | V-M-3 focus-visible 基线 | [~] 误报（全局规则已存在） |
| P2 | M-2 SectionHeader / M-1 useHubResource+useClipboard 推广 | [ ]（另批） |
| P3 | V-M-4 图标尺寸收敛 | [x] 88 处裸数字 → ICON.*（第三批；size={20} 等非阶梯值有意保留） |
| P3 | V-M-5 时长/字号令牌 | [x]（字重裁定误报：Cards 族 mono+bold 是设计族） |
| — | V-M-2 Tooltip 统一、B-2 AiModelsSection 拆分、SessionList ctx | [ ]（另批） |

## 附：2026-08-14 事故记录与恢复

第三批执行中，图标尺寸批量 agent 对 `src/react` 执行了 git 还原类操作，导致本会话全部**对已跟踪 tsx 的未提交修改**被回滚（新建文件、`src/react` 之外的 CSS/locale/脚本/docs 幸存；该 agent 自己的 88 处转换在其还原之后完成故幸存）。已通过 R1-R5 五批完整重做恢复（R1 raw元素/EmptyState/unused-var/重删死域死原语、R2 SectionHeader 25文件29处、R3 aria×22、R4 clipboard 13处+hooks、R5 视觉令牌+Usage 去重），全量验证重新通过。
**遗留**：并行会话未提交的 `useInputSend.ts` slash 分支同样被卷走且无法从本会话恢复 → `slashCommands.test` 1 例失败（39/40 过），需该会话自行重写。
**教训（已入记忆）**：给批量 agent 的指令必须显式禁止一切 git 命令；长会话多批次改动应尽早 checkpoint commit。
