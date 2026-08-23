# Hub 全页面视觉/布局合规审计（2026-08-22）

> 触发：用户观察「所有 Hub 页面组件样式不符合要求、布局间距混乱、视觉呈现混乱」。
> 对照法：`docs/component-spec.md` v1.51（§18 间距契约 / §19 扁平 / §20 瑞士网格版式 / §21 极简 /
> §22 布局契约 / §23 融合总纲——三问判定：结构问/材质问/伦理问）。
> 方法：6 路并行逐文件审计（壳层+Home / 搜索+图谱 / Brain+统计 / 关注+任务 / 讨论室+研究 / 设置页，
> 覆盖 Hub 全部 13 个功能区、60+ 组件文件、5 个主 CSS 文件全量规则），主 agent 对全部 P0 指控与
> 系统性判断逐项复核（25+ 处 spot-check）。1 项误报已纠正并降级（见 §三 注意事项）。
> 定位：本文是既定「完全重新设计」（redesign-prototype.html 方向）的问题总账与判据库。
>
> **【修复状态 2026-08-22 晚】本文全部问题已按 v1.52 审计修复批落地**（component-spec v1.52 + changelog 外档）：
> P0×12 修复（1 项误报撤销）；S1-S18 系统病灶全收敛（状态/节标题/hover/主钮/占位/线通道/数字/间距/行阶梯/圆角/色彩/滚动/钳制/死层/语义组件）；
> 设置页结构批（Brain 四卡/Translation 两卡/ApiKeys 扁平/Checkbox 语义）+ 8 新 locale 键×3 语；
> 十守卫全绿 + 双 tsc 0 错 + vitest 全绿 + rebuild 部署。残留裁决项见 §五（ToggleGroup 已落法、其余随重设计）。
>
> **【二轮清零 2026-08-22 深夜】v1.52b**：原「随重设计裁决」与遗漏 P1/P2 尾巴全部落地（详见 changelog 外档 v1.52b 行）——Brain 九项、Usage 独立壳退休、profile 门面链、双调色板单源、讨论纪要去盒、AddTracker 三项、研究五项、图谱碰撞、Following 计数右轨、Dashboard 幻影 chip、settings spinner 清理、hygiene 三件；两个裁决项改判例立法（§23.4：Cron opacity 控制态豁免 + 热图格 hover 外框）；守卫契约同步 3 处；5 新键×3 语。审计清单至此全部闭合。

## 结论概览

| 严重度 | 数量 | 含义 |
|--------|------|------|
| P0 | 13 | 硬法违例或功能性断裂（token 失配/样式洞/死变量导致渲染缺失） |
| P1 | ~65 | 跨页/页内不一致的直接贡献者（混制式、混通道、语义错组件） |
| P2 | ~95 | 触点级打磨项（tabular 缺失、图标尺寸、死注释等） |

用户「混乱」感的结构性根因不是零散 bug，而是 **18 个系统性病灶**（§一）：同一语义在 2~8 种
方言之间随机选择。守卫（10 道）只验证叶子（token 存在、特定模式缺席），不验证关系（同一语义
是否同形），因此全部绿灯与观感混乱并存。

---

## 一、系统性病灶（跨页根因，S1–S18）

### S1 状态表达四套语言并存（§23.4 状态=6px 色点+纯文字，唯一合法）
- ✅ 合法形态存在且被复用：`.hub-following-status`（点+文字，hub.css:737-746）。
- ❌ Badge 盒：CompletedResearchView.tsx:231（会话状态）、AddTrackerDialog.tsx:341-352（置信度）、
  BrainAnatomyTab.tsx:284-289（计数 Badge tone=info）。
- ❌ 色底 chip：research-dash.css:36-59 整族 20px 状态胶囊（running/paused/completed/failed 色底）+
  TaskCard.tsx:128-161 TintedIcon 彩色圆底图标——同一行双重状态编码。
- ❌ 胶囊描边盒：LiteratureSearchPage.tsx:377-408 引擎状态 rounded-full 描边胶囊（CSS 侧 v1.47 只
  退役了填充、TSX 描边壳残留，hub.css:1186-1192）。
