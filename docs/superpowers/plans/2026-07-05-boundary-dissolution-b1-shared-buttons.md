# Leadero 边界消融 批次 1（共享层按钮）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: 用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实施。步骤用 checkbox（`- [ ]`）跟踪。

**Goal:** 在 `leadero-shared.css` 内消除所有按钮变体和相关共享组件的几何 `border`，改用底色深浅分级——不动 `Button` API、不迁移 TSX。

**Architecture:** 纯 CSS 改造。variant class 名和 `Button.tsx` API 不变。只改 `shared.css` 中带可见 `border` 的 variant（solid / solid-red / solid-green / surface / surface-light / outline）+ `outline.danger` + `leadero-stat-card` + `leadero-pagination` + `leadero-error-banner`。验证 = node 断言 selector 块无 border + `scripts/check-css-scope.cjs` + 人工视觉验证。

**Tech Stack:** CSS（静态资源，`chrome://` 加载，无 webpack 编译）；node 验证脚本；`scripts/check-css-scope.cjs`。

---

## 背景

- Spec: `docs/superpowers/specs/2026-07-05-boundary-dissolution-design.md`
- 本 plan 是 spec 批次 1 的第一个子 plan（共享层按钮）。spec 4.5 原说"删 variant API + 迁移"，writing-plans 阶段校准为 **CSS 层消融**（保留 API/class 名，只改 CSS）——视觉等效，避免 122 处 TSX 迁移。
- `Button` API 清理（11→4 枚举 + 迁移）作为未来独立重构，不在本 plan 范围。

## File Structure

- Modify: `addon/content/chat/react/leadero-shared.css`（**唯一改动文件**）
- Create（临时，Task 8 删除）: `scripts/verify-no-border.cjs`（验证工具）

## 已达标（不动）

以下 variant 已是 `border: 0`，本 plan 不碰：`variant-ghost`、`variant-ghost-secondary`、`variant-ghost-tertiary`、`variant-thread-menu`。

## 验证工具

Task 1 先创建 `scripts/verify-no-border.cjs`，后续 task 复用。它断言某 selector 的主规则块内不含 `border` / `border-left` 等声明：

```js
// scripts/verify-no-border.cjs
// 用法: node scripts/verify-no-border.cjs "<selector>" [<file>]
// 默认 file = addon/content/chat/react/leadero-shared.css
// exit 0 = 无 border（通过）；exit 1 = 有 border（失败）；exit 2 = selector 未找到
const fs = require('fs');
const path = require('path');
const sel = process.argv[2];
const file = process.argv[3] || 'addon/content/chat/react/leadero-shared.css';
const css = fs.readFileSync(file, 'utf8');
const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const re = new RegExp(escaped + '\\s*\\{[^}]*\\}', 'm');
const m = css.match(re);
if (!m) { console.error('NOT_FOUND: ' + sel); process.exit(2); }
const hasBorder = /^\s*(border|border-left|border-right|border-top|border-bottom)\s*:/m.test(m[0]);
console.log(hasBorder ? 'HAS_BORDER: ' + sel : 'NO_BORDER: ' + sel);
process.exit(hasBorder ? 1 : 0);
```

---

### Task 1: 创建验证脚本 + 删实心按钮冗余 border

实心按钮 `variant-solid` / `solid-red` / `solid-green` 的 `border` 与 `background-color` 同色（视觉不可见，纯冗余几何声明）。

**Files:**
- Create: `scripts/verify-no-border.cjs`
- Modify: `addon/content/chat/react/leadero-shared.css:21-37, 187-203, 205-221`

- [ ] **Step 1: 创建验证脚本**

写入 `scripts/verify-no-border.cjs`，内容如上"验证工具"段。

- [ ] **Step 2: 验证 before（三个 selector 当前都有 border）**

```bash
node scripts/verify-no-border.cjs ".leadero-root .variant-solid"
# 期望: HAS_BORDER（exit 1）
node scripts/verify-no-border.cjs ".leadero-root .variant-solid-red"
# 期望: HAS_BORDER（exit 1）
node scripts/verify-no-border.cjs ".leadero-root .variant-solid-green"
# 期望: HAS_BORDER（exit 1）
```

- [ ] **Step 3: 删 variant-solid 的 border（line 23）**

old:
```css
.leadero-root .variant-solid {
  cursor: pointer;
  border: 1px solid var(--accent-blue);
  border-radius: var(--radius-md);
```
new:
```css
.leadero-root .variant-solid {
  cursor: pointer;
  border: none;
  border-radius: var(--radius-md);
```

