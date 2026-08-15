# 报纸/学术质感 UI 调研：现成 CSS 套件与落地方案

> **日期**: 2026-08-15
> **问题**: 能否把内容区（AI 研究报告/markdown 渲染）做成报纸类、学术类质感？有无现成 CSS 套件？
> **答案**: 能。现成套件按「整页文档级 → 内容区可嵌」分两档；最优路径是 **Distill CSS（Apache 2.0）数值 + Tailwind Typography 容器 + 学术衬线字体栈**，与现有 Tailwind v4 管线零冲突。
> **配对**: `visual-css-research-2026-08-15.md`（UI 外壳 = Claude 暖纸）；本文 = 内容区 = 学术编辑部层。两层架构见 §7。

---

## 1. 现成 CSS 套件盘点（横向对比）

| 套件 | 许可证 | 正文数值 | 行宽 | 作用域 | 成套可用度 | 结论 |
|---|---|---|---|---|---|---|
| **Tailwind Typography** (`@tailwindcss/typography`) | MIT | 16px/1.714（lg=18px） | 65ch 可关 | **`.prose` 容器** | **内容区可嵌，成本最低** | ★ 主路径 |
| **Distill template CSS** | **Apache 2.0** | 17px/1.7 Georgia | ~70ch（12 列 grid） | d-article 组件树 | 数值+CSS 可直接裁剪 | ★ 数值权威来源 |
| Tufte CSS | MIT | 21px/30px ET Book | 55% + 50% 边注 | **body 全局** | 整页文档级 | 借鉴数值（边注/节奏/纸色） |
| LaTeX.css | MIT | 1rem/1.8 Latin Modern | 80ch | body 全局 | 可改造嵌入（半天） | 借鉴 80ch/lh1.8/定理环境 |
| Typora Newsprint 主题 | **GPL** | PT Serif | #write 定义 | 编辑器结构 | 只能参考 | 许可传染+选择器绑定，不可抄 |
| Gutenberg | MIT | 打印专用 | — | print media | 打印场景 | 未来做导出 PDF 时用 |
| Typebase.css | MIT | ~22px/24px | 无 | html 全局 | 只能借鉴 | 大字号阅读基线参考 |
| Pandoc 默认样式 | GPL | 1em/1.5 | 36em | body | 只能参考 | 参数过时 |
| HTML5UP Editorial | CC BY 3.0（须署名） | ~15-16px | 布局级 | 整站模板 | 只能借鉴 | 是壳不是排版 |
| HugoBlox | 自有 | 16-18px/1.65 | 760px 容器 | Hugo 构建链 | 只能参考 | 佐证 720-760px 最佳容器宽 |

**明确排除**：Typora 主题（GPL + 编辑器选择器绑定）、HTML5UP（署名 + jQuery 耦合）、CodePen 杂志布局演示件（无许可保障）。

---

## 2. 标杆实测参数

### 2.1 Distill.pub（学术 web 出版天花板，CSS 开源可抄）

实测自 `distillpub/template`（jsDelivr）：

| 项 | 值 |
|---|---|
| 正文字体 | Georgia；代码 Consolas/Monaco |
| 字号/行高 | 16px 基础，≥1024px 时 **17px / 1.7em** |
| 标题 | h2 24px（大屏 36）/600、h3 18-20/700、h4 14/600——**无巨大 h1，标题克制** |
| 节奏 | p `margin-bottom 1em`；section/hr `margin 60px 0`（大留白节分隔） |
| 正文列 | 12 列 Grid，text 区约 8 列 ≈ **640–704px（66–70ch）** |
| 颜色 | 纸纯白；墨 **rgba(0,0,0,0.8)**（非纯黑）；次要 0.6；引用 `#668` |
| 链接 | 无下划线，`border-bottom: 1px solid rgba(0,0,0,0.4)` |
| 引用交互 | 行内 `[1]` 数字 + **hover 文献浮层** + 文末 bibliography（Distill 招牌） |
| 图注 | 12-13px/1.5，灰度 0.6 |
| 分隔 | 顶部 1px rgba(0,0,0,.1)，内部 0.05–0.4 分层细线 |

### 2.2 Quanta Magazine（编辑排版点缀手法）

