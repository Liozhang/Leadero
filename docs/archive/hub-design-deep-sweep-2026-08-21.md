# Hub 设计规范深度排查（2026-08-21 第二轮）

> 承接：`hub-design-compliance-audit-2026-08-21.md`（第一轮静态审计）
> 本轮方法：根因坐实（主 agent 逐文件验证）+ CSS 全仓八模式扫描 + TSX 业务层六模式扫描 + 10 个守卫脚本覆盖缺口审计（三个并行 subagent 交叉）
> 本轮结论：第一轮 P0 疑点全部坐实或修正，新发现 1 个当前构建即存在的 P0 根因 + 4 处 hover 抬升实锤违规 + 6 项守卫盲区

---

## 一、重大更正与根因坐实

> **⛔ 二次复核推翻（2026-08-21 修复会话内）**：§1.2 的根因结论**不成立**。
> 修复时实读 Base UI 源码发现：`getStateAttributesProps`（`node_modules/@base-ui/react/internals/getStateAttributesProps.js:11-24`）
> 把 `state` 的每个键**动态**转成 `data-<key>` 属性——`state: { slot: "sidebar-menu-button" }`
> 一直在输出 `data-slot="sidebar-menu-button"`（`useRender` 原样透传 state，见 `use-render/useRender.js:13-15`）。
> 守卫审计声称"useRenderElement.js 中 data-slot 出现 0 次"是**字符串 grep 盲区**：
> 属性名由 `data-${key.toLowerCase()}` 模板动态拼接，字面 grep 永远命不中。本报告 §1.2 沿用了该错误验证，特此推翻。
> **修正后的事实**：Hub 主导航从未被 XUL reset 命中，lean 工具类（hover 灰底/active 品牌色/padding）在 HEAD 始终生效；
> **仍然成立的缺口**：`combobox.tsx` 清除按钮与 `DetailPanel.tsx` 关闭按钮（纯 JSX、无 useRender state）确实缺 data-slot，已被 XUL reset 压制，已修；
> **截图异常由此回到"旧构建"单一解释——P0-2 部署链验证升级为唯一关键未决项**。
> 附带教训已入守卫注释：不要用字符串 grep 验证动态属性发射。

### 1.1 截图鉴定更正：是 Settings 页 Research 分区，不是 Research 功能页

第一轮将截图判为「Research 页面」，本轮证据推翻：

| 证据 | 指向 |
|------|------|
| 截图左侧栏出现 "AI MODELS" / "FEATURES" 分组标签 | `hub-settings-nav-models` / `hub-settings-nav-features`（`SettingsPane.tsx:118,128`）——仅 Settings 左导航有分组 |
| 截图 "Citation Style" 下拉框 | `pref-research-citation-style`（`preferences.ftl:151`），消费点是 `ResearchSection.tsx:63`（Settings → Research 分区的 SelectField） |
| 截图 "Research" 大标题 + 描述段 | `hub-settings-view-title` + `hub-settings-view-desc`——Settings view 头（§22.2 页头退役后 Settings view 头合法保留） |
| 侧栏 20+ 项 | Settings 26 个导航项（7 分组），非 Hub 主导航（~10 项） |

**更正影响**：第一轮 V-3（原生下拉框）、V-6（标题间距）等条目应记在 Settings 页账上；Research 功能页（方法卡 + NewResearchForm）未被截图覆盖。

### 1.2 P0 根因坐实：SidebarMenuButton / SidebarMenuAction 缺 `data-slot`

这是本轮最重要的发现，**当前 HEAD 即存在**，与构建新旧无关。

**证据链（三环闭合）**：

1. `src/react/components/ui/sidebar.tsx:553-609`（SidebarMenuButton）与 `:611-645`（SidebarMenuAction）**没有手写 `data-slot` 属性**——文件内 grep 显示 `data-slot` 从 514 行（menu-item）直接跳到 653 行（menu-badge）。它们只把 `state: { slot: "sidebar-menu-button" }` 传给 Base UI 的 `useRender`。
2. 守卫审计实证 `node_modules/@base-ui/react/internals/useRenderElement.js` 中 "data-slot" 出现 0 次——**Base UI 不会自动输出 `data-slot`**，该属性全部靠 ui/ 包装层手写（对照：`button.tsx:102`、`select.tsx:70`、`input.tsx:18` 都手写了）。
3. `leadero-layout.css:106-122` 的 XUL reset 选择器恰是 `button:not([data-slot])`，且为**无层规则**——恒胜 tw.css `@layer utilities` 中的工具类（2026-08-14 的 specificity 教训同型）。

**被压制的工具类**（reset 声明 vs lean 变体工具类）：

