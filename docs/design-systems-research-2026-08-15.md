# 优秀 UI / App 前端设计规范调研

> **日期**: 2026-08-15
> **目的**: 为 v0.11 设计季提供业界规范依据；结论已对照 `docs/component-spec.md` 做差距分析（见 §5）。
> **方法**: 三路并行调研 —— 平台级设计系统（HIG / M3 / Fluent 2）、现代 Web 体系（shadcn / Base UI / Linear / Raycast）、AI 聊天与研究工具（ChatGPT / Claude / Perplexity / Cursor）。

---

## 1. 平台级设计系统

### 1.1 Apple HIG（含 2025 Liquid Glass 更新）

核心哲学：内容优先，层级靠排版而非装饰；语义化动态颜色自动适配深浅色。

**排版 scale**（Large 档，pt）：

| 样式 | 字号/行高 | 字重 |
|---|---|---|
| Large Title | 34/41 | Regular |
| Title 1–3 | 28/34 · 22/28 · 20/25 | Regular |
| Headline | 17/22 | Semibold |
| Body | 17/22 | Regular |
| Subheadline | 15/20 | Regular |
| Footnote | 13/18 | Regular |
| Caption 1/2 | 12/16 · 11/13 | Regular |

**文字四级语义色**（最值得借鉴的暗色方案——同一前景色 × 不同透明度）：
`label` 100% → `secondaryLabel` 60% → `tertiaryLabel` 30% → `quaternaryLabel` 18%；
fill 系列四级：20% / 16% / 12% / 8%；背景三级：systemBackground → secondary → tertiary。

**其他**：SF Symbols 随文字 pt 缩放，独立图标惯例 18/24/28pt；触屏最小目标 44×44pt；
材料四档（ultra-thin → thick）靠「厚度」表达窗口层级。

### 1.2 Material Design 3

核心哲学：种子色 → tonal palette → 语义角色；一切数值 token 化。

- **色调约定**：亮色 primary=tone 40 / onPrimary=100 / container=90；暗色 primary=80 / onPrimary=20 / container=30；surface 亮 98 暗 6。「亮取低 tone 作前景，暗色镜像」
- **状态层透明度**（可直接抄）：hover **8%**、focus **10%**、pressed **10%**、dragged **16%**，叠加层用组件内容色而非黑遮罩
- **形状 scale**：4 / 8 / 12（组件默认）/ 16 / 28dp / full
- **组件**：按钮高 40dp 全圆角、触屏最小 48dp、列表单行 48dp（触屏值）

### 1.3 Microsoft Fluent 2（与桌面工具场景最贴近）

核心哲学：为生产力密集桌面而生；token 三层：global（原始值）→ alias（语义）→ control（组件级）。

- **间距 ramp**：3 / 4 / 5 / 8 / 10 / 12 / 16 / 20 / 24 / 36 / 40 px（4px 基数 + nudge）
- **排版（Web）**：Caption 12/16、**Body 14/20（默认）**、Subtitle 16/22、Title 20/28
- **控件高度**：`controlHeight` 默认 **32px**；按钮 small 24 / medium 32 / large 40
- **密度**：桌面最小交互目标 **24×24px**（WCAG 2.5.8），触屏才升 44/48
- **Focus**：2px 双层描边（inner+outer 双色保证任何背景可见），不依赖变色
- **层级**：背景容器色 + 1px 分隔线为主，不靠阴影

### 1.4 三家共识（行业底线）

| 维度 | 共识值 |
|---|---|
| 间距基数 | 4px；16/20 是高频节奏值 |
| 状态层透明度 | hover 8%、active 10–16%；selected 用容器色不用透明度 |
| 控件高度档位 | 24（compact）/ 32（桌面默认）/ 40（触屏/强调） |
| 文字弱化层级 | 3–4 级（Apple 60/30/18%、Fluent Fg1/2/3、M3 87/60/38%） |
| 对比度 | 正文 ≥4.5:1、图标/边框/焦点环 ≥3:1 |
| Focus | 键盘焦点独立可见，≥2px，不依赖 hover 态 |
| 最小点击目标 | 桌面 24×24、触屏 44/48 |

**桌面工具取舍**：正文用 Fluent 的 14px 而非 Apple 的 17px（触屏尺寸）；列表行 28–32px 而非 M3 的 48dp；圆角 4–8px，跳过 M3 的 12/16dp 大圆角与 Apple 的 22/28/34 大标题档。

---

## 2. 现代 Web 体系（shadcn / Base UI / Linear / Raycast）

### 2.1 shadcn/ui（Tailwind v4 时代）

