# UI 组件库(`src/react/components/ui`)

Leadero 的 React UI 层基于 **shadcn Base UI**(headless 原语 `@base-ui/react` + Tailwind v4 + `cn()`)。本文件是该层的**架构规范与采用契约**,新增/修改组件前必读。

> **2026-08-15 官方 v4 基线**:全部 ui 组件的外形与样式已对齐 v4.shadcn.com 注册表
> (cva 类串逐字、data-slot、官方变体/尺寸集),底座仍为 `@base-ui/react`(不引 Radix)。
> `shadcn-style.css` 的 cn-\* 重复样式层已整体删除——组件样式**唯一来源**是组件文件
> 内的 Tailwind 工具类;新组件从官网抄源码时,把 Radix 接线换成 Base UI
> (`asChild`→`render`、`data-[state=checked]`→`data-checked` 等裸属性),类串照抄。
> leadero 扩展 API(Button icon/loading/tooltip 等)冻结,见 spec §17 A9-A12。

---

## 1. 分层架构(自底向上)

```
(2026-08-25 脱钩批) LeadeRo token 全静态,不再引用 Zotero 原生变量;
明暗两套由 prefers-color-scheme 切换(跟随 Zotero 主题偏好)
        │
        ▼  leadero-tokens.css(三层:primitives → semantic → component)
Leadero 设计 token (--leadero-brand / --hub-bg-page / --spinner-top …)
        │
        ▼  tw-source.css 的 @theme inline 桥接
shadcn 标准语义变量 (--color-primary / --color-background / --color-border …)
        │
        ▼
┌─────────────────────────────────────────────────────┐
│ ui/ 组件层(本目录)                                  │
│  • lowercase = shadcn Base UI 原语(@base-ui/react)  │
│  • PascalCase = 项目 molecule / 视觉分子            │
└─────────────────────────────────────────────────────┘
        │
        ▼
消费层(Hub / Chat / Brain / Research / Tracking …的 .tsx)
```

- 所有 `var(--xxx)` 引用由 `scripts/check-tokens.cjs` 在构建期强制校验,必须可解析到四个合法来源之一(详见 `leadero-tokens.css` 头注释)。
- shadcn 语义变量是**唯一**面向组件的颜色契约:组件用 `bg-background` / `text-primary` / `border-border` 等,主题切换(深色/Hub 暖色)靠改写 `--color-*`,组件代码不动。

---

## 2. 组件分层(命名即规范)

| 层              | 命名                            | 职责                                                                      | 底层依赖                | 示例                                                                                                                                         |
| --------------- | ------------------------------- | ------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. 原语**     | lowercase(`button.tsx`)         | 交互原语,直接封装 `@base-ui/react`,无业务逻辑,对齐 shadcn registry 可升级 | `@base-ui/react/*`      | `button` `dialog` `select` `tabs` `slider` `number-field` `tooltip` `toast` `menu` `combobox` `scroll-area` `sidebar` … |
| **B. molecule** | PascalCase(`ConfirmDialog.tsx`) | 叠在原语上的复合组件,允许业务语义,必须用 `cn()` 合并 className            | 原语 + `cn()`           | `ConfirmDialog`(dialog+button) `ErrorBanner`(alert) `Badge` `EmptyState` `SidebarPane` `DetailPanel` `TagInput` `ConfirmButton` `ThemeScope` |
| **C. 视觉分子** | PascalCase                      | 纯展示/动画的 SVG+CSS 组件,功能性(非装饰),跨页复用                        | Tailwind + token,`cn()` | `Spinner` `GlobeSpinner` `OrbitRings`                                                                            |

**新组件决策树:**

1. 是交互原语(button/select/dialog…)? → **lowercase** + `@base-ui/react` 封装,API 对齐 shadcn。
2. 是叠在原语上的复合件? → **PascalCase** + `cn()`,允许业务语义。
3. 是纯展示(SVG/动画/图表)? → **PascalCase** + `cn()`,走 token。

---

## 3. 采用契约(硬性,构建期强制)

