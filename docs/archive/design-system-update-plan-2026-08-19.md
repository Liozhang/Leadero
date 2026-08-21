# Leadero 设计系统更新方案

> **日期**：2026-08-19  
> **背景**：Zotero 9+ 成为唯一支持版本，CSS Grid 等现代特性可用；现有 `component-spec.md` 是优秀的组件级法典，但缺少页面级空间秩序（Swiss）和收敛性规则（Minimalism）。  
> **目标**：在现有 §1–§19 之上叠加两层立法，把 §19 Flat 基底框进三层框架总纲，不改任何现有数值，零运行时风险。

---

## ⚠️ 预期管理：这一轮改完，Hub 看起来几乎不变（2026-08-20 补记）

> **触发**：用户在实施、提交、重启后反馈「整个 Hub 没有感受到扁平化/极简/瑞士风格，与前天比没有明显区别」。
> 该感受**属实**，不是构建链故障，也不是实施缩水——是本方案的设计使然。本节把这件事一次讲透。

### 一句话结论

这一轮交付的是**法律与基础设施**（spec 条文、语义 token、网格 utility、3 个新原语组件），不是**换装**。
三层框架的可见杠杆——五级字阶、内容区栅格、对齐纪律、留白节奏、每页 3 色经济——**全部停留在立法层，施加到现有页面上的次数是 0**。
Hub 整体观感不变是按计划发生的结果；此外 Flat 层的可见批（圆角/去阴影）在 2026-08-18 就已落地，拿「前天」当基准比较，本轮 Flat 层也是 0 增量。

### 屏幕上真正变了的地方（本轮全部可见产出）

| 位置 | 变化 | 可见条件 |
|------|------|----------|
| Hub 搜索页 / 期刊搜索 / Brain 概念页 / Brain 解剖页 共 4 个搜索框 | 内置放大镜图标 + 左侧留白统一 | 常驻可见（但只在输入框内部） |
| Brain 解剖 / 概念热图 / 矛盾透镜 / 设置分区加载态 | 收敛为 LoadingState（虚线框卡或紧凑行） | 仅加载瞬间闪现 |
| 任务面板错误条、热图错误态 | 收敛为 ErrorBanner / ErrorState | 仅出错时 |
| 深度研究中断横幅 | 新增 approve / reject / respond 三动作 + 倒计时 | 仅高风险工具触发中断时 |
| 深度研究进度头部 | 新增「输入 X · 输出 Y」用量数字 | 仅研究运行中 |
| 研究视图折叠按钮 / 计时行 | emoji 与 ▴▾ 字形 → lucide 图标 | 仅研究视图 |

以上全部是**散点小元素**，没有一个改变页面的整体构图、字体层级或留白节奏——所以「看不出区别」是正确感知。
最低限度验证法：看 Brain → 概念页的搜索框有没有放大镜图标。有 → 新构建已生效，其余确实只是小改；没有 → 构建链问题，另查。

### 为什么整体不变（三个原因，均有档可查）

1. **立法批的设计就是零视觉**。「执行顺序」原表写明 A–D 四批 = 纯文档 + 纯 token 别名 + 几段文字，「全为零运行时风险」——零运行时风险的同义词就是零视觉输出。
2. **三个可见批被既有裁决砍掉或降级**（记录散见实施日志，此处汇成因果）：
   - 栅格试点 ❌ —— 无真实消费者（DetailPanel 自 v1.18 是 canvas 浮层不占列），按 A13 逻辑「零视觉收益的纯结构重构不做」；
   - 侧边栏宽度 ❌ —— 与 2026-08-16 终裁（固定 208px）矛盾，撤回；
   - Batch C 语义色迁移降级为「新代码专用」—— 300+ 处 `--fill-*` 存量不动；且该迁移即使全做也**不可见**（纯语义改名，像素不变）。
3. **新 token 全部处于「有法无消费」状态**（2026-08-20 grep 实测）：

| 新资产 | 消费者数 |
|--------|----------|
| `--ui-font-display/heading/body/meta/caption`（Swiss 五级字阶入口） | **0** |
| `--color-surface` 等 5 个语义桥接 token（Minimalism 用色入口） | **0** |
| `.hub-grid-detail`（内容区 5fr/1fr 栅格） | **0** |
| SearchInput / LoadingState / ErrorState 组件 | 4 / 4 / 2+（即上表散点） |

### 文档此前没说清楚的地方（本次修正)

- 「落地完成 ✅」的措辞让人把**立法落地**读成**视觉落地**；
- 全文没有任何一句人话说明「本轮改完屏幕上几乎不变、可见清单只有上述散点」；
- 砍掉三个可见批的记录散落在实施日志各处，从未汇成一个因果结论；
- 违反了既定沟通原则（`plain-language-explanations`：先讲屏幕上会怎么变，机制放后面）。

### 想要「看得见」的 Swiss / Minimalism，需要下一批（未批准、未排期）

立法已就绪；可见换装 = 对现有页面逐页施加视觉杠杆。A13 不阻碍本批——A13 否决的是**零视觉收益**的重构，本批恰恰以视觉收益为目的。最小试点提案（拿 2 个页面先试，效果满意再推广）：