- **Token 结构**：成对 background/foreground 命名 + `sidebar` 专用组 + `chart-1~5` + `radius`
- **颜色全面 OKLCH 化**（官方 codemod 已迁移 HSL→OKLCH）
- **`@theme inline`** 使变量运行时解析，`.dark` 覆盖即生效
- **`--spacing` 单变量驱动整个间距 scale**：改一个变量即可全局调密度
- **圆角单来源**：`--radius: 0.625rem` 派生 sm(×0.6)/lg(×1)/xl(×1.4)/2xl(×1.8)
- **暗色边框惯例**：`--border: oklch(1 0 0 / 10%)` —— 用**白色透明度**而非深灰

### 2.2 Base UI / Radix 可访问性硬规则

- `:focus-visible` 策略（键盘显示、鼠标点击不显示），禁止全局 `outline: none`
- Dialog：modal 三态（`true` 焦点陷阱+锁滚动 / `'trap-focus'` / `false`）；`initialFocus`/`finalFocus` 焦点归还；Esc 可在回调拦截
- 状态暴露为 `data-open/closed` 属性；动画用 `data-starting-style/ending-style`
- 图标按钮必须 `aria-label`；Title 用 `useId` 关联

### 2.3 Linear / Raycast 极简工具美学

共同范式：约 98% 无彩色；层级 = 表面灰阶 + 1px hairline，几乎不用阴影；单一品牌强调色。

| 产品 | 表面阶梯（暗色） | 边框 | 文字四级 |
|---|---|---|---|
| Linear | `#010102 → #0f1011 → #141516 → #18191a` | `#23252a` / strong `#34343a` | `#f7f8f8 / #d0d6e0 / #8a8f98 / #62666d` |
| Raycast | `#07080a → #0d0d0d → #101111 → #121212` | `rgba(255,255,255,.08)` / strong `.16` | `#f4f4f6 / #cdcdcd / #9c9c9d / #6a6b6c` |

- **字号收敛**：应用内大量 11–14px（Linear 按钮 14/500、caption 12；Raycast 字阶 12/13/14/16/18/20/22）
- **间距**：4px 基准，只用 4/8/12/16/24/32（/48）
- **圆角**：Linear 4/6/8/12/16；Raycast 4/6/8/10/16 —— 控件集中 6–10px
- **动效**（NN/g 与 Material 共识）：hover/颜色 100ms；按钮/菜单/tooltip 150–200ms（桌面比触屏快约 30%）；入场 250–300ms；>500ms 即迟钝。进入 ease-out、退出 ease-in，禁用 linear
- **Raycast 输入框聚焦**：只把边框从 hairline 换成 hairline-strong，无彩色光环

### 2.4 深色模式工程规范

- **OKLCH 已成事实标准**（Tailwind v4 + shadcn 全面采用）
- **海拔 = 亮度**：暗色下表面越抬升越亮；灰阶每级 L 差 0.02–0.03 即可感知
- **阴影改边框**：暗背景阴影几乎不可见，1px 白色 hairline（8%–16%）承担层级
- **降饱和**：品牌色暗色下 chroma 降约 15%；destructive 亮 `oklch(0.577 0.245 27.3)` → 暗 `oklch(0.704 0.191 22.2)`（提亮+降饱和同步）
- **主文字避免纯白**（Material 建议 87%）

### 2.5 可参考的暗色灰阶 + 密度参数（综合提炼）

```
--canvas:        #0a0a0b   应用底色
--surface-1:     #111113   卡片/面板
--surface-2:     #17171a   输入框/hover 行
--surface-3:     #1d1d20   下拉/弹层
--border:        rgba(255,255,255,0.08)
--border-strong: rgba(255,255,255,0.16)
--text-primary:   #f4f4f5  (≈18:1) / secondary #a1a1a6 (≈8:1)
--text-tertiary:  #6e6e73  (≈4.6:1，最低可用级) / disabled #4a4a4e
```

密度：默认 13px/1.5；字阶 11/12/13/14/16/20；字重只留 400/500/600；间距 4/8/12/16/24/32；控件高 28–32px；弹层允许单层 `0 4px 16px rgba(0,0,0,0.4)` 阴影；动效 120ms（状态）/180ms（进入）/140ms（退出）；全界面彩色占比 < 5%。

---

## 3. AI 聊天 / 研究工具规范

### 3.1 布局

- **无气泡化**：三家桌面版均已放弃传统气泡 → 扁平全宽 + 头像/淡背景区分角色（助手长 markdown 会撑坏气泡节奏）；窄面板（300–400px）下用户消息也退化为全宽 + 角色标签
- **消息流 max-width**：`min(100% - 32px, 720px)` 居中；每行 65–80 字符；行高 1.6
- **输入框**：textarea 自适应增高（上限 6–10 行后内滚）；Enter 发送 / Shift+Enter 换行（桌面加 Cmd/Ctrl+Enter）；消息流底部 padding = composer 高度；流式期间发送键变停止键