### 3.1 禁止消费端使用原生交互元素 ✅ 强制

`src/react` 下、`ui/` 之外的 `.tsx` **不得**出现原生 `<button>` / `<input>` / `<select>` / `<textarea>`,必须走对应 ui/ 原语。双重保障:

- **ESLint**(`eslint.config.mjs` 的 `no-restricted-syntax`,error 级,`ui/` 白名单)
- **构建脚本**(`scripts/check-ui-adoption.cjs`,正则基线,接在 `check-tokens` 之后)

> `ui/` 内部允许原生元素(那是原语的实现细节)。语义化标签 `<nav>` / `<ul>` / `<li>` / `<aside>` 不受此限。

### 3.2 统一用 `cn()` 合并 className ✅

凡接收 `className` prop 并做类组合的组件,一律 `cn(基线类, 条件类, className)`。`cn()` = `clsx` + `tailwind-merge`,解决工具类冲突(外部 `px-2` 覆盖默认 `px-4`)。纯 re-export(`Banner`/`SearchableSelect`)或纯透传(`TagInput` 外层 div / `GlobeSpinner` → `OrbitRings`)无需 `cn()`。

### 3.3 导入路径 ✅

- **消费端**:统一 `import { X } from "@/components/ui/x"`(别名)。**勿用**相对 `../../ui/x`。
- **ui/ 内部**:同目录可用 `./x`(惯例),跨引走 `@/components/ui/x`。
- 别名 `@/* → src/react/*` 定义在 `tsconfig.react.json`。

### 3.4 颜色一律走 token ✅

组件内**禁止**字面色值(`#fff` / `rgb(...)`)。用 `var(--xxx)`(leadero token)或 Tailwind 语义类(`bg-background`)。`check-tokens.cjs` 会拦截未注册的 `var()`。

---

## 4. Token 选择策略(语义 token vs 组件 token)

| 用哪个                                                                  | 什么时候                                    | 例子                                            |
| ----------------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------- |
| **shadcn 语义 token**(`--color-primary` 等,经 Tailwind 类 `bg-primary`) | 该视觉应**随主题联动**(深色/Hub 暖色一起变) | 按钮、卡片表面、边框、主文字                    |
| **组件级 token**(leadero-tokens.css Layer-3,如 `--spinner-top`)         | 该视觉有**固定语义、不应随主题漂移**        | Spinner 的数据蓝顶(`--data-blue`)、特定实体色 |

判断口诀:**要随主题变 → 语义 token;要固定 → 组件 token**。两者都经 `check-tokens.cjs` 校验,无"泄漏"一说。

---

## 5. 局部主题覆盖:`<ThemeScope>`

需要给某个子树换一套表面(如 Hub 暖色 vs 全局灰色)时,用 `<ThemeScope tokens={{...}}>` 在子树根重写 token。⚠️ **必须覆盖底层变量**(如 `--card-bg`),不能覆盖 `--color-*` 语义名——tw-source.css 的 `@theme inline` 让编译出的工具类直接内联底层变量(`.bg-background` → `var(--card-bg)`),覆盖 `--color-*` 语义名是无效的。另注意浮层(Dialog/Select 等)portal 到 `.leadero-portal-layer`(子树的兄弟节点),子树覆盖到不了它们;需波及浮层时参考 `HubShellV2` 的 `hub-surface-scope` 类方案。详见 `ThemeScope.tsx` 文档。

---

## 6. 页面级布局现状(澄清)

shadcn **Base UI 本身不提供页面/布局原语**(它是 headless 组件库)。页面级能力来自 shadcn 生态的 **block**(如 Sidebar),叠在 base-ui + Tailwind 之上。Hub 的现状:

