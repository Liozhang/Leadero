# 视觉与 CSS 规范调研：成套参考与拿来即用方案

> **日期**: 2026-08-15
> **背景**: 页面观感不佳（间距节奏乱、配色缺层次、样式不统一），寻找成套可采用的优秀规范。
> **配对文档**: `design-systems-research-2026-08-15.md`（视觉规范基准）、`interaction-design-research-2026-08-15.md`（交互层）、`docs/component-spec.md`（现有令牌）。
> **方法**: 三路并行 —— 成套开源 CSS 体系（shadcn/Radix/Open Props 等）、Apple + 暖纸系产品实测参数、CSS 美化工程方法论。

---

## 0. 核心诊断（为什么「有 token 仍然丑」）

病根几乎都在三处（Refactoring UI / Erik Kennedy 共识）：

1. **层级未用维度区分**——只靠加边框/加大字号，而不是「字号 × 字重 × 颜色」三维中取二维
2. **间距未形成节奏**——令牌存在但选用随机，出现 6/10/14px 这类夹缝值
3. **颜色面积比例失衡**——中性色没有明度梯度（表面都同亮度），或主色滥用

分隔手法优先级（噪声从低到高）：**留白 > 背景明度差 > 阴影 > 边框**。
修间距解决 50% 的 UI 问题（业界复盘反复验证）。

---

## 1. 成套开源 CSS 体系对比

| 体系 | 完整度 | 暖色适配 | 拿来即用 | 许可 | 适配成本 |
|---|---|---|---|---|---|
| **shadcn 官方 Stone 主题** | 高（30+ 语义变量 + dark + sidebar） | ★★★ Stone 即暖灰 | **整块粘贴** | MIT | **零**（就是现有底座） |
| **tweakcn**（tweakcn.com） | 高（可视调参 + 导出 CSS） | ★★★ 自定义 | 导出变量块 | Apache-2.0 | 零 |
| **Radix Colors（sand 阶）** | 高（12 步 + alpha + P3 + auto dark） | ★★★ sand 暖灰 | @import CSS | MIT | 中（变量映射） |
| **Open Props** | 高（动效/阴影/渐变全令牌） | ★★（有 sand/choco/brown） | @import（整包 4kB gzip） | MIT | 中（建议只取动效） |
| Vercel Geist | 高但闭源 | ★ 冷灰 | 弱（token 无许可） | 专有 | 高，不建议 |
| daisyUI 5 / Park UI | 高 | ★★ | 高 | MIT | 高（类名体系与 shadcn 互斥，**不可并用**） |
| Tailwind Plus | 很高 | ★ 偏冷 | 高 | **商业收费** | 中 |

**结论**：leadero 已在 shadcn 底座上，最省力路径 = **shadcn Stone 主题整块替换 + Radix sand 增强 + Open Props 动效令牌**，全部 MIT，零体系冲突。

### 1.1 shadcn Stone 主题（官方注册表 `ui.shadcn.com/r/colors/stone.json`）

新架构是「单一 OKLCH 基座 + 叠加式主题层」：一个 `--radius`、一个 `--spacing` 驱动全站：

```css
/* 圆角派生（官方 @theme inline 公式） */
--radius-sm: calc(var(--radius) * 0.6);
--radius-md: calc(var(--radius) * 0.8);
--radius-lg: var(--radius);            /* --radius: 0.625rem */
--radius-xl: calc(var(--radius) * 1.4);
--radius-2xl: calc(var(--radius) * 1.8);
```

Stone 亮色核心值（hue 49–106 暖灰）：`--background: oklch(1 0 0)`、
`--foreground: oklch(0.147 0.004 49.25)`、`--muted: oklch(0.97 0.001 106.424)`、
`--muted-foreground: oklch(0.553 0.013 58.071)`、`--border: oklch(0.923 0.003 48.717)`；
暗色：`--background: oklch(0.147 0.004 49.25)`、`--card: oklch(0.216 0.006 56.043)`、
**`--border: oklch(1 0 0 / 10%)`、`--input: oklch(1 0 0 / 15%)`**（暗色边框白透明惯例）。
新基座还有 `--surface`/`--code`/`--selection` 语义 token 值得引入。