### 3.2 内容组件

- **标题降级**：消息内 `#` 至少降一级渲染（对话内标题压到 1.1–1.25em）
- **段距** ≈ 0.75em；列表项 0.25–0.5em；表格外层横滚（`overscroll-behavior-x: contain`）
- **代码块**：等闭合 fence 后再语法高亮（流式期先纯文本）；语言标签 + 复制按钮（150–200ms 对勾反馈）；首屏 5–10 行 + 展开
- **引用块**：背景色或 3px 左边框，不用大缩进
- **Thinking**：流式期单行状态条实时滚动，完成后自动折叠为一行摘要；推理文本次级色 + 小一号

### 3.3 Citation 三种模式对比

| 模式 | 形态 | 优点 | 缺点 | 适用 |
|---|---|---|---|---|
| Inline chip（Perplexity） | 句尾域名 chip + `+N` 聚合，点击 popover | 扫读友好、点击前可判可信度 | 句子密度增大 | 事实性句子级主张 |
| Hover 预览 + 点击跳转 | 上标编号，hover 摘录，click 跳原文 | 打断最小 | 桌面专属（无触屏 hover） | Zotero 内 PDF 段落定位 |
| Source panel / 尾注 | 编号 `[1]` + 侧栏/底部完整列表 | 透明、可整体核查 | 需往返跳转 | 长报告、多来源 |

Shapeof AI 结论："**Consistency matters more than polish**"——引用入口位置稳定比精美重要。Perplexity 三入口（popover/sidebar/tab）有认知负担，建议收敛为两条。**leadero 推荐组合**：inline chip（条目名）+ hover 预览 + 点击跳转左侧文献；深度研究仪表盘用编号 + 侧栏兜底。

### 3.4 流式渲染与滚动一致性规则

1. **自动滚动阈值 60px**：`gap > 60px` 视为用户上滚、暂停跟随；显示「↓ 最新」浮动按钮；**新流开始必须重置 userScrolled 标志**（最常见 bug）
2. **rAF 批量写入**：token 入 pending 缓冲，每帧一次排空写 DOM；不逐 token 重绘、不 `innerHTML` 全量重建
3. **Markdown 缓冲**：未闭合加粗/fence 先缓冲；代码块闭合后二次高亮
4. **停止/重试**：停止时清缓冲、移除光标、标记「已停止」；发送新消息前干净终止旧流
5. **reduced-motion**：跳过打字动画；`aria-live="polite"` + `aria-atomic="false"` 批量播报

### 3.5 空状态与窄面板降级

- 裸输入框是首 session 流失主因：输入框 + 3–5 个**动态**建议 prompt（「总结当前条目方法部分」），点击填入而非直接发送
- 300–400px：表格降横滚卡片、sidebar 降 popover、用户消息去气泡、prompt 卡片 2 列 → 1 列
- iframe 嵌入：监听 Zotero 主题 pref 向 iframe postMessage 同步双主题令牌；消息区是唯一整页滚动容器

---

## 4. 与 component-spec.md 的差距分析

### 4.1 现有规范已达标项（无需改动）

| 项 | spec 值 | 业界对照 |
|---|---|---|
| 间距基数 | 2/4/6/8/12/16 | 三家共识 4px 基数 ✓ |
| 字号收敛 | 10–18px，正文 13px | Fluent Body 14 / Linear 11–14 区间 ✓ |
| 圆角 | 控件 6px / 容器 10px | Linear-Raycast 控件 6–10px ✓ |
| 动效时长 | 0.05/0.12/0.2/0.35s + reduced-motion [MUST] | NN/g 100–200ms ✓ |
| 层级表达 | 背景+阴影+边框三者组合 | Linear/Fluent「边框优先」✓ |
| 焦点环 | 三档令牌 + focus-visible [MUST] | WCAG 2.4.7 ✓ |
| 图标尺寸 | 10–48px 七档 | SF Symbols 惯例 ✓ |

### 4.2 差距与建议（按影响排序）