| 杠杆 | 试点页 | 屏幕上会怎么变 |
|------|--------|----------------|
| §20.2 五级字阶 + §20.3 对齐 | Hub 概览（Home） | 页标题 / 卡片标题 / 正文 / meta 四级字号拉开层次，数字右对齐——层级靠字阶不再靠灰度 |
| §21.3 留白节奏 | 同上 | 卡片间距从「处处均匀」改为「分组留白」：组内紧、组间松，页面显疏朗 |
| §21.1 色彩经济 | Stats 页 | 非图表色收敛到 3 功能色内（热图/图表色豁免不变） |

→ **等用户拍板后动工**；不拍板则维持现状（立法对新代码持续生效，存量零改动）。
→ **2026-08-20 更新**：全量可见换装规划已另行立档 **`docs/visual-overhaul-plan-2026-08-20.md`**（三路实地勘察 + G1-G7 全局决策 + 逐页/逐组件改动清单 + V0-V8 批次 + 4 个决策点），本节试点提案已被该文档取代并扩展。

---

## 现有资产盘点

### 核心立法文件

| 文件 | 定位 | 状态 |
|------|------|------|
| `docs/component-spec.md` | UI 组件像素级规格来源（§1 token → §2–§14 组件 → §13 容器 → §15–§16 复合组件 → §17 偏差 → §18 间距 → §19 扁平） | 冻结于 v0.11，持续迭代至 v1.31 |
| `docs/hub-design-spec.md` | 产品层设计宪章（researcher 目标、信息架构、交互原则、视觉语言） | 顶层指导文件 |
| `addon/content/chat/react/leadero-tokens.css` | 设计令牌单来源（.leadero-root 作用域，Layer 1 原语 → Layer 2 语义别名 → Layer 3 组件令牌） | 三層架构清晰 |

### 已有但未系统化的能力

- **Flat 基底**：§19 三法则 + 表面策略 A + 圆角映射，已立法且落地验证
- **间距契约**：§18 关系表 + 守卫脚本，确保「同一关系用同一档」
- **字体**：Newsreader 已引入用于内容层，但五级标尺的语义角色未立法
- **色彩**：shadcn Stone OKLCH 全套已换血，但「每页最多 3 功能色」规则不存在
- **组件收敛**：§5.4 选择控件语义分工已立法（ToggleGroup/ Switch/ Checkbox 各司其职），但搜索框/状态占位符尚未收编

### 已知缺口（来自 audit 记忆）

- 搜索框 6 个 Input 变体 + 1 个未使用 SearchBar.tsx（`hub-search-box-audit-2026-08-18`）
- 空态/加载/错误态消费点手写 div（无统一组件约束）
- 侧边栏宽度硬编码 `max(208px, 实测)`，非栅格驱动
- Hub 四页各有独立布局，无统一列栅格

---

## 三层框架总纲

### Flat（基底）— §19 已有

> 组件必须带圆角；扁平设计；反多层立体。阴影只属于浮层，静态卡片 border-only。

### Swiss（骨架）— §20 新增

> 用数学般的网格和无衬线字体建立信息秩序。所有页面级布局必须遵守栅格比例；信息层级靠字号/字重/字体家族区分，不用颜色或装饰。

### Minimalism（筛选器）— §21 新增

> 每一处留白、每一个组件、每一种颜色都必须为内容服务。每页最多 3 功能色；同一语义只允许一种组件形态。

---

## 具体改动方案

### 块 1：`component-spec.md` 新增 §20 — Swiss 网格与版式系统

**位置**：接 §19 之后、附录之前。  
**风险**：零（纯新增章节）。