- [ ] **Step 4: 删 variant-solid-red 的 border（line 189）**

old:
```css
.leadero-root .variant-solid-red {
  cursor: pointer;
  border: 1px solid var(--tag-red-primary);
  border-radius: var(--radius-md);
```
new:
```css
.leadero-root .variant-solid-red {
  cursor: pointer;
  border: none;
  border-radius: var(--radius-md);
```

- [ ] **Step 5: 删 variant-solid-green 的 border（line 207）**

old:
```css
.leadero-root .variant-solid-green {
  cursor: pointer;
  border: 1px solid var(--tag-green-primary);
  border-radius: var(--radius-md);
```
new:
```css
.leadero-root .variant-solid-green {
  cursor: pointer;
  border: none;
  border-radius: var(--radius-md);
```

- [ ] **Step 6: 验证 after + scope 检查**

```bash
node scripts/verify-no-border.cjs ".leadero-root .variant-solid"          # 期望: NO_BORDER（exit 0）
node scripts/verify-no-border.cjs ".leadero-root .variant-solid-red"      # 期望: NO_BORDER（exit 0）
node scripts/verify-no-border.cjs ".leadero-root .variant-solid-green"    # 期望: NO_BORDER（exit 0）
node scripts/check-css-scope.cjs                                          # 期望: 通过（无 scope 违规）
```

- [ ] **Step 7: commit**

```bash
git add scripts/verify-no-border.cjs addon/content/chat/react/leadero-shared.css
git commit -m "💄 style(shared): 删实心按钮冗余同色 border + 验证脚本（边界消融 Task 1）

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

### Task 2: 描边+底色按钮删 border（variant-surface / surface-light）

这两个 variant 同时有 `border` + `background-color`（描边 + 底色双边界）。删 border，保留底色。

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css:39-55, 57-73`

- [ ] **Step 1: 验证 before**

```bash
node scripts/verify-no-border.cjs ".leadero-root .variant-surface"        # 期望: HAS_BORDER
node scripts/verify-no-border.cjs ".leadero-root .variant-surface-light"  # 期望: HAS_BORDER
```

- [ ] **Step 2: 删 variant-surface 的 border（line 41）**

old:
```css
.leadero-root .variant-surface {
  cursor: pointer;
  border: 1px solid var(--fill-quarternary);
  border-radius: var(--radius-md);
```
new:
```css
.leadero-root .variant-surface {
  cursor: pointer;
  border: none;
  border-radius: var(--radius-md);
```

- [ ] **Step 3: 删 variant-surface-light 的 border（line 59）**

old:
```css
.leadero-root .variant-surface-light {
  cursor: pointer;
  border: 1px solid var(--fill-quinary);
  border-radius: var(--radius-md);
```
new:
```css
.leadero-root .variant-surface-light {
  cursor: pointer;
  border: none;
  border-radius: var(--radius-md);
```

- [ ] **Step 4: 验证 after + scope 检查**

```bash
node scripts/verify-no-border.cjs ".leadero-root .variant-surface"        # 期望: NO_BORDER
node scripts/verify-no-border.cjs ".leadero-root .variant-surface-light"  # 期望: NO_BORDER
node scripts/check-css-scope.cjs                                          # 期望: 通过
```

- [ ] **Step 5: commit**

```bash
git add addon/content/chat/react/leadero-shared.css
git commit -m "💄 style(shared): variant-surface 删 border，保留底色（边界消融 Task 2）

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

### Task 3: variant-outline 删 border + outline.danger 改红实心

`variant-outline` 是描边 + 透明底（典型几何边界按钮）。删 border，保留 transparent + hover 显底色（变成 ghost 风）。`outline.danger` 是红描边，改为红实心（danger 用实心比描边更醒目）。

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css:75-91, 326-340`

- [ ] **Step 1: 验证 before**

```bash
node scripts/verify-no-border.cjs ".leadero-root .variant-outline"               # 期望: HAS_BORDER
node scripts/verify-no-border.cjs ".leadero-root .variant-outline.danger"        # 期望: HAS_BORDER
```

- [ ] **Step 2: 删 variant-outline 主规则 border（line 77）**

old:
```css
.leadero-root .variant-outline {
  cursor: pointer;
  border: 1px solid var(--fill-quarternary);
  border-radius: var(--radius-md);
```
new:
```css
.leadero-root .variant-outline {
  cursor: pointer;
  border: none;
  border-radius: var(--radius-md);
```