| # | 差距 | 业界基准 | 建议 | 优先级 |
|---|---|---|---|---|
| G1 | **未定义状态层数值**——hover/active 全靠各组件 bg 令牌，无统一透明度约定 | M3：hover 8% / pressed 10–16%，叠加层用内容色 | spec §1.9 增补状态层透明度表；selected 用容器色不用透明度 | P1 |
| G2 | **暗色边框未用白色透明度惯例**——`--fill-quinary` 若为深灰，在暗背景上会「脏」 | shadcn/Linear/Raycast 暗色边框一律 `rgba(255,255,255,0.08–0.16)` | 审计暗色主题下 `--fill-quinary`/`--stroke-thin` 的值，不符合则加白色透明度变体 | P1 |
| G3 | **文字层级可能只有 2–3 级**——`--fill-primary/secondary` 之外缺第三、四级 | 三家共识 4 级（100/60/30/18%）；第四级（placeholder/disabled）可豁免对比度 | 确认 leadero 灰阶文字档数；缺则补 `--text-tertiary`，并校验 secondary ≥4.5:1、tertiary 用于 ≥3:1 场景 | P1 |
| G4 | **未声明最小交互目标**——`--icon-xs` 10px 若直接可点击则违反 WCAG 2.5.8 | Fluent 桌面 24×24px | spec §1.10 增补：图标可小于 24px，但点击热区（padding/伪元素）≥24×24 | P2 |
| G5 | **焦点环 1.5px 略低于推荐值** | WCAG 2.4.13（AAA）与 Fluent 均为 2px 且对比 ≥3:1 | `--focus-ring` 主环 1.5px → 2px（subtle 档可保留 2px 无外环） | P2 |
| G6 | **颜色令牌仍为 hex**，未迁 OKLCH | shadcn/Tailwind v4 已全面 OKLCH | 非紧急；下次主题重构时迁移，收益是暗色只需调 L/C 派生 | P3 |
| G7 | **spec 未覆盖聊天内容区排版**——720px max-width、行高 1.6、标题降级、代码块复制按钮、流式滚动 60px 阈值、rAF 批量写入均无规范 | §3 全部 | 另立 chat content spec（或并入 component-spec §14），重点是流式滚动一致性 5 条规则 | P1（chat 是核心界面） |
| G8 | **citation 交互无约定** | 「位置稳定 > 精美」；两入口优于三入口 | 定稿：inline chip + hover 预览 + 点击跳文献；研究仪表盘编号 + 侧栏 | P2 |
| G9 | **空状态建议 prompt 无规范** | 动态 3–5 条、点击填入不直接发送 | EmptyState §10 增补 chat 空态变体 | P2 |
| G10 | **暗色阴影可见性**——spec 阴影令牌均为固定黑色 rgba，暗色下几乎不可见 | 暗色层级靠边框，弹层允许单层深阴影 | 暗色主题下 shadow-md/lg 可保留（弹层用），L1 卡片层级确认靠边框而非阴影 | P3 |

### 4.3 明确不采纳项（避免过度工程）

- Apple Large Title 34pt / M3 12–28dp 大圆角 / 48dp 列表行 —— 触屏消费级数值，Zotero 侧栏场景不适用
- Material dynamic color（随壁纸变色）—— 插件需与宿主 Zotero 主题协调，单一品牌色策略（caramel）更稳
- Liquid Glass/vibrancy 材料 —— 仅独立聊天窗口未来可考虑，内嵌侧栏保持不透明

---

## 5. 来源

**平台系统**: [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography) · [HIG Color](https://developer.apple.com/design/human-interface-guidelines/color) · [HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials) · [M3 Color](https://m3.material.io/styles/color/system/how-the-system-works) · [M3 State Layers](https://m3.material.io/foundations/interaction/states/state-layers) · [M3 Shape](https://m3.material.io/styles/shape/shape-scale-tokens) · [Fluent 2 Tokens](https://fluent2.microsoft.design/design-tokens) · [Fluent 2 Typography](https://fluent2.microsoft.design/typography) · [Fluent Button Spec](https://github.com/microsoft/fluentui/blob/master/specs/Button.md)

**Web 体系**: [shadcn Theming](https://ui.shadcn.com/docs/theming) · [shadcn Tailwind v4](https://ui.shadcn.com/docs/tailwind-v4) · [Base UI Accessibility](https://base-ui.com/react/overview/accessibility) · [Linear DESIGN.md](https://github.com/voltagent/awesome-design-md/blob/main/design-md/linear.app/DESIGN.md) · [Raycast DESIGN.md](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/raycast/DESIGN.md) · [Vercel Geist](https://vercel.com/geist/introduction) · [OKLCH in CSS](https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl) · [NN/g Animation Duration](https://www.nngroup.com/articles/animation-duration/)

**AI 工具**: [setproduct: AI chat UI](https://www.setproduct.com/blog/ai-chat-interface-ui-design) · [thefrontkit: AI Chat UI Best Practices](https://thefrontkit.com/blogs/ai-chat-ui-best-practices) · [NN/g AI chatbot guidelines](https://www.nngroup.com/articles/ai-chatbots-design-guidelines/) · [Perplexity citations teardown](https://aiuxplayground.com/teardowns/perplexity/citations) · [Smashing: Streaming Content](https://www.smashingmagazine.com/2026/05/designing-stable-interfaces-streaming-content/) · [Anthropic visible extended thinking](https://www.anthropic.com/research/visible-extended-thinking) · [ShapeofAI citations](https://www.shapeof.ai/patterns/citations)