```markdown
## 20. Swiss 网格与版式系统

> v1.32（2026-08-19）立法。基准环境：Zotero 9+（CSS Grid 可用）。
> 本节定义页面级栅格、字体层级家族分层、对齐规则——所有 Hub 页面和
> Settings 页面必须遵守。组件规格（§2–§14）和容器规格（§13）必须在本节
> 框架内展开。

### 20.1 页面栅格

Hub 主视图采用 **8 列流体栅格**（非对称，Swiss 经典比例 2:5:1）。

| 区域 | 栅格占比 | 说明 |
|------|----------|------|
| 侧边栏 | 2fr（约 25%） | Hub 全局导航 + Settings 左导航 |
| 主内容 | 5fr（约 62%） | 功能页主体（Brain / Search / Following / Stats） |
| 细节面板 | 1fr（约 12%） | 可选的详情/上下文面板（TaskContext / PaperDetail） |

实现方式：
- 通用公式：`grid-template-columns: minmax(208px, 2fr) minmax(0, 5fr) minmax(0, 1fr);`
- 208px 是侧边栏硬下限（与现有 `--hub-nav-width` 统一），上不封顶（响应 2fr 比例）
- 无细节面板页面：`grid-template-columns: minmax(208px, 2fr) minmax(0, 7fr);`
- Settings 页左导航沿用现有 `grid-template-columns: var(--hub-nav-width) 1fr;`（§13.2），与本节侧边栏下限对齐
- **低于 1024px**：侧边栏折叠为 icon-only（已有 `collapsible="icon"` 机制），栅格退化为单列

> [MUST] 所有 Hub 页面必须使用本节栅格或其衍生变体（2fr/7fr 或 2fr/5fr/1fr），不得自创页面级列布局。
> [SHOULD] 同一页面内的卡片/区块边界应对齐栅格列线（或居中对齐于内容列）。

### 20.2 字体层级（五级标尺 + 家族分层）

§1.3 现有像素值表保留作为参考，本节定义**语义角色**——实现时必须映射到 §1.3 令牌。

| 角色 | 字号 | 字重 | 字体家族 | 用途 |
|------|------|------|----------|------|
| display | 24px | 700 | Inter / system-ui | 页面主标题（HubShell 品牌、「研究助手」等） |
| heading | 18px | 600 | Inter / system-ui | 区块标题（SettingsSectionHeader、面板节标题） |
| body | 15px | 400 | Newsreader（衬线） | 正文阅读（摘要、翻译、markdown 正文） |
| meta | 13px | 400 | Inter / system-ui | 辅助信息（时间戳、统计标签、描述文字） |
| caption | 11px | 500 | Inter / system-ui | 最小文字（徽标、pill 标签、kbd 键帽） |

字体家族分层规则：
- **UI 层**（display / heading / meta / caption）：Inter / system-ui，用于导航、按钮、标签、设置、所有交互元素
- **内容层**（body）：Newsreader（已引入），用于论文摘要、翻译结果、markdown 正文、任何用户需要长时间阅读的文本
- 边界不可交叉：UI 字体不得出现在正文阅读区，Newsreader 不得出现在按钮或导航中

> [MUST] 信息层级必须通过字号/字重/字体家族区分，不得用颜色或装饰表达层级。
> [SHOULD] 同一页面内标题层级不超过 2 层（display + heading，或 heading + body），避免三级标题造成的层级噪音。

### 20.3 对齐规则

| 元素 | 对齐 | 说明 |
|------|------|------|
| 面板标题、正文、列表项 | 左对齐 | Swiss 左对齐基线 |
| 数值列（统计数字、表格右栏） | 右对齐 | 形成扫读垂直线，便于比较数值 |
| 时间戳、标签 pill | 左对齐，跟随其所附着的元素 | 不独立成列 |

> [MUST] 所有 Hub 面板标题和正文左对齐，不得居中（空态插图可居中）。
> [SHOULD] 数值列右对齐时，列宽应容纳最大数值（不截断、不换行）。

### 20.4 间距与栅格的关系

§18 间距契约继续有效。本节补充：间距刻度必须与栅格列宽协调。

- 页面分节间距 `--space-8`（32px）= 栅格列 gutter 的基准
- 区块内标题→内容 `--space-4`（16px）= 栅格内微间距
- 行阶梯 48/56px 对应栅格 4px 基准的 12/14 倍

> [MUST] 栅格 gutter 和间距契约使用同一套间距刻度（--space-*），不得混用两套间距体系。
```

---

### 块 2：`component-spec.md` 新增 §21 — Minimalism 收敛规则

**位置**：接 §20 之后。  
**风险**：零。

```markdown
## 21. Minimalism 收敛规则

> v1.32（2026-08-19）立法。核心原则：每一处留白、每一个组件、每一
> 种颜色都必须为内容服务。装饰性元素必须证明其存在价值。

### 21.1 色彩经济（Color Economy）

每页（单个 Hub pane 或 Settings view）最多出现 **3 种功能色**：

| 角色 | 数量 | 说明 |
|------|------|------|
| Primary | 1 | 主操作、当前选中态、主链接（amber-700） |
| Accent | 1 | 图表第二数据系列、hover 高亮、状态指示 |
| Semantic | 1 | 成功/警告/错误之一（按页面上下文只选一个） |

其余元素全部使用灰度（Stone 色相）。装饰性色块（热图渐变、--chart-c*）不受此限制，但不得出现第四种「非功能色」。

> [MUST] 新增组件/页面时先问：「这是第几种颜色？」超过 3 种必须走设计评审。
> [SHOULD] 灰度范围覆盖背景、边框、文字，用 §1.2 shadcn 语义变量（--background / --muted / --border / --foreground）而非直接引用 --fill-*。

### 21.2 组件单一职责

同一语义功能在全 App 只允许一种组件形态：

| 语义 | 唯一组件 | 已有立法位置 |
|------|----------|-------------|
| 数据筛选（多选） | ToggleGroup variant="filter" multiple | §5.4 |
| 视图切换（单选） | ToggleGroup variant="filter" single 或 TabBar pill | §5.4 / §7 |
| 布尔开关 | Switch | §5.4 |
| 批量选择对象 | Checkbox | §5.4 |
| 长列表过滤（>6 选项） | Select | §4 |
| 搜索输入 | SearchInput（size sm/md/lg） | 本节新增 |
| 空/加载/错误占位 | EmptyState / LoadingState / ErrorState | 本节新增 |

> [MUST] 不得引入第二种组件表达同一语义（如 Chip 当筛选控件已立法禁止，§5.4）。
> [MUST] 搜索输入统一为 SearchInput 组件，size 区分场景：sm=全局 header、md=页面内、lg=独立搜索页。删除 lit-search-input / semantic-search-input 等死类名。
> [MUST] 状态占位统一为三个组件，禁止在消费点手写 div 空态/加载/错误。

### 21.3 留白意图化

留白是 Minimalism 的核心手法，但留白必须有意图：

- **结构性留白**：栅格 gutter、§18 间距契约——法定留白，不可随意增减
- **呼吸留白**：卡片内部、面板标题上方——用于降低信息密度，帮助扫读
- **聚焦留白**：空态插图周围、重要操作按钮周围——引导用户注意力

> [SHOULD] 每个页面至少有一个「聚焦留白」区域——通常是空态或主操作入口。
> [MUST] 不得在信息密集区（如 Stats paper list、Tracking 事件流）使用呼吸留白——那里的间距应服从 §18 行阶梯契约，保持扫读效率。
```