注：`:hover`（line 89）/`:active`（line 90）只改 `background-color`，不涉及 border，无需改动——这正是消融后希望的"hover 显底色"反馈。

- [ ] **Step 3: outline.danger 改红实心（line 327-340）**

old:
```css
.leadero-root .variant-outline.danger {
  color: var(--accent-red);
  border-color: var(--accent-red-ring);
}
.leadero-root .variant-outline.danger:hover {
  background: var(--accent-red-bg);
  border-color: var(--accent-red);
  color: var(--accent-red);
}
.leadero-root .variant-outline.danger:disabled {
  background: var(--fill-quinary);
  border-color: var(--fill-quinary);
  color: var(--fill-tertiary);
  filter: none;
```
new:
```css
.leadero-root .variant-outline.danger {
  background-color: var(--accent-red);
  color: var(--text-on-accent);
}
.leadero-root .variant-outline.danger:hover {
  filter: brightness(1.1);
  background-color: var(--accent-red);
  color: var(--text-on-accent);
}
.leadero-root .variant-outline.danger:disabled {
  background: var(--fill-quinary);
  color: var(--fill-tertiary);
  filter: none;
```

设计说明：`outline.danger` 原是"红描边"（温和危险提示）。消融后改"红实心"——danger 操作（删除等）用实心更有效，且与 `variant-solid-red` 视觉一致。`border-color` 引用全部删除，`:hover` 改 `filter: brightness`（与 solid-red 一致）。

- [ ] **Step 4: 验证 after + scope 检查**

```bash
node scripts/verify-no-border.cjs ".leadero-root .variant-outline"          # 期望: NO_BORDER
node scripts/verify-no-border.cjs ".leadero-root .variant-outline.danger"   # 期望: NO_BORDER
node scripts/check-css-scope.cjs                                            # 期望: 通过
```

- [ ] **Step 5: commit**

```bash
git add addon/content/chat/react/leadero-shared.css
git commit -m "💄 style(shared): variant-outline 删 border 变 ghost 风；outline.danger 改红实心（边界消融 Task 3）

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

### Task 4: variant-subtle 清理透明 border 占位（反模式 C）

`variant-subtle` 用 `border: 1px solid transparent`（透明占位，反模式 C）。改 `border: none`。视觉无变化（本来透明），但消除 transparent border 占位模式。

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css:93-109`

- [ ] **Step 1: 验证 before**

```bash
node scripts/verify-no-border.cjs ".leadero-root .variant-subtle"   # 期望: HAS_BORDER
```

- [ ] **Step 2: 改 variant-subtle 的 border（line 95）**

old:
```css
.leadero-root .variant-subtle {
  cursor: pointer;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
```
new:
```css
.leadero-root .variant-subtle {
  cursor: pointer;
  border: none;
  border-radius: var(--radius-md);
```

- [ ] **Step 3: 验证 after + scope 检查**

```bash
node scripts/verify-no-border.cjs ".leadero-root .variant-subtle"   # 期望: NO_BORDER
node scripts/check-css-scope.cjs                                    # 期望: 通过
```

- [ ] **Step 4: commit**

```bash
git add addon/content/chat/react/leadero-shared.css
git commit -m "💄 style(shared): variant-subtle 清理透明 border 占位（边界消融 Task 4）

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

### Task 5: leadero-stat-card 去三件套 + border-left

`stat-card` 当前是 `bg + border + radius-lg + shadow-sm`（三件套）；`.primary` 用 `border-left` 编码强调（反模式 A）；`:hover` 用 `box-shadow`（反模式 C 变体）。消融：普通卡去 bg/border/shadow/radius，靠 padding + 排版组织；`.primary` 保留 accent tint（强调用底色，不用左色条）。

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css:445-464`

- [ ] **Step 1: 验证 before**

```bash
node scripts/verify-no-border.cjs ".leadero-root .leadero-stat-card"          # 期望: HAS_BORDER
node scripts/verify-no-border.cjs ".leadero-root .leadero-stat-card.primary"  # 期望: HAS_BORDER（border-left）
```

- [ ] **Step 2: 改 stat-card 主规则（line 445-455）**

old:
```css
.leadero-root .leadero-stat-card {
  background: var(--material-sidepane);
  border: 1px solid var(--fill-quinary);
  border-radius: var(--radius-lg);
  padding: var(--space-5);
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  transition: box-shadow var(--transition-fast);
}
```
new:
```css
.leadero-root .leadero-stat-card {
  background: transparent;
  border: none;
  border-radius: 0;
  padding: var(--space-3) 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  transition: background-color var(--transition-fast);
}
```

