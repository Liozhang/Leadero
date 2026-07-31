# Leadero Hub UI 视觉与布局专项分析

> 本文聚焦 Hub UI 的**视觉效果推测**与**页面宽高使用问题**，与 `hub-ui-analysis.md`（架构解读）、
> `hub-ui-issues.md`（代码 bug）互补。所有结论基于对 CSS/TSX 的精确数值取证，每条附 `file:line`。
>
> 取证覆盖：`leadero-tokens.css`、`leadero-hub*.css`、`leadero-shared.css`、`leadero-theme-fallback.css`、
> `hubWindow.xhtml/js`、各 Pane 组件 TSX。

---

## 一、视觉系统总体印象

### 1.1 设计语言定位

Hub 采用**"暖纸学术风"**（warm paper）——区别于常见的冷调蓝灰 SaaS 后台：

| 维度 | 取值 | 出处 |
|------|------|------|
| 页面底色 | `#f6f4ee`（亮）/ `#1c1a17`（暗） | `tokens.css:570,674` |
| 浮起表面 | `#fbfaf6`（亮）/ `#24211c`（暗） | `tokens.css:572,676` |
| 品牌色 | `#b5343a`（深红，非警示红 `#dc2626`） | `tokens.css:23,224` |
| 主按钮色 | `#b45309`（焦糖棕橙，**非品牌红**） | `tokens.css:25,341` |
| 字体 | 正文系统无衬线；标题/数字 Georgia 衬线 | `tokens.css:34-37` |

这套配色在亮色下呈现"做旧纸张 + 朱砂印章 + 焦糖铜扣"的质感，与 Zotero 学术定位契合，视觉记忆点强。但存在**两个强调色系并存**的结构性问题（见 §3.1）。

### 1.2 间距与字号节奏

间距严格遵循 **4px 网格** + 6 个半值（2/6/10/14/18px），刻度完整（`tokens.css:60-73`）。字号刻度从 9px（3xs）到 28px（2xl），但有一个**反直觉的命名陷阱**：

```
--text-base = 13px
--text-sm   = 14px   ← sm 比 base 大！
```

`tokens.css:38-46` 的命名与数值不单调。这不是 bug（代码已用惯），但读 CSS 时易误判层级——`text-sm`(14) 比 `text-base`(13) 大，`text-base` 实为正文中最小常用档。

主体字号集中在 **11–15px**（hub.css 里 text-sm 29 次、text-2xs 21 次、text-xs 11 次、text-base 6 次、text-md 5 次），≥16px 仅 2 处。这是一个**信息密度高、字号偏小**的界面。

---

## 二、视觉效果推测（按场景）

### 2.1 首屏加载（1280×860 默认窗口）

**可用空间分配**（实测推算）：
- 窗口 1280×860，iframe 满铺
- 左导航固定 240px → 主区宽 = **1040px**
- 顶栏固定 48px → 内容高 = **812px**

**默认落地 HomePane**（`HubRoot.tsx:14` 默认 `func='home'`）的视觉构成：

```
┌─ 顶栏 48px（#fbfaf6 实底，无毛玻璃效果见 §4.1）─────────────┐
│ Leadero / 首页          [🔍 搜索...] ← ghost 触发器        │
├──────────────────────────────────────────────────────────┤
│  ┌─ Hero（≈98px，10px 圆角，右上角 160×160 红色光晕）─────┐ │
│  │ 你的文献库，井然有序。                                 │ │
│  │ 从下方选择一个工作区开始…                              │ │
│  └──────────────────────────────────────────────────────┘ │
│  ┌─ 4 列统计卡（每列≈240px，卡高≈80px）──────────────────┐ │
│  │ 论献 │ 概念 │ 进行中研究 │ 关注领域                    │ │
│  │  28px 衬线数字，11px 全大写灰色标签                     │ │
│  └──────────────────────────────────────────────────────┘ │
│  ┌─ Today's focus（≈175px，条件渲染）────────────────────┐ │
│  └──────────────────────────────────────────────────────┘ │
│  ┌─ 快捷操作（4 个，各含 24×24 红色实色图标块）──────────┐ │
│  └──────────────────────────────────────────────────────┘ │
│                                                            │
│  ← 空库时底部留白约 456px（占视口 56%）→                 │
└────────────────────────────────────────────────────────────┘
```