| reset 声明（无层，胜） | 被杀死的 lean 工具类 | 视觉后果 |
|---|---|---|
| `padding: 0` | `p-2` / `px-2.5`（sidebar.tsx:522,538） | 导航项图标文字贴边、点击区缩水 |
| `background: none` | `bg-transparent`、`hover:bg-[var(--hub-bg-hover)]`、`focus-visible:bg-[...]`、`active:bg-[...]` | **hover 灰底完全无反馈**（§19.1 法定 hover 通道死亡） |
| `color: var(--fill-primary)` | `data-active:text-[color:var(--leadero-brand-text)]`、`hover:text-sidebar-foreground` | **激活项品牌红永不显示** → 截图 V-2「Active 状态不可识别」的根因 |
| `font-size: var(--text-base)` | `text-sm`（size default） | 导航字号 15px 而非 13px |
| `font-family: var(--font-sans)` | —（无害） | — |

**幸存属性**：`rounded-md`、`gap-2`、`h-8`、`data-active:font-medium`、`opacity-75`（reset 未涉足）。

**波及面**：Hub 主导航全部 8 个功能项 + 底部搜索/设置 2 项（HubShellV2 10 处消费）+ SidebarMenuAction 全部使用点。Settings 左导航不受影响（走 ui Button，`data-slot="button"` ✓）。SidebarTrigger/SidebarRail 已有 data-slot（324-325 行）✓。

**精确修复**（对照 `button.tsx:102` 模式，在 sidebar.tsx 手写）：

```tsx
// SidebarMenuButton 的 useRender props 增加：
data-slot="sidebar-menu-button"
// SidebarMenuAction 同理：
data-slot="sidebar-menu-action"
```

**副作用提示**：修复后 `leadero-layout.css:219` 的 `:focus-visible:not([data-slot])` 蓝色 outline 不再命中导航项——lean 变体自带 `focus-visible:bg-[var(--hub-bg-hover)] + ring-0`，焦点反馈改由背景承担，符合 lean 设计意图，无回归风险。

### 1.3 截图与 HEAD 的版本疑点（待部署链验证）

当前 HEAD 代码与截图三项不符：

| 截图表现 | HEAD 代码事实 |
|---|---|
| 侧栏按钮凸起边框 + 阴影（Win95 感） | Settings 导航 = `Button variant="ghost"`：baseline 含 `appearance-none`（button.tsx:25），ghost 变体无 border/bg 类（:36-37）→ 应为纯扁平 |
| Citation Style 原生 OS 下拉（3D 箭头） | 走 `ui/select.tsx`（`data-slot="select-trigger"` + border-input + 自绘 chevron）→ 应为扁平定制外观 |
| — | TSX 扫描实证全仓 0 处原生 `<select>` |

**两种解释**：(a) 用户 Zotero 跑的是旧构建（本项目已有两次「用户看到的 vs 部署的」不一致先例，2026-08-16 hub 剥皮、8a2ae216 deploy pre-flight 即为此加）；(b) vision 对低对比小图的误读。**裁決方法**：`npm run build` → 重启 Zotero → 比对 profile 扩展目录中 `leadero-hub.css`/`tw.css` 时间戳与哈希，重新截图比对。

> 注意：无论 (a)(b) 哪个成立，**1.2 的 data-slot 缺失在 HEAD 都是真 bug**（active 无品牌色 + hover 无反馈 + padding 归零），必须修。

---

## 二、CSS 全仓八模式扫描（addon/content/chat/react 12 文件，跳过 tw.css 编译产物）

> 实际文件清单：leadero-hub(3212行)/components(1732)/brain(1339)/layout(1263)/research-dash(1230)/theme(890)/tokens(867)/usage(822)/shadcn-utils(642)/markdown(454)/tw-source(141)/tw(编译产物)。第一轮点名的 leadero-shared.css、discovery-forms.css **不存在**（第一轮审计引用有误）。

### 模式 1：裸 box-shadow — 11 处

| 位置 | 性质 |
|---|---|
| leadero-components.css:310 | `0 0 0 3px var(--accent-blue-ring)`（chat-input focus ring 裸写） |
| leadero-components.css:1731 | `0 0 0 1px var(--accent-yellow)`（搜索高亮描边） |
| leadero-theme.css:290,291,310,311,315,316,320-322 | 9 处全在 `@keyframes`（focus-blink/pulse 动画帧） |

灰区：2 处用了非 `--shadow-*` 命名的 ring token（`--focus-ring-subtle`、`--focus-ring`）。豁免 4 处 `box-shadow: none`。

### 模式 2：裸 z-index — 手写 CSS 0 处 ✅

