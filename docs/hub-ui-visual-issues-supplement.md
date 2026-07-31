# Leadero Hub UI 可见问题补充（第二轮深审）

> 本文是 `hub-ui-visual-layout.md` 的补充，聚焦第一轮未覆盖、但**用户肉眼立即可见**的瑕疵。
> 第二轮按 6 个维度深审：图标系统、动画失效、暗色模式瑕疵、层叠秩序、超宽屏、反馈一致性。
> 每条附 `file:line`，按严重度排序。本轮发现了多个**比第一轮更严重**的问题。

---

## 🔴 P0 — 最严重的可见缺陷（本轮新发现）

### S1. 全部骨架屏 + Toast 的动画都是死代码（加载态/反馈"无感知"）

**根因**：`--transition-*` token 是**复合值**（时长 + 缓动），被再次拼接进 `animation` 简写后产生两个 timing-function，整条声明被浏览器丢弃。

```css
/* tokens.css:109 */ --transition-pulse: 1.4s var(--ease-standard);  /* = 1.4s cubic-bezier(0.2,0,0,1) */
/* hub.css:562     */ animation: hub-skeleton-pulse var(--transition-pulse) ease-in-out infinite;
/*                  → hub-skeleton-pulse 1.4s cubic-bezier(...) ease-in-out infinite  ← 两个缓动，invalid */
```

**失效清单**（全部 `var(--transition-*) + 额外缓动` 模式）：
| 元素 | 位置 | 后果 |
|------|------|------|
| ResearchTaskList 骨架（3 条灰块） | `hub.css:562` | **纯静止灰块**，读作"3 个空行"非"加载中" |
| HomePane StatCardSkeleton shimmer | `hub-home.css:181` | 静止纯灰条 |
| Toast 滑入动画 | `shared.css:962` | **硬弹出**（无淡入），且 opacity 0→1 不生效 |
| Usage 迷你走势图生长 | `usage.css:175` | 无动画 |
| 附件入场 | `input.css:401` | 无动画 |

**对比**：`hub.css:403` 的 `animation: le-dialog-fade-in var(--transition-fast)`（只用了时长+缓动两个位置）是**合法**的。问题精确锁定在"复合 transition token + 再补一个缓动"的写法。

### S2. 多个图标 SVG 路径残缺/畸形（图标不是预期形状）

| 图标 | 问题 | 位置 | 后果 |
|------|------|------|------|
| **SettingsIconSvg**（齿轮） | 路径只保留垂直一组齿瓣，渲染成"蝴蝶结/沙漏"竖条 | `icons.tsx:39` | 左导航"设置"图标一团竖直斑块，不是齿轮 |
| **TerminalIconSvg** | polyline `4 17 10 11 4 17`（起点=终点），退化成一条斜线，缺 `>` 提示符 | `icons.tsx:54` | Settings 里 tools/advanced-pdf/mcp 三项图标 |
| **RefreshIconSvg** | 第三段路径画出 viewBox（y 到 23.74），底部被裁 + 多余斜线 | `icons.tsx:40` | 图谱刷新按钮、Settings 翻译 |
| **MessageIconSvg** | 路径含多余内嵌矩形 + 斜线，且是全局 fallback | `icons.tsx:36,216` | 任何写错的 `<Icon name>` 静默渲染成畸形气泡 |
| **CopyIconSvg** | `c0 1.1` 少负号、`h12` 多 2 单位，后卡片圆角方向翻转 | `icons.tsx:43` | 图谱节点复制 |
| **BoltIconSvg** | 多一条 `M13 2l3 4` 孤立小尾巴 | `icons.tsx:57` | Settings 导航 3 个分类 |

### S3. 暗色模式下 6 类 Badge 文字全部低于 AA（2.3–3.2:1）

Badge 前景色为浅色底调的深色，`tokens.css` 的暗色块（601-685）**整批漏覆盖**：

| Badge | 浅色值 | 暗色对 `#24211c` 对比度 |
|-------|--------|----------------------|
| yellow | `#92400e`（棕） | **2.3:1**（几乎读不出） |
| red | `#b91c1c` | 2.5:1 |
| brand | `#b5343a` | 2.7:1 |
| blue | `#0d6fa5` | 2.97:1 |
| green | `#15803d` | 3.2:1 |

底色是浅色调的 8–10% alpha，叠在近黑上几乎无色相 → **暗色下徽标退化成"暗底上的暗字"**。同批 token 还被直接当文字色用：Following 卡"超期"警告、Research 任务状态色、图谱相关文字全部受影响。

### S4. 暗色下卡片"融化"——三条分隔线索同时失效

