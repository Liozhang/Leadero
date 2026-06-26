# Usage / Reading Tab 布局统一 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 统一 usage 窗口两个 tab（tokens / reading）的 CSS class 骨架与 flex 容器策略，修复 reading tab 的 Heatmap 间距 bug，补齐 header 描述，消除两套重复 class 定义。

**Architecture:** 纯 CSS 统一——合并 `.reading-*` 重复 class 到 `.usage-*`，新增 `.usage-tab-panel` 作为 reading 内容区的 flex 容器（与父级 `.usage-dashboard` 策略一致但不含 padding），bar 段统一走 `data-key` 机制。不抽 React 组件。

**Tech Stack:** TypeScript + React + CSS（变量驱动）+ FTL i18n（zotero-plugin-scaffold 自动生成 i10n.d.ts）

**Spec:** `docs/superpowers/specs/2026-06-26-usage-reading-layout-unify-design.md`

**Spec 修正：** i10n.d.ts 是 zotero-plugin-scaffold 从 FTL **自动生成**的（非手写），改 FTL 后必须跑 build 重新生成，不要手改 i10n.d.ts。

---

## File Structure

| 文件 | 责任 | 改动类型 |
|---|---|---|
| `addon/locale/zh-CN/addon.ftl` | 简中 locale | 新增 reading-desc |
| `addon/locale/zh-TW/addon.ftl` | 繁中 locale | 新增 reading-desc |
| `addon/locale/en-US/addon.ftl` | 英文 locale | 新增 reading-desc |
| `typings/i10n.d.ts` | locale key 类型联合 | **自动生成**（跑 build） |
| `src/locale-keys.generated.ts` | ALL_LOCALE_KEYS 数组 | **自动生成**（gen-locale-keys.cjs） |
| `addon/content/chat/react/leadero-usage.css` | usage 窗口样式 | 删重复 + 新增 2 条规则 |
| `src/react/components/Usage/ReadingTimeDashboard.tsx` | reading tab 组件 | class 改名 + 结构调整 |

---

## Task 1: 新增 reading-desc i18n 三层

**Files:**
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`
- Modify: `addon/locale/en-US/addon.ftl`
- Auto-generate: `typings/i10n.d.ts`
- Auto-generate: `src/locale-keys.generated.ts`

- [ ] **Step 1: zh-CN 新增 reading-desc**

在 `addon/locale/zh-CN/addon.ftl` 找到 `reading-heatmap-title` 行（约 line 2066），在其**前面**插入（保持与 `usage-desc` 同位区的语义聚合）：

```
reading-desc = 追踪你的阅读时长和阅读习惯
```

实际定位：找到 `usage-tab-reading = 阅读时间`（约 line 2058），在它后面加一个空行 + reading-desc，保持 reading-* 键聚合。

- [ ] **Step 2: zh-TW 新增 reading-desc**

在 `addon/locale/zh-TW/addon.ftl` 找到 `usage-tab-reading = 閱讀時間`（约 line 2057），在其后插入：

```
reading-desc = 追蹤你的閱讀時長和閱讀習慣
```

- [ ] **Step 3: en-US 新增 reading-desc**

在 `addon/locale/en-US/addon.ftl` 找到 `usage-tab-reading = Reading Time`（约 line 1265），在其后插入：

```
reading-desc = Track your reading time and habits
```

- [ ] **Step 4: 重新生成 i10n.d.ts 与 locale-keys.generated.ts**

Run:
```bash
npx zotero-plugin build --dev && node scripts/gen-locale-keys.cjs
```

Expected: 命令成功退出，无报错。这条命令会从 FTL 提取 key 到 `typings/i10n.d.ts`，再由 `gen-locale-keys.cjs` 生成 `src/locale-keys.generated.ts`。

- [ ] **Step 5: 验证 reading-desc 已进入生成产物**

Run:
```bash
grep -n "reading-desc" typings/i10n.d.ts src/locale-keys.generated.ts
```

Expected: 两个文件都出现 `reading-desc`，例如：
```
typings/i10n.d.ts:XXXX:  | 'reading-desc'
src/locale-keys.generated.ts:XXXX:  "reading-desc",
```

如果没出现 → 回到 Step 1-3 检查 FTL 格式（key 前后空行、等号两侧空格）。

- [ ] **Step 6: Commit**

```bash
git add addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl addon/locale/en-US/addon.ftl typings/i10n.d.ts src/locale-keys.generated.ts
git commit -m "✨ feat(i18n): add reading-desc locale key"
```

---

## Task 2: CSS 删除重复 + 新增规则

**Files:**
- Modify: `addon/content/chat/react/leadero-usage.css`

- [ ] **Step 1: 删除 `.reading-stats-grid`（与 `.usage-stats-grid` 完全重复）**

在 `leadero-usage.css` 找到（约 line 374-380）：

```css
/* ── Reading Stats Grid ── */
.leadero-root .reading-stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-6);
}
```

**整段删除**（含注释行）。reading tab 后续会改用 `.usage-stats-grid`。

- [ ] **Step 2: 删除 `.reading-bar-segment` 与 `.reading-bar-segment-full`**

找到（约 line 382-396）：

```css
/* ── Reading Bar Segment ── */
.leadero-root .reading-bar-segment {
  height: 100%;
  cursor: default;
  transition: opacity var(--transition-fast);
}