**推测的问题**：
1. **空库首屏大量留白**：4 张统计卡全为 0 时（已修复为 EmptyState，但即便有数据），HomePane 总高约 356–551px，而可用高 812px → **底部留白 261–456px**。首页视觉重心全压在上半屏，下半屏空荡。`hub-home.css:18` 虽有 `overflow-y:auto`，但内容不溢出时滚动条不出现，用户看到的是大片暖纸底色。
2. **红色图标块抢戏**：快捷操作的 4 个 24×24 品牌红实色块（`home.css:114-124`）是首页唯一的高饱和色块，视觉重量超过它指向的统计数字。这会让新用户先注意到"4 个红方块"而非"我有多少文献"。
3. **hero 光晕裁切感**：160×160 径向渐变定位在 `right:-30px; top:-30px`，靠 hero 的 `overflow:hidden` 裁切。效果是右上角泛出一抹品牌红晕，克制得当（70% 透明度衰减），但若 hero 高度因文本行数变化（长翻译）会改变光晕可见比例。

### 2.2 图谱视图（最复杂的布局）

GraphPane 是三栏 + Canvas + 浮层，也是**宽度压力最大的功能区**：

```
┌左导航 240px┬──────────── 主区 1040px ────────────────────┐
│            │ [concept● paper● cross●] [漏斗][刷新] ← 工具条│
│            │ ┌导航 220px┬──── canvas ────┬─ 详情 320px ─┐ │
│            │ │ 最近/关联 │                │ label       │ │
│            │ │ 节点列表  │   D3-force SVG │ layer/置信度│ │
│            │ │          │   (ResizeObserver)│ [复制][展开]│ │
│            │ │          │                │ [⋯ 更多]    │ │
│            │ └──────────┴────────────────┴─────────────┘ │
│            │  ┌图例（浮在 canvas 左下）┐                   │
│            │  │ ─ extends  ─ cites …   │                  │
│            │  └────────────────────────┘                  │
└────────────┴──────────────────────────────────────────────┘
```

**三栏固定占用**：240（sidenav）+ 220（graph-nav）+ 320（detail）= **780px**。1280 窗口下 canvas 实得 = 1280 − 780 − 48(padding) = **452px**。这个宽度对 D3 力导向图偏窄，节点密集时会拥挤。

**详情栏（DetailPanel）的定位 bug**（§5.3 详述）：选中节点后 DetailPanel 以 `position:absolute` 浮起，但它向上找定位上下文会一路找到 `.hub-window`（`hub.css:33`），导致抽屉**覆盖 48px 顶栏**并贴到整窗右边缘——视觉上像是"从天上掉下来的浮层"，而非"从内容区右侧滑出"。

### 2.3 设置视图（信息密度最高）

```
┌左导航 240px┬──── 主区 ────────────────────────────────────┐
│            │ [🔍 搜索设置…]（Settings 专属第二顶栏 53px） │ ← 累计顶栏 101px
│            │ ┌设置导航 220px┬──── 内容（max-width 780px 居中）─┐
│ L-Config   │ │ API Keys ●  │  ┌卡片（无边框！见 §4.2）──┐    │
│   API Keys │ │ AI Models   │  │ 22 字段 × 4 分组…       │    │
│   AI Models│ L-Chat       │  └─────────────────────────┘    │
│ L-Chat     │ │ Chat        │                                  │
│   Chat     │ │ Translation │ ← 25 项导航，总高 ≈960px         │
│  ...       │ │ ...         │   超出 759px 可用高 → 需滚动     │
│ L-System   │ │             │                                  │
│   ...      │ │             │                                  │
│ (25 项)    │ └─────────────┴──────────────────────────────────┘
```