### 1.2 Radix Colors 12 步语义（灰阶用法的事实标准）

| 步 | 用途 |
|---|---|
| 1–2 | 应用背景 / 侧栏 / 卡片底 |
| 3–5 | 组件常态底 / hover / 按下 |
| 6–8 | 非交互边框 / 交互边框 / 强边框+焦点环 |
| 9–10 | 实心组件（9 = 全阶最高 chroma）/ 其 hover |
| 11–12 | 低对比文字 / 高对比文字（对 step2 保证 APCA Lc60/90） |

sand 亮色（CDN `@radix-ui/colors/sand.css`，含 P3 + auto dark 同名覆盖）：
`#fdfdfc / #f9f9f8 / #f1f0ef / #e9e8e6 / #e2e1de / #dad9d6 / #cfceca / #bcbbb5 / #8d8d86 / #82827c / #63635e / #21201c`。
暗色整阶反转（`#111110 / #191918 / …`）同名变量直接覆盖。

### 1.3 Open Props（只取动效令牌）

`@import "open-props/easings"` + `animations`：`--ease-out-3`、`--duration-quick-1: 80ms`、
全套 spring/bounce、`--shadow-1…6` 可用 `--shadow-color`/`--shadow-strength` 调色。
颜色/间距交给 Tailwind（避免两套尺度打架）。

---

## 2. 优秀产品实测参数

### 2.1 apple.com（黑白灰 + 单交互色的极致）

- 文字：`#1d1d1f`（近黑墨）/ `#6e6e73`（次级）/ `#7a7a7a`（禁用）
- 背景：纯白与 `#f5f5f7` 交替分区，无装饰渐变；分隔线 `#f0f0f0`
- 字阶：56/40/34/28/21/**17（正文，行高 1.47）**/14/12；字重只有 300/400/600/700（**无 500**）
- **大标题负字距**：≥17px 全部 -0.1～-0.4px（关键细节，web 字体普遍缺失）
- 间距：4/8/12/17/24/32/48/**80**（section padding 80px，卡片内 24px）
- 圆角：瓦片 0 / 按钮 5–11 / 大卡 18 / 胶囊；主 CTA 按下 `scale(0.95)`

### 2.2 Claude.ai / Anthropic（与 leadero 气质最匹配）

**Claude 界面 token**（designmd.co 实测提取）：

| 角色 | 值 |
|---|---|
| 页面底 canvas | `#faf9f5`（oklch 0.982 0.005 95） |
| 卡片 surface-soft | `#f5f0e8`（oklch 0.957 0.012 80） |
| 边框 hairline | `#e6dfd8` / soft `#ebe6df` |
| 文字 | ink `#141413` / body `#3d3d3a` / muted `#6c6a64` / muted-soft `#8e8b82` |
| 主色 | 珊瑚 `#cc785c`，active `#a9583e`；**disabled 直接用边框灰**（不做淡化主色） |
| 字体 | 衬线 Copernicus（标题+对话正文）+ 无衬线 Styrene（UI） |
| 卡片 | 1px hairline + 无重阴影，圆角 ~12px |

**Anthropic 品牌完整色阶**（21 token）：表面 6 阶 `#faf9f5 → #f0eee6 → #e8e6dc → #e3dacc → #ebddbc → #d4a27f`（canvas/secondary/hover/warm/manilla/kraft）；文字 5 阶 `#141413/#3d3d3a/#5e5d59/#87867f/#b0aea5`；8 个强调色（clay `#d97757` 主）。

### 2.3 Notion / iA Writer / Bear

- Notion：画布 `#F7F6F3`、hover `#EFEDEA`（~5% 亮度差）；正文 **15px**/1.5；大标题负字距（96px 时 -4.6px）
- iA/Bear/Readwise 共识：正文 45–75 字符/行（最佳 60–75）、行高 1.5–1.6；单一强调色只用于链接/选中态；衬线只用于阅读面，UI 一律无衬线

