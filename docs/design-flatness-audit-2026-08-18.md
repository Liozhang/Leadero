# Hub 扁平化设计审计报告（2026-08-18）

> 审计动机：用户设计红线 —— ①按钮等组件**必须带圆角**（rounded-none 不可接受）；②**扁平设计**，背景色与阴影的立体效果要收敛（"白背景、灰背景加边界"的多层立体不可接受）；③审视 design token；④审视 Hub 组件统一性；⑤网络调研可借鉴设计。
>
> 审计方式：token 层全量 + Hub 组件层全量（两路并行）+ 网络标杆调研。本报告只审计不修复。

---

## 一、执行摘要（三问三答）

| 用户感知 | 数据裁决 | 根源 |
|---|---|---|
| "按钮没圆角" | **部分成立**。Button/Input/Dialog 圆角全线统一 8px/10px ✓；但主导航 lean 变体是 `rounded-none`（无盒底无边框，圆角无从体现），加上 3 处菜单项归零、Toast 越档 16px | `sidebar.tsx:534` lean 设计（8-16 hub-redesign 有意为之，与今日红线冲突） |
| "太立体（白底+灰底+边界）" | **完全成立，已量化**。同一张卡片的边缘同时存在 **4 重立体信号**：背景亮度差 + 1px 边框 + 静态 shadow-xs + hover 升 shadow-md（个别还 translateY）。约 20 个卡片类、100+ 实例全是这个"四件套"配方 | 卡片无原语（card.tsx 不存在）、每个 CSS 类手写配方、阴影 token 本身双层大扩散、Tailwind 阴影双轨失控 |
| "组件不统一" | **成立**。卡片范式 4 种（border+shadow 双重为主）、导航项 3 种实现、Search 页圆角整体偏档、表面策略灰白混用 | 详见 §4 |

**一句话诊断**：圆角 token 体系是全仓库做得最好的单源体系；立体感过载不是某个组件的问题，而是 **token 层（双层大扩散阴影 + Tailwind 双轨）× 配方层（卡片四件套）× 表面层（灰白堆叠最深 4 层）三处耦合的系统性问题**。

---

## 二、网络标杆调研（借鉴结论）

三大业界标杆对"扁平 + 圆角 + 分离机制"的共识高度一致：

| 系统 | 圆角 | 表面分离机制 | 阴影策略 |
|---|---|---|---|
| **Vercel Geist** | 6px 标准 | "Shadows **replace** borders" —— 阴影与边框**互斥**，不叠加 | 极淡、token 化 |
| **Linear** | 卡片 10-12px | **完全拒绝 drop shadow**；1px hairline 边框 + 背景微差 | 无投影；暗色用白透明边框 |
| **GitHub Primer** | 紧凑档 | "quiet chrome, **explicit borders**, compact spacing over decorative shadows" | 仅浮层（overlay/dialog/dropdown）用小阴影刻度 |
| **暗色模式共识** | — | 阴影在暗背景失效 → 白透明 1px 边框 + 表面提亮 | 阴影降级或不用 |

**可提炼的三条设计法则**（建议写入 component-spec）：

1. **单一分离机制**：一张卡片只允许一种边缘信号 —— border **或** 阴影 **或** 背景差，禁止叠加（LeadeRo 现状是三种同时上）。
2. **阴影只属于浮层**：Dialog/Popover/Dropdown/Toast 可有阴影（它们物理上"浮"）；静态内容卡片零投影（Linear/Primer 路线）。
3. **hover 不抬升**：交互反馈用背景色变化（如 5% 黑叠层）或边框加深，不用 shadow 升档、不用 translateY 位移。

LeadeRo 现状对照：`--hub-bg-hover`（纯 5% 黑、无阴影）已符合法则 3 ✓；暗色白透明边框已符合暗色共识 ✓；其余全部违反。**推荐路线：Linear/Primer 式（border-only 卡片）**，理由：①暗色模式已是边框驱动，两模式天然对称；②去掉阴影比去掉边框改动面小；③Geist 式（阴影替代边框）在 Zotero iframe 的暖色主题下阴影色难调。

