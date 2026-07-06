# Leadero 设计语言统一 — 设计规约

- **日期**：2026-07-06
- **状态**：Draft（待用户 review）
- **方案**：方案 2 — 引入 Component Token 三层分离
- **范围**：全部 13 个窗口（11 React iframe + cron + preferences），四目标全达成

---

## 1. 背景与动机

### 1.1 现状审计结论（经证据交叉验证）

四个维度并行审计 + design-system skill 评审 + 关键证据真实性 grep 验证，结论：

| 问题层 | 证据（已确认） | 严重度 |
|---|---|---|
| **P0 真实 bug** | `--accent-blue` dark 值三处不一致：主源 `leadero-tokens.css:356`=`#5cc4f0`，`leadero-utilities.css:428`/`cronDialog.css:348`=`#4db8e8`；`--text-base` 同名冲突：主源 13px vs `cronDialog.css:13`=15px | 高（dark 模式肉眼可见漂移） |
| **P1 Token 多源** | `utilities.css:387-419`、`cronDialog.css:339-351`、`preferences.css:1-83` 各自重复定义本应来自主源的 Semantic token | 中 |
| **P2 重复样式** | `@keyframes leadero-spin` 散落 2 处定义 + 1 别名；webkit 滚动条 4 处；badge/小色块 6+ 文件各自命名 | 中 |
| **P3 命名/组织** | cross-domain camelCase（`.candidateCard`/`.cdPane`）；`.brain-*` 与文件名 `leadero-brain.css` 脱节；discovery 独享子目录判据不一 | 低 |

**审计可信度裁定**：
- tokens 审计、组织审计：关键结论经亲自 grep 验证属实
- "var fallback 62 处违规"：**作废**（精确正则实测 0 处，原 agent 误读 `transition: a var(--x), b var(--y)` 语法）
- 硬编码颜色：**0 处**（颜色 token 化已合规）
- 三种 CSS 加载机制（iframe 注入 / `xml-stylesheet` / `linkset`）：合理偏离，本次保留

### 1.2 四个目标

1. 页面观感一致（消除 dark 漂移、字号不一、组件各页长得不同）
2. Token 单一源（`leadero-tokens.css` 为唯一权威）
3. 新页面易复用（明确的 token/原子组件可复用）
4. 命名组织统一（选择器/文件/目录规范一致）

### 1.3 方案选择

**方案 2**：在现有 Primitive+Semantic 两层（合并于 `tokens.css`）之上，**插入 Component 层**，让 `shared.css` 的组件类从"直引 Semantic"改为"引 Component token，Component 再引 Semantic"。dark override 只落 Semantic 层。

未选方案 1（坚守 utility-class）：用户选方案 2，求彻底。

---

## 2. 架构设计

### 2.1 三层 Token 边界

```css
.leadero-root {
  /* ── Layer 1: Primitive（原始值，theme-independent）── */
  --color-blue-500: #2ea8e5;
  --color-red-600:  #dc2626;
  --color-brand:    #b5343a;
  --color-caramel:  #b45309;
  /* spacing/radius/typography/icon/opacity/shadow/transition/z-index 原值
     现状已是 primitive 形态，保留不动 */

  /* ── Layer 2: Semantic（语义别名；dark override 只落这里）── */
  --accent-blue:   var(--color-blue-500);   /* 辅助/链接/焦点 */
  --leadero-brand: var(--color-brand);       /* 学术识别色 */
  --accent-caramel:var(--color-caramel);     /* 交互主色 */
  --color-error:   var(--color-red-600);     /* 红 = error 语义收敛点 */

  /* ── Layer 3: Component（组件专属；shared.css 只引这层）── */
  --btn-solid-bg:     var(--accent-caramel);
  --btn-solid-hover:  var(--accent-caramel-hover);
  --btn-radius:       var(--radius-md);
  --btn-padding-c:    var(--space-0-5) var(--space-1-5);
  /* ... */
}
```

### 2.2 Primitive 抽取粒度（选项 A，YAGNI）