35 处全部 `var(--z-*)`。仅 tw.css 编译产物含 `.z-10`（Tailwind utility 映射，2 处）——建议守卫白名单排除而非修复。

### 模式 3：hover 位移/抬升 — **4 处实锤违规**（§19.1 hover 不抬升）

| 位置 | 片段 |
|---|---|
| leadero-components.css:395 | `.send-btn:hover { transform: scale(1.05) }` |
| leadero-components.css:436 | `.attachment-chip.image-chip:hover .attachment-thumb { transform: scale(1.08) }` |
| leadero-layout.css:436 | `.session-action-btn:hover { transform: scale(1.1) }` |
| leadero-usage.css:206 | `.usage-heatmap-cell:hover { transform: scale(1.15) }` |

关联：2 处 `:active scale(0.95)` 按压缩放（同属位移反馈，severity 较低）。豁免：translateY(-50%) 垂直居中 5 处、chevron rotate 5 处、keyframes 动画。

### 模式 4：裸 border-radius px — 1 处

- leadero-research-dash.css:300：`border-radius: 1px` + 同行 `margin-top: 17px`（双裸值）。

### 模式 5：裸 font-size px — 0 处 ✅

### 模式 6：裸颜色值 — 属性级 0 处 ✅

灰区：shadcn-utils.css 21 处 `#000`（mask-image scroll-fade 渐变 stop，技术必需可豁免）。

### 模式 7：元素级 reset 缺 `:not([data-slot])` 保护 — 4 处

| 位置 | 规则 |
|---|---|
| leadero-markdown.css:451 | `.leadero-markdown .task-list-item input[type="checkbox"]` |
| leadero-brain.css:914,920,1298 | extraction collection checkbox / disabled / checkbox-label input |

均只设轻量属性（accent-color/margin/opacity），实际压制风险低，但属未保护元素级规则（守卫缺口 F3-a 的现行实例）。

### 模式 8：同选择器 border + box-shadow 叠加 — 15 处

- **A 类·浮层（§19 豁免边界内）11 处**：toast / 各 dropdown×4 / slash-menu / command-palette / tooltip×2 / citation-picker / 抽屉——浮层允许 shadow，但「浮层同时带 border」是否算双重信号建议 spec 澄清（当前 §19.1 只说阴影属于浮层，未禁止浮层 border）。
- **B 类·常驻组件（最接近违规本体）3 处**：
  - `leadero-hub.css:1614` `.hub-graph-legend`（border + `--shadow-sm`）
  - `leadero-layout.css:304` `.leadero-scroll-down`（border + `--shadow-sm`）
  - `leadero-components.css:1731` `mark.leadero-search-highlight`（background + box-shadow 描边）
- **C 类·focus 态 border-color + shadow ring 2 处**：search-bar-input / chat-input-container。

---

## 三、TSX 业务层六模式扫描（Hub/Research/Brain.tabs/Usage/JournalSearch/Sidebar/ui，约 170 文件）

| 模式 | 结果 |
|---|---|
| 原生 `<select>` | **0 处** ✅（下拉全部走 ui/select / SearchableSelect / combobox） |
| 原生 `<input>/<textarea>/<button>` | 业务层仅 2 处且均带立法豁免注释 + `check-ui-adoption` ALLOWED_RAW 白名单同步（MethodSelector:89 方法卡、TrackedEntitiesSection:307 实体行）✅ |
| 静态卡 shadow 类 | 业务目录 **0 处** ✅；ui/ 内 2 处残留（见下） |
| inline style 硬编码 | 0 处硬编码；3 处均走 token/动态值（ProfileDashboard SVG 标签属 IACVT 豁免）✅ |
| hover 位移类 | 0 处 ✅（button 原语 `active:scale-[0.97]` 属按压反馈豁免） |
| 字体 token 采纳 | 语义 token 89 处 vs 真原生 `text-sm/base/xs` 业务层仅 5 处（HubShellV2:124,160；PrefFields:457；CompletedResearchView:523）——**第一轮 G0b「TSX 零消费者」结论过时**，v1.33/v1.37 批次后采纳率已大幅改善 |

**新发现残留 2 处**（ui/sidebar.tsx 官方类串未剥离，§19.1 静态投影）：

- `sidebar.tsx:284` `group-data-[variant=floating]:shadow-sm`（floating 侧栏容器）
- `sidebar.tsx:350` `md:peer-data-[variant=inset]:shadow-sm`（inset 主内容区）

> Hub 用默认 variant，两处当前不激活，属潜伏残留；对照 `ui/card.tsx:4`「刻意省略官方 shadow-sm」与 `ui/tabs.tsx:83`「静态控件禁 shadow」的既有立法，应同批剥离。