### 2.4 暖纸系共识（六条铁律）

1. **背景是低饱和暖白而非米黄**——亮度 ≥0.95、chroma ≤0.012；纯米黄（#F5F0E0 级）显脏，「暖」只靠 2–5% 黄红偏色暗示
2. **主色占比 <5%**——只出现在主按钮、活动 tab、链接、焦点环四处
3. **留白 + 1px hairline 分区**——边框色 ≈ 背景加深 6–8%，不用重边框和阴影
4. **文字暖近黑**——`#141413`~`#3d3d3a`，次级文字同色相偏暖（hue 90–107）
5. **衬线只用于标题/长文**，UI 控件无衬线
6. **层级靠亮度和字号，不靠色相**——5 阶文字 + 6 阶表面全是同色相明度阶梯

### 2.5 macOS vibrancy 的 CSS 近似（侧栏质感）

`background: rgba(245,240,232,0.7); backdrop-filter: saturate(180%) blur(20px);`
（暗色 `rgba(30,30,30,0.6)`）——注意背景必须 rgba，不透明色会挡掉效果。Zotero 桌面场景天然契合。

---

## 3. leadero 适配方案（拿来即用）

caramel `#b45309`（oklch 0.555 0.146 49）比 Claude 珊瑚更深更饱和：作 CTA 底色白字对比足够，
但**不适合大面积**；暖纸底需略提黄相平衡。以下映射到现有令牌名（component-spec §1.2）：

### 3.1 亮色（对齐 Claude token 结构）

| leadero 令牌 | 现参考值 | 建议值 |
|---|---|---|
| `--hub-bg-page` / `--material-sidepane`（L0） | — | `#faf9f5` |
| `--hub-bg-elev`（L1 卡片） | — | `#f5f0e8` |
| `--hub-bg-hover`（L1 hover） | — | `#ece5d8` |
| `--stroke-thin` / `--fill-quinary`（边框） | — | `#e6dfd8` |
| `--fill-primary`（主文字） | — | `#141413` |
| 正文 | — | `#3d3d3a` |
| `--fill-secondary`（muted） | — | `#6c6a64` |
| placeholder 级 | — | `#8e8b82` |
| `--accent-caramel`（主色，保持） | `#b45309` | `#b45309`；hover `#92400e` |
| 选中态淡底 | — | `#f5e9dc`（caramel 8% 铺底） |

### 3.2 暗色（暖石板，勿用冷灰）

| 角色 | 建议值 |
|---|---|
| 页面底 | `#292524` |
| 卡片 surface | `#332b24`（略偏 caramel 色相） |
| hover | `#3d3630` |
| 边框 | `#44403c`（或白透明 `rgba(255,255,255,0.08)`，见 §1.1） |
| 主文字 | `#f5f0e8` |
| 正文 | `#d6cdbf` |
| muted | `#a8a29e` |
| 主色 CTA | `#d97706`（amber-600，caramel 提亮版） |
| 焦点环/淡底 | `rgba(217,119,6,0.25)` |

### 3.3 结构性建议（对照 component-spec 现值）

| 维度 | 建议 | 现状对照 |
|---|---|---|
| 字阶 | 收敛 **32/22/17/15/13/12** 六档，字重只用 400/600 | 现为 10–18px 七档 + 500/600/700 三字重（§1.3）——档位偏多、500 冗余 |
| 正文 | 15px / 行高 1.5 / 正文栏 ≤75 字符 | 现正文 13px（工具密度取向，可保留 13–14 但行高统一 1.5） |
| 间距 | 常规间距只用 **8/16/24/32/48**；组件内 ≤3 档；卡片外距 ≥ 内距 | 现为 2/4/6/8/12/16（§1.1）——**2px/6px 属夹缝值，应归并** |
| 圆角 | 收敛两档：**8px（控件）/ 12px（卡片容器）** | 现为 3/4/6/10/20 五档（§1.7）——3px/20px 应归并 |
| 卡片 | surface 色 + 1px hairline + **无阴影**（L1 去 `--shadow-sm`） | 现卡片边框+阴影双叠加（§1.8）——阴影是噪声源 |
| 主按钮 | 每屏一个实心 caramel；其余 outline/ghost | 与 §2.5 一致，执行度待查 |
| 标题负字距 | ≥17px 标题加 `-0.1～-0.4px` letter-spacing | 现无——低价高收益 |