只把"**被 ≥2 处引用 或 会主题化**"的 hex 抽成 Primitive，预计 15–20 个核心色：blue/red/green/amber/brand/caramel + graph level 色（L1–L4）+ edge 色。

**不抽**（留在 Semantic 层直赋 hex）：一次性使用的颜色——`--usage-segment-*`（4 个）、`--discovery-*` 实体色（14 个）、adapter brand 色等。

### 2.3 同义命名清理

| 现状 | 处理 | 性质 |
|---|---|---|
| 红：`--accent-red` / `--fill-danger` / `--color-error` / `--color-danger`（4 同义） | 保留 `--accent-red`（基础色）+ `--color-error`（语义别名）；删 `--fill-danger`、`--color-danger` | 真冗余（已确认） |
| brand / caramel / blue 三色 | **全部保留不动** | 设计意图（tokens.css:296-308 注释 + git log "对齐设计稿三色分工"） |
| legacy alias 8 个（`--color-background`/`--bg-primary`/`--accent-primary`/`--fill-warning`/`--border-primary` 等，tokens.css:102-110） | **直接删**：每个走 grep 查证引用 → 迁移消费方到新 token → 删定义；零引用的直接删 | 用户定夺：不留 deprecated 过渡 |

### 2.4 Dark 单一源

**原则：dark override 只落 Semantic 层，Component 层永不写 dark。**

```css
@media (prefers-color-scheme: dark) {
  .leadero-root {
    --accent-caramel: #d97706;   /* Semantic 改这一行 */
    /* --btn-solid-bg 不写；它 = var(--accent-caramel)，自动跟变 */
  }
}
```

**落地（删多源）**：
- `leadero-utilities.css` dark fallback **分层处理**（非整块删）：`--fill-*`/`--material-sidepane` 的 light/dark fallback（`:387-400`/`:419-435`）**保留**（非 Zotero 上下文功能兜底）；dark 重复块（`:402-416`）删/归并主源；`--accent-blue` fallback 值对齐 `#5cc4f0`（消 P0）。详见 P1 Task 3
- 删 `cronDialog.css:339-351` dark 块（随 P4 接入）
- 删 `preferences.css:88` dark `:root` 块（随 P4 接入）
- 修 P0：`--accent-blue` dark 统一为 `#5cc4f0`；`cronDialog.css:13` 的 `--text-base: 15px` 重命名为 `--text-base-dialog`

---

## 3. Component Token 覆盖清单（T1/T2/T3 全做）

**原则**：只把"会主题化 / 跨变体共享 / 已重复"的属性 token 化。一次性固定值（如 `dialog max-width: 420px`）继续直赋。

### T1（P2 做，主题化价值高 + 已重复）

| 组件 | Component token |
|---|---|
| **按钮**（13 变体） | `--btn-radius`、`--btn-font-size`、`--btn-gap`、`--btn-disabled-opacity`、`--btn-padding-compact/-md/-base`；solid：`--btn-solid-bg/-fg/-hover-bg/-active-bg`；surface：`--btn-surface-bg/-fg/-hover-bg/-active-bg`；outline：`--btn-outline-fg/-hover-bg`；ghost：`--btn-ghost-fg/-hover-bg`；其余变体（subtle/thread-menu/error/solid-red/solid-green）按同模式 |
| **badge**（新增） | `--badge-padding`、`--badge-radius`、`--badge-font-size`、`--badge-font-weight`；配色 modifier：`--badge-blue-bg/-fg`、`--badge-green-*`、`--badge-red-*`、`--badge-neutral-*`、`--badge-caramel-*`、`--badge-brand-*` |
| **表单输入** | `--input-bg`、`--input-border`、`--input-focus-border`、`--input-focus-ring`、`--input-radius`、`--input-padding`、`--input-fg`、`--input-placeholder-fg` |
| **card** | `--card-bg`、`--card-border`、`--card-radius`、`--card-padding`、`--card-hover-border`、`--card-hover-shadow` |

### T2（P2 做，dark 相关 + 消除重复）

