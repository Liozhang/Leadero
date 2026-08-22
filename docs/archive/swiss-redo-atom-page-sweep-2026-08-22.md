# Swiss Redo 两层级深度排查（2026-08-22）

> 透镜：**原子层**（原语/token 形态）+ **页面整合层**（构图/网格/权重分布）双层级，排查「首版试点被否」暴露的同类问题——机械合规但构图错误。
> 判据 = v1.43b 制式（spec §22.2 两制式 + 配套判例）。基准范式：CommandPalette + Following 试点 + DiscussionPanel 计数制。
> 方法：双 Explore 页面扫描（A 组 settings/Home/Usage/Graph，B 组 research/search/brain/discussion/workspace/cron）+ 主 agent 原子层核实。

---

## 一、原子层问题清单（原语级，改一处全站生效）

| 原子 | 现形态 | 违规判据 | 目标形态 | 迁移面 |
|------|--------|---------|---------|--------|
| **Badge** | rounded-full + 6 色 tone 柔底盒（Badge.tsx:68） | 状态/计数装盒（判据 3） | 降级为纯展示件：方角 2px + 透明底 + 「前置色点+文字」变体；**状态/计数语义迁移到 `hub-following-status`/`hub-section-count` 家族** | 17 文件消费 |
| **Button.secondary** | `bg-secondary` 灰底实心 | 权重噪音（灰实心=第三种按钮权重） | 降级/退役：行内动作用途→ghost；Dialog 取消→ghost | 10 处（GraphPane 详情三连 :883/:898/:909、GraphFilterDialog Cancel :973、AgentRun ×2 等） |
| **Button.outline** | border + shadow-xs | 静态投影（§19.1 法则 2） | 去 shadow（保留 1px 描边，用于独立次级动作）；行内动作→ghost | 全站 outline 消费族 |
| **Button.default** | 琥珀实心（--primary） | 单色制（琥珀退役） | 黑底白字 + **每页 ≤1 枚的用法纪律**（用法是页面层问题，见病 4） | Batch 3 token 改值 |
| **ToggleGroup filter** | 描边容器 + fill-quarternary 底 + 选中品牌红实底（hub.css:1798-1804, 1724-1728） | 填充底 + 彩色选中态 | 容器去边框去底（通栏线分组）；选中=黑底白字或 2px 底指示 | GraphFilterDialog 8 组 + LiteratureSearch 4 组 + GraphPane |
| **TabBar pill** | bg-muted 胶囊容器 + active 白底描边（tabs.tsx:78） | 盒中盒分段器 | underline 变体设为默认；pill 退役（v1.43b 已立法方向） | BrainPane:91 / SearchPane:66 / 事件流筛选 |
| **Avatar 族** | rounded-full ×4 处（avatar.tsx:26/55/68/100）+ AvatarBadge 琥珀 | 圆形几何（非状态点） | 方角 2px（hub-following-avatar 先例）；Badge 角标随单色制改黑 | avatar + DiscussionMessageList AvatarGlyph + 讨论/研究头像 |
| **EmptyState** | `border-dashed bg-card/50` 虚线盒（EmptyState.tsx:44） | 空态装盒 | 默认去边框纯留白 + 大字标题；busy 居中 spinner 保留 | **39 文件**全站继承 |
| **Card / hub-card / settings-card / overlay-card / 四类研究卡壳** | rounded-lg + border + bg-elev 盒 | 列表装盒（判据 6 主载体） | Card 降级：仅 Dialog/浮层/复杂子工具；列表场景换 `has-divider` 行制 | v1.43b 已立法，按页迁移 |
| **StatCard** | 盒 + `primary` 品牌底变体 + 装饰图标位 | 彩底分区 + 图标密度 | 去盒：大数字 tabular + overline 标签；primary 变体退役；装饰图标清退 | Home/Brain/Usage 三页 |
| **Switch** | rounded-full + shadow-xs + 琥珀 checked | 静态投影 + 琥珀（圆轨道已豁免） | 轨道 6px 微圆 + 圆滑块 + **黑 checked**（试点页已做，原子级随 Batch 3） | switch.tsx 一处 |
| **spinner** | accent-caramel 描边（components.css:64） | 琥珀族 | 中性 fill-secondary 描边 | 全站加载态 |
| **send-btn** | 圆形 + caramel + glow 动画三重 | 圆形+琥珀+发光 | 方角 2px 黑底 + 删 glow keyframes（theme.css:310-322） | chat 主操作 |
| **engine pill** | rounded-full + border + bg-elev 盒装状态（hub.css:1226-1228） | 状态装盒 + 胶囊 | 色点+文字制 | LiteratureSearchPage:376-409 |
| **20px 徽章族**（research-dash） | 彩底盒 + color-mix（research-dash.css:34-57） | 状态装盒 + 彩底 | 色点+文字；TaskCard/StageCard/FlowCard 共用族一次性迁移 | 研究族全部 |
| **TintedIcon** | 彩圈图标包裹 | 彩色装饰原子 | 语义状态改色点；装饰用清退 | 研究状态族 |
| **user-bubble** | `rounded-[10px_10px_4px_10px]` 不对称圆角 + accent-blue-light 底（DiscussionMessageList.tsx:89, tokens.css:596） | 圆角族外自成一族 + 彩底第二表面 + 蓝=用户撞 brand 语义 | 2px 方角 + 中性底（用户身份用头像/名字承担） | 讨论室消息流 |
| **kbd** | border+fill-senary 小盒 | — | **合法**（mono 键帽语义，CommandPalette 判例） | 保留 |