---

## 三、Token 层发现

### 3.1 圆角（健康 ✓）

- 单源体系：`--radius` 10px 基准，`tw-source.css:113-116` 桥接 Tailwind，手写 CSS 与工具类解析到同一组值。
- 档位：xs=3 / sm=6 / md=8（按钮/输入） / lg=10（卡片/对话框） / xl=14 / pill。
- 离群点：Toast `rounded-2xl`=16px（`Toast.tsx:166`，绕过 token 阶梯）；7 处硬编码小圆角（kbd 4px、slider thumb 7px 等，低危）。

### 3.2 阴影（重灾区）

| 问题 | 位置 | 说明 |
|---|---|---|
| **Tailwind 双轨失控** | `tw-source.css` @theme 未桥接 `--shadow-*` | `tw.css` 编译产物验证：`.shadow-md` 是 Tailwind 内置字面量，**不是** `var(--shadow-md)`。leadero 阴影 token 对全部 shadcn 组件（Button outline 的 `shadow-xs`、Dialog 的 `shadow-lg` 等）完全不生效。两套数值不同（md：leadero `0 4px 8px + 0 8px 20px` vs TW `0 4px 6px -1px + 0 2px 4px -2px`） |
| **双层大扩散基调** | `leadero-tokens.css:162-168` | sm/md/lg 全是双层，md 扩散 20px、lg 24px —— "浮起来"的立体感直接来源 |
| **暗色死代码 + 重声明** | `tokens.css:726-730` vs `763-765` | 727-729 三行死代码；暗色阴影不透明度 0.22-0.32 显著高于浅色 0.06-0.12 |
| **侧向着色阴影** | `hub.css:53,1986` | `4px 0 12px -4px var(--fill-quinary)` 自造非 token 值，以表面色作投影色给侧栏造左缘立体（两处侧栏） |
| **`--shadow-panel` 大扩散** | `tokens.css:167` | `-4px 0 32px`，graph DetailPanel + ≤1024 抽屉 |
| 硬编码 | `markdown.css:195` | `0 8px 24px rgba(0,0,0,.16)`（citation picker） |

### 3.3 表面层次

- 浅色：卡片 `oklch(1 0 0)` vs 页面 `oklch(0.97)`，ΔL 仅 0.03 —— 背景差本身微弱，卡片轮廓实际由**边框**（stone-200，与白卡 ΔL≈0.077，信号强 2.5 倍）和**阴影**撑起。
- **"暖纸"设计只落地 1/7**：`tokens.css:594-603` 宣称"页面=stone-100 暖灰纸、白卡浮其上"，但只有 Settings（`hub.css:1973`）铺了灰底；其余 6 pane 的 SidebarInset 是 `bg-background` 纯白 —— **Home 等页的白卡是"白上白"**，立体感全靠边框+阴影，这正是用户觉得"白背景灰背景加边界"怪异的原因之一。
- **灰白堆叠最深 4 层**（Settings → API Keys）：灰 pane(0.97) → 白卡+边框+阴影 → 白分组+边框 → 灰 mask+边框 → 白 chip。
- `hub-surface-scope`（`hub.css:3393`）把 `--card-bg` 重定义为灰 → Graph 的 DetailPanel 在白画布上浮**灰**面板；Graph 同屏白画布/白 legend/灰浮层三种表面。
- Workspace 用 stone-300 强灰间隙底（`hub.css:3189`），全 Hub 独一份。

### 3.4 边框

- **三别名两色阶并存**：`--fill-quinary`(stone-200，手写 CSS 主力) / `--border`(stone-200，Tailwind `border` 类) / `--card-border`(stone-300，极少消费)。
- 卡片是 border+shadow 双重描边（见 §4 范式统计）。

### 3.5 Bug 级：16 处边框静默失效 🐛