---

### 块 3：修改现有章节

#### 3.1 §19 标题与序言

**改前**：
```markdown
## 19. 表面与扁平契约（Flatness Contract，2026-08-18）

设计红线（用户裁决）：组件必须带圆角；扁平设计；反多层立体（「白底+灰底+边界」堆叠不可接受）。
```

**改后**：
```markdown
## 19. Flat 基底（Flatness Contract，2026-08-18，v1.32 框架化）

设计红线（用户裁决）：Flat 是三层框架的基底——组件必须带圆角；扁平设计；
反多层立体。Swiss 网格与版式见 §20，Minimalism 收敛规则见 §21。
审计报告：docs/design-flatness-audit-2026-08-18.md。
```

§19.1–19.3 正文保持不动。

#### 3.2 §1.3 字号令牌 — 新增语义角色映射

在现有像素值表（§1.3，约 100 行）之后新增子节：

```markdown
#### 1.3.1 语义角色映射

| 角色 | 映射令牌 | 字体家族 |
|------|----------|----------|
| display | var(--text-2xl) | Inter / system-ui |
| heading | var(--text-lg) | Inter / system-ui |
| body | var(--text-md) | Newsreader（衬线） |
| meta | var(--text-xs) | Inter / system-ui |
| caption | var(--text-3xs) | Inter / system-ui |

组件规格中引用字号时，优先写语义角色（如 `font-display`、`font-body`），
不得直接写 `text-2xl` 等工具类（守卫脚本已覆盖此规则）。
```

#### 3.3 §1.2 颜色令牌 — 新增语义桥接层

在现有 shadcn 变量表（§1.2，约 90 行）之后新增子节：

```markdown
#### 1.2.1 语义桥接层（Minimalism 用色入口）

以下令牌是组件消费颜色的推荐入口，底层解析到 §1.2 shadcn Stone 层：

| 语义令牌 | 解析目标 | 用途 |
|----------|----------|------|
| --color-surface | var(--background) | 页面/容器背景 |
| --color-surface-raised | var(--card) | 卡片、浮起区域 |
| --color-text-primary | var(--foreground) | 正文文字 |
| --color-text-secondary | var(--muted-foreground) | 辅助文字、placeholder |
| --color-border-subtle | var(--border) | 分割线、输入框边框 |

> [SHOULD] 组件样式优先使用语义桥接层（bg-surface、text-text-primary），
> 不得直接引用 --fill-* 或 --gray-* 等视觉命名令牌。
```

---

### 块 4：`hub-design-spec.md` 微调

**位置**：文件开头「设计原则」章节（具体位置需 Read 确认）。  
**风险**：零。

两处改动：

1. **新增三层框架总纲段落**（在设计原则列表之后）：
   > Leadero 界面遵循 Swiss + Minimalism + Flat 三层框架：Swiss 提供网格与版式秩序（§20），Minimalism 提供色彩与组件收敛规则（§21），Flat 提供无拟物基底（§19）。三层各有立法文件，组件实现必须同时满足三层约束。

2. **视觉语言章节**（如存在）：把现有设计形容词（扁平、圆角、无阴影堆叠）归入 Flat 层，并引用 §19/§20/§21。

---

### 块 5：`leadero-tokens.css` 增量

**位置**：Layer 2/3 边界（在现有 `--fill-*` 和 `--card-bg` 等组件令牌之间）。  
**风险**：零（纯别名，不改任何现有值）。

```css
/* §1.2.1 Minimalism 语义桥接层 */
--color-surface: var(--background);
--color-surface-raised: var(--card);
--color-text-primary: var(--foreground);
--color-text-secondary: var(--muted-foreground);
--color-border-subtle: var(--border);

/* §20.2 Swiss 字体角色（CSS 自定义属性，供需要字体族的场景使用）
   命名空间前缀 ui- 避免与既有 --font-display / --font-body / --font-serif 碰撞 */
--ui-font-display: 700 var(--text-2xl) system-ui, Inter, sans-serif;
--ui-font-heading: 600 var(--text-lg) system-ui, Inter, sans-serif;
--ui-font-body: 400 var(--text-md) Newsreader, Georgia, serif;
--ui-font-meta: 400 var(--text-xs) system-ui, Inter, sans-serif;
--ui-font-caption: 500 var(--text-3xs) system-ui, Inter, sans-serif;
```

---

## 执行顺序

| 批次 | 内容 | 文件 | 风险 | 依赖 |
|------|------|------|------|------|
| **A** | 新增 §20 + §21 完整章节 | `component-spec.md` | 零（只加内容） | 无 |
| **B** | 修改 §1.2.1 / §1.3.1 / §19 序言 | `component-spec.md` | 低（不改数值，只加映射） | A |
| **C** | 新增 token 别名 | `leadero-tokens.css` | 零（纯别名） | B |
| **D** | hub-design-spec.md 微调 | `hub-design-spec.md` | 零 | B |

A 和 B 是纯文档工作，C 是纯 CSS 别名，D 是几段文字——四个批次全为零运行时风险，可以一口气做完，不需要逐页验证。

---

## 待确认事项