**推测的问题**：
1. **双层顶栏堆叠 101px**：全局顶栏 48px + Settings 专属搜索栏 53px = 101px chrome，占 812px 内容高的 12%。且两栏水平内边距不一致（顶栏 20px、Settings 顶栏 16px），搜索框左边缘与面包屑左边缘错位 4px。
2. **设置导航默认必滚**：25 项 × 30px + 6 标题 × 21px + 间距 ≈ 960px，可用高 759px → **约 7 项需滚动**。而导航无"当前项滚动到可见"的逻辑，选中靠下方的分类（如 About）后切回可能看不到激活态。
3. **Settings 卡片实际无边框**（§4.2 的重大发现）：`border: 1px solid var(--stroke-thin)` 里 `--stroke-thin` 是 **1px（长度值）被当颜色用**，整条声明失效。Settings 全部卡片裸浮在 `--hub-bg-elev` 上，仅靠圆角和背景色差区分——与其他 pane（HomePane/FollowingPane 卡片有 1px `--fill-quinary` 描边）**视觉语言不一致**，且卡片边界更模糊。

### 2.4 暗色模式表现

主题切换是**"OS 配色媒体查询 + Zotero 变量注入"双轨制**（`tokens.css:601` dark 块 + `hubWindow.js:16-58` 注入），会产生一个**边缘场景**：

> 若 Zotero 手动设为 dark 而 OS 是 light（反之亦然），注入的 `--fill-*`/`--material-*` 跟随 Zotero，但 `--hub-bg-*`/`--shadow-*`/`--gradient-*` 跟随 OS → **可能出现浅色文字 + 浅色背景** 或反之。

实际 Hub 窗口内是否触发取决于用户是否手动错配 Zotero/OS 主题。绝大多数情况两者一致，但这个双轨制是潜在的不一致来源。

暗色下的几个已知调整（`tokens.css:637-684`）：discovery/level 色提亮到 -400 档、阴影改为单层更深、`--fill-tertiary` 提到 `#9a9a9a`（约 6.5:1）。整体暗色处理较认真。

---

## 三、视觉效果的具体问题

### 3.1 两个强调色系并存（视觉语言分裂）

| 场景 | 用色 | 出处 |
|------|------|------|
| 导航选中、tab 选中、卡片 hover、focus 环 | 品牌红 `#b5343a` | sidenav:116, shared:1041 |
| 主按钮（variant=solid） | 焦糖棕橙 `#b45309` | tokens.css:341 |
| spinner | 蓝色 `--accent-blue` | tokens.css:413 |
| 图谱节点 | L1-L5 五色（红/橙/蓝/紫/青） | tokens.css:27-31 |

**推测影响**：用户在首页点"开始研究"（焦糖橙按钮），进入研究页后选中态是品牌红，加载时转圈是蓝色——**三个色相在同一个工作流里交替出现**。这不是错误（每个色都有语义），但缺乏一个统一的"主交互色"会让品牌识别度打折。学术工具用焦糖橙做主 CTA 是反直觉的（多数产品用品牌色做主 CTA）。

### 3.2 毛玻璃顶栏失效（写了但看不见）

`hub-sidenav.css:166-168` 给顶栏同时声明了：
```css
background: var(--hub-bg-elev);       /* #fbfaf6 完全不透明 */
backdrop-filter: var(--hub-backdrop-frost);  /* blur(8px) saturate(140%) */
```

`backdrop-filter` 作用在不透明背景上**无可见效果**——毛玻璃需要半透明背景才能透出后方内容。顶栏与内容区的分隔仅靠 `#fbfaf6` vs `#f6f4ee` 约 **2% 亮度差**，在低质量屏幕或强光环境下几乎不可见。注释（`:165`）说"毛玻璃 + 不同背景色已足够分隔，移除硬边框"，但毛玻璃未生效，实际只剩 2% 色差。

### 3.3 卡片视觉不统一（三套标准）