| 组件 | Component token |
|---|---|
| **scrollbar** | `--scrollbar-width`、`--scrollbar-thumb`、`--scrollbar-thumb-hover`、`--scrollbar-radius`（消除 4 处 webkit 重复 + `--fill-quinary` vs `--fill-quarternary` 漂移） |
| **spinner** | `--spinner-size`、`--spinner-border`、`--spinner-top`（+ `@keyframes leadero-spin` 移入 shared 唯一定义） |
| **dialog** | `--dialog-overlay-bg`、`--dialog-bg`、`--dialog-radius`、`--dialog-padding` |

### T3（P4 做，用户选"全做"；做到一半若觉过度可中止）

empty / pagination / tag-input / searchable-select / context-menu / section-title / icon-button —— 为每个定义少量 Component token（bg/fg/radius/padding 等），具体清单在 P4 细化。

### shared.css 改引示例

```css
/* tokens.css · Component 层 */
--btn-radius: var(--radius-md);
--btn-font-size: var(--text-base);
--btn-padding-compact: var(--space-0-5) var(--space-1-5);
--btn-solid-bg: var(--accent-caramel);
--btn-solid-fg: var(--text-on-accent);
--btn-solid-hover-bg: var(--accent-caramel-hover);

/* shared.css · .variant-solid 瘦身后 */
.leadero-root .variant-solid {
  cursor: pointer; border: none;
  border-radius: var(--btn-radius);
  font-size: var(--btn-font-size);
  background-color: var(--btn-solid-bg);
  color: var(--btn-solid-fg);
  padding: var(--btn-padding-compact);
  display: inline-flex; align-items: center; gap: var(--btn-gap);
}
.leadero-root .variant-solid:hover { background-color: var(--btn-solid-hover-bg); }
```

---

## 4. 命名 / 作用域 / 目录规范

- **选择器**：`.leadero-<feature>-*` kebab-case；Component 类用 BEM modifier（`.leadero-badge--caramel`）
- **作用域**：所有 React CSS 选择器包在 `.leadero-root` 下防泄漏
- **目录**：功能域 >3 文件进子目录（discovery/ 已合规）

| 迁移项 | 现状 | 目标 | 同步动作 |
|---|---|---|---|
| cross-domain | `.candidateCard`/`.cdPane`/`.empty`（camelCase + 裸状态类） | `.leadero-cd-candidate-card`/`.leadero-cd-pane`/`.leadero-cd-empty` | **趁 untracked 改名** + grep 同步 tsx className |
| brain | `.brain-*` | `.leadero-brain-*` | 选择器对齐文件名 |
| paper-graph | `.pg-*` | `.leadero-pg-*` | 同上 |
| cron | `.cron-*` | `.leadero-cron-*` | 随 P4 接入一并改 |
| discovery | `.discovery-*` | 保留（子目录内自洽） | 无 |

---

## 5. XUL 接入（cron/preferences 彻底统一）

| 窗口 | 加载方式 | 动作 |
|---|---|---|
| `cronDialog.xhtml` | `<?xml-stylesheet?>` | 已引 tokens.css（`:6`），补引 shared.css；`#leadero-cron-root` **已有** `.leadero-root` 类（`cronDialog.xhtml:23`，无需新增）；删 `cronDialog.css:152-297` 自写的 `.cron-btn-*`/`.cron-form-input`（含 `cron-form-feedback` `:321-333`），换用 `.variant-*`/`.leadero-form-*`；删 `:339-351` dark 块；删 `:11-18` 重复 token 定义（`--text-base` 在 `:17`） |
| `preferences.xhtml` | `<linkset><html:link>` | linkset 加 tokens.css + shared.css；根加 `.leadero-root`；迁移 74 个 `--pref-*` 引用为 shared 类；删 `preferences.css:1-83` 自有 token 块 |

**优势**：cron/preferences 在 XUL 根上下文，Zotero 原生变量（`--fill-*`/`--material-sidepane`）直接可用，**不需要** `injectThemeVars()`（仅 React iframe 需要）。

---

## 6. Phase 路线（每阶段独立 commit + 验证）