1. **§20.1 栅格比例 2:5:1 是否采纳？** 如果细节面板（TaskContext / PaperDetail）的使用频率低，可以简化为 2:7 两列布局，后续按需启用第三列。
2. **§21.1 「每页 3 功能色」是否过于严格？** 如果 Stats 热图（10 色 --chart-c*）+ 语义状态色同时出现，单页可能超过 3 种。需要确认热图是否算「装饰性色块」而豁免。
3. **§20.2 body 角色强制 Newsreader？** 某些短文本场景（如设置项描述、按钮标签）用衬线字体可能显得过重。需要确认是否给消费点留 `font-body` vs `font-meta` 的选择空间。

---

## 落地完成（2026-08-19）

> ⚠️ 此处「完成」= **立法落地**（文档 + token + 别名），非视觉换装。本轮 Hub 整体观感不变的完整解释与证据见顶部「预期管理」一节；可见产出仅为其表中所列散点小元素。

以下批次已全部完成，零运行时风险。

| 批次 | 内容 | 文件 | 状态 |
|------|------|------|------|
| **A** | 新增 §20 + §21 完整章节 | `docs/component-spec.md` | ✅ 已完成 |
| **B** | 修改 §1.2.1 / §1.3.1 / §19 序言 | `docs/component-spec.md` | ✅ 已完成 |
| **C** | 新增 token 别名 | `addon/content/chat/react/leadero-tokens.css` | ✅ 已完成 |
| **D** | hub-design-spec.md 三层框架总纲 | `docs/hub-design-spec.md` | ✅ 已完成 |

### 用户决策记录

| 问题 | 决定 | 落盘位置 |
|------|------|----------|
| 栅格比例 | 按面板决定，默认 2:7，可选 2:5:1 | §20.1 |
| 热图颜色 | 功能色，豁免 3 色限制 | §21.1 |
| Newsreader | 默认内容字体，短文本可回退 Inter；200 字阈值 | §20.2 |

### 后续实施路线（立法之后）

> 为避免与上方立法批次 A–D 命名碰撞，下文旧称「Batch A/B/C/D」改称「UI 批次」。

| UI 批次 | 内容 | 对应立法条款 | 状态 |
|--------|------|--------------|------|
| **V6/G5** | 浮层卡壳归一（ApprovalCard + GrillCard → `.leadero-overlay-card` 单基座）+ ChatPane 加载态衬线泄漏修復 | §20.2 / §21.2 | ✅ 2026-08-20 晚 |
| UI 批次 1 | 字体标尺 5 级消费 | §20.2 / §1.3.1 | ✅ 2026-08-20 |
| UI 批次 2 | 8 列栅格 utility + 侧边栏宽度调整 | §20.1 | ⏸️ 暂停（零消费者 / 208px 终裁） |
| UI 批次 3 | 色彩语义命名替换（`--fill-*` → `--color-surface` 等） | §21.1 / §1.2.1 | 🟡 新代码专用 |
| UI 批次 4 | 搜索框收敛 + 状态占位符 + 卡片收编 | §21.2 | ✅ 2026-08-19 |

---

## 他山实施评估（2026-08-19 审阅）

> 本节评估另一 AI 在同一工作区完成的未提交变更，对照设计系统立法（§20/§21）
> 检查是否有涉及 UI 实施层的工作。

### 他山工作范围总览

| 领域 | 文件 | 工作量 | 与设计系统关系 |
|------|------|--------|---------------|
| Deep Research 管线架构 | `src/core/pipeline/*`、`src/core/research/*`、`src/core/agent/*` | ~200 行 | 无直接关系 |
| Bridge/API 扩展 | `src/bridge/handlers/research.ts`、`src/bridge/types.ts` | ~300 行 | 无直接关系 |
| 前端 atom/hook 扩展 | `src/react/atoms/research.ts`、`src/react/hooks/useProgressEvents.ts` | ~70 行 | 基础设施层（不消费设计令牌） |
| CSS 清理 | `addon/content/chat/react/leadero-hub.css` | -3 行（删除 3 个多余 `}`） | 死代码清理，非设计系统工作 |
| 文档 | `docs/deep_research_whitebox_*` | 2 文件 | 产品/架构文档，非设计系统 |
| 类型/多语言 | `src/types/chat.ts`、`src/locale-keys.generated.ts`、`typings/i10n.d.ts` | ~10 行 | 基础设施 |

### 对照 §20/§21 立法逐项核查

| 立法条款 | 他山是否触及 | 说明 |
|----------|-------------|------|
| §20.1 页面栅格（8 列流体栅格） | ❌ 未触及 | 无任何 CSS/TSX 布局改动 |
| §20.2 字体层级五级标尺 | ❌ 未触及 | 无 font-family / font-size 消费点改动 |
| §20.3 对齐规则 | ❌ 未触及 | — |
| §21.1 色彩经济（3 色/页） | ❌ 未触及 | 无颜色令牌替换 |
| §21.2 组件单一职责 | ❌ 未触及 | 无 SearchInput / EmptyState / LoadingState 引入 |
| §21.3 留白意图化 | ❌ 未触及 | — |
| §1.2.1 语义桥接层（`--color-surface` 等） | ❌ 未触及 | token 别名已立法但未在组件中消费 |
| §1.3.1 语义角色映射（`--font-display` 等） | ❌ 未触及 | token 别名已立法但未在组件中消费 |

### 新增 atom 的前端影响（需关注，但非设计系统工作）

`src/react/atoms/research.ts` 新增了 4 个 atom：