| 层                        | 实现                     | 说明                                                                                     |
| ------------------------- | ------------------------ | ---------------------------------------------------------------------------------------- |
| App 外壳(导航栏 + 面包屑) | ✅ shadcn **Sidebar 块** | `HubShellV2`:`SidebarProvider`/`Sidebar`/`SidebarInset`,构建在 base-ui 之上 |
| Pane 路由 / keep-alive    | ❌ 自定义                | `HubMainArea` 的懒挂载 + display 切换;base-ui 无对应原语,合理                            |
| Pane 内部布局             | ❌ 自定义 `hub-*` CSS    | hero/网格/dashboard 高度定制;`Card`/`Resizable` 语义不合,不强迁                          |
| 次级侧栏(任务面板)        | ❌ 自定义 `<aside>`      | 见下 D1                                                                                  |

### D1 次级侧栏为何不迁 shadcn Sidebar(已评估,主动延后)

`HubSidebar.tsx`(任务/上下文面板)是 13 行薄壳 `<aside>`,与 app 导航侧栏(`HubAppSidebar`,shadcn Sidebar 块)实现不同。**主动延后完整迁移**的理由:

1. **语义不同**:任务面板是上下文内容容器,非可折叠导航;套 `collapsible="icon"` 折叠模式不适用。
2. **iframe 布局约束**:Zotero 插件 iframe 的尺寸/滚动由宿主决定,shadcn Sidebar 的宽度 CSS var 行为需 GUI 实测,无法仅静态验证（mobile Sheet 态已退役 2026-08-26:窗口 min 900×600 立法下恒桌面）。
3. **token 并无错位**:`--dash-nav-width`(任务面板宽,Layer-3 合法)与 `--sidebar-width`(导航栏宽)是**不同语义**,无需合并。
   → 如未来要统一,需在 Zotero 实跑验证折叠/滚动/移动态后再动。

### D2 pane 内部滚动(已确认无需迁移)

Hub pane 的 `.tsx` 中 `overflow-auto` / `overflow-y-auto` 用法 = **0 处**,滚动由 `hub-*` CSS 类管理。无 TSX 层迁移目标,D2 对 Hub 是 no-op。

---

## 7. 组件归类决策(E1 结论)

`GlobeSpinner` / `OrbitRings` 曾被疑为"仅装饰、该移出 ui/"。核查后确认它们被 Chat / Research / Tracking / Agent / Stats **广泛复用**,是**功能性视觉分子**(加载指示、数据可视化),**保留在 ui/**(归入上方第 2 节 C 层)。不强搬到 `branding/`。(`Donut` 于 2026-08-22 死档清除——零引用。)

---

## 8. 迁移状态:已闭环 ✅

- React 代码中 `待迁移 / 暂保留 / TODO 迁移` 注释 = **0 条**(图谱年份双拇指滑块是最后一块,已改为 `NumberField` + 预设 Chip)。
- 交互原语采用率 = **100%**(零原生 `<button>/<input>/<select>/<textarea>` 消费端,B1 + B3 持续守护)。
- 自建组件 `cn()` 采用 = **100%**(凡有类组合的均覆盖)。
- 死原语清理(2026-08-14):`accordion` / `alert-dialog`(被 `ConfirmDialog` 取代) / `card`(Hub 布局走 `hub-*` CSS,见第 6 节) / `label` / `popover` 经全库消费者核查为 0,已删除。需要时从 shadcn registry 重新生成。

---

## 9. 新组件 Checklist

提交前自检:

- [ ] 命名符合第 2 节分层(lowercase 原语 / PascalCase molecule)
- [ ] 底层用 `@base-ui/react`(原语)或叠在 ui/ 原语上(molecule)
- [ ] 类组合走 `cn()`,无字面色值
- [ ] 颜色用语义 token(随主题)或组件 token(固定),`var()` 已在 `leadero-tokens.css` 注册
- [ ] 消费端导入用 `@/components/ui/x`
- [ ] 无原生 `<button>/<input>/<select>/<textarea>`(除非你是原语本身,在 ui/ 内)
- [ ] `tsc -p tsconfig.react.json --noEmit` + `eslint` + `node scripts/check-ui-adoption.cjs` 全绿

(`TintedIcon` 于 2026-08-22 v1.52 退役——状态表达收敛为 6px 色点+纯文字（§23.4），双重编码清除。)