暗色三个面色几乎同亮度（`#1c1a17` / `#24211c` / `#16140f`），卡片 vs 页面仅 **1.08:1**。本应救场的两条线索也废了：
1. **1px 边框** `--fill-quinary` 暗值约 `#3a3530`，叠在卡片上 **1.3:1** → 几乎不可见
2. **阴影** `--shadow-sm` 暗色改 `0 1px 3px rgba(0,0,0,0.2)` → **黑影打在近黑底上 = 不存在**

→ 暗色下 HomePane 4 张统计卡、hero、快捷操作、Following 卡片**全部没有可见边界**，整页读作一块平面。左导航选中项的"抬起卡片"感也失效，只剩 3px 品牌条撑着。

### S5. 图谱节点选中态没有任何持久视觉标记

`UnifiedGraphCanvas.tsx:383-385`：`isSel` **只**参与 `showLabel`，circle/rect/diamond 的样式分支（`:441/:465/:487`）**只判断 `isHov`**。

后果：点击节点打开右侧 DetailPanel 后，鼠标一移开，**画布上完全看不出刚才点了哪个**。节点数 ≤15 时所有标签常显，选中态**彻底不可见**。对比之下 hover 反馈是完整的（ring + 蓝描边 + 邻居 dim + tooltip）。

---

## 🟠 P1 — 明显的视觉不一致

### S6. 双焦点环：品牌红 outline + 蓝色 box-shadow 同时出现

`shared.css:11` 给所有 button 加了 `box-shadow: var(--focus-ring)`（蓝色），但 Hub 内 5 处只覆盖了 `outline`（品牌红）**没重置 box-shadow** → 两层环叠加：

| 元素 | 位置 | 结果 |
|------|------|------|
| `.hub-sidenav-item` | `sidenav.css:110` | 红 outline + **蓝 3px 外发光** |
| `.hub-topbar-search` | `sidenav.css:216` | 同上 |
| `.hub-home-qa` | `home.css:110` | 同上 |

Tab 键走一遍左导航就能看到红蓝双环。

### S7. Toggle 打开态 hover 从绿跳到焦糖棕（复制粘贴 bug）

`shared.css:878,898`：
```css
.leadero-toggle.is-on             { background: var(--accent-green-dark); }      /* 绿 */
.leadero-toggle.is-on:hover:not() { background: var(--accent-caramel-active); }  /* 棕 #7d3810 */
```
绿色开关鼠标一悬停整条轨道变深棕——明显是从 Button 复制 caramel active token 时没换。FollowingPane 每个域名行都有。附带：thumb 用 `--fill-primary`（近黑色），关闭态 hover 跳到深灰，黑滑块几乎融进轨道。

### S8. 图标 stroke-width 全站三套（1.7 / 2 / 混用）

| 场景 | stroke-width | 位置 |
|------|-------------|------|
| Hub 左导航 | **1.7** | `sidenav.css:136` |
| Home 快捷操作（同 4 个图标） | **2** | `home.css:128` |
| Settings 左导航（紧邻 Hub 导航） | **2**（默认） | `hub.css:1441` 未设 |

Home 页的快捷操作图标与左导航用的是**完全相同的 4 个组件**，同屏并列，线宽差 0.3 肉眼可辨。Settings 页面左右两条导航（Hub 1.7 / Settings 2）紧贴，差异连成一片。

### S9. Settings 25 个分类图标语义重复严重（8 组重复 + 4 组错配）

| 图标 | 复用的分类 |
|------|-----------|
| FileTextIconSvg | prompt-templates / auto-scan / opendataloader-pdf |
| TerminalIconSvg | tools / advanced-pdf / mcp |
| BoltIconSvg | auto-analysis / auto-actions / advanced |
| BotIconSvg | ai-models / agent |
| ClockIconSvg | cron / **shortcuts**（快捷键用时钟） |
| DownloadIconSvg | backup / pdf-download |
| ShieldCheckIconSvg | security / **about**（关于用盾+勾） |

外加"翻译 = 刷新图标"、"自定义 PDF 源 = 显微镜"等语义错配。25 项导航里用户无法靠图标定位。

### S10. 13 处可交互元素有 hover 无 active（整个 Settings 无按下反馈）

`hub.css` 里 `:hover` 21 处、`:active` 仅 7 处。**整个 Settings 功能区没有一个元素有按下反馈**（settings-nav-item / api-group-header / provider-card-head / model-list-row / soul-item / 各 action-btn 全缺），而 Graph/Home/Following 区都有。同一窗口内两套手感。

更严重：tone-danger / tone-success 按钮（删除/确认场景最需要按下反馈）的 `:active` 被 `:hover` 的更高特异性**永远覆盖**（`shared.css:41-72`）→ 7 组 tone 变体的按下反馈**全部失效**。

### S11. 反馈组件三套视觉语言（同一"错误"3 种红、3 种形态）