| Atom | 用途 | UI 影响 |
|------|------|---------|
| `researchUsageAtom` | 累积 token 用量 | 需 UI 展示（进度区或 Stats 页） |
| `interruptRequestAtom` | 待处理的工具调用中断 | 需 UI 展示（interrupt banner + Approve/Reject 按钮） |
| `userInterventionsAtom` | 用户干预审计日志 | 需 UI 展示（whitebox 时间线） |
| `ResearchProgressSummary.usage` | 阶段用量快照 | 需 UI 展示 |

`src/react/hooks/useProgressEvents.ts` 新增了 3 个事件处理：

| 事件 | 行为 |
|------|------|
| `interrupt_request` | 设置 `interruptRequestAtom`，前端应展示中断横幅 |
| `interrupt_resolved` | 清空 `interruptRequestAtom` |
| `user_intervention` | 追加到 `userInterventionsAtom` 审计日志 |

**这些是前端基础设施（state layer），不是 UI 实现**。banner / timeline / usage display 的组件尚未构建，属于后续实施项。

### CSS 死代码清理评估

`leadero-hub.css` 删除了 3 个多余的 `}`：

```css
/* 删除位置 1 */ .leadero-root .hub-pane-slot { ... }  /* 多余 } */
/* 删除位置 2 */ .leadero-root .graph-node-enter { ... } /* 多余 } */
/* 删除位置 3 */ .leadero-root .hub-skeleton-row { ... } /* 多余 } */
```

这 3 个 `}` 是语法死代码（后面跟了 `@media` 规则，前面多了一个闭合括号），删除**纯属清理**，不是设计系统相关改动。不影响任何视觉输出。

### 结论

| 维度 | 状态 |
|------|------|
| 设计系统立法（§20/§21 + tokens + hub-design-spec） | ✅ 已完成（本会话） |
| UI 实施层（Batch A-D 代码） | ❌ 未启动 |
| Deep Research 管线架构 | ✅ 大量进展（他山，正交工作） |
| 前端中断/用量基础设施 | ✅ atom/hook 已就绪（他山），UI 组件待构建 |

**他山的工作完全正交于设计系统**——他们做了 deep research 的管线架构和前端 state 基础设施，但没有触碰 UI 组件层。立法已闭环，实施尚未开始。

### 更新后的待办优先级

| 优先级 | 批次 | 内容 | 原因 |
|--------|------|------|------|
| **P0** | Batch A | 字体标尺 5 级消费 | 立法已明确，改动最安全（只换类名） |
| **P0** | Batch B | 8 列栅格 utility | 侧边栏宽度和页面布局的基线 |
| **P1** | Batch C | 色彩语义命名替换 | 依赖 Batch B 的栅格对齐 |
| **P1** | Batch D | 组件收敛 | 可随时插队，但需要先有 SearchInput 等组件 |
| **P2** | 中断 banner UI | `interruptRequestAtom` 的消费端 | 他山 atom 已就绪，需 UI 组件 |
| **P2** | 用量展示 UI | `researchUsageAtom` 的消费端 | 他山 atom 已就绪，需 UI 组件 |

---

## 实施日志（2026-08-19 起）

### Batch B 第一程（已完成）

| 项 | 结果 |
|----|------|
| `.hub-grid-detail` utility | ✅ 落地 `leadero-layout.css`（5fr/1fr + ≤1024px 单列退化） |
| `.hub-grid-2col` / `.hub-grid-3col` 初版方案 | ❌ 撤回——单轨 grid 无信息（= 普通 div）；改名收敛为一个诚实 utility |
| 强行试点消费者 | ❌ 放弃——DetailPanel 自 v1.18 为 canvas 浮层（不占列），当前无任何页面是「主内容+细节占列」形态；按 A13 同类逻辑（零视觉收益的纯结构重构不做） |
| 侧边栏宽度调整 | ❌ 不做——与 2026-08-16 终裁（208px 三谱系统一）矛盾；改为修正 spec §20.1 措辞（撤回「2fr 流体上浮」，改为「固定 208px 终裁」） |
| spec §20.1 | ✅ 同步修正（侧边栏固定 208px；内容区 5fr/1fr；utility 法定载体 `.hub-grid-detail`） |
| 守卫验证 | ✅ check-css-scope / check-tokens / check-spacing-conventions / check-css-orphans 全绿 |

### Batch C 范围裁决（默认采用，用户未明确否决）

**降级为新代码专用**：新代码必须用 `--color-surface` 等语义桥接层；存量 300+ 处 `--fill-*` 引用不动。
依据：spec §17-A13（2026-08-18 裁决「49 处 border token 纯语义重构零视觉收益，不收敛」）——
全量迁移等于重翻已裁决案。§1.2.1 的 [SHOULD] 措辞与此一致（优先用于新组件，不追溯存量）。

### 字体 token 命名冲突修复（实施前置检查发现）

`--font-display` / `--font-body` 在 token 库已有**相反含义**的旧定义（`--font-display` = Newsreader 衬线、
被几十处 CSS 消费；`--font-body` = system-ui）。新 Swiss 字体角色改用 `--ui-font-*` 前缀避免静默视觉回归：
`--ui-font-display` / `--ui-font-heading` / `--ui-font-body` / `--ui-font-meta` / `--ui-font-caption`。
spec §1.3.1 与本文档块 5 已同步。

### Batch D 组件收敛批（已完成，2026-08-19）