- ❌ 纯文字变色：lit 页蓝色进度文字（:280,643）/绿色成功文字（:534）；SubtaskList 绿色删除线。
- ❌ 不透明度：CronManagerPanel.tsx:257 整行 opacity 表 disabled。
- ❌ 文字缺配点：FollowingPane is-inactive（:228-230）。

### S2 选中/指示四套语言 + 双 token 并存（§23.4 指示=2px 品牌红左条）
- tokens.css 同时定义 `--hub-indicator-width: 2px`（:694，合法）与 `--hub-nav-item-active-bar: 3px`
  （:705，违例）——CommandPalette.tsx:327 消费 3px 焦点条；tracking 未读（hub.css:784）与 soul 项
  （:2688）消费 2px。**同名语义两个宽度**。
- 主侧栏选中 = 红字+字重（ui/sidebar.tsx lean variant，HubShellV2.tsx:170-175 消费），无左条。
- 图谱左栏选中 = 红字+medium（hub.css:199-203），无左条。
- Brain 表格/集合选中 = 品牌色底填充（brain.css:810-812, 910-912, 697-701）——**底填充是硬违例**。
- 正面标杆：TaskCard 选中 = 左条 + 负 margin（research-dash.css:29-33），DiscussionPanel 发言条
  应照抄（现为行中 2px 条且 w-2px+border-l-2=4px 双宽，DiscussionPanel.tsx:324-329）。

### S3 hover 四通道（§23.4 反馈=--hub-bg-hover 单一通道）
- ✅ 多数行/卡正确走 --hub-bg-hover。
- ❌ border 变色叠加/替代：concept 卡（brain.css:517-520 bg-hover **且** border 变色）、anatomy 行
  （hub.css:1407-1420）、method 卡（hub.css:577-580）、api-key mask（hub.css:2298-2300）、
  AddTracker 候选行（hub.css:1013-1028，Dialog 内双层表面）。
- ❌ 文字变色：概念名按钮 hover 变 accent-blue（brain.css:578-580）；tracking 实体名 hover 变品牌红
  （hub.css:892-894）；task 删除 hover 变红（research-dash.css:117-119）；DashboardPanel 折叠柄
  hover=fill-quarternary+文字变色（hub.css:3060-3063）。
- ❌ outline+z：热图格 hover（usage.css:208-212，登记为画布行为，重设计再裁决）。
- ❌ shadcn ghost Button 默认 bg-accent（实心 stone-100）与 --hub-bg-hover（5% 黑）两套 hover 并存
  ——HomePane 全部 ghost 行按钮走 bg-accent（button.tsx:41），侧栏/palette 行走 --hub-bg-hover。

### S4 节标题制式 ≥8 种方言（§22.2/§23.6 法定=overline 12px/600 大写宽字距）
| 方言 | 现场 |
|------|------|
| overline 12/600 ✅法定 | Following 三节+Cron（hub.css:747,767,848,3220）、usage-section-title |
| caption 10px+font-bold(700) | CommandPalette 分组（:315） |
| caption 10/500+semibold 拼装 | DiscussionPanel:296,459、SetupDialog:179,234,250、SubtaskList:36 |
| text-2xs 11/500 无大写 | 主侧栏分组（HubShellV2.tsx:142） |
| text-2xs 11/600 | 图谱筛选组标签（hub.css:1739-1746） |
| caption 10/500 | 图谱筛选节标题（hub.css:1802-1808）、TaskContextPanel:111 |
| 12px/600 无大写 sentence | leadero-brain-section-title（brain.css:326-330） |
| 13px/600 sentence | anatomy/coverage 标题（hub.css:1407 区/brain.css:132-137） |
| 14px sentence semibold | hub-api-group-label（hub.css:2251-2255） |
| 15px/600 display 家族 | 图谱 detail 标签（hub.css:412-422）、heatmap 标题（usage.css:130-134） |
| 16px/600 heading 滥用 | lit 结果横幅（:616）、DashboardPanel 头（hub.css:3083-3087） |
| **彩色标题带** | research-dash 三条 accent 底色标题带（:987-990 红/:1012-1016 蓝/:1077-1080 黄）——色彩表达层级，硬违例 |

