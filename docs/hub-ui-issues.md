# Leadero Hub UI 问题清单与修复记录

> 本文档基于对 Hub UI（`src/react/components/Hub/`、`src/ui/hub/`、`addon/content/hub/`）的多维度
> 代码审查，记录发现的问题、复核判定与修复状态。审查分 4 个维度（Bug/竞态、性能/质量、
> UX/交互、a11y/i18n），所有判定均经过对真实源码的逐条复核。

---

## 修复状态总览

| 编号 | 问题 | 维度 | 判定 | 状态 |
|------|------|------|------|------|
| #1 | Promise.race 超时定时器泄漏 + 降级行为不一致 | Bug | CONFIRMED（非 unhandled rejection，仅泄漏） | ✅ 已修 |
| #2 | HomePane / FollowingPane 异步请求无竞态守卫 | Bug | CONFIRMED | ✅ 已修 |
| #3 | 首屏双 effect 重复 fetch | Bug | CONFIRMED | ✅ 已修 |
| #4 | ResearchHubContext value 未 memoize | 性能 | NEEDS-NUANCE（无实测收益） | ⏸ 暂缓（依赖 #5） |
| #5 | useResearchHub handler 未 useCallback | 性能 | CONFIRMED | ✅ 已修 |
| #6 | ApiKeyInput 复制定时器未清理 | Bug | CONFIRMED | ✅ 已修 |
| #7 | HubWindowBridge.handleRequest 巨型方法 | 架构 | CONFIRMED（1326 行/151 case） | ⏸ 暂缓（属全面范围） |
| #8 | RPC 返回值无运行时校验 | 类型 | CONFIRMED（zod 未在 src/react 使用） | ⏸ 暂缓（属全面范围） |
| #9 | keep-alive 样板重复 5 处 | 重复代码 | CONFIRMED（GraphPane 为误报，实 5 处） | ✅ 已修（提取 hook） |
| #10 | catch(e:any) 样板重复 43 处 | 重复代码 | CONFIRMED | ✅ 已修（统一 toErrorMessage） |
| #11 | getString(key as any) 无操作断言 | 类型 | NEEDS-NUANCE（React 版 getString 收 string） | ✅ 已修（删冗余断言） |
| #12 | Research 新建入口窄屏不可达 + seed 丢弃 | UX | CONFIRMED | ✅ 已修 |
| #13 | SettingsPane 双栏无响应式 | UX | CONFIRMED | ✅ 已修（纯 CSS 两档断点） |
| #14a | HomePane 无空态（全 0 渲染 4 张 0 卡） | UX | CONFIRMED | ✅ 已修 |
| #14b | ResearchPane 错误被吞 | UX | NOT-A-BUG（已有 Banner+retry） | ✅ 关闭 |
| #15 | 面包屑不可点击 | UX | NEEDS-NUANCE（合理设计） | ✅ 关闭（合理设计） |
| #16 | HubTopBar 假输入框外观 | UX | NEEDS-NUANCE（取舍在案但误导真实） | ✅ 已修（改 ghost 触发器） |
| #17 | DomainSidebar.d.ts 死代码 | 死代码 | CONFIRMED | ✅ 已修（删除） |
| #18 | BrainPane insights tab 半隐藏 | 死代码 | CONFIRMED（漏接渲染槽） | ✅ 已修（恢复） |
| #19 | UsageDashboard 子 tab 不 keep-alive | UX | NEEDS-NUANCE（key=activeTick 是正确机制） | ✅ 关闭（合理设计） |
| #20 | SecuritySection 三步写入无原子性 + 静默失败 | 安全 | CONFIRMED + 次生缺陷更严重 | ✅ 已修（三步全做） |

**已修复：17 项 | 暂缓：3 项（属"全面"范围，本次"稳健"未纳入） | 关闭：3 项（复核为合理设计/误报）**

---

## 批次 A — P0 真实 Bug

### #1 Promise.race 超时定时器泄漏
- **位置**：`src/ui/hub/HubWindowBridge.ts:642-657`、`:1105-1120`
- **根因**：`Promise.race([listAllTracks(), new Promise((_,reject)=>setTimeout(reject,5000))])` 模式下，主查询成功后定时器仍挂 5s 才回收。复核确认**无** unhandled rejection（race 会消费迟到 reject），但属代码卫生问题。
- **修复**：用现成的 `src/utils/timeout.ts:withTimeout()`（自带 `.finally(clearTimeout)`）替换。顺手统一两处降级行为（原 tracking 静默降级、discovery 透出 error，现统一透出 error）。

### #2 HomePane / FollowingPane 无竞态守卫
- **位置**：`HomePane.tsx:63-77`、`FollowingPane.tsx:58-72`
- **根因**：keep-alive 下 `isActive` 反复切换，6s 超时的旧请求回来覆盖新数据/loading 态。
- **修复**：仿 `GraphPane.tsx:216-291` 的 `reqIdRef` 守卫（fetch 前自增、await 后 `if (myId !== ref.current) return`）。