| 项 | 结果 |
|----|------|
| ui/SearchInput | ✅ 新组件（sm/md/lg + 内置 lucide Search 图标 + `!pl-[var(--space-8)]`） |
| 搜索框迁移 | ✅ 4 消费点：LiteratureSearchPage / JournalSearchDashboard / BrainConceptsTab / BrainAnatomyTab；手写 absolute 图标全数移除 |
| 死类清理 | ✅ `hub-search-input`（TSX+CSS 零定义死类）清除；`lit-search-input` / `semantic-search-input` 确认已不存在 |
| ui/LoadingState | ✅ 双形态（默认区级居中 / `inline` 紧凑行——§21.3 密集区条款实例化）；SectionLoading 委托之；BrainAnatomyTab 手写加载行收编，`leadero-brain-anatomy-loading` 死 CSS 删除 |
| ui/ErrorState | ✅ 面级错误占位（dashed destructive 边框 + CircleAlertIcon + 重试）；与 ErrorBanner 行内横幅分工立法 |
| spec 回写 | ✅ §14.24–14.26 新组件规格 + §21.2 表指向 + §15.6 委托注记 + 附录 A 覆盖表 + v1.32 修订记录 |

### P2 whitebox UI（已完成，2026-08-19）

**InterruptBanner 合并裁决**：实施中发现他山 AI 已在 MessageList 内联了一版中断横幅
（approve/reject/respond 三动作 + ux3-interrupt-* locale key + sendToBackend researchInterruptDecision 派发，
后端 handler 就绪），但含 raw `<input>` 违反 check-ui-adoption 守卫、且与我本地新建版本构成双重渲染。
合并策略：

| 维度 | 采纳方 |
|------|--------|
| 挂载点 + atom 订阅 | 他山（OverlayCards 内，chat 树） |
| 三动作语义（含 respond 注入指示） | 他山（AgentInterruptManager InterruptAction 全集） |
| 派发通道 | 他山（sendToBackend researchInterruptDecision） |
| 独立文件 / 倒计时 / role=alert / ui·Input | 本地（`Agent/InterruptBanner.tsx`，5min 后端同参倒计时 + timeout-hint 新 key ×3 locale） |
| locale key 族 | 他山 ux3-interrupt-*（本地 research-interrupt-* 5 key 撤回删除，避免双 key 族） |

**用量展示**：researchUsageAtom → ResearchProgressView 头行，复用 TokenUsageDisplay
（sessionId prop 改可选——组件本就未用）；「输入 X · 输出 Y」§16.6 惯用法 + ≥1000 显 k。

**顺手修复他山 3 处 react 树 tsc 报错**（其未提交工作未过第二棵 tsc 树）：
useProgressEvents 重复 import interruptRequestAtom、research.ts InterruptDecision 类型缺导入、
OverlayCards 引用未订阅的 interruptRequest。

### 验证矩阵（Batch D + P2 收官）

| 检查 | 结果 |
|------|------|
| 六道守卫（scope/orphans/tokens/dark/spacing/ui-adoption） | ✅ 全绿（ui-adoption 0 raw elements / 174 文件） |
| 双 tsc 树（主 + tsconfig.react.json） | ✅ 全绿 |
| zotero-plugin build --dev（i10n.d.ts 再生） | ✅ |
| gen-locale-keys | ✅ 3044 keys（ux3-interrupt 族 6 key 含新 timeout-hint） |
| npm run build:react（webpack） | ✅ 编译通过（3 个既有 bundle 体积 warning） |

### 修复轮（2026-08-19 晚，用户指令「修复」触发）

| 问题 | 定性 | 修复 |
|------|------|------|
| tw.css 陈旧：新组件的 Tailwind 类未编译进产物（此前只跑了 webpack，漏跑 build-tailwind.mjs） | 本会话疏漏 | 重建 tw.css（941 规则）；写了转义安全的类名核对脚本逐一验证 5 个涉改文件 50 个 utility 类全数编译 |
| `text-2xs` 桥接 utility 不存在（tw-source 只桥 xs/sm/base/md/lg/xl） | 修复过程中自己引入 | 两处改回可编译的 `text-[length:var(--text-2xs)]` 任意值写法（该写法实测可编译） |
| AgentExecutionLoop.ts `decision` 作用域错误（他山会话 22:06 实时编辑中的新代码，`decision` 声明在 risky 块内、L2-2 PATH_EVALUATED 块外引用） | 并行会话冲突 | 最小修复：声明提升到块外 + 3 处可选链 `decision?.action` + 补 `InterruptDecision` 类型导入；不改其语义 |
| 临时核对脚本 | — | 用毕删除（scripts/tmp-verify-classes.py） |

终验：双 tsc 树 ✅ + vitest 680/680 ✅。

**教训入档**：① 新增含 Tailwind 类的组件后必须跑 `build-tailwind.mjs`（webpack 不触发它）；② shell 内嵌 grep/python 的多层转义两次产出「类缺失」假阳性，类名核对必须走脚本文件；③ 他山会话仍在活跃编辑（mtime 分钟级），提交前需最后核对一次状态。

### 扫尾轮（2026-08-20 晨，用户指令「继续」触发）

**B-3 存量迁移扫尾（LoadingState/ErrorState 收编）**：

| 消费点 | 迁移 | 附带清理 |
|--------|------|----------|
| LensContradictionView 加载块 | `lens-loading` div → LoadingState 默认形态（全页替换语境） | `lens-loading` 死选择器删除（组选择器保留 lens-empty/placeholder） |
| CoverageHeatmap 加载/错误行 | → LoadingState inline + ErrorBanner（紧凑面板语境） | `leadero-brain-coverage-loading/-error` 死类删除（-empty 保留） |
| TaskListPanel 错误条（UX-M26） | 手写 role=alert div → ErrorBanner（无 retry） | — |