### S5 主按钮预算失守（§23.4 主动作=全页唯一黑底白字）
- Following 页常态最多 **3 个黑钮同屏**：TrackedEntitiesSection.tsx:257（Add）+ FollowingPane.tsx:144
  （空态 CTA）+ CronManagerPanel.tsx:231（展开时的创建确认）；AddTrackerDialog 内部 **2 个**
  （:296 搜索 + :529 确认）。
- AiModels 首启视图 2 个：AiModelsSection.tsx:117（Add model，disabled 仍渲染）+ QuickStartWizard
  Finish 无 variant（默认 default，:373-382）。
- DiscussPane 中断态 2 个：DiscussPane.tsx:175（Resume）+ DiscussionPanel:223（Continue）。
- 反面：Home 页 0 个黑钮（无主动作，可接受但与语言卡「唯一」表述需对齐）。

### S6 加载/空态手写实现泛滥（§21.2 三组件唯一）
- `LoadingState` 组件存在但**全站 Hub 几乎零消费**。实际加载方言 ≥5 种：自定义 div+Spinner
  （BrainPane:121-132、usage-loading ×3、hub-graph-loading）、EmptyState busy 误用为加载
  （BrainConceptsTab:178、BrainInsightsTab:244、ProfileDashboard:151、ResearchPane:71）、
  手写骨架行（HomePane:417-427 四卡 shimmer、ResearchTaskList:48-52、hub-sidebar）。
- 手写空态 ≥10 处：lens-placeholder ×3（brain.css:438-443）、extraction-empty、coverage-empty、
  图谱左栏/详情 `<p>`（GraphPane:372-378,485-489）、palette 空态 div（:304-307）、discussion 四处
  内联 `—`（候选/论文/灵魂/锚点）、hub-settings-empty-line 斜体 div ×N、Home activity `<p>`。
- 错误方言：Home 页两种（SectionHeader+红字 vs ErrorBanner）；TaskContextPanel 无错误分支（仅 toast）。

### S7 间距节奏失控（§18 关系表 32/16）
- 注册配方断裂：stats 合并页 32px 特例**静默失效**——CSS 复合选择器 `.usage-section-title.usage-section-gap`
  （usage.css:100）永不匹配 TSX 的裸 `usage-section-gap` 包装 div（UsageDashboard.tsx:313），实际 24px。
- title→content 三档并存：space-4（§18 法值）/ space-3（Following 全部节+Cron，hub.css:703,758,834,
  3218）/ space-2（TaskContextPanel:109）。
- 页级分节违规：lit 页主分节 gap=space-3（LiteratureSearchPage.tsx:137，法值 space-8）；Brain Overview
  三种节奏 24/24/16（brain.css:156-174, 836-843）。
- 双机制叠加：profile-loaded-header margin-bottom space-4 叠加父 gap space-4=意外 32（usage.css:582-587）；
  NewResearchForm 动作区 margin 24+8 双补（css:142-147,791-795）。
- 裸 Tailwind 间距与 token 间距两种方言混写（gap-2 / gap-[var(--space-2)] 并存于同一文件族）。

### S8 行阶梯失守（§18 行阶梯 48/56；密集 36）
- 实际行高任意值：palette 命令行 ~32px 无 min-height（CommandPalette.tsx:327）；Brain 活动行/表格行
  ~34px（brain.css:197-206, 794-804）；usage 条形行 40px；anatomy ~46px；合法消费 48/56 的只有
  Following/Home/TaskContext（--row-height-md/sm 注册消费者）。
- `--row-height-lg`（56）在 HomePane.tsx:533 被消费但**全站无定义**——min-height 静默失效（P0）。

### S9 圆角两族制执行缺口（§19.3 控件 8px / 表面 2px）
- **ToggleGroup filter item = radius-sm（2px）**（hub.css:1771）——§19.3 v1.46b 明列「按钮式 chip
  （ToggleGroup item）」= --radius-btn 8px。筛选 chip 全站渲染 2px（系统性，非单点）。
- 野生 10px 圆角 ×2：DiscussionInterjectInput.tsx:52、QuickStartHero.tsx:124（`rounded-[10px]`，
  旧 §16 配方残留，两族制无此档）。
- ApiKeyInput 两态形状翻转：掩码摘要盒 radius-md（2px）↔ 编辑态 Input --radius-btn（8px）
  （hub.css:2282-2296）。