依赖顺序：P1（建 token 源）→ P2（shared 改引 + 提取）→ P3（命名整理）→ P4（T3 + XUL 接入）。任一 Phase 完成后系统自洽。

### P1：Token 三层重构
- tokens.css 拆三层（选项 A 粒度）+ 同义清理（红 4→2、legacy alias 三步删）+ 定义 T1/T2 Component token
- 修 P0：`--accent-blue` dark 统一 `#5cc4f0`；`--text-base` cron 覆盖重命名 `--text-base-dialog`
- 删 `utilities.css:387-419` dark fallback 块（先查 `:not(.theme-injected)` 触发条件与影响面）
- **验证**：`npx tsc --noEmit` + 各窗口 dark/light 切换视觉对比（重点 chat iframe vs cron dialog 蓝主色）

### P2：shared.css 改引 Component token + 提取 badge/scroll/spinner
- shared 所有组件类改引 Component token（按钮/表单/card/scrollbar/spinner/dialog）
- 新增 `.leadero-badge` + 配色 modifier；新增 `.leadero-scroll`；移入 `@keyframes leadero-spin` 唯一定义
- 各页迁移引用：discovery/cross-domain/sidebar 的 badge → `.leadero-badge--*`；4 处 webkit 滚动条 → `.leadero-scroll`；3 处 keyframes 副本删除
- **验证**：受影响页面视觉无回归（brain/discovery/cross-domain/sidebar/literature-search/paper-graph）

### P3：命名/目录统一
- cross-domain camelCase → kebab（`.cdPane`→`.leadero-cd-pane` 等）+ grep 同步 tsx className
- `.brain-*`→`.leadero-brain-*`、`.pg-*`→`.leadero-pg-*`
- **验证**：`npx tsc --noEmit` + cross-domain/brain/paper-graph 窗口渲染

### P4：T3 Component token + cron/preferences 接入
- T3 组件（empty/pagination/tag-input/searchable-select/context-menu/section-title/icon-button）token 化（**可按需中止**）
- cron/preferences link tokens+shared、根加 `.leadero-root`、删自有 token/按钮表单、迁移 `--pref-*` 引用、`.cron-*`→`.leadero-cron-*`
- **验证**：cron dialog + preferences 面板在 XUL 下渲染/交互正常（重点验证 shared 类的 HTML 假设在 XUL 是否成立）

---

## 7. 风险与回滚

| 风险 | 缓解 |
|---|---|
| **R1** P1 改 280 变量结构，漏改引用致 `var()` 失效 | legacy alias **直接删**，但走"grep 查证 → 迁移消费方 → 删定义"三步，每步 `tsc` + 视觉验证；零引用的直接删（用户定夺：不留 deprecated 过渡，符合 CLAUDE.md 死代码立即删） |
| **R2** XUL 下 shared 类渲染未知（`:focus-visible`/`select` 等 HTML 假设） | P4 单独验证；必要时为 XUL 加少量适配（注释块隔离，不污染 shared 主体） |
| **R3** cross-domain 改名漏同步 tsx | grep 全引用 + 改完逐个核对；有 `.leadero-root.cdPane` 作用域兜底，失效局部 |
| **R4** 删 utilities dark 块后，`:not(.theme-injected)` 兜底场景变样 | P1 先查该块触发条件与影响面，确认后再删 |

**回滚**：每 Phase 独立 commit，出问题 `git revert` 单个 commit。

---

## 8. 验证策略总述

每个 Phase 完成后必须通过：
1. `npx tsc --noEmit` 零错误
2. 受影响窗口 dark/light 双模式视觉对比（无回归）
3. 独立审核（不同子 agent，覆盖"问题真实性 + 代码正确性"，禁止自写自审 —— CLAUDE.md）

---

## 9. 待 writing-plans 细化项

- 每个 Phase 的精确文件改动清单（行号级）
- 每个 Component token 的完整定义（T2/T3 在 plan 阶段补全）
- 各页 badge/scrollbar 引用迁移的精确映射表
- `--pref-*` 74 个变量 → shared 类的逐个迁移映射