| 组件 | 形态 | 错误色 | 关闭 |
|------|------|--------|------|
| ErrorBanner | 弱底+彩字 | `#dc2626` | 整条可点即消（无×） |
| Banner | 实底+白字 | `#b91c1c` | 显式×+Retry |
| Toast | 中性底+3px 左色条 | `#dc2626` | 显式× |

- Home/Search/Brain/Graph/Following 用 ErrorBanner；Research 用 Banner → 同一 Hub 里两种极端权重的"错误"
- warning 语义两种色相：Badge 棕 `#92400e`，Toast 琥珀 `#f59e0b`
- Toast 用 Zotero 中性面 `--material-sidepane`，与 Hub 暖纸 `--hub-bg-elev` **色温不同**，像"别的应用飞进来的通知"
- 同一操作成功走 toast、失败走 ErrorBanner（会把卡片推下去）

### S12. Chip 选中态 hover 零反馈 + 缺 cursor:pointer + 双实现

`shared.css:1087`：基础 Chip 规则**没有 `cursor: pointer`**（GraphPane 图层切换 chip 鼠标移上去不变手型）。`.leadero-chip.selected` 在 `:hover` 之后同特异性 → 选中胜出，代价是**悬停已选中 chip 完全无变化**。且 `.leadero-chip.selected`（有 shadow 浮起）与 `.hub-graph-filter-chip.active`（无 shadow 扁平）是两套选中长相。

### S13. 滚动条样式全站不一致

| 位置 | 粗细 | 颜色 |
|------|------|------|
| **HomePane（首屏！）** | **默认粗**（唯一没设 thin 的主容器） | 系统 |
| 其他 7 个 pane | thin | 系统 |
| Following Domain tab | thin | 系统 |
| Following Tracking tab | **默认粗** | 系统 |
| Search Literature tab | thin | **定制浅色** |
| Search Semantic/Journal tab | thin | 系统深灰 |

→ 首屏用粗滚动条，点进其他 pane 变细（布局跳一下）；同一 pane 切 tab 滚动条粗细+颜色都变。附带：`::-webkit-scrollbar` 规则在 Zotero（Gecko）里**全是死代码**。

### S14. 超宽屏（1920px）下大量内容满宽拉伸（行长达 190+ 字符）

无 max-width 约束、1632px 满宽：HomePane、Search 全部子 tab、Following、Brain、Research active/new 视图。13px 正文在 1632px 行宽下约 **190–200 字符/行**（可读上限 80 字符的 2.4 倍）。切到 Settings 突然收窄到 780px 居中 → **同一窗口两种排版哲学**。

HomePane 统计卡在 1920 下每列 **399px** 装一个数字，每张卡 ~287px 空白。Hero 副标题 480px 在 1584px 容器里右侧 1100px 全空。顶栏两端各一小块、中间 **~1440px 纯空白**。

---

## 🟡 P2 — 细节瑕疵

### S15. 加载态跳变叠加（HomePane 切回每次重演）

HomePane `isActive` 变化即 `setLoading(true)`，每次切回重演：① 骨架卡 65px vs 真实卡 80px（差 15px）；② "Today's focus" 整段 loading 时不占位、就绪后插入（推下 98–254px）；③ `opacity 0.5→1` 硬闪（无 transition）。

ResearchPane / FollowingPane 用裸 spinner + `margin: auto`（对 inline-block 无效）→ spinner 贴左出现，就绪后内容居中，"左上角小圈 → 满屏"。

### S16. z-index 层叠秩序问题

- 两个硬编码 `z-index: 10000`（Toast 容器 `shared.css:942`、快捷键捕获弹窗 `hub.css:2452`）**相等且都翻过 `--z-tooltip`(9999)** → 谁在上由 DOM 顺序定，Toast 永远压住捕获弹窗
- 两套 modal 层级并存：ConfirmDialog/GraphFilterDialog 用 `--z-modal`(1000)，快捷键弹窗用 10000 → 从捕获弹窗发起的 confirm 会被压在黑幕下
- 快捷键弹窗遮罩硬编码 `rgba(0,0,0,0.5)`，绕过 `--overlay-bg`(0.4)，两个 modal 遮罩深浅不同

### S17. 暗色下品牌红未提亮（3.1:1，唯一被漏掉的强调色）

`#b5343a` 定义在 `.leadero-root`，暗色块（601-685）**无覆盖**，而同块却给 discovery/type/level 色系统提到 -400 档。品牌红用于：左导航选中文字（3.12:1）、focus 环（3:1 临界）、`--leadero-brand-bg/light`（8%/12% alpha 暗色下几乎无反馈）。

### S18. 图谱筛选 chip 选中态底色 = 弹窗底色（选中不可见）