正文 Merriweather 16px/**1.875**（松端极值）、640px 列；标题 Pangram 40px、**标题列 760px > 正文列 640px（错层）**；首字下沉 62px Noe Display **仅每节第一个 p** + `.no-dropcap` 逃生口；品牌橙 `#ff8600` 极克制。

### 2.3 Anthropic（"衬线规则写得最明白"）

**正文必须 Serif 20px，sans 12–16px 仅限 UI chrome**（导航/按钮/角标）；Serif 回退 `Georgia, Source Serif Pro, Charter`；纸 Ivory `#f0eee6`、卡片 `#faf9f5`、墨 `#141413`（永不用纯黑）、Clay `#d97757` 每页只给一个 CTA；**无阴影、无渐变、无冷灰蓝、无纯白表面**，层级靠 1px 边框 + 表面色差。

### 2.4 NYT / Nature / ar5iv（要点）

- NYT：报头哥特体/标题 Cheltenham/正文 Georgia/kicker Franklin Gothic；**三级墨色**（标题纯黑、正文软灰、作者更浅）
- Nature：单一 Harding 家族贯穿全部角色 = 期刊身份；**「Fig. 1 | 描述」竖线编号图注**最可抄
- **ar5iv 教训：学术感 ≠ 好排版**——默认衬线、无 max-width、不设行高，是反面教材

---

## 3. 学术/报纸质感的核心 DNA（11 条）

1. **衬线正文 + 无衬线机器件**（全部标杆一致）；正文 ≥16px，行高 **1.7–1.875**
2. 行宽 **600–704px ≈ 64–72ch**；标题可破例更宽形成错层
3. **墨色分层不用纯黑**：0.8 / 0.6 / 0.4 三级
4. **1px hairline（rgba 黑 5–10%）做节分隔**，绝不用粗线/阴影/卡片包裹正文
5. **小型大写 kicker 节标签**先于标题（映射 markdown `##`）
6. 标题体系克制：h2 ≤ 2 倍正文，层级靠字重+间距不靠尺寸爆炸
7. **引用是交互**：`[1]` 数字 + hover 浮层 + 文末列表（leadero 的 citation chip 可朝此进化）
8. 首字下沉只用于首段，且提供关闭逃生口
9. 数学用 KaTeX 自带字体，只调 `font-size: 1.05em` 协调
10. 图注 12-13px/1.5 灰度 0.6
11. 暖纸优于冷白；绝不用冷蓝灰底

## 4. 混搭边界红线（工具 UI 不得越界）

**可进内容区**：衬线正文、66-72ch、三级墨色、hairline 节分隔、smcp 节标签、数字引用 hover、灰图注、首段 dropcap、学术引文块、KaTeX。

**绝不能越过内容区边界**：
- 控件不用衬线——衬线按钮立刻显「山寨杂志」
- 首字下沉/smcp/onum 只属于正文流，进侧栏/表格/代码块破坏扫描
- 纸色只作阅读画布（`.article { background: #faf9f5 }`），不刷整个应用
- 60px 大节距不适用工具区（8–16px 节奏）；容器边界用一条 hairline + 纸色变化完成「开卷」隐喻

---

## 5. 字体选型与排版技法

### 5.1 推荐字体栈（四角色，全 OFL，中英双语）

```css
--font-body:    "Newsreader", "Source Serif 4", "Noto Serif SC",
                "Source Han Serif SC", "Songti SC", "SimSun", serif;
--font-display: "Fraunces", "EB Garamond", "Noto Serif SC", "Songti SC", serif;
--font-mono:    "IBM Plex Mono", "JetBrains Mono", "Cascadia Code", monospace;
--font-ui:      "Inter", "IBM Plex Sans", "Noto Sans SC", "PingFang SC", serif→sans;
```

- **Newsreader**（可变 wght+opsz 6–72，oldstyle 数字）= 报纸感正文首选；
  保守版换 Source Serif 4（中性广覆盖），科学出版版换 STIX Two Text（Times 继任、smcp/onum 全）
- **Fraunces**（opsz+WONK）只做标题/刊头，不进正文
- **思源宋体** 与西文中性衬线灰度/字重轴完全对齐；霞鹜文楷适合引文/批注不适合正文
- 中英混排：西文在前中文在后（逐字符匹配）；行高取折中 1.75，纯西文段 `:lang(en)` 降到 1.55
- 注意：Google Fonts 托管版 smcp/onum 暴露不稳定，学术特性需 fontsource 自托管全量

### 5.2 关键技法（可直接抄）

```css
/* 首字下沉（2025 已全通，保留降级） */
.drop::first-letter { initial-letter: 3; -webkit-initial-letter: 3;
  initial-letter-align: hanging; font-weight: 600; margin-inline-end: .08em; }
@supports not (initial-letter: 3) {
  .drop::first-letter { float: left; font-size: 3.4em; line-height: .85; } }

/* 小型大写节标签 */
.kicker { font-variant: small-caps; letter-spacing: .1em; font-size: .75rem; font-weight: 500; }

/* oldstyle 数字（KaTeX 容器外） */
.prose { font-variant-numeric: oldstyle-nums; }