`--stroke-thin`(=1px)/`--stroke-edge`(=2px) 是**宽度** token，被 `hub.css` 16 处误用作**边框颜色**（`border: 1px solid var(--stroke-thin)`）→ 非法颜色 → 声明失效 → 边框不渲染。行号：2196、2297、2337、2378、2390、2404、2584、2729、2758、2867、2894、2938、2955、3007、3079、3133（settings-card 分隔线、api-group 边框、快捷键虚线框等）。**注意：修复后这些分隔线会"出现"，需与扁平化减法统筹，避免修完更立体。**

---

## 四、组件层统一性发现

### 4.1 卡片：无原语、四范式、死代码

- **`ui/card.tsx` 不存在**。卡片全部走手写 CSS 类（约 20 个），这是碎片化根源。
- 范式统计：**c=border+shadow-xs+白底+radius-lg 双重描边（约 20 类、100+ 实例，绝对主导）**；a=纯 border（9 类）；d=纯背景差（6 类）；b=纯 shadow（0）。
- hover 抬升（shadow xs→md + border 加深）：method-card、following-card(死)、stat-card、journal-list-item(+translateY 全库唯一位移)、brain-concept。
- 死代码/双定义：`hub-following-card`（容器无消费）、`leadero-stat-card` 双重定义（shared.css:43+311）、`research-dash-task` 同规则 radius-sm/md 双声明。

### 4.2 圆角偏档

- Search 页整体偏离 lg 主范式：journal-metric-card=md+shadow-sm（全库唯一 xs/sm 混用）、journal-list-item=sm、lit 高级筛选=md（内联 Tailwind 游离卡家族外）。
- rounded-none 三处：`sidebar.tsx:534` lean（主导航，**红线冲突**）、`tabs.tsx:76` underline 容器（无底色不可见，低危）、`hub-home.css:180` focus-row（同页 qa 行却是 md，两套行形态）。
- 全 Hub 圆角最大的"按钮"：`MethodSelector.tsx:88` 裸 `<button>` 方法大卡 radius-lg(10px)，Button 体系是 8px。

### 4.3 导航三态不统一

主导航 lean（rounded-none/无盒底）vs settings nav（Button ghost + CSS 去底）vs graph nav（radius-sm）—— 三种实现同一"无盒底+品牌色激活"视觉。激活指示器也不一：品牌色文字（三处导航）vs palette 的 inset 3px 品牌左条+灰底。强调左条宽度 2px/3px 不一（`hub.css:830` vs `1397`）。

### 4.4 绕过原语

裸 button 方法大卡（MethodSelector）、裸 tracking-entity 按钮、CommandPalette 裸 input、9 处 CSS 驱动 button 形态。"新建入口"同类操作三态漂移（outline sm / secondary icon / default sm）。

### 4.5 做得好的（保持）

Button/Input/Dialog 圆角与 focus 环全线统一；对话框 radius-lg 一致；sub-tab 已收编 TabBar pill；暗色白透明边框策略已在 token 层对齐；`--hub-bg-hover` 扁平 hover 惯例天然符合目标形态。

---

## 五、修复路线图（建议，待批）

### P0 — 红线 + bug（半天）

1. **lean 导航恢复圆角与盒底**：`rounded-none` → `rounded-md`；hover 从"只提亮"改为 `bg hub-bg-hover`（扁平灰底+圆角，符合法则 3 不抬升）。settings/graph nav 同步对齐成同一形态（三态合一）。
2. **16 处 stroke 误用修正**：`var(--stroke-thin/edge)` → `var(--fill-quinary)`；与 P1-6 卡片去阴影统筹（分隔线出现 + 卡片阴影消失 = 净立体感下降）。
3. Toast `rounded-2xl` → `rounded-lg`；3 处菜单项 rounded-none → rounded-sm。

### P1 — token 层扁平化（一次改动全局生效，1 天）

