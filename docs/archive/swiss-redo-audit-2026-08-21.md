# Swiss Redo 深度排查报告（2026-08-21）

> 透镜：**瑞士国际主义平面风格 + 严格扁平的设计精神**——不是 §19-§22 字面法条合规。
> 触发：用户否决同日三员制验收（判「合规」），裁决「太立体了，哪里扁平了，页面哪里瑞士风格了」。
> 双用户拍板已锁定方向：**去卡片重构（先试点一页）+ 黑白 + 品牌红单色**（琥珀退役）。
> 方法：双 Explore 并行扫（TSX 全页 / CSS 全文件）+ 主 agent 逐项复核承重声明（全部实证吻合）。
> 本文档是后续改造批次的蓝本。

---

## 一、根因层（token 实锤，全部已复核）

### R1 · 灰底白卡——立体的总根源

`leadero-tokens.css:684`：

```css
/* :675 注释 */ 方案 A（2026-08-18 扁平化裁决）：页面底 = 纯白，与卡片同底……撤的只是"灰纸托白卡"的层次堆叠
/* :684 实值 */ --hub-bg-page: oklch(0.985 0.001 106.423);  /* 主页面底 = stone-50（暖灰，与白卡形成背景差） */
```

**同文件 9 行内注释与值互相矛盾**。stone-50 暖灰页底 + 41 处纯白 `--hub-bg-elev` 卡片 = 全站「灰纸托白卡」。引入路径：`a780109d`（三层合规审计批）同批给 `check-surface-materials.cjs` 开 `ALLOWED_DEVIATIONS` 豁免（理由「让边框卡片可见」）——v1.39 刚立法剿灭的暖灰拼贴从豁免通道回归。1.5% 亮度差在压缩截图里骗过双盲视觉审查（两员报 PASS），人眼大色域可辨——**审查 AI 验证不了低亮度差背景，此类问题必须查 token 实值**。

### R2 · 圆角基准 10px——全站 216 个圆角消费

`tokens.css:138-145`：`--radius: 0.625rem(10px)` 派生 xs 3 / sm 6 / md 8 / lg 10 / xl 14 / pill 999 / full 50%。
消费分布：**sm 74 / md 60 / lg 28 / xs 17 / pill 18 / full 9 / xl 1 / 裸 4 / 别名 4 = 216 处**。最小档 3px 仍超「≤2px 近尖角」目标。radius-lg 的 28 个消费族全是卡片/大容器（hub-card、hub-settings-card、hub-provider-card、leadero-stat-card、command-palette、chat-input……）。`--radius-xl` 仅 1 个消费者（layout.css:741 计数徽章），整档可退役。

### R3 · 琥珀主色体系——CSS 侧 46 个消费点

`--primary: amber-700`（tokens.css:422，7 点）+ `--accent-caramel` 族（:301-305，33 点）+ 分页激活（:569-570）+ 2 组 glow keyframes（theme.css:290/315）。TSX 侧 default 按钮/Switch 选中/tabs solid/logo 方块/AvatarBadge 全走 `bg-primary`。**退役 = 主按钮改黑底白字（瑞士范式），品牌红 #b5343a（45 点）只保留导航激活/关键数据/2px 指示条。**

### R4 · 隐形第二主色蓝——58 个消费点

`--accent-blue` 家族（tokens.css:252-267）：focus ring / 徽章 / chip / 文字链接全蓝（另有 blue-bg 13 点）。黑白+红单色制下蓝色只应存活于数据可视化与语义 info（豁免），交互态蓝色全面清退。

### R5 · 字阶头重脚轻——没有「大标题」，所以只能靠盒子分层

档位消费：**88% 的文字（431/487）挤在 ≤13px**；`--text-2xl`(28px) **零消费**、`--text-xl`(20px) 仅 10 处、stat 大数字绕过令牌走 Tailwind。**页面没有瑞士式版面级大字对比 → 视觉层级只能靠卡片/底色制造——这正是卡片化的结构性动因。**（v1.34 曾把 display 降到 20px 对齐宿主；瑞士重构需要恢复 display 级（20-28px）用于分节标题，页头禁令不受影响——分节标题不是页头。）

### R6 · 灰色填充第二层——`--fill-senary`(stone-100) 49 处背景

输入框/表头/工具条/chip 底/adapter 徽章全铺 stone-100，叠加 hover 5% 黑、页底 stone-50：**浅色模式实际 5 层灰阶**（白/stone-50/5% hover/stone-100/stone-200 边框）。瑞士目标是 1 层白 + 1px 线。