- 状态点尺寸违例：tracking 未读圆点 8px（--space-2）而非 --hub-dot-size 6px
  （TrackingEventsSection + hub.css:792-799）。
- 三圆角同页碰撞：Home 行按钮 rounded-none(0) / 表面 2px / 控件 8px（HomePane:490,533）。

### S10 灰实心按钮禁令残留（v1.46）
- DashboardPanel 折叠柄：`background: var(--fill-secondary-bg)` 实心灰 + hover fill-quarternary
  （hub.css:3050-3063）——灰疙瘩禁令漏网（v1.47 清扫时该柄未收编）。

### S11 数字排版三制 + 计数位置不一（§23.4 计数=右轨 tabular）
- tabular-nums（hub-section-count、slider 值）/ font-mono（usage-num、gap 来源、置信 pill）/
  无变体（usage-bar-meta、leadero-pagination-info、coverage 汇总、anatomy 置信度、graph-filter-count）。
- 计数位置：右轨（domain 头）vs h2 内嵌（entities/events，TrackedEntitiesSection.tsx:250-255）vs
  左轨纯文本（lit 结果计数 :470-486）。
- 计数被装箱：红色计数 pill（CompletedResearchView.tsx:188-195）、20px 证据计数徽章
  （research-dash.css:1188-1205）、pill 内嵌计数（ExtractionPanel:197-211、LensAggregatesBar:79-81）。

### S12 线通道绕行（§23.6 两级线=--hub-hairline / --hub-row-divider，禁直用 fill-*）
15+ 处直用 `--fill-quinary/quarternary` 画分隔线：CommandPalette 三处、graph 工具行+详情头+筛选
footer（hub.css:131,409,1865）、DiscussionPanel/DiscussPane border-border、gap 统计脚线、usage 表格
行线+论文行线、api/provider/tools/shortcuts 卡体行线、dashboard 头线+左线、prefDivider 族。
tokens.css:692-693 明文「语义通道，页面勿直用 fill-*」。

### S13 色彩经济失守（§21.1 黑白灰+品牌红唯一功能色；v1.43/v1.48 清退令）
- 研究页重灾区：paused 横幅 accent-blue 底盒（research-dash.css:513-529）、SemanticProgressBar 整面
  四色 tint（:854-888）、三条彩色标题带（见 S4）、统计数字 accent-blue（:916-922）、绿色/红色 2px
  左条挪用指示语义（:678-691）、橙色类型标签（DashboardPanel，hub.css:3184-3189）。
- Profile：accent-blue 功能文字（fact-key/dim-score，usage.css:677-680,773-777）。
- 蓝色交互态残留：lit 高级筛选蓝链接钮（:193-203）、讨论输入蓝 focus 环+未定义 fallback token
  （DiscussionInterjectInput.tsx:52）、概念名 hover 蓝。
- 黄色装饰：model 默认星 accent-yellow（hub.css:2521-2524）。

### S14 衬线边界 1 处泄漏 + 1 处脆弱依赖（§20.2 Newsreader 仅三栖身地）
- ActiveResearchView.tsx:246：进度详情行消费 `--ui-font-body`（Newsreader serif）——控制面 UI，P0。
- CommandPalette.tsx:280：输入框先设 serif token 后靠家族覆盖抢救——一条 utility 顺序之差。
- （已知 7 处历史泄漏已修：Overview h3/lens 标题/概念名/研究报告 h1h2/stat-value 现均 sans ✅。）

### S15 滚动容器嵌套违规（§22.3 每 pane 恰一个滚动容器）
- DiscussionPanel 右栏三层滚动（aside overflow + 候选 max-h-40 + 总结 max-h-64，:156,402,464）。
- DiscussionSetupDialog 三层（body 60vh + 两列表各自 max-h，:174,205,262）。
- SecuritySection 白名单嵌套滚动（css:2967-2974）；ExtractionPanel 集合内滚（brain.css:885-890）。
- §20.1 登记的 ≤1024px discussion 单列退化承诺未实现（leadero-layout.css:57-74 注释引用的
  `.discussion-controls-compact` 零规则零消费）——小窗下右栏 320px 挤压。