**业务层字体原生残留明细**（5 处）：

| 位置 | 内容 |
|---|---|
| HubShellV2.tsx:124 | 品牌 logo 方块 `text-sm` |
| HubShellV2.tsx:160 | tooltip 描述 `text-xs` |
| PrefFields.tsx:457 | Badge size 分支 `text-xs/text-sm`（业务代码唯一 0 token 文件） |
| CompletedResearchView.tsx:523 | fallback 摘要 `text-xs` |

---

## 四、守卫覆盖矩阵与缺口（10 个脚本全源码审计）

| # | 模式 | 覆盖 | 依据 |
|---|------|:---:|------|
| a | 元素级 reset 强制 `:not([data-slot])` | ❌ | 纯手工约定；新增不带 :not 的 reset 可静默通过全部 10 守卫 |
| b | 禁 TSX 裸 `<select>` | ✅ | check-ui-adoption（正则 exit 1）+ eslint no-restricted-syntax（AST error）双保险 |
| c | hover translateY | ✅ | flat guard RULE 1 |
| c' | hover **scale** | ❌ | 正则只测 `/translate/i`——4 处 scale-on-hover 实锤静默通过（实证复现 exit 0） |
| d | 裸 box-shadow（iframe CSS） | ✅ | flat guard RULE 2 |
| d' | 裸 box-shadow（content/css、content/cron） | ❌ | flat guard 只扫 chat/react（z-guard/dark-tokens 都扫了三目录，flat 没跟上） |
| e | TSX 字体 token 采纳 | ❌ | 无任何脚本检查 |
| f | TSX inline style zIndex/样式 | ❌ | z-guard 只匹配 CSS 文本与 Tailwind 类（后者仅信息性） |
| g | ui 原语缺 `data-slot` | ❌ | scripts/ 全目录 grep "data-slot" 零命中；Base UI 不自动补发——**1.2 的 P0 正是从这个缺口漏进来** |

**缺口修复建议（按杠杆排序）**：

1. flat guard RULE 1 正则扩为 `/(translate|scale)/i`（一次改动收 4 处现役违规 + 防回归）
2. 新增守卫：`src/react/components/ui/**` 内渲染交互元素的组件必须手写 `data-slot`（或 eslint 规则强制 useRender 消费者传 data-slot）
3. flat guard 扫描范围补齐 content/css、content/cron
4. check-css-scope 补「裸元素选择器行」检查（当前非 `.` 开头行直接跳过）

---

## 五、合并修复清单（两轮汇总去重）

> **最终修复状态（2026-08-21 修复会话收尾）**：
> - **P0-1 已推翻并回滚**：sidebar 三处 useRender 组件本就经 `state.slot` 动态发射 data-slot（见 §一 推翻说明），三处冗余添加已撤销；floating/inset 变体 2 处静态 `shadow-sm` 剥离**保留**（独立成立的 §19.1 违规）。
> - **真实缺口已修**：combobox 清除按钮 + DetailPanel 关闭按钮（纯 JSX 无 data-slot）补标。
> - **守卫修正**：check-ui-adoption Layer 2 的 B 形态改为「data-slot prop 或 state.slot 二选一即合规」（原前提"Base UI 不发射 data-slot"错误）；A 形态（JSX 开标签必须带 data-slot）不变。
> - **P1-1/P1-2/P2-3/P2-4**：已修（4 处 hover scale、flat 守卫扩 scale、checkbox :not、裸 radius）。
> - **P1-5 已实施**：SettingsPane 导航 26 项迁移 `SidebarMenuButton variant="lean"`（§21.2 导航项单一形态），leadero-hub.css 四条被 lean 接管的规则（base/hover/is-active/focus-visible）删除。
> - **P2-1 已实施**：graph-legend、scroll-down 去 border 留 shadow（浮层单一分离机制）；search-highlight 为 ring 几何（RULE 2 豁免）不动。
> - **P2-5 已实施**：业务层 5 处原生字号迁移 `text-[length:var(--text-*)]`（HubShellV2×2、PrefFields、CompletedResearchView）。
> - **P2-2 关闭（政策性豁免）**：keyframes 内 11 处 `0 0 0` ring 几何为 RULE 2 明文放行形态，非违规。
> - **P2-6 已立法（v1.42，用户裁决「浮层都要立法」）**：§19.1 三法则→四法则，新法则 4「浮层边缘配方」——浮层豁免 XOR 禁令，border+shadow 组合合法但双走 token（border=fill-quinary/border-input，shadow=§1.4 md/lg 阶梯）；浮层清单与判据（脱离文档流 + z-dropdown 级）入法；单一机制在浮层亦合法。§1.4 [SHOULD] 档位矛盾同步修正。
> - **P0-2 升级为唯一关键未决项**：HEAD 代码已无已知解释截图异常的 bug，部署链验证（build → 重启 → 哈希 → 重截图）是下一步。注意：并行会话在 `DiscussionOrchestrator.ts`/`discussionPure.ts` 留有 2 个 tsc 错误（未提交半成品），`npm run build` 会被其阻断，需先协调。
> - **变更未提交**（工作区混有并行会话未提交改动，不宜代提交）。