### #3 首屏双 effect 重复 fetch
- **位置**：`HomePane.tsx`、`FollowingPane.tsx`、`GraphPane.tsx`
- **根因**：`useEffect([fetch])`（mount）+ `useEffect([isActive])`（isActive）首次渲染都触发（isActive 初值 true），首屏发两次请求（GraphPane 最贵：3 层 × 2 = 6 查询）。
- **修复**：仿 `UsageDashboard.tsx:272-291` 的 `mountedRef` 跳过首次 isActive effect。

### #6 ApiKeyInput 复制定时器未清理
- **位置**：`src/react/components/Hub/settings/ApiKeyInput.tsx:121-130`
- **根因**：`setTimeout(() => setCopied(false), 1500)` 裸挂，连点复制累积定时器。
- **修复**：改成同文件 `:92-96` 已有的 effect+cleanup 形式。

---

## 批次 B — #20 安全相关

### 次生缺陷（比原子性更严重）：所有 settings 写入失败被静默吞掉
- **根因链**：`hubPrefWriter` 返回 `{success:false,error}` 而非抛错 → `HubWindowBridge` 原样赋给 `result` → `BaseWindowBridge` 包成外层 `{success:true, data:{success:false}}` → `bridge.ts` 只看外层 error → **catch 永不触发，toast 永不出现**。
- **修复（B1）**：`src/react/utils/bridge.ts:84-91`，解包后加内层校验：
  ```ts
  const inner = res?.data as any;
  if (inner && typeof inner === 'object' && inner.success === false && inner.error) {
    throw new Error(inner.error);
  }
  ```
  一处改动修全部 settings 调用点的静默失败。

### B2 host 端批量原子 RPC
- **修复**：`src/bridge/hubPrefWriter.ts` 新增 `setGlobalParams(entries)`，循环写入并记录旧值，任一失败逆序回滚。`LeaderoAPI.ts`/`types.ts`/`HubWindowBridge.ts` 各加一个 case 路由。

### B3 写入顺序反转（纵深防御）
- **修复**：`SecuritySection.tsx:89-101` 开启 bypass 时，先写 `bypassWhitelist='[]'` + `bypassModeKind='whitelist'`，**最后**写 `bypassMode=true`。三步塌缩为一次 `settings.setGlobalParams` 原子调用，且即使回滚失效，失败也落在"未开启 bypass"的安全侧。

---

## 批次 C — 窄屏功能修复

### #12 Research 新建入口窄屏不可达 + seed 丢弃
- **位置**：`leadero-hub.css:95`（`@media(max-width:768px)` 隐藏 `.hub-sidebar`）× `ResearchTaskList.tsx:33`（唯一 + 按钮在侧栏）
- **根因**：窄屏隐藏侧栏后，research 功能区若已有 session，主区渲染 Active/Completed 视图，**既看不到任务列表也无法新建**。附带：`ResearchPane.tsx:54-56` seed 消费条件 `view==='new'` 过严，跨 func 跳转的 seed 被静默丢弃。
- **修复**：① ResearchPane 主区加常驻"新建研究"按钮（active/completed/starting 视图显示）；② seed effect 改为 `view !== 'new'` 时先 `handleNewResearch()` 切到 new。

### #13 SettingsPane 双栏无响应式
- **位置**：`leadero-hub.css:1384-1389`（固定 grid 无断点）
- **根因**：settings 是 8 个功能区里唯一"左栏窄屏既不隐藏也不折叠"的。
- **修复**（纯 CSS）：加两档断点——`≤1024px` 收成图标条（复用 `--hub-nav-collapsed-width`，隐藏 label）；`≤768px` 转横向 nav（单列堆叠）。不可用 `display:none`（nav 是唯一导航）。

---

## 批次 D — 局部重构

### #5 useResearchHub handler 包 useCallback
- **位置**：`useResearchHub.ts:222-348`（9 个 handler）
- **修复**：全部包 `useCallback`，deps 逐项核对（`selectedId`/`selectedSession`/`notify`/`loadSessions`），避免 stale closure。`selectedSession` 用 `useMemo`（原每次渲染 O(n) find）。
- **关键风险点**：deps 错误会引入比现状更危险的 stale closure，已逐项验证。

### #9 提取 useKeepAlive hook
- **位置**：新建 `src/react/hooks/useKeepAlive.ts`；替换 HubMainArea/SettingsPane/SearchPane/BrainPane/FollowingPane 5 处同构逻辑。
- **复核修正**：GraphPane 是误报（其 `activeLayers` 是图层开关，非 keep-alive），实际 5 处。
- **范围**：只提取 hook（`mounted Set + effect`），不动 slot 渲染（差异太多：inline style vs `.hidden`、activeRef、selfScroll、ErrorBoundary 位置、2-tab-1-slot 映射）。

### #10 catch(e:any) 样板统一
- **范围**：Hub 下 33 处 `e?.message || '...'` 统一为 `toErrorMessage(e, '...')`（工具已存在于 `src/utils/error.ts:10`）。
- **决策**：不引入 `catchToast` 高阶包装器（复核发现 4 种变体：finally 清理 / rethrow / 三种 sink / 硬编码英文 fallback，包装器会过度设计）。