### S16 布局钳制未登记 >32px 常量一批（§22.1 Layer-3 语义常量制）
560px palette 宽、600px 表单宽、720px 消息宽、40vh ×2、60vh、80vh ×2、90vw ×2、min-h 320/120px、
min-w 7rem/112px、mcp 行 5rem/120/200px、source 行 88/120/220px、form-row 120/200/420px、
input--sm 6rem、capture-prompt 64px（白名单辖域外）、interject 44px、hero 66px、
hub-grid-discussion 承诺常量缺位。

### S17 死层（dead classes / tokens / props / rules）
- **discussion-* CSS 命名空间整体缺席**：discussion-user-bubble / discussion-panel-aside /
  discussion-interject(-shell) 等钩子零规则，全部样式内联 Tailwind；§16.9 注释描述的气泡几何
  （10/10/4/10）只存在于注释。
- Cron/TaskContext 8 个死类（hub-cron-add/input/confirm/action-btn/delete-btn、hub-taskcontext-add/
  scale/confirm）；hub-palette-reset ×3；hub-graph-filter-divider；hub-search-slot 基础配方死代码
  （两视图均挂 is-self-scroll 清零）；profile-status-bar 死规则；usage 模型表独立 100vh 残留
  （Hub 靠 hub-stats-pane 抢救）。
- 死 token/变量引用：`--row-height-lg`（S8）、`--method-icon-color`（内联注入零消费，
  MethodSelector.tsx:96-101）、`--accent-blue-ring` 未定义。
- 死 API：ApiKeyInput isSearching/renderLabel（SettingsSearch 退役残留）；discussionUi
  phaseFromTabId/DiscussionUiState；`--z-setup` 语义孤儿（wizard 已内联，唯一消费在 layout.css:380）。
- 死注释/过期 spec：hub.css:3262 指向已删的 leadero-hub-home.css；hub.css:3224 描述已删品牌蓝；
  SettingsPane:333 残留「清空搜索」注释；hub-settings-form-cell 注释-only；§13.3/§15.2/§15.4 表述
  与 v1.45 压平实现/SettingsSearch 删除相矛盾。

### S18 组件语义错配（§21.2 一语义一组件）
- 筛选器：importance 用 Select、已读过滤用 TabBar pill（TrackingEventsSection:220-249）——ToggleGroup
  才是法定；ToggleGroupField 未传 data-variant="filter"（PrefFields.tsx:461-481，自带黑填的第二实现）。
- 视图切换：SearchPane TabBar 默认 underline（未传 variant，tabs.tsx:56 默认值），注释与 CSS 均以为
  是 pill——控制面视图切换应为 pill/单选 ToggleGroup；GraphPane 又是另一套 ToggleGroup+色点。
- 搜索输入：CommandPalette 裸 Input+8 条覆盖工具类（:277-294）；筛选关键词 Input ×2
  （lit:273-279、GraphFilterDisplayGroup:273-279）——SearchInput 唯一制未落实。
- 批量选择用 Switch：BackupSection 12 个分组 Toggle、SecuritySection 白名单 Switch（§5.4 批选=Checkbox）。
- 表单行混排：AgentDetailPage 单行字段用 form-field 堆叠（§15.2 禁混用）；ModelDialog 用 form-row 再
  CSS 覆盖为堆叠——同视觉反语法。
- 状态点/点尺寸/图标：tracking 点 8px（见 S9）；lucide 与 *IconSvg 双图标系统同面板
  （TaskContextPanel:17,38-43）；Spinner 裸 px 三种尺寸（14/16/20）绕开 ICON 阶梯与 SectionLoading。

---

## 二、逐页明细（P0 加粗）

### 壳层 / 主侧栏 / 命令面板
- **P0 双指示条 token**（S2）：CommandPalette.tsx:327 消费 3px `--hub-nav-item-active-bar`。
- P1 palette：分组标题 caption+bold 方言（:315）；裸 Input 搜索（:277-294）+ serif token 脆弱依赖
  （:280）；三处 fill-quinary 线（:276,311,351）；footer 双分离机制+页级 token 上浮层（:351）；
  手写空态（:304-307）；行 32px 无阶梯（:327）。
- P1 主侧栏：分组标签 11/500 非法定 overline（HubShellV2.tsx:142）；选中态红字无左条（:170-175）；
  宽度 `calc(var(--spacing)*52)` 魔法重推 208px（:89,120）。