设计说明：去 bg/border/shadow/radius，padding 改上下（`space-3 0`），让多个 stat-card 靠垂直 padding + gap 区分，不靠容器。

- [ ] **Step 3: 改 stat-card.primary（line 457-460）—— border-left → 保留 tint**

old:
```css
.leadero-root .leadero-stat-card.primary {
  border-left: 3px solid var(--accent-blue);
  background: var(--accent-blue-bg);
}
```
new:
```css
.leadero-root .leadero-stat-card.primary {
  background: var(--accent-blue-bg);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
}
```

设计说明：删 `border-left`（反模式 A），保留 `accent-blue-bg` tint（强调用底色）。tint 需要内边距和圆角成形，故加回 padding + radius（这里 radius 是 tint 容器成形，不是几何边界卡）。

- [ ] **Step 4: 改 stat-card:hover（line 462-464）—— shadow → 底色**

old:
```css
.leadero-root .leadero-stat-card:hover {
  box-shadow: var(--shadow-md);
}
```
new:
```css
.leadero-root .leadero-stat-card:hover {
  background-color: var(--fill-senary);
}
```

设计说明：hover 从加阴影改为显底色（与状态反馈语言一致）。

- [ ] **Step 5: 验证 after + scope 检查**

```bash
node scripts/verify-no-border.cjs ".leadero-root .leadero-stat-card"          # 期望: NO_BORDER
node scripts/verify-no-border.cjs ".leadero-root .leadero-stat-card.primary"  # 期望: NO_BORDER
node scripts/check-css-scope.cjs                                              # 期望: 通过
```

- [ ] **Step 6: commit**

```bash
git add addon/content/chat/react/leadero-shared.css
git commit -m "💄 style(shared): stat-card 去三件套，primary 删 border-left 改 tint（边界消融 Task 5）

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

### Task 6: leadero-pagination 删 border + active 删 border-color

`pagination button` 是描边按钮；`.active` 用 `border-color` 编码选中（反模式 C）。消融：删 border，active 改纯底色。

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css:497-518`

- [ ] **Step 1: 验证 before**

```bash
node scripts/verify-no-border.cjs ".leadero-root .leadero-pagination button"         # 期望: HAS_BORDER
node scripts/verify-no-border.cjs ".leadero-root .leadero-pagination button.active"  # 期望: HAS_BORDER（border-color）
```

- [ ] **Step 2: 改 pagination button（line 497-506）**

old:
```css
.leadero-root .leadero-pagination button {
  padding: var(--space-1-5) var(--space-3);
  border: 1px solid var(--fill-quinary);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--fill-secondary);
  font-size: var(--text-base);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}
```
new:
```css
.leadero-root .leadero-pagination button {
  padding: var(--space-1-5) var(--space-3);
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--fill-secondary);
  font-size: var(--text-base);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);
}
```

- [ ] **Step 3: 改 pagination button.active（line 513-518）—— 删 border-color**

old:
```css
.leadero-root .leadero-pagination button.active {
  background: var(--accent-blue-bg);
  color: var(--accent-blue);
  border-color: var(--accent-blue-medium);
  font-weight: 500;
}
```
new:
```css
.leadero-root .leadero-pagination button.active {
  background: var(--accent-blue-bg);
  color: var(--accent-blue);
  font-weight: 500;
}
```

- [ ] **Step 4: 验证 after + scope 检查**

```bash
node scripts/verify-no-border.cjs ".leadero-root .leadero-pagination button"         # 期望: NO_BORDER
node scripts/verify-no-border.cjs ".leadero-root .leadero-pagination button.active"  # 期望: NO_BORDER
node scripts/check-css-scope.cjs                                                     # 期望: 通过
```

- [ ] **Step 5: commit**