4. **终结 Tailwind 阴影双轨**：`tw-source.css` @theme 补 `--shadow-xs/sm/md/lg` 桥接 → 全部 shadcn 组件进 token 体系。
5. **阴影 token 重定义（扁平基调）**：xs 保持单层；sm/md 降单层小扩散（blur ≤8px）；lg 仅 Dialog/modal 保留；清暗色死代码 727-729。卡片静态投影目标值 = **0**（法则 2）。
6. **卡片四件套 → 单信号**：约 20 个卡片类删 `box-shadow`（Linear/Primer border-only 路线），保留 1px fill-quinary 边框 + radius-lg。
7. **hover 抬升 → 背景变化**：`--card-hover-shadow` 删除，hover 统一 `--hub-bg-hover` 或 border 加深（二选一，全局一致）；删 journal-list-item 的 translateY。
8. **侧栏着色侧影 → 1px border-right**（`hub.css:53,1986`）；`--shadow-panel` 收敛为小扩散。

### P2 — 表面与统一性收敛（1-2 天）

9. **表面策略全局裁决**（需用户拍板，二选一）：
   - **方案 A（推荐，Linear 式）**：全 pane 统一白底 + 白卡 + 1px 边框、零阴影 —— 消灭灰白堆叠，Settings 撤灰纸，hub-surface-scope 撤销 card-bg 重定义，Workspace stone-300 撤换。
   - 方案 B：全 pane 铺暖灰纸 + 白卡仅靠背景差（无 border 无 shadow，Geist 精神）—— 更"纸感"但灰白层次仍在，与用户"灰白加边界过立体"的表述略相悖。
10. Search 页圆角归档（md/sm → lg 家族）；卡片死代码清理（hub-following-card、stat-card 双定义、TaskCard 双声明）。
11. 裸组件收编：MethodSelector 用 Button render 或保持裸 button 但形态归 Button 体系；palette input 走 ui/Input。
12. 边框 token 三别名收敛为 `--border`（stone-200）单槽 + `--card-border`（hover 加深档）。
13. 导航激活指示器统一（品牌色文字为准，palette 左条评估去留）。

---

## 六、调研来源

- [Vercel DESIGN.md（Geist tokens 分析）](https://github.com/educlopez/design-bites/blob/main/design-mds/vercel.com/DESIGN.md) — "Shadows replace borders"、6px 圆角
- [Linear DESIGN.md](https://github.com/voltagagent/awesome-design-md/blob/main/design-md/linear.app/DESIGN.md)、[Reseed 对 Linear 的提取](https://www.reseedapp.com/demo/linear)、[Refero: Linear 0.5px hairline](https://styles.refero.design/style/90ce5883-bb24-4466-93f7-801cd617b0d1)、[DesignMD: Linear tokens](https://designmd.cc/benchmarks/linear) — 无投影、1px 边框 + 背景微差
- [Primer（GitHub）](https://primer.style/)、[Primer primitives](https://github.com/primer/primitives)、[Open Design AI 对 Primer 的分析](https://open-design.ai/plugins/design-system-github/) — "quiet chrome, explicit borders, compact spacing over decorative shadows"
- [shadcn theming](https://ui.shadcn.com/docs/theming)、[Default vs New York 风格差异](https://www.shadcndesign.com/blog/difference-between-default-and-new-york-style-in-shadcn-ui)、[GitHub Discussion #4902（radius 硬编码坑）](https://github.com/shadcn-ui/ui/discussions/4902) — flat = 去阴影 token、--radius 全局控制
- [zeroheight: dark mode tokens](https://zeroheight.com/learn/implementing-dark-mode-with-design-tokens/)、[Design Systems Collective: dark mode](https://www.designsystemscollective.com/dark-mode-in-design-systems-the-technical-decisions-nobody-tells-you-about-9c18e974fdc3)、[Atlassian elevation](https://atlassian.design/foundations/elevation) — 暗色阴影失效 → 白透明边框/表面提亮