.leadero-root .reading-bar-segment-full {
  width: 100%;
  background: var(--usage-reading-bar);
}

.leadero-root .reading-bar-segment:hover {
  opacity: 0.75;
}
```

**整段删除**（含注释行）。reading bar 后续改用 `.usage-bar-segment[data-key="reading"]`。

- [ ] **Step 3: 新增 `.usage-tab-panel`（reading 内容区 flex 容器）**

在 `.usage-dashboard` 规则块之后（约 line 22 后）插入：

```css
/* ── Tab Content Panel (shared flex container for tab sub-views) ── */
.leadero-root .usage-tab-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}
```

注意：**不要**加 `padding`——padding 由父级 `.usage-dashboard` 提供，避免双层 padding。

- [ ] **Step 4: 新增 `.usage-bar-segment[data-key="reading"]` 规则**

在现有 data-key 规则块尾部（约 line 344 后，紧跟 `[data-key="cache"]` 规则）追加：

```css
.leadero-root .usage-bar-segment[data-key="reading"] {
  background: var(--usage-reading-bar);
}
```

`--usage-reading-bar` 已定义于 `leadero-tokens.css:249`（`#2e6b5b`），无需新增变量。

- [ ] **Step 5: 确认无残留 reading-* class 引用**

Run:
```bash
grep -rn "reading-stats-grid\|reading-bar-segment" addon/content/ src/
```

Expected: **无输出**（CSS 已删，TSX 还没改也不应再出现旧 class——此步是保险检查；Task 3 会改 TSX）。

如果 CSS 文件内还有残留 → 回到 Step 1-2 确认删除完整。

- [ ] **Step 6: Commit**

```bash
git add addon/content/chat/react/leadero-usage.css
git commit -m "♻️ refactor(usage): merge reading-* css into usage-* and add tab-panel"
```

---

## Task 3: ReadingTimeDashboard.tsx 统一布局

**Files:**
- Modify: `src/react/components/Usage/ReadingTimeDashboard.tsx`

- [ ] **Step 1: 根 div 加 `.usage-tab-panel` className**

找到 `ReadingTimeDashboard` 组件的 return 语句（约 line 119-120）：

```jsx
  return (
    <div style={{ '--usage-heatmap-color': colorObj.color } as React.CSSProperties}>
```

改为：

```jsx
  return (
    <div className="usage-tab-panel" style={{ '--usage-heatmap-color': colorObj.color } as React.CSSProperties}>
```

这是修复 Heatmap 间距 bug 的核心——根 div 成为 flex 容器，子元素自动获得 `var(--space-6)` gap。

- [ ] **Step 2: content-header 补描述段落**

找到（约 line 132-134）：

```jsx
          <div className="usage-content-header">
            <h2>{getString('usage-tab-reading')}</h2>
          </div>
```

改为：

```jsx
          <div className="usage-content-header">
            <h2>{getString('usage-tab-reading')}</h2>
            <p>{getString('reading-desc')}</p>
          </div>
```

- [ ] **Step 3: ReadingStatsCards 用 `.usage-stats-grid`**

找到 `ReadingStatsCards` 组件内（约 line 186）：

```jsx
    <div className="reading-stats-grid">
```

改为：

```jsx
    <div className="usage-stats-grid">
```

- [ ] **Step 4: ReadingBreakdown 移除裸 `.usage-breakdown` 包裹 + 改 bar 段**

找到 `ReadingBreakdown` 组件 return（约 line 225-272），有两处改动：

**改动 4a — 外层包裹改为 Fragment**：

旧（约 line 225-227）：
```jsx
  return (
    <div className="usage-breakdown">
      <div className="usage-breakdown-toolbar">
```

新：
```jsx
  return (
    <>
      <div className="usage-breakdown-toolbar">
```

对应闭合标签也要改。找到组件末尾（约 line 279-281）：
```jsx
      )}
    </div>
  );
});
```

改为：
```jsx
      )}
    </>
  );
});
```