/* 报纸式细双线 */
hr.double-hairline { border: none; height: 3px;
  border-block-start: 1px solid var(--rule); border-block-end: 1px solid var(--rule); }

/* 学术段落缩进（标题后首段不缩进） */
.prose p { margin: 0; }
.prose p + p { text-indent: 2em; }        /* 西文 1.25em */

/* 学术引文块：左缩进 + 出处右对齐 */
blockquote { margin-inline-start: 2em; font-style: italic; }
blockquote cite { display: block; text-align: right; font-style: normal;
  font-size: .8em; font-variant: small-caps; margin-top: .5em; }

/* 正文基线 */
.prose { font-family: var(--font-body); font-size: 1.0625rem; /* 17px */
  line-height: 1.75; max-width: min(100%, 70ch);
  font-optical-sizing: auto; text-wrap: pretty; }
.prose h1, .prose h2 { font-family: var(--font-display);
  font-weight: 640; text-wrap: balance; line-height: 1.3; }
```

multicol（参考文献区可选）：宽度门槛 ≥1100px 才分栏，公式/表格区 `column-span: all`。

### 5.3 暗色纸感 + 纹理

```css
:root[data-theme="dark"] {
  --paper: #191613;   --ink: #E4DFD5;   --ink-strong: #F2EEE6;
  --rule: #4A443B;    --paper-grain-opacity: 0.025;   /* 暗色纹理更弱 */
}
```

暖黑防光晕（halation）；纹理用 feTurbulence SVG data-URI 平铺（160–256px tile、伪元素
`pointer-events:none`、不动画），亮色 opacity 4% / 暗色 2.5%；reduced-motion 时移除——纹理是糖霜不是承重墙。

---

## 6. leadero 落地方案

### 6.1 架构：双层质感（与 visual-css-research 打通）

```
UI 外壳（chrome）        内容画布（content）
────────────────        ─────────────────
Claude 暖纸系            学术编辑部层
#faf9f5 / hairline      .article { #faf9f5; 衬线 17px/1.75; 70ch }
无衬线控件 13-14px       三级墨色 + hairline 节分隔 + smcp kicker
shadcn 令牌体系          KaTeX 协调 + citation chip → Distill 式 hover
                        边界 = 1px hairline + 纸色微差（「开卷」隐喻）