### 3.4 推荐采纳路径（三层，全部 MIT）

1. **第一层（~1 小时）**：§3.1/3.2 色板整块写入 `leadero-tokens.css`；圆角改单源 `--radius: 0.625rem` + calc 派生；间距令牌砍掉 2px/6px 档
2. **第二层（+2 小时）**：Radix sand 阶替换中性灰映射（白送 P3 + auto dark）；L1 卡片去阴影改 hairline；标题负字距
3. **第三层（锦上添花）**：`@import "open-props/easings"` 动效令牌；tweakcn 在线微调导出；侧栏 vibrancy 试验

---

## 4. 工程守卫（防回潮）

- **stylelint 强制 token**：`stylelint-declaration-strict-value` 把 `color/background/border` 锁死为 `var()` 引用、间距锁死为令牌——一次配置长期收益
- **灰度自检法**：去掉全部颜色截图对比，灰度下层级依然清晰才算合格（配色是锦上添花不是拐杖）
- **间距盘点法**：列出全站所用间距值排序，非节奏值（6/10/14）即病灶，归并到最近档

## 5. 十条最高杠杆改善手法（按投入产出排序）

1. 间距归并到 4/8 基数、组件内 ≤3 档（纯 diff 零风险，解决 50% 问题）
2. 弱化边框：删边框改留白/明度差分隔，必要处 1px 发丝线
3. 主按钮唯一化：每屏一个实心主色按钮
4. 文字层级重做：固定字阶 + 标题纯用字重区分（不再靠颜色+更大字号双管齐下）
5. 灰色染品牌色相：灰阶向 caramel hue 偏移，S 压到 4–10%
6. surface 明度梯度：底/卡片/弹层三档微差（相邻 3–5%）+ 对应三档阴影
7. 统一圆角两档，删混合圆角
8. 就近原则：标题靠近其内容（间距对半砍），消除归属歧义
9. stylelint 守卫上线
10. 灰度模式自检

---

## 6. 来源

**成套体系**: [shadcn v4 globals.css](https://github.com/shadcn-ui/ui/blob/main/apps/v4/app/globals.css) · [Stone 注册表](https://ui.shadcn.com/r/colors/stone.json) · [tweakcn](https://tweakcn.com/) · [Radix Colors scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale) · [Open Props](https://open-props.style/) · [Basecoat](https://github.com/hunvreus/basecoat) · [daisyUI 5](https://daisyui.com/docs/v5/?lang=en) · [Tailwind v4 theme](https://tailwindcss.com/docs/theme)

**产品实测**: [Apple DESIGN.md](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/apple/DESIGN.md) · [Claude DESIGN.md](https://designmd.co/d/claude) · [Anthropic 21-token](https://designmd.co/d/anthropic) · [Notion colors](https://matthiasfrank.de/en/notion-colors/) · [iA typography](https://ia.net/topics/responsive-typography-the-basics) · [backdrop-filter](https://www.joshwcomeau.com/css/backdrop-filter/)

**方法论**: [Refactoring UI](https://refactoringui.com/) · [good-ui 笔记](https://github.com/erikuus/good-ui) · [Erik Kennedy 7 Rules](https://learnui.design/blog/7-rules-for-creating-gorgeous-ui-part-1.html) · [superdesign.dev](https://superdesign.dev/blog/ui-design-tips-for-developers) · [60-30-10](https://www.uxpin.com/studio/blog/choose-color-pallete/) · [stylelint-declaration-strict-value](https://www.npmjs.com/package/stylelint-declaration-strict-value) · [Martin Fowler Design Tokens](https://martinfowler.com/articles/design-token-based-ui-architecture.html) · [Schoger 重构案例](https://digitalsynopsis.com/design/refactoring-ui-ux-design-tips/)