**token 层配套**（Batch 3 全局切换的原子清单）：--primary 改黑、琥珀族 46 点退役、蓝交互态 58 点清退、spinner/send/bubble 彩底族随迁、radius 公式压平（sharp）、浮层族（Dropdown/Toast/Tooltip/Dialog）圆角随 sharp 压平但阴影保留。

---

## 二、页面整合层：差距严重度排名（两组合并）

| # | 页面 | 核心病 |
|---|------|--------|
| 1 | **LiteratureSearchPage + 结果卡族** | 唯一全项违规：双实心按钮、结果头 6 枚按钮一行、engine-pill 盒装状态、3 层盒中盒、三种线宽（1px/1px/2px 左条）、整卡彩底状态（selected=brand-bg/imported=green-bg）、6 色 tag、蓝字标题 |
| 2 | **研究进度页（ActiveResearchView 族）** | 卡墙构图（flow/stage/config/detail 四类卡壳）无左轨 + 20px 徽章族 + 24px/36px 双尺寸彩圆状态 + 节标签三档 + Unicode 图标群（✓/○/⚠/▲▼） |
| 3 | **settings/AiModelsSection** | 卡中卡三层 + Badge 三类滥用（状态/计数/能力）+ 四级缩进递进（24→41→55→63px） |
| 4 | **Brain 族** | Badge 盒装计数/状态三处（tab 行 info+spinner、Gaps 计数 warning、Gaps 类型四 tone）+ 概念卡墙（每卡一 outline 钮）+ 多色 tag 系统 + 行缩进三制并存 |
| 5 | **讨论室四件套** | 按钮权重失控（3 实心 + 2 destructive + 审批卡 3 枚 + 参与者行 3 hover 钮）+「盒当节」（审批/纪要/添加全 border 盒）+ 用户彩底不对称气泡；**计数/状态制是全站合规亮点** |
| 6 | **HomePane** | 左轨 4 种行起点 + 节标签三制式并存（display/heading/caption）+ Badge 计数 + Readiness 每行一枚实心按钮（最多 7 枚） |
| 7 | **AgentSection** | soul 行装盒 + 激活行品牌彩底 + Active Badge + 卡中页（display 头入卡） |
| 8 | **UsageDashboard** | 表头灰底条带（fill-senary）+ 数字表装盒 + 居中 1152px 几何孤岛 + text-md 第三标签制式 |
| 9 | **ResearchTaskList 侧栏** | sb-head/sb-list 4px 轨错位 + 彩底徽章状态 + 行选中品牌红底 |
| 10 | **CronManagerPanel** | 行内 3 枚动作图标 + 行装盒 16px 缩进（与宿主 Following flush 左轨同页冲突）+ 节标签 heading 档 vs 宿主 overline 档 |
| 11 | **MethodSelector** | 四色 icon 块制式潜伏（blue/green/purple + brand）+ 选中态品牌红底整卡 + 双对齐基准 |
| 12 | **TaskContextPanel / DashboardPanel** | 列表装盒 + 轨断裂 + metric-chip 盒装指标（TaskContext 行线制与按钮制本身正确） |
| 13 | **Security/Translation/ODL/Mcp/Brain/About 等 settings 轻量区** | 组题缺失或断档（Mcp 两卡全无题/Translation 10+ 字段平铺/Brain 13 字段平铺）、状态形态不一、dashed 第三线型（Security）、黄底 hint 壳语义错用（Brain/Security） |
| 14 | **GraphPane 主区** | 工具条 3 枚图标一行 + DetailPanel 3 枚 secondary 灰底钮；GraphFilterDialog 反而是**全站唯一两档标签达标**（10/12px）的标杆 |
| — | **CommandPalette** | 基准：轨单（px-4 通吃）/标一档（overline）/态无盒（bg+inset 线）/钮归零/线两种 1px 同色/盒归一（kbd） |