| 卡片类型 | 背景 | 圆角 | 边框 |
|----------|------|------|------|
| HomePane 统计卡 | `--hub-bg-elev`(#fbfaf6) | **10px** | 1px `--fill-quinary` ✓ |
| FollowingPane domain 卡 | `--card-bg`(纯白) | **6px** | 1px `--fill-quinary` ✓ |
| Settings 全部卡片 | `--hub-bg-elev` | 10px | **无边框**（失效，§4.2） |
| BrainPane StatCard | `--card-bg`(纯白) | 6px | 1px `--fill-quinary` ✓ |

同一屏内（如从 Home 跳到 Following）会出现 `#fbfaf6` 与 `#ffffff` 两种卡面、10px 与 6px 两种圆角混用。差异微小但累积起来显得"不精致"。

### 3.4 焦点环三套并存

- 共享 Button：蓝色 box-shadow（`--focus-ring`，`shared.css:16`）
- Hub 导航/首页：品牌红 `outline: 2px`（`sidenav.css:111`）
- Hub 图谱等：品牌红 `box-shadow: 0 0 0 2px/3px`（`hub.css:1286,1685`）

键盘用户 Tab 切换时会看到焦点环颜色（蓝→红）和形态（outline→box-shadow）跳变。

### 3.5 微字号 + 浅灰的对比度风险

9px（`--text-3xs`）+ `--fill-tertiary` 用于：导航分组标题（DISCOVER/WORK/LIBRARY）、品牌副标、图例标题。11px（`--text-2xs`）+ `--fill-tertiary` 用于：统计卡标签、Settings 导航分组标题、各处 meta 信息（共 39 处）。

`--fill-tertiary` 亮色 `#6e6e6e` on `#fbfaf6` ≈ 4.87:1，刚过 WCAG AA 4.5:1。但**全大写 + letter-spacing 展开 + 9px** 的组合，实际可读性远低于同比值的正常正文。在老化的 TN 屏或强光下，分组标题可能模糊。

更严重的是面包屑分隔符 `/` 用 `--fill-quaternary`（`sidenav.css:185`），亮色 `#d5d0c8` on `#fbfaf6` ≈ **1.5:1**，远低于阈值（虽 `aria-hidden`，纯视觉元素，但仍影响可读性感知）。

---

## 四、页面宽高使用的核心问题

### 4.1 768px 断点在窗口内永不触发（系统性失效）

**这是最重大的布局发现。** XUL 窗口 `minwidth="900"`（`hubWindow.xhtml:12`），而大量响应式规则写在 `@media (max-width: 768px)`：

| 断点规则 | 位置 | 效果 |
|----------|------|------|
| 左导航折叠为 56px 图标条 | `sidenav.css:233` | **永不触发**，导航恒为 240px |
| 隐藏 research 任务侧栏 | `hub.css:95` | **永不触发** |
| 隐藏图谱左栏 | `shared.css:1233` | **永不触发** |
| HomePane 统计卡降 2 列 | `home.css:229` | **永不触发**，恒为 4 列 |
| Settings 转横向 nav | `hub.css:1474` | **永不触发** |

唯一在窗口尺寸内可达的是 **1024px 断点**（`hub.css:1455` Settings 折图标条、`shared.css:1293` DetailPanel 变抽屉），作用于 900–1024px 区间。

**推论**：开发时这些 768 断点是按"标准 web 响应式"写的，但 Hub 跑在最小 900px 的桌面窗口里，768 以下不存在。这意味着：
- 所有"窄屏适配"代码是死代码
- 900–1024px 是唯一需要关心的"窄窗"区间，但这里只有 Settings 和 DetailPanel 有处理，其他 pane（Home/Graph/Research/Following）在 900px 下见 §4.4

### 4.2 18 处 `border` 声明失效（Settings 全域无边框）

`leadero-hub.css` 中 **18 处** `border: 1px solid var(--stroke-thin)` 或 `var(--stroke-edge)`：

```css
/* tokens.css:131-132 */
--stroke-thin: 1px;   /* 长度值 */
--stroke-edge: 2px;   /* 长度值 */
```

这些 token 是**边框宽度**，却被放在 border 简写的**颜色槽位**。CSS 解析器遇到 `border: 1px solid 1px`（颜色位置是长度）会丢弃整条声明 → **元素完全没有边框**。

影响范围（`hub.css:1335,1606,1614,1674,1700,1740,1781,1813,1846,1870,1965,2017,2148,2190,2246,2305,2362,2402`）：
- Settings 搜索框（`:1335`）无输入框边框
- 所有 Settings 卡片（`:1606`）无卡片边框
- 所有 Settings 表单输入（`:1674`）无输入边框（退回 Firefox UA 默认）
- API key 分组、provider 卡、textarea、按钮等全部无边框

**视觉后果**：Settings 页面看起来比其他 pane"更平、更模糊"——卡片之间没有描边分隔，全靠背景色差和圆角。这与 HomePane/FollowingPane 的有边框卡片形成鲜明对比。

### 4.3 DetailPanel 抽屉定位上下文错误

`shared.css:1293-1301`：≤1024px 时 DetailPanel 改 `position:absolute; right:0; top:0; bottom:0`。但 GraphPane 的祖先链（`.hub-graph-body`→`.hub-graph-pane`→`.hub-pane-slot`→`.hub-content`→`.hub-main`→`.hub-main-wrap`）**全部无 `position`**，最近定位祖先是 `.hub-window`（`hub.css:33` `position:relative`）。

**后果**：图谱选中节点后，详情抽屉：
- 纵向覆盖**包含 48px 顶栏在内的全窗高度**（而非仅内容区）
- 横向贴到**整窗右边缘**（而非主区右边缘，会盖住部分内容但不盖左导航）
- 视觉上像"整窗右侧降临的浮层"，破坏了"内容区内部抽屉"的预期

对比：ResearchPane 自身有 `position:relative`（`hub.css:491`），其抽屉行为正确。GraphPane 缺这一层。

### 4.4 900px 最小窗口下各 pane 的实测表现

窗口 900px → 主区宽 = 900 − 240（sidenav）= **660px**。

| Pane | 900px 下的有效空间 | 问题 |
|------|-------------------|------|
| **Graph** | canvas 仅 **120px**（660−220 nav−320 detail，且 detail 覆盖顶栏） | 几乎不可用 |
| **Research** | 左主列 **136px**（660−220 sidebar−48 padding−240 aside−gap） | 901–1023px 区间 aside 不折叠 |
| **Home** | 统计卡每格 **144px**（4列），承载 28px 数字 | 略挤但不致命 |
| **Following** | domain 卡 **1 列 612px**（auto-fill minmax(320px)） | 卡片被拉得很宽，无 max-width |
| **Settings** | nav 56px（≤1024生效）+ content 556px | 相对最好 |
| **顶栏（全 pane）** | 660px 放面包屑+搜索，无 min-width:0 保护 | 长面包屑可能被 overflow:hidden 静默裁切 |

**900px 下最差的是 Graph 和 Research**——前者有效画布仅 120px，后者左主列 136px。这两个 pane 是 Hub 的核心功能，却在最小窗口尺寸下近乎不可用。

### 4.5 固定高度与 flex 的混用

大部分滚动链是正确的 `flex:1 + min-height:0`（hub.css:69→128→139→147），但有几处例外：

- `.hub-settings-pane` 用 `height:100%`（`hub.css:1316`）而非 `flex:1`——依赖父级 `.hub-pane-slot` 是 flex 容器才生效，耦合脆弱
- `.hub-graph-pane` 有 `min-width:0` 但**缺 `min-height:0`**（`hub.css:158-164`）——其他 pane 都成对写了，这是唯一遗漏，可能导致图谱内容溢出撑高父级
- UsageDashboard 嵌入 Hub 时需覆写 `height:auto`（`hub.css:703-708`）覆盖原 `height:100vh`（`usage.css:12`），注释说明"否则底部被裁"——这是组件跨环境复用的硬编码冲突

### 4.6 内联 padding 三套并存

水平内边距全站不统一：
- pane 内容区：`--page-content-padding` = **24px**
- 全局顶栏：**20px**（`sidenav.css:164`）
- Settings 顶栏：**16px**（`hub.css:1324`）
- Stats 子标签：**48px**（24+24 叠加，`hub.css:707,713`）

用户垂直扫视时，面包屑左边缘、搜索框左边缘、各 pane 内容左边缘**不在同一垂直线**，产生微妙的"参差感"。

---

## 五、问题严重度排序与建议

### P0（视觉/功能受损，建议优先）

| 问题 | 影响 | 建议方向 |
|------|------|----------|
| **18 处 border 失效**（§4.2） | Settings 全域无边框，卡片/输入边界模糊 | `--stroke-thin`→`--fill-quinary`（颜色 token），或改 `border-width: var(--stroke-thin); border-color: var(--fill-quinary)` |
| **768 断点永不触发**（§4.1） | 所有窄屏适配是死代码，900–1024 区间多数 pane 无保护 | 要么把 768 提到 900+，要么接受"窗口最小 900"现实并删除死断点，补 900–1024 的适配 |
| **Graph 900px 下 canvas 仅 120px**（§4.4） | 核心功能在最小窗口不可用 | DetailPanel 在 ≤1024 已变抽屉（覆盖式），应让 graph-nav 也在窄窗隐藏或折叠 |
| **DetailPanel 覆盖顶栏**（§4.3） | 图谱抽屉视觉错位 | 给 `.hub-graph-body` 或 `.hub-graph-pane` 加 `position:relative` |

### P1（视觉不一致，影响精致度）

| 问题 | 建议 |
|------|------|
| 卡片三套标准（§3.3） | 统一卡面（`--hub-bg-elev` 或 `--card-bg` 二选一）、圆角（10 或 6 二选一） |
| 毛玻璃顶栏失效（§3.2） | 要么背景改半透明让 backdrop-filter 生效，要么承认是实底并加 1px 分隔线 |
| 两个强调色并存（§3.1） | 评估主 CTA 是否改用品牌红，或接受现状但在文档明确语义 |
| padding 三套（§4.6） | 顶栏/Settings 顶栏水平 padding 统一到 `--page-content-padding` |
| 焦点环三套（§3.4） | 统一到一种（推荐 `--focus-ring` 蓝色 box-shadow） |

### P2（可读性/密度优化）

| 问题 | 建议 |
|------|------|
| 9px/11px + tertiary 灰字（§3.5） | 分组标题考虑提到 11px 起；面包屑分隔符换 secondary |
| 空库首屏留白 56%（§2.1） | EmptyState（已加）下方补 onboarding 引导卡填充空间 |
| Settings 导航 25 项必滚（§2.3） | 折叠低频分组，或激活项 scrollIntoView |
| 红色图标块抢戏（§2.1） | 快捷操作图标块降低饱和或缩小到 20px |

---

## 六、值得肯定的设计决策

1. **4px 间距网格严格执行**——token 体系完整，几乎无硬编码间距（仅 4 处 2px 残留）
2. **暗色模式认真处理**——不是简单反色，而是提亮 discovery/level 色、调整阴影深度、补偿 tertiary 灰对比度
3. **主题变量实时注入**——`hubWindow.js` 用 MutationObserver 监听 Zotero 主题切换，iframe 实时同步，体验流畅
4. **keep-alive 切换无闪烁**——CSS `.hidden` + display 切换配合 `prefers-reduced-motion` 兜底，过渡克制
5. **图谱节点文字 halo**——用不透明画布色描边（`paint-order: stroke`，`hub.css:311-315`）保证节点标签在任何背景上可读，是专业处理
6. **衬线字体用于数字**——统计数值用 Georgia 衬线，与无衬线正文形成质感对比，强化"学术"气质

---

## 附：关键数值速查表

| Token | 值 | 定义 |
|-------|-----|------|
| `--hub-nav-width` / collapsed | 240 / 56px | tokens.css:585-586 |
| `--dash-nav-width`（Settings/graph nav） | 220px | tokens.css:535 |
| `--pg-right-width`（DetailPanel） | 320px | tokens.css:504 |
| `--page-content-padding` | 24px | tokens.css:532 |
| 顶栏高度 | 48px（固定） | sidenav.css:161 |
| `--hub-tab-height` | 42px | tokens.css:405 |
| `--hub-card-min-width` | 320px | tokens.css:558 |
| `--hub-bg-page/elev`（亮） | #f6f4ee / #fbfaf6 | tokens.css:570,572 |
| `--leadero-brand` | #b5343a | tokens.css:224 |
| `--btn-solid-bg` | #b45309（焦糖） | tokens.css:341 |
| `--stroke-thin/edge` | 1px / 2px（**长度，非颜色**） | tokens.css:131-132 |
| 窗口 min/max | 900×600 / 1920×1080 | hubWindow.xhtml:12-15 |
| 可达断点 | 仅 1024px（768 永不触发） | 见 §4.1 |