```

### 6.2 实施路径（两选一）

**方案 A（推荐，零新依赖）**：不换 github.css 主题机制，把 `leadero-markdown.css` 的数值整体
改写为学术集（§2.1 Distill 数值 + §5 技法）：正文 Georgia→Newsreader 栈 17px/1.75、标题降级
（h1→h2 视觉，顺带解决 §17-C3）、blockquote 改左缩进+cite 右对齐、hr 改 hairline、
加 smcp kicker 与 oldstyle 数字。改动集中在一个 CSS 文件 + 字体引入。

**方案 B**：`@plugin "@tailwindcss/typography"` + `@utility prose-academic`（CSS 变量灌入学术
数值），替换 markdown-body/github.css。作用域天然隔离、后续主题化最顺，但引入新依赖且要迁移
`leadero-markdown.css` 的现有覆盖（流式哨兵、citation 样式等）。

### 6.3 增强项（后续迭代）

- **citation chip → Distill 引用交互**：`[[itemId:N]]` 渲染为 `[N]` 数字 + hover 文献浮层 +
  文末 sources 列表（替代现在的原生 title；§17-C5 的有意取舍可升级）
- 边注 sidenote：Tufte float 方案移植到 `.prose` 作用域（纯 CSS 无版权障碍），用于研究仪表盘
- 打印导出：`@media print` 引入 Gutenberg
- 首字下沉：仅研究报告类长文开启（聊天正文不用）

---

## 7. 来源

**套件**: [Tailwind Typography](https://github.com/tailwindlabs/tailwindcss-typography) · [Distill template](https://github.com/distillpub/template)（[d-article.css](https://cdn.jsdelivr.net/gh/distillpub/template@master/src/styles/d-article.css)）· [Tufte CSS](https://github.com/edwardtufte/tufte-css) · [LaTeX.css](https://github.com/vincentdoerig/latex-css) · [Gutenberg](https://github.com/BafS/Gutenberg) · [Typora themes](https://theme.typora.io/) · [HTML5UP Editorial](https://html5up.net/editorial)

**标杆**: [Distill guide](https://distill.pub/guide/) · [Quanta fonts.css](https://www.quantamagazine.org/wp-content/themes/quanta2024/frontend/css/fonts.css) · [Anthropic 设计系统](https://styles.refero.design/style/d469cba4-c448-4a43-a033-883f8bfcdc42) · [NYT 字体清单](https://sensatype.com/every-font-used-by-the-new-york-times-in-2025) · [Nature Harding](https://commercialtype.com/custom/harding_a_new_typeface_for_nature) · [ar5iv/LaTeXML](https://github.com/brucemiller/LaTeXML)

**字体/技法**: [Spectral](https://design.google/library/spectral-new-screen-first-typeface) · [Newsreader](https://fonts.google.com/specimen/Newsreader) · [STIX](https://www.stixfonts.org/) · [Noto Serif SC](https://fonts.google.com/noto/specimen/Noto+Serif+SC) · [initial-letter caniuse](https://caniuse.com/css-initial-letter) · [text-wrap pretty](https://webkit.org/blog/16547/better-typography-with-text-wrap-pretty/) · [Editorial typography CSS](https://www.carmenansio.com/articles/editorial-typography-css/) · [Grainy Gradients](https://css-tricks.com/grainy-gradients/) · [Dark mode 光晕](https://medium.com/@dollyborade07/typography-in-dark-mode-what-ive-learned-after-making-100-mistakes-10b9f9e043a0)

---

## 8. 适配性实测（2026-08-15 代码库验证）

问题：能否完全适配 leadero 所有组件/布局/交互？**结论：≈95% 经令牌层直接适配，4 个专项点，0 个交互回归风险。**

### 8.1 证据：令牌化程度远超预期

- 组件 CSS 硬编码 hex 统计（全 32 个 CSS 文件共 325 处）：
  - `leadero-tokens.css` **140 处** = 令牌源文件本身（定义处，改这里正是方案目标）
  - `tw.css` **136 处** = Tailwind v4.3.3 **编译产物**（`/*! tailwindcss v4.3.3 */` 头部可证，非手写，不适用）
  - `shadcn-utils.css` 24 + `leadero-theme-fallback.css` 22 = 仅两处需人工核对
  - **其余 28 个组件 CSS 文件（markdown/thread/usage/sidebar/...）每个 0–2 处 hex**——改令牌即全站生效
- 画布/图表全部走令牌：Brain `PaperGraph` 有 `cssVar()` 惰性解析器（读 `.leadero-root` 的
  `--accent-blue/red/green`、`--fill-quarternary`）；`UnifiedGraphCanvas`/`nodeRender.ts` 用
  `var(--accent-*)`；Heatmap `var(--fill-quinary)`；图表色 `--chart-c1…c8` 已令牌化
- 字体令牌已就位：`--font-display` 已是衬线栈（`Georgia, Times New Roman, Songti SC, Noto Serif CJK SC`）——**中文宋体回退已天然存在**

### 8.2 适配矩阵

| 类别 | 范围 | 适配方式 | 工作量 |
|---|---|---|---|
| **直接适配**（≈95%） | 全部 ui 组件（shadcn 语义色桥）、Hub 复合组件、容器布局、聊天 chrome、图谱 canvas、热力图、图表 | 改 `leadero-tokens.css` 令牌值 + 换 `leadero-markdown.css` 数值 | 1–2 天 |
| **专项 1：字体打包** | Newsreader/Source Serif 4 西文 | 新增 woff2 打包（`chrome://` 资源），无现有 `@font-face` 机制需新建；**中文不打包**（思源宋体过大，用系统宋体栈） | 半天 |
| **专项 2：mermaid 主题** | `DiagramRenderer.ts:149` 硬编码 `theme: "default"` | 需随亮暗主题同步注入（**这是既有暗色缺口，非本次引入**） | 2 小时 |
| **专项 3：纸纹理层** | `.article::before` 纹理 | 必须遵守 `.leadero-root` 前缀（check-css-scope.cjs）+ 不进嵌套滚动容器 | 1 小时 |
| **专项 4：图表学术色板** | `--chart-c1…c8`（现为 Tailwind 600 系高饱和） | 换低饱和学术色板（一次性令牌替换） | 半小时 |
| **零影响** | 全部交互（§16 流式/滚动/键盘/卡片/输入） | 纯视觉层改动，行为代码不动 | 0 |

### 8.3 按设计**不应**适配的部分（红线，非缺陷）

- 控件区（按钮/输入/下拉/tab/侧栏）不学术化——衬线不进控件
- 工具区密度节奏（8–16px）不被阅读节奏（1em–60px）同化
- 交互组件内嵌于 markdown 时用 `not-prose` 沙盒隔离（方案 B）

### 8.4 已确认的既有约束（不构成阻碍）

- `.leadero-root` CSS 作用域强制（check-css-scope.cjs）——新 CSS 遵守即可
- Portal 层已携带 `.leadero-root` 类，浮层令牌继承不受影响
- XUL/iframe 双渲染环境共用同一套 CSS 文件，主题机制不变
- XUL reset 的 `:not([data-slot])` 保护与颜色改动正交

---