- P1 任务侧栏（HubSidebar）：右缘与主内容零分隔（hub.css:44-54 border-right:none 且 hub-main 无左线）；
  手写骨架行（ResearchTaskList:48-52）。
- P2：hub-palette-reset 死类 ×3；duration-[0.12s] 裸值；stale 注释 hub.css:3262。

### Home
- **P0 `--row-height-lg` 未定义**：HomePane.tsx:533 min-h 静默失效。
- P1：三种占位方言同页（手写空 `<p>`:299-304 / 手写骨架 :417-427 / 手写错误 :152-161 vs ErrorBanner:478）；
  ghost 行 hover=bg-accent 非 --hub-bg-hover（:490,533）；readiness 方框直用 --fill-quinary（:183）。
- P2：行按钮 rounded-none 三圆角碰撞；滚动容器未按 *-body 命名（:401）；needs-attention 点无文字
  伴随（:493-501）；shimmer 1.4s 裸时长。

### 搜索 / 文献 / 图谱
- **P0 引擎状态胶囊盒**：LiteratureSearchPage.tsx:377-408（rounded-full 描边+语义描边/文字色；CSS 只
  退役了填充，hub.css:1186-1192）。
- P1 SearchPane：TabBar 默认 underline 与「pill 控制面」自我注释冲突（:66-76 + tabs.tsx:56）。
- P1 lit：高级筛选蓝链接钮（:193-203）；主分节 gap space-3（:137）；`scrollbar-width:thin` 裸写
  className 静默失效（:615）；筛选 Input 非 SearchInput（:273-279）。
- P1 GraphPane：手写 loading 遮罩+两处手写空 `<p>`（:372-378,385-393,485-489）；左栏选中红字无左条
  （hub.css:199-203）；工具行/详情头/筛选 footer 直用 fill-线（hub.css:131,409,1865）；has-filter
  激活态背景=纯白不可见（hub.css:1657-1660）。
- P1 GraphFilterDialog：组标签/节标题双迷你标题制+三级标题（hub.css:1739-1746,1802-1808）；计数无
  tabular（hub.css:1868-1871）；头/身/脚三种 padding 无共享配方。
- P2：13 个死类名（lit 全页）；detail-label 第三种标题配方（hub.css:412-422）；40vh 未登记 ×2；
  关闭 ✕ 用 display 字体（GraphFilterDialog.tsx:170）；switch 标签字号>节标题（hub.css:1827-1834）；
  seed 项 CSV Input 复用 keyword 类（ScopeGroup:220-234）。

### Brain / 统计
- **P0 L5 样式洞**：level 胶囊 CSS 只到 L4、活动圆点只到 L3（brain.css:598-601/220-222；token
  --brain-dot L1-L3、--brain-level L1-L4），InsightsTab 迭代 L1-L5——L5 胶囊与 L4/L5 圆点无样式。
- **P0 选中=品牌底填充**：cm-row.selected（brain.css:810-812）、extraction-collection-item.selected
  （:910-912）、seed-chip.selected（:697-701）。
- P1 BrainPane：手写 loading（:121-132）。P1 Overview：分节 24/24/16 三节奏（brain.css:156-174,836-843）；
  首用无引导空态（:168-175）。
- P1 Concepts：CoverageHeatmap 先于工具行（:48-52）；勾选框绝对定位与置信 pill 重叠（:192-200 +
  brain.css:1019-1023）；行内动作 outline 非 ghost（:257-265）；表头/行列 flex 不对齐（:273-318）。
- P1 Anatomy：行 hover=border 变色（hub.css:1407-1420）；计数 Badge 盒（:284-289）。
- P1 Lens：三处 lens-placeholder 手写空态（brain.css:438-443）；矛盾卡 type 变体整卡染色
  （brain.css:398-421）；legacy 双滚动配方靠 hub.css 抢救（:347-354 vs hub.css:1368-1379）。
- P1 Usage：**usage-section-gap 选择器失配**（P0 已列 S7）；三处手写 usage-loading；控制行位于内容
  之后（SegmentedBar 在热图下 :178-213、RangeBar 居中 :219）；profile 分节标题第二方言+6px 进度条
  （usage.css:733-741,778-787）；双数据调色板同面（UsageBreakdownSection:146-152 vs SUMMARY_PALETTE）。