**有意不迁**：BrainPane 加载 overlay（keep-alive 保位专项语义，有注释立法）；TaskCard aria-label（非占位）；
BrainSection/QuickStartWizard 状态文案（非占位块）；LiteratureSearch/JournalSearch 的 EmptyState children 自定义进度条（合法 children 槽用法）。

**并行会话第三次冲突修复**（他山 02:39-02:43 收工遗留）：

| 破损 | 修复 |
|------|------|
| `UnifiedGraphNode` 缺 `burstLevel` 字段（GraphPane 引用报 TS2339） | 类型补可选字段（adapter 已映射，仅缺声明） |
| GraphPane 导出按钮引用 fetchData 局部量 `sinceDays` | 改用 `scope.sinceDays` |
| ActiveResearchView raw `<button>`（ui-adoption 守卫拦截） | → Button ghost + 保留 `research-alt-path-toggle` 自定义类 |
| research-dash.css 4 个未定义 token（check-tokens 拦截）：`--space-0-25`/`--duration-fast`/`--easing-standard`/`--fill-quaternary`（quarternary 拼写坑再现） | → `--space-px` / `--transition-fast`（v1.31 立法：不得再拼 easing）/ `--fill-quarternary` |

**遗留备注**：~~ActiveResearchView 新代码含 🔀 emoji + ▴▾ 字形~~（已修复，见下）；~~动态 key 覆盖存疑~~（已验证全覆盖）。

### 零遗留轮（2026-08-20，用户指令「不要遗留任何问题，该用图标用图标」）

| 项 | 结果 |
|----|------|
| 🔀 / ▴▾（alt-path 折叠按钮） | → lucide `ShuffleIcon` + `ChevronUp/DownIconSvg`（v1.31 图标化立法补执行） |
| ⏱（research-dash-elapsed 计时行） | → lucide `TimerIcon`（全量 emoji 扫描抓出的第 4 处，渲染态） |
| ✕（LiteratureSearchPage 13/599 行） | 注释内文字，非渲染——不动 |
| locale key 完备性 | 26 个未提交 TSX 的 317 个 getString key 全数核对：静态 key 零缺失；动态 key（`hub-graph-layer-${layer}` 5 层、`hub-graph-scope-itemtype-${it}` 4 型）全值域覆盖 |
| 终验 | 八项检查 + vitest 688/688 全绿 |

### V6/G5 实施偏差（2026-08-20）

| # | 原计划（visual-overhaul-plan） | 实际 | 依据 |
|---|-------------------------------|------|------|
| 1 | ApprovalCard 标题 mono→sans | **保留 mono** | skillId 是工具 ID，mono 留给代码/ID 为 §16.6 既有惯例；标题仍通过 `.leadero-overlay-card` 归一壳统一观感 |
| 2 | 四卡新建 `ui/OverlayCard` TSX 原语 | **CSS 层归一**（`.leadero-overlay-card` 选择器并 ApprovalCard + GrillCard） | 视觉等价；TSX 包装层零收益翻新（A13 同类逻辑） |
| 3 | ChatPane S2 衬线 7 处清零 | **8 处**（漏报 ChatPane:204 加载态一行） | 2026-08-20 巡检发现 `font-[family-name:var(--font-display)]`；已修正为 `var(--font-sans)` |

**终验**：八项并行检查（六守卫 + 双 tsc）✅；vitest 688/688 ✅（他山夜里新增 8 测试一并通过）；tw.css 重建 ✅。
**B-4 运行时冒烟**：自动化上限已到（vitest + 构建链）；可视化冒烟需用户在 Zotero 重启后肉眼核对 4 个迁移搜索框 / 中断 banner / 用量显示，无法代理。

### UI 批次 1：字体标尺 5 级消费（2026-08-20）

| 项 | 结果 |
|----|------|
| `--ui-family-*` 5 tokens | ✅ 新增 `leadero-tokens.css`（`--ui-font-*` 的纯字体族伴侣，供 `font-family` 属性使用） |
| `hub-graph-detail-label` | ✅ `--font-display`(Newsreader) → `--ui-family-display`(Inter) |
| `hub-research-method-name` | ✅ 同上 |
| `hub-following-card-name` | ✅ 同上 |
| `hub-shortcut-capture-title` | ✅ 同上 |
| `hub-settings-card-title` | ✅ `font: var(--ui-font-heading)` 简写一步到位（15px→16px） |
| `hub-dashboard-paper-title` | ✅ 同上 |
| `hub-dashboard-paper-summary` | ✅ +`font-family: var(--ui-family-body)`（正文阅读区切 Newsreader 衬线） |
| `hub-settings-view-desc` | ✅ +`font-family: var(--ui-family-meta)`（meta 角色显式化） |
| `hub-graph-detail-layer` | ✅ +`font-family: var(--ui-family-meta)` |
| `hub-research-method-desc` | ✅ +`font-family: var(--ui-family-meta)` |
| `hub-graph-filter-section-title` | ✅ `--font-sans` → `--ui-family-meta` |
| 守卫验证 | ✅ build-tailwind + check-tokens + check-css-scope + check-css-orphans + check-dark-tokens + check-spacing-conventions + check-ui-adoption + 双 tsc 树 + vitest 689/689 |