```bash
git add addon/content/chat/react/leadero-shared.css
git commit -m "💄 style(shared): pagination 删 border，active 删 border-color 改纯底色（边界消融 Task 6）

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

### Task 7: leadero-error-banner 删 border

`error-banner` 当前 `bg + border: 1px solid color-error + radius`（强调提示卡）。属强调操作卡，保留 bg + color + radius，但 border 冗余（color-error 已编码错误语义）。

**Files:**
- Modify: `addon/content/chat/react/leadero-shared.css:424-434`

- [ ] **Step 1: 验证 before**

```bash
node scripts/verify-no-border.cjs ".leadero-root .leadero-error-banner"   # 期望: HAS_BORDER
```

- [ ] **Step 2: 删 error-banner 的 border（line 431）**

old:
```css
.leadero-root .leadero-error-banner {
  background: var(--fill-quinary);
  color: var(--color-error);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  font-size: var(--text-base);
  margin-bottom: var(--space-3);
  border: 1px solid var(--color-error);
  opacity: 0.9;
  transition: opacity var(--transition-normal);
}
```
new:
```css
.leadero-root .leadero-error-banner {
  background: var(--fill-quinary);
  color: var(--color-error);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  font-size: var(--text-base);
  margin-bottom: var(--space-3);
  opacity: 0.9;
  transition: opacity var(--transition-normal);
}
```

设计说明：保留 bg + color-error + radius（强调提示卡属 spec 5.3 例外），仅删冗余 border（错误语义已由 color-error 和 bg 承担）。

- [ ] **Step 3: 验证 after + scope 检查**

```bash
node scripts/verify-no-border.cjs ".leadero-root .leadero-error-banner"   # 期望: NO_BORDER
node scripts/check-css-scope.cjs                                          # 期望: 通过
```

- [ ] **Step 4: commit**

```bash
git add addon/content/chat/react/leadero-shared.css
git commit -m "💄 style(shared): error-banner 删冗余 border（边界消融 Task 7）

Co-Authored-By: z.ai <noreply@z.ai>"
```

---

### Task 8: 人工视觉验证 + 清理验证脚本

自动化验证只能确认"属性改了"，CSS 视觉效果必须人工确认。

- [ ] **Step 1: 完整构建（确保 CSS 进入构建产物）**

```bash
node scripts/check-css-scope.cjs   # scope 检查
npm run lint                       # prettier + eslint（确认无格式/lint 错）
```

期望：两项都通过。

- [ ] **Step 2: 启动 Zotero 加载插件，视觉验证以下按钮/组件**

启动方式：`npm run dev`（zotero-plugin serve）或按项目惯例重启 Zotero。

逐项确认视觉无回归（按钮形态从描边/三件套变为底色分级，但功能/可点击性不变）：

1. **实心按钮**（Task 1）：发送按钮（send-btn 用 `.send-btn` 非此体系，但 `variant-solid` 按钮在 Import/Confirm 等处）—— 蓝实心，无描边
2. **variant-surface 按钮**（Task 2）：`RunErrorDisplay.tsx:55` 的错误按钮 —— 灰底，无描边
3. **variant-outline 按钮**（Task 3）：搜索全应用 `variant="outline"` 使用处（如 retry/cancel 按钮所在面板）—— 透明，hover 显灰底
4. **outline.danger 按钮**（Task 3）：删除类按钮 —— 红实心（原红描边）
5. **stat-card**（Task 5）：Usage 面板统计卡 —— 无边框无阴影，数字直接落背景；primary 卡有淡蓝 tint
6. **pagination**（Task 6）：分页按钮 —— 无描边，active 页有蓝 tint 无蓝边
7. **error-banner**（Task 7）：错误横幅 —— 红字灰底，无边框

如果某处视觉异常（如按钮完全看不见、点击区消失），回查对应 task。

- [ ] **Step 3: 清理临时验证脚本**

```bash
rm scripts/verify-no-border.cjs
git add -A
git commit -m "🔧 chore: 移除临时验证脚本 verify-no-border.cjs（边界消融 Task 8）

Co-Authored-By: z.ai <noreply@z.ai>"
```

- [ ] **Step 4: 最终确认**

确认所有 commit 已落，工作树干净：

```bash
git log --oneline -8   # 看到 Task 1-7 的 7 个 style commit + Task 8 的 chore commit
git status             # 期望: nothing to commit, working tree clean
```

---

## 自审清单

- **Spec 覆盖**：spec 4.5 表格中 6 类 variant class 处理，全部有对应 task（Task 1-4 覆盖 solid/solid-red/solid-green/surface/surface-light/outline/outline.danger/subtle；ghost 系列已达标不动，Task 8 Step 2 视觉确认）。stat-card / pagination / error-banner 属 shared.css 共享组件，Task 5-7 覆盖。
- **Placeholder 扫描**：每步含完整 CSS 块或完整命令，无 TBD/TODO。
- **类型一致性**：所有 selector 跨 task 引用一致（如 `.leadero-root .variant-solid` 全程同名）。
- **范围**：本 plan 仅 shared.css 一个文件 + 临时验证脚本，独立可测，可在不触碰 TSX 的前提下完整交付。