- P2 略举：证据条 3px（brain.css:1138-1145）；uncertainty 红粗字无点（:1151-1156）；force-container
  vignette 静态阴影（:1192-1198）；双 checkbox accent（:1281-1293 vs 914-918）；profile 双透明壳+死
  注释（usage.css:744-757）；热图/覆盖图双强度编码（opacity vs color-mix）。

### 关注 / 任务 / Cron / Dashboard
- P1 Following（试点页自身瑕疵）：title→content=space-3 非法值 space-4（hub.css:703,758,834）；
  is-inactive 缺点（:228-230）；计数 h2 内嵌 vs 右轨混用（:131-133 vs TrackedEntities:250-255）；
  paused 复用 stale 黄语义（:317-323）；语义重复（meta 已含 Overdue 状态列再报，:194-208）。
- P1 主按钮预算：页 3 钮 + 对话框 2 钮（S5）；AddTracker 置信度 Badge 盒（:341-352）；候选行
  双层表面+border hover（hub.css:1013-1028）；手写 footer 非 DialogFooter（:524）；h2 vs span 对话框
  标题语义混用。
- P1 TrackingEvents：importance=Select、已读=TabBar（:220-249）；min-w-[7rem] 未登记；未读双指示
  （2px 左条 + 8px 点）；status 家族文字着色不一致（is-stale/is-brand 染字、is-danger/is-info 不染）。
- P1 Cron：5 个死类+过期注释（hub.css:3224）；opacity 表 disabled；确认钮缺 size 与同级 sm 混排；
  危险删除无 confirm 守卫（与 TrackedEntities 双范式）。
- P1 TaskContext：节标签 caption 方言（:111）；3 个死类；gap space-2 第三节奏；错误分支缺失；
  lucide/IconSvg 混用；关闭钮 18px 壳包 10px 图标。
- P1 DashboardPanel：**灰实心折叠柄+违规 hover**（hub.css:3050-3063，S10）；gap-stats 残留盒
  （:3158-3166，v1.47 漏网）；accent-orange 类型标签（:3184-3189）；fill 线直用 ×2；48px 裸值。

### 讨论室 / 研究
- **P0 720px 硬编码**：DiscussionMessageList.tsx:83（tokens.css:646 明文禁止）。
- P0（结构性）：discussion-* CSS 命名空间缺席（S17）——语义 CSS 层整体缺失。
- P1 DiscussionPanel：节标题 caption 方言（:296,459）；发言条行中 2px+双宽 bug+裸 --leadero-brand
  （:324-329）；总结装盒（:458-509）；三层嵌套滚动（S15）；双头像制（24px 圆填充 vs 20px sharp 透明，
  :311 vs MessageList:37）。
- P1 讨论输入/hero：rounded-[10px] ×2（S9）；蓝 focus 环+未定义 token；min-h 44/66px 未登记；
  手写 `—` 空态 ×4；QuickStartHero 锚点 chip 装盒（:143-154）。
- **P0 serif 泄漏**：ActiveResearchView.tsx:246（S14）。
- **P0 TaskCard 状态 chip 族**：research-dash.css:36-66 + TintedIcon :497-502（S1）。
- P1 研究族：method 图标白上白（hub.css:594-606 + MethodSelector:96-101，--method-icon-color 死通道）；
  SemanticProgressBar 整面 tint+badge（:801-888）；paused 蓝盒（:513-529）；alt-path hover
  fill-quarternary（:607-609）；报告正文装盒（CompletedResearchTabs css:368-378）；证据计数徽章
  （:1188-1205）；三条彩色标题带（S4/S13）；evidence-map 统计盒（:906-915）；矛盾/警示行 tint 盒
  （:999-1006,1119-1124）；箭头 connector 渐变（:305）；close-hint 居中（:224-229）；report h1 700
  字重超标（:380-385）。
- P2 研究族：color-mix srgb/oklab 混用；选/弃项绿红 2px 左条挪用+0.85 透明；空态 48px 内联 SVG 裸值；
  表单 600px；NewResearchForm 双补 margin；SubtaskList 删除线状态；CompletedResearchView gap-1.5 裸值
  +underline tab 作页级切换。