---

## 二、表面阶梯表（浅色模式，从白到深）

| # | 值 | Token | 用途 | 消费 |
|---|---|---|---|---|
| 1 | 纯白 | `--hub-bg-elev` / `--material-sidepane` | 卡片/浮层/侧栏 | 41+35 |
| 2 | stone-50 | `--hub-bg-page` | 页面底（R1） | 7 |
| 3 | 5% 黑 | `--hub-bg-hover` | hover 叠层 | 12 |
| 4 | stone-100 | `--fill-senary` | 输入/表头/chip 底 | 49 |
| 5 | stone-200 | `--fill-quinary` = `--hub-border-card` | 边框 69 + 背景 56 + 色 20 | 132 |
| 6 | 彩 tint ×7 族 | brand/blue/red/yellow/green/caramel bg | 徽章底/选中填充 | 38 行 |

灰面 100% 走 token（零裸硬编码）——**换血只需改令牌**。`--hub-border-card`(stone-200) 在白底上接近隐形，作瑞士 1px 分节线过浅，需新 hairline token。

---

## 三、每页严重度排名（去卡片化工作量降序 Top 10）

| # | Pane | 核心问题 |
|---|------|---------|
| 1 | settings/AiModelsSection | **唯一卡中卡**（settings-card:523 套 provider-card:561）+ Badge 密度之王 |
| 2 | HomePane | 一屏 10 盒；StatCard 4 连盒 + 彩 tone Badge + 琥珀按钮 |
| 3 | settings/AgentSection | 3 卡纵叠 + brand Badge 行 |
| 4 | research/MethodSelector | 整页卡片网格 + 蓝/绿/紫彩色圆角图标块 |
| 5 | discussion/ 四件套 | 圆角气泡（rounded-[10px_10px_4px_10px]）+ 圆头像 + FAB + 全套彩按钮 |
| 6 | search/LiteratureSearchPage | 引擎彩描边胶囊 + 品牌红进度胶囊 + 每条结果一张卡 |
| 7 | FollowingPane + following/* | 三张列表卡，每行「头像+Badge+圆点+Switch」四件套 ×N |
| 8 | graph/GraphFilterDialog | 19 节筛选、8 组 chip 容器、品牌红实底选中 |
| 9 | settings 重型分区（ODL/Security/Backup/Mcp） | 多卡 + 多 ToggleField 标准形态 |
| 10 | CronManagerPanel + TaskContextPanel | Card+Toggle+图标按钮最小重复单元（**适合作改造首个样板**） |

**系统性杠杆**：settings 26 个 section 共享 `hub-settings-card`（hub.css:2013-2018）+ `hub-settings-form-row` + PrefFields ToggleField——**改 1 条 CSS + 1 个 SectionHeader 可一次覆盖 ~25 文件**。
**正面范本**（已是目标形态，作为新基线确认）：CommandPalette（分组+通栏线+hover 灰）、sidebar lean 变体（扁平灰 hover+品牌红文字）、DiscussionPanel:326 的 2px 品牌红发言指示条。

---

## 四、跨页共性问题（证据抽样）

**A 卡片容器**：Card 原语 = `rounded-lg border bg-card`（card.tsx:29），31 处消费；hub-settings-card 22 文件；列表型 hub-card 全部装箱（本可「标题+通栏线+行分割线」表达）；EmptyState 连空态都是虚线盒（:44）。
**B 胶囊/圆形（35+ 点）**：Badge 全量 rounded-full + 6 色 tone；Switch 圆轨道；TabBar pill 分段器（BrainPane:91/SearchPane:66）；ToggleGroup 选中品牌红实底（hub.css:1724-1728）；圆头像/圆点/FAB；**send-btn 圆形琥珀主按钮（components.css:389，圆+琥珀+glow 三重违规）**。
**C 彩色强调**：见 R3/R4；另有 accent 直用（MethodSelector 彩图标块、文字链接蓝、黄字警告盒）。
**D 字阶**：见 R5；`--ui-font-caption` uppercase 小标签体系方向正确（TaskContextPanel:112），问题在被塞进小盒。
**E 图标密度**：每行 3-4 枚动作图标（Cron:286-315）；每卡 1 枚装饰图标（StatCard 四连）；Settings 左 nav 26 项全带 icon。

---

## 五、ui 原语改造清单

| 原语 | 现状 | 改造 |
|------|------|------|
| card.tsx | rounded-lg border bg-card | 新增**无盒分节原语**（display 标题+border-t 通栏线）；Card 收缩到真浮层场景 |
| button.tsx:25 | rounded-md + `active:scale-[0.97]` + default bg-primary(琥珀) + outline shadow-xs | 圆角≤2px；default 黑底白字；去 active:scale（拟物微动效）；outline 改 1px 描边 |
| Badge.tsx:68 | rounded-full + 6 色 tone | 方角 0-2px；tone 收敛 neutral/brand/danger；或「前置 4px 方点+纯文字」 |
| switch.tsx:42 | 圆轨道 + checked bg-primary | 矩形拨杆（2px 圆角黑色滑块）或降级 checkbox |
| tabs.tsx | pill（bg-muted 容器）/solid（琥珀）/underline 三变体 | **underline 设为默认**；pill/solid 退役 |
| toggle-group + hub.css:1701-1728 | 描边容器+品牌红实底选中 | 通栏线分组；选中黑底白字或 2px 底指示 |
| avatar.tsx | 全家 rounded-full | 方角 2px（hub-following-avatar radius-md 先例） |
| input.tsx | rounded-md + shadow-xs + 3px ring | 底线式输入框（border-b 1px，focus 加粗） |
| EmptyState.tsx:44 | 虚线盒 | 去边框纯留白+大字 |
| stat-card + theme.css:449 | 1px+10px 白盒 + primary 彩底变体 | 数字大字阶（display tabular-nums）+无盒；primary 变体退役 |
| sidebar.tsx | floating/inset rounded-lg/xl；**lean 已合规** | lean 为唯一基准；HubShellV2:125 琥珀 logo 方块改黑/红 |

## 六、token 新增/退役清单

**改值**：`--hub-bg-page` → `oklch(1 0 0)`（1 行，7 消费点自动变白，注释同步，守卫豁免删除）。
**退役**：琥珀族（--primary 改黑/--primary-text/--accent-caramel 族/分页 caramel/2 组 glow keyframes）；`--radius-xl`（唯一消费者改 sm）。
**新增**：`--hub-hairline`（1px 分节线，stone-300~400 或 black 15%，一次性替换 35 个 hub-border-card 点 + 44 处 border-top/bottom）；`--radius-sharp: 2px`（或压平 --radius 公式使 sm/md/lg 联动换形——162 点零改动换形）；display 中间档 24px 并立法启用大标题；hover 语义单一化（只留 --hub-bg-hover）。
**保留豁免**：品牌红全族（45 点）、图表五色、heatmap 档、shadow-vignette、浮层 shadow-md/lg。

## 七、其他实证残留

- **静态表面阴影 4 处**（守卫漏网）：theme.css:839 + hub.css:232（detail-panel `--shadow-panel` 方向投影）、layout.css:973（action-panel 抽屉 sm）、components.css:731（item-picker-panel md，内嵌面板用浮层阴影）。
- `active:scale-[0.97]`（button.tsx:25）——flat 守卫只禁 hover 位移，按压拟物微动效漏网。
- 渐变仅 1 处（research-dash.css:302 双色进度线，功能性可改两段 span 清零）；tokens.css:689 空 gradients 注释段可删。
- 气泡折叠渐隐罩 bubble-bg（stone-100@40%，components.css:1573）叠层手法残留。

---

## 八、实施批次（已按用户拍板定序）

| 批 | 内容 | 范围 |
|----|------|------|
| **Batch 0 止血** | `--hub-bg-page` 回纯白 + 删守卫豁免 + 注释对齐 + spec §19.2 回写 | 全局 1 行，立即消除最大立体源 |
| **Batch 1 试点** | Following 页去卡片化全套（新分节原语 + hairline + 行分割线 + 方角头像/徽章 + Switch 矩形化）+ 该页所需新 token 落地 | 单页，不动全局 radius/primary |
| **验收** | 用户实机裁决试点形态 | — |
| **Batch 2 杠杆** | settings 26 section 一次 CSS 收编（hub-settings-card 去盒 + SectionHeader 升 display 级） | ~25 文件低边际成本 |
| **Batch 3 全局切换** | radius 公式压平 + --primary 改黑 + 琥珀/蓝清退 + 原语批量瑞士化（§五） | 全站 |
| **Batch 4 逐页** | Top 10 页嵌套结构与胶囊/彩色替换 | 全站 |

> 试点页选 **Following**：用户刚否决的三截图之一、纯列表三节结构、去卡片化效果最直观。CommandPalette 与 sidebar lean 确认为新基线形态。