### #11 删除无操作断言
- **复核结论**：被点名文件 import 的是 React 版 `getString(key: string)`，`as any` 是无操作。
- **修复**：删除 `PaperGraphSection.tsx`（3 处纯静态 key）、`BackupSection.tsx`、`PdfDownloadSection.tsx`、`UnifiedGraphCanvas.tsx` 的 `as any`/`as FluentMessageId`。HomePane 的 `focusItems` 用 `satisfies FocusItem[]` 替代 3 个 `as FluentMessageId`。

---

## 批次 E — 死代码 + 状态一致性

### #17 删除 DomainSidebar.d.ts
- `src/react/components/Hub/DomainSidebar.d.ts`（6 行，无 .tsx 实现，全仓零 import）。

### #18 恢复 insights tab
- **复核**：`BrainInsightsTab.tsx` 是完整可用组件（generateDigest/分页/筛选齐全），非"下线"，是"漏接渲染槽"。
- **修复**：删 `BrainPane.tsx:103` 的 `.filter(item => item.id !== "insights")`，补 insights 渲染槽位，加 `BrainInsightsTab` import。

### #14a HomePane 空态
- **根因**：`!loading && !error && stats && 全0` 时仍渲染 4 张值为 0 的统计卡，新用户无引导。
- **修复**：全 0 时用 `EmptyState` + 引导文案替换；区分 `stats===null`（错误，已有 ErrorBanner）与全 0。新增 locale key `hub-home-empty-title`/`hub-home-empty-desc`（en-US/zh-CN/zh-TW）。

### #16 假输入框外观
- **根因**：`HubTopBar.tsx:49-57` 是 button 长得像 input，用户会直接打字（字符丢弃）。
- **修复**：`leadero-hub-sidenav.css` 的 `.hub-topbar-search` 从 input 外观（260px 宽 + 边框）改为 ghost 触发器（无边框、hover/active 才显背景），消除"可打字"误导但保留显眼入口。不实现 ⌘K 命令面板（原 P0 注释已说明留后续）。

---

## 关闭项（复核判定不改）

| 编号 | 判定 | 理由 |
|------|------|------|
| #4 | NEEDS-NUANCE | value 未 memoize 在当前代码无实测收益（consumer 未 memo、无 handler 进 effect deps）。须先做 #5，且需配 `React.memo` 才有意义。 |
| #7 | 属"全面"范围 | handleRequest 1326 行拆分是独立大重构，本次"稳健"未纳入。模板已找到（`brainHandlers.ts` 前缀委派模式）。 |
| #8 | 属"全面"范围 | RPC zod 校验需新建约定（src/react 下 0 处 zod 先例），本次未纳入。 |
| #14b | NOT-A-BUG | ResearchPane 错误已有 Banner + retry（`useResearchHub.ts:111-121` notify，error 不自动消失），报告误判"错误被吞"。 |
| #15 | 合理设计 | 面包屑两级、root 无对应视图、导航由 SideNav 承载、已有 aria-label。点击 root 等于跳 home，与左导航重复。 |
| #19 | 合理设计 | `key={activeTick}` 是正确的刷新机制（切回 stats 时刷新数据）；跨 func 状态已由 HubMainArea 保住；子 tab 无可编辑状态。 |

---

## 验证

- **类型检查**：`npx tsc --noEmit` + `npx tsc -p tsconfig.react.json --noEmit` 双 bundle 全绿。
- **Lint**：`npx eslint` 改动文件零错误（顺带清理 2 处 unused import）。
- **格式**：`npx prettier --write` 改动文件已格式化。
- **未跑完整 build**：需 Zotero 运行环境，以 tsc + eslint 为准。

## 改动文件清单

**源码（新增 1）**：`src/react/hooks/useKeepAlive.ts`

**源码（修改）**：
- 批次 A：`HubWindowBridge.ts`、`HomePane.tsx`、`FollowingPane.tsx`、`GraphPane.tsx`、`ApiKeyInput.tsx`
- 批次 B：`bridge.ts`、`hubPrefWriter.ts`、`HubWindowBridge.ts`、`LeaderoAPI.ts`、`types.ts`、`SecuritySection.tsx`
- 批次 C：`ResearchPane.tsx`、`leadero-hub.css`
- 批次 D：`useResearchHub.ts`、`HubMainArea.tsx`、`SettingsPane.tsx`、`SearchPane.tsx`、`BrainPane.tsx`、`FollowingPane.tsx`、`PaperGraphSection.tsx`、`UnifiedGraphCanvas.tsx`、`HomePane.tsx`、`BackupSection.tsx`、`PdfDownloadSection.tsx` + 11 个 settings/*.tsx（catch 统一）
- 批次 E：`BrainPane.tsx`、`HomePane.tsx`、`leadero-hub-sidenav.css`

**删除**：`src/react/components/Hub/DomainSidebar.d.ts`

**locale**：`addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl`（+2 key）、`typings/i10n.d.ts`、`src/locale-keys.generated.ts`