### 设置页
- P1 主按钮：首启双黑钮（S5）。
- P1 壳层混制式：v1.45 压平卡为规范，但 ApiKeys 保留双层装盒（hub-api-group，css:2220-2263）、
  AiModels 嵌 hub-provider-card 盒、wizard/caps 各自 padding 体系——同树三种壳、三层嵌套深度。
- P1 标题方言：api-group-label 14px sentence（css:2251-2255）；wizard-title 16/600 第三级
  （css:3251）；AgentDetailPage 卡内嵌 display h2（:109-129）；capture-title 居中 display 家族
  （css:2908-2915，居中违 §20.3）。
- P1 表单行混排（S18）：AgentDetailPage 全部单行字段 form-field；ModelDialog form-row 被覆盖为堆叠。
- P1 §22.1 钳制未登记群（S16）：form-row 120/200/420、input--sm 6rem、mcp/source 行网格、capture
  64px。
- P1 空态斜体装饰：hub-settings-empty-line/hint/api-key-empty 以 italic 作层级手段（css:2113-2118,
  2585-2589,2367-2371）。
- P1 卡片标题→内容 8px（css:2089-2101）非法值 16。
- P1 Security：白名单嵌套滚动（css:2967-2974）+ Switch 批选语义。
- P2：ApiKeyInput 死 props+两态圆角翻转；Backup 12 Toggle 批选+进度/动作行游离卡外；CustomPdf 借用
  mcp-* 类族；source-priority 双壳双圆角；i18n 硬编码回退（Translation/OpenDataLoader/Shortcuts）；
  AgentSection 空态错键复用+RestartHint 语义挪用；nav 图标五处复用破分类身份；rule hygiene
  （重复声明/孤儿注释/静默覆盖）。

---

## 三、复核记录与纠正

- 已亲验为真（关键 12 项）：--row-height-lg 零定义；usage-section-gap 复合选择器失配；720px 硬编码
  与 tokens 禁令原文；双指示 token（694/705）与 palette 消费；brain level/dot 选择器实际覆盖
  （pill 到 L4、圆点到 L3）；radius 全别名=2px 与 ToggleGroup filter item 消费 radius-sm；lit 胶囊
  TSX 现存；method 图标 --text-on-accent+transparent；cm-row.selected 品牌底；concept hover 双通道；
  DashboardPanel 灰实心+fill hover；死类七项 grep=0（palette-reset/user-bubble/cron-add/cron-input/
  taskcontext-add/panel-aside/filter-divider）。
- **已纠正 1 项**：审计初报称 lit 页「双黑主钮（搜索+批量导入）」——实查批量导入按钮为
  `variant="ghost"`（LiteratureSearchPage.tsx:520-529），该页仅 1 个黑主钮，此项撤销。
- Following 页头 h1 旧记忆（hub-following-page-merge）已核实不存在——当前无页头门面，合规。

## 四、守卫盲区说明（为何全绿与混乱并存）

十道守卫验证「叶子」：token 是否存在、裸值/阴影/渐变/裸 z-index 是否缺席、三处契约是否同步。
本审计的问题几乎全部是「关系级」：同一语义在不同页面选了不同方言（hover/状态/标题/计数/间距档）、
复合选择器与消费点脱钩、token 定义了但没人消费、法条与实现漂移。这类问题按 §23.5 工序法属人工
review 辖域——是重新设计应吸收的核心教训：**换装批次按页推进时，跨页同义收敛没有强制工序**。

## 五、修复优先级建议（供重设计排期参考）

1. P0 立即（半小时级、独立、零风险）：定义/替换 --row-height-lg；修 usage-section-gap 选择器或
   TSX 挂载点；720px→--readable-max-width；palette 3px→--hub-indicator-width；补 L5/L4 level+dot；
   ActiveResearchView serif→sans；删 method 图标 --text-on-accent 死通道。
2. 批次级（语义收敛，重设计前置）：状态=点+文字全站收编（S1）；hover 单通道（S3）；节标题
   overline 单源（S4）；主按钮预算（S5）；占位三组件收编（S6）；线通道（S12）。
3. 随重设计裁决：ToggleGroup 8px（S9 触发 token+primitive 两处）；行阶梯统一；死层清理（S17）
   随新 CSS 架构一并处理；设置页壳层三层嵌套扁平化。