`hub.css:1187`：`.hub-graph-filter-chip.active { background: var(--card-bg) }`，而弹窗底 `--dialog-bg` 也是 `--card-bg` → **色差为 0**。更糟：hover 态 `--fill-quinary` 比选中态更显眼 → 鼠标划过的 chip 看起来比真正启用的更"被选中"。

### S19. Settings 25 项导航 label 无溢出处理

`hub.css:1445` 只有 `flex:1`，无 ellipsis。`Advanced PDF Analysis` / `Custom PDF Sources` / `OpenDataLoader PDF` 在 164px 可用宽度下折成 2 行 → 该导航项高度变邻项 2 倍，25 项列表节奏被打断。首页统计卡 label 同样无处理（"Tracked domains" 折行导致 4 个数字基线错位）。

### S20. 用 Unicode 字符冒充图标（3 处）

- TaskCard 暂停态用 `⏸`（字号继承，与同排 10px SVG 大小/粗细/基线全不符）
- GraphFilterDialog 关闭按钮用 `×`（其他用 XIconSvg）
- ResearchTaskList 新建按钮用 `+`（PlusIconSvg 已存在）

### S21. 图谱左栏选中项文字颜色被硬编码吃掉

`hub.css:247` `.hub-graph-nav-item.active` 设了 `color: var(--leadero-brand)`，但 `:225` `.hub-graph-nav-item-name` 硬写 `color: var(--fill-primary)` 且无 `.active .name` 覆盖 → 节点名永远是深色，选中态只剩 7% 透明淡红背景，几乎看不出。

### S22. 暗色 spinner 圆环轨道不可见

`--spinner-border: --fill-quinary` 暗色约 `#3a3530` 对 `#24211c` 仅 **1.3:1** → 3/4 圆环消失，只剩蓝色 `--spinner-top` 一小段弧在转 → 视觉是"一小截蓝线打转"非环。Hub 大量位置用裸 spinner，放大了加载态存在感缺失。

---

## 结构性根因（解释为何暗色问题集中爆发）

`hubWindow.js:16-58` 的 `injectThemeVars` 把 Zotero 计算值注入 iframe **`:root`**，但 `tokens.css` 全部 token 定义在 **`.leadero-root`**（`#root` div）。自定义属性按元素解析：`#root` 有自己的 `.leadero-root` 声明时，**不会用从 html 继承的 `:root` 值**。

→ 注入清单里凡是 tokens.css 已定义的项（`--accent-*`、`--leadero-brand*` 等）**注入无效**，Hub 始终用 Leadero 自己的浅色值。这正是 S3/S4/S17 的根因：这些 token 只能靠 `@media (prefers-color-scheme: dark)` 适配，而该块漏了它们。

附带产生**双轨风险**：`--fill-*`/`--material-*` 走注入（跟随 Zotero 主题），`--hub-bg-*` 走媒体查询（跟随 OS）。若 Zotero 与 OS 主题错配，可能出现"暖暗底 + 浅色文字"近乎全黑不可读的组合。

---

## 本轮值得肯定的处理

- **TabBar 三态**（`shared.css:1006-1084`）是全项目最干净的：hover/active/disabled 完整，三个 variant 的 `.active` 都正确排在 `:hover` 之后
- **HubSideNav 选中态源序**正确（`.is-active` 后置，hover 选中项不掉样式）
- **图谱 L1-L5 暗色提亮**到位（`tokens.css:662-664`，是暗色块里唯一系统处理的色组）
- **图谱节点标签 halo**（`paint-order: stroke`）保证任意背景可读
- **forceCenter 随 resize 重新居中**（`useForceGraphInteraction.ts:143-164`）

---

## 修复优先级建议

| 优先级 | 问题 | 修复难度 |
|--------|------|----------|
| **P0 立即** | S1 动画死代码（改 token 用法或拆简写） | 低（改 5 处 CSS） |
| **P0 立即** | S2 残缺图标（从 Lucide 重抄路径） | 低（改 6 个 path） |
| **P0 立即** | S5 图谱选中态不可见（加 selected 样式分支） | 低 |
| **P0 立即** | S3/S4 暗色 Badge/卡片（补暗色块覆盖） | 中（扩 tokens.css dark 块） |
| **P1 尽快** | S6 双焦点环（补 box-shadow 重置） | 低 |
| **P1 尽快** | S7 Toggle hover 跳色（换 token） | 极低 |
| **P1 尽快** | S10 Settings 无 active 反馈 | 中（补 13 处 :active） |
| **P1 尽快** | S13 滚动条不一致（HomePane 补 thin） | 极低 |
| **P2 排期** | S14 超宽屏 max-width | 中 |
| **P2 排期** | S9 Settings 图标语义 | 中（需设计决策） |