## 三、跨页共性构图病（九病，证据抽样）

1. **列表/行装盒**（Card as=ul、每行一卡）：Cron:254、TaskContext:182、LiteratureResultCard:80、research-dash 四卡壳、Mcp 逐行盒、Agent soul 行盒、Usage 表盒。
2. **Badge/彩底盒装计数与状态**：BrainGaps:77-119、BrainPane:105-111、engine-pill:376-409、research 20px 徽章族、JournalListItem:78-90、AiModels:584-681、AgentSection:423-427、HomePane:507。
3. **节标签档位失控**：一页多制式（Home display+heading+caption；Cron heading vs 宿主 overline 同页两档；settings 全家族 card-title=heading 系或无题；Usage text-md 独立制式；LiteratureSearch 无节标签）。全站只有 GraphFilterDialog 与 Following 实体组做出两档。
4. **按钮权重噪音**：LiteratureSearch 双实心+6 枚行、Discussion 3 实心、Home Readiness N 实心、行内非 ghost（outline 导入钮、secondary 详情三连、outline 回底钮）。
5. **左轨断裂**：sb-head 12px vs sb-list 8px（research 侧栏）、settings card-body 层层内缩、Home 卡内行 px-4 vs 页 px-24、Cron 行 16px 盒内缩、消息悬挂缩进 pl-calc、advanced 盒内再 px-4。
6. **行状态/选中用整块彩底**：LiteratureResultCard selected/imported 整卡底、TaskCard selected=brand-bg、MethodSelector is-active=brand-bg、soul 激活行 brand-bg。
7. **第三种线（2px 左条族未收编）**：LiteratureResultCard border-l-2、gap-item 2px brand 左条、DiscussionPanel speaking 2px 左条——2px 条制式需立法收编（指示条 vs 分割线双轨）。
8. **gap+border 双重分离**（行分割线缺席）：research tasks gap-2+圆角底、LiteratureSearch gap-2+每卡 border、参与者行 hover 条无线、brain activity 圆角 hover 底。
9. **灰底/彩底条带**：usage-model-thead 灰底、StatCard primary tint、黄底 hint 壳被非警示文案复用（BrainSection:134/SecuritySection:294）、ToggleGroup fill-quarternary 容器底。

## 四、迁移地图（原子杠杆 vs 逐页手术）

**原子级一次改全站生效**（Batch 3 核心，预计消解 60% 病灶）：
Badge 形态改造（17 文件）、EmptyState 去盒（39 文件）、secondary/outline 降级、Switch/spinner/send/bubble 彩底族、--primary 改黑、radius 压平、ToggleGroup/TabBar 容器改造。

**页面级逐页手术**（Batch 4，按严重度排名执行）：
每页固定动作包 = ①节标签统一 overline（密集页）②拆列表盒→has-divider 行制+flush 左轨③计数/状态→右轨 span+色点④按钮权重重排（primary 收敛到 1、行内全 ghost）⑤线系收敛两级+2px 条收编⑥彩底选中态→中性+2px 指示条。

**settings 杠杆批**（Batch 2 提前介入价值高）：hub-settings-card-title 制式化（heading→overline 组题）+ card-body 缩进制改造，一次覆盖 26 分区。

**2px 指示条立法建议**：选中/未读/发言中 = 2px 品牌红左条（已有三处自然判例）vs 分割线 1px 两档——收入 §19.3 或 §22.2 作为第三线型合法性依据，替代一切整块彩底选中态。