### P0（当前构建即存在的视觉破坏）

| # | 项 | 修法 | 工作量 |
|---|---|---|---|
| P0-1 | SidebarMenuButton/SidebarMenuAction/**SidebarGroupAction** 缺 data-slot（hover/active/padding 全灭） | ✅ 已修：sidebar.tsx 三处 useRender props 补 `...{ "data-slot": … }`（spread 形式绕过连字符键的 excess-property 检查） | 3 处 |
| P0-2 | 截图疑似旧构建 | ⏳ 待用户：build → 重启 Zotero → 哈希比对 → 重截图（§1.3） | 验证流程 |

### P1（规范违规实锤 + 守卫加固）

| # | 项 | 修法 |
|---|---|---|
| P1-1 | 4 处 hover scale 抬升 | ✅ 已修：send-btn 删 transform（保留 brightness）/ attachment-thumb zoom 规则删除（反馈由 remove 按钮承担）/ session-action-btn 删 transform / heatmap-cell 改 outline 描边（保留 z 提升） |
| P1-2 | flat guard 补 scale 检测 | ✅ 已修：RULE 1 正则扩 `/translate\|scale/i` |
| P1-3 | ui/sidebar.tsx 2 处静态 shadow-sm 残留 | ✅ 已修：floating/inset 变体类串剥离 |
| P1-4 | data-slot 守卫缺位 | ✅ 已修：check-ui-adoption.cjs 新增 Layer 2（JSX 开标签 + useRender defaultTagName 两形态；首跑即抓出 SidebarGroupAction 漏网） |
| P1-5 | Settings 导航 ghost ≠ lean（第一轮 G0e 维持） | ⏳ 待裁决：需 Button 支持 lean 或抽 NavButton（设计决策，先问后立） |

### P2（收尾打磨）

| # | 项 |
|---|---|
| P2-1 | B 类 3 处常驻 border+shadow 叠加（graph-legend / scroll-down / search-highlight）复核：去 shadow 或去 border |
| P2-2 | 11 处 keyframes 裸 box-shadow 收编 ring token（低优先，动画帧豁免可议） |
| P2-3 | ✅ 已修：4 处 checkbox input 规则补 `:not([data-slot])`（markdown×1 + brain×3） |
| P2-4 | ✅ 已修：research-dash.css:300 `border-radius: 1px` → `var(--radius-pill)`（2px 高连接线的圆端语义；17px margin 属 PX_WHITELIST 白名单保留） |
| P2-5 | 业务层 5 处原生字号迁移（PrefFields 优先） |
| P2-6 | 浮层 border+shadow 并存 11 处：spec §19.1 澄清浮层是否禁 border（立法项，先问后立） |

### 撤销项（第一轮误报）

| 第一轮条目 | 处置 |
|---|---|
| G0b「TSX 字体 token 零消费者」 | **过时**——实测 89 处语义 token，仅 5 处原生残留 |
| G0a「疑似 XUL reset 覆盖」的含糊归因 | 修正为 §1.2 精确根因（缺 data-slot），修法从「!important CSS 兜底」改为「补 data-slot」 |
| 「Research 页面截图」 | 修正为 Settings 页 Research 分区（§1.1） |
| V-3 原生下拉（记 Research 账） | 移至 Settings 账；且 HEAD 走 ui Select，若截图属实则归入 P0-2 旧构建疑点 |

---

## 六、方法论备注

- 本轮 = 主 agent 根因验证（sidebar.tsx/layout.css/button.tsx 逐行）+ 3 并行 subagent（CSS 八模式 / TSX 六模式 / 守卫十脚本），三方结论交叉后才入表。
- 「守卫全绿 ≠ 合规」的第四代教训：2026-08-14 specificity 压制 → 08-15 UA 默认回退 → 本轮 data-slot 反向漏网。`:not([data-slot])` 把失败模式反转了——过去 reset 伤原语，现在**漏写 data-slot 的组件被 reset 压制**，且无任何机械检查拦截（缺口 g）。