**改动 4b — bar 段 class 与 data-key**：

找到（约 line 268-272）：
```jsx
                  <div
                    className="reading-bar-segment reading-bar-segment-full"
                  />
```

改为：
```jsx
                  <div
                    className="usage-bar-segment"
                    data-key="reading"
                    style={{ width: '100%' }}
                  />
```

- [ ] **Step 5: tsc 类型检查**

Run:
```bash
npx tsc --noEmit
```

Expected: 无报错退出。如果报 `'reading-desc'` 不在类型联合中 → Task 1 的 i10n.d.ts 未重新生成，回到 Task 1 Step 4。

- [ ] **Step 6: lint 检查**

Run:
```bash
npm run lint
```

Expected: 无 error。prettier/eslint 通过。如果有格式问题，跑 `npm run lint:fix` 修复后重跑。

- [ ] **Step 7: 确认无残留旧 class**

Run:
```bash
grep -rn "reading-stats-grid\|reading-bar-segment\|usage-breakdown\"" src/react/components/Usage/
```

Expected: **无输出**（所有旧引用已清除）。

- [ ] **Step 8: Commit**

```bash
git add src/react/components/Usage/ReadingTimeDashboard.tsx
git commit -m "♻️ refactor(reading): unify layout with usage-tab-panel and shared classes"
```

---

## Task 4: 最终验证

**Files:** 无代码改动，纯验证

- [ ] **Step 1: 完整构建**

Run:
```bash
npm run build
```

Expected: 全链路通过（check-css-scope → build-continents → zotero-plugin build → gen-locale-keys → tsc → katex → webpack → fix-console → mermaid）。

如果失败 → 根据报错回溯对应 Task。

- [ ] **Step 2: 视觉验证 — reading tab**

在 Zotero 中打开 usage 窗口（菜单或快捷键），切到 **Reading Time** tab，确认：

1. **Heatmap 下方与 range 按钮组（7d/30d/all）之间有可见间距**（约 var(--space-6)）—— 这是本次修复的核心 bug
2. stats cards（总计/今日/次数/连续）正常渲染，grid 布局对齐
3. bar 行保持**绿色**（`--usage-reading-bar`），单色满宽
4. header 显示标题 "阅读时间" + 描述 "追踪你的阅读时长和阅读习惯"
5. breakdown toolbar（item/collection）与 bar 行之间间距正常

- [ ] **Step 3: 视觉验证 — tokens tab 无回归**

切到 **Token Usage** tab，确认：

1. stats cards（input/output/cache/calls）正常
2. bar 行多色分段（input/output/cache）颜色未变
3. summary bar 和 legend 仍正常显示
4. heatmap 颜色与 range 切换正常

- [ ] **Step 4: 视觉验证 — profile tab 无回归**

切到 **Profile** tab，确认 radar chart 与详情区无视觉变化（本次未改动 profile 相关代码，理论上无影响）。

- [ ] **Step 5: i18n 切换验证**

切换 Zotero 语言（简中 / 繁中 / 英文），重新打开 usage 窗口的 reading tab，确认 reading-desc 三语言均正常显示，无裸 id（`reading-desc` 字符串直接显示说明 locale 未命中）。

- [ ] **Step 6: 最终状态确认**

Run:
```bash
git log --oneline -5
git status
```

Expected:
- 最近 3 个 commit 是本次三个 Task 的 commit
- 工作区干净（或只剩与本次无关的预存改动）

---

## Self-Review 结果

**Spec 覆盖：**
- ✅ 修复 Heatmap 间距 bug → Task 3 Step 1
- ✅ 合并 `.reading-stats-grid` → Task 2 Step 1 + Task 3 Step 3
- ✅ 合并 `.reading-bar-segment` → Task 2 Step 2 + Task 3 Step 4b
- ✅ 新增 `.usage-tab-panel` → Task 2 Step 3 + Task 3 Step 1
- ✅ 新增 `[data-key="reading"]` → Task 2 Step 4 + Task 3 Step 4b
- ✅ 移除裸 `.usage-breakdown` div → Task 3 Step 4a
- ✅ 补 content-header 描述 → Task 1（i18n）+ Task 3 Step 2
- ✅ Bridge LOCALE_KEYS 自动同步 → 由 ALL_LOCALE_KEYS 自动生成，无需手动改（Task 1 Step 4 的 gen-locale-keys 覆盖）

**类型一致性：** `reading-desc` 在 Task 1 进入 i10n.d.ts，Task 3 Step 2 用 `getString('reading-desc')` 引用，key 名一致。

**无占位符：** 所有 step 含完整代码块或准确命令。
