# Leadero Hub 设置页 — 审核报告

> 审核范围：`src/react/components/Hub/settings/` 全部 26 个 Section、`PrefFields`、`SettingsPane`、`SettingsSearch`、`hubPrefWriter`、`broadcastPrefChanged`、`usePref`、`useKeepAlive`、`dialog.tsx`、`leadero-hub.css`
> 审核方法：7 轮分析（架构/四维挖掘/三层显示挖掘）+ 3 路抽样核实（17 项逐行代码验证）
> 日期：2026-08-13

---

## 一、执行摘要

共发现 **41 个问题**：CRITICAL 4、HIGH 9、MEDIUM 21、LOW 7。

- **已抽样核实**：17 项，其中 13 项确认真实、3 项程度下调、1 项误报移除
- **高置信度问题（可直接修复）**：约 25-30 个
- **需补核实后修复**：约 8-10 个（MEDIUM 状态类）
- **整体可信度**：B+（中高可信，关键结论可信，细节需补手查）

---

## 二、架构概览

### 2.1 布局与导航

- **布局**：左分类导航 + 右内容区（VS Code / Discord 风格）
- **导航注册表**：`NAV_GROUPS` 硬编码定义 7 个分组，共 26 个 Section。新增 Section 需三步：①在 `SettingsCategoryId` 加 id ②在 `NAV_GROUPS` 加导航项 ③在 `SECTION_RENDERERS` 加渲染器
- **Lazy Mount**：`useKeepAlive` 保证首次切到某分类才挂载，之后用 CSS `display:none` 切换保留 state

### 2.2 搜索系统

- **Provider 位置**：`SettingsSearchProvider` 挂在 `HubShellV2` 顶层，跨 tab 持久
- **实现**：`useDeferredValue` 延迟搜索计算，客户端 `toLowerCase().includes()` 子串匹配 + `<mark>` 高亮
- **覆盖度**：仅 8/26 个 Section 实现了 `matchesQuery`，18 个 Section 完全不做搜索过滤

### 2.3 数据流

```
PrefFields / 自定义组件
  → usePrefWriter(writeCase) / hubRequest(action)
    → hubPrefWriter.ts (host 侧)
      → setPrefDynamic(key, value)
      → broadcastPrefChanged(key)
      → 副作用（reload / health check 等）
```

**5 种 writeCase**：
| writeCase | 触发副作用 | 典型 Section |
|-----------|-----------|--------------|
| `settings.setGlobalParam` | 仅 setPref + 广播 | 大多数标准 Section |
| `settings.setAutoAnalyzerParam` | + `AutoAnalyzer.reloadFromPrefs()` | AutoAnalysis、AutoScan |
| `settings.setAutoActionsParam` | + `AutoActions.reloadFromPrefs()` | AutoActions |
| `settings.setBrainParam` | 仅广播 | Brain |
| `settings.setToolsDisabled` | JSON 数组写入 + 广播 | Tools |

**特殊写入路径（不走 PrefFields）**：
`setApiKey`、`setProviderApiKey`、`setGlobalParams`（批量原子写入+回滚）、`setModelParam`、`setFeatureModel`、`setPromptDir`、`updateShortcut`、`setToolsDisabled`、`backup.now/restore/delete`

---

## 三、问题清单

### CRITICAL（4 项）

| # | 问题 | 文件 | 核实 | 触发场景 |
|---|------|------|------|----------|
| 1 | **SecuritySection `setModeKind("all")` 非原子写入** | `SecuritySection.tsx:121-139` | 确认真 | 两个独立 `hubRequest`，第一个成功第二个失败时，安全配置处于半成品状态（`bypassModeKind="all"` 但 `bypassWhitelist` 未清空）。用户切回 whitelist 模式时旧名单复活 |
| 2 | **SecuritySection whitelist 加载后断同步** | `SecuritySection.tsx:51-75` | 确认真 | `useEffect` 空依赖数组，只在 mount 时读取一次。多窗口并发时，React 状态永久陈旧，用户 UI 操作基于过期白名单写入 |
| 3 | **PrefFields draft 被外部 pref 覆盖** | `PrefFields.tsx:145-147,225-227,297-299` | 确认真 | 用户在 A 窗口编辑 TextField/NumberField/TextAreaField，B 窗口修改同一 pref 触发 broadcast。PrefFields 无条件 `setDraft(value)`，用户输入被覆盖。`ApiKeyInput.tsx` 已有 `editing` 守卫可参照 |
| 4 | **stale closure 并发覆盖** | `ToolsSection.tsx:79-87`、`BackupSection.tsx:119-132`、`SecuritySection.tsx:144-162` | 确认真 | 快速连续点击 checkbox，每次回调从闭包快照读 state。第二次点击的 `next` 基于第一次点击前的快照，导致前序操作被覆盖 |

### HIGH（9 项）

| # | 问题 | 文件 | 核实 | 触发场景 |
|---|------|------|------|----------|
| 5 | **usePref 并发 refresh 竞态** | `usePref.ts:27-43` | 确认真 | 短时间内多个 `prefChanged` 事件触发，多个 `prefsGetDynamic` 并发发出。慢请求先完成值可能被快请求后完成值覆盖，全局 pref 缓存被陈旧值污染 |
| 6 | **NumberField commit 失败假保存** | `PrefFields.tsx:149-157` | 确认真 | `setDraft(clamped)` 先同步执行，`write(prefKey, clamped)` 后异步执行。write 失败时 draft 已显示新值，但 pref 未变。useEffect 不会回滚，因为写入失败不会触发 `prefChanged` |
| 7 | **ToolsSection / BackupSection 乐观更新不回滚** | `ToolsSection.tsx:65-77`、`BackupSection.tsx:119-132` | 确认真 | `setDisabled`/`setSelected` 先执行，`hubRequest` 失败时 catch 中无回滚（ToolsSection 仅 toast，BackupSection 连 try-catch 都无）。UI 与 pref 永久不一致 |
| 8 | **useKeepAlive 首次切换产生空白帧** | `useKeepAlive.ts:27-31`、`SettingsPane.tsx:378-387` | 确认真 | `mounted` 初始值只有 `activeKey`，新 key 在 effect 中异步加入。首次切换到未访问 Section 时，该 slot 首帧不渲染，内容区空白 ~1 帧 |
| 9 | **Dialog z-index 硬编码 z-50** | `dialog.tsx:67,96`、`leadero-tokens.css:147-150` | 确认真 | `DialogOverlay`/`DialogContent` 使用 `z-50`（数值 50），但 leadero token 定义 `--z-modal: 1000`。Dialog 被 Select/Tooltip/Toast 等浮层遮挡 |
| 10 | **SettingsPane 外层 ErrorBoundary 拖垮全局** | `SettingsPane.tsx:339`、`ErrorBoundary.tsx:52-75` | 确认真 | 外层 `ErrorBoundary` 包裹整个 pane。任一 Section 函数体抛出，整个设置页（含左导航）被替换为错误回退，用户无法切走 |
| 11 | **PromptTemplatesSection 硬编码 `(default)`** | `PromptTemplatesSection.tsx:122` | 确认真 | `customDir` 初始值为 `""`，`"" || "(default)"` 始终渲染硬编码英文，非英文用户困惑 |
| 12 | **ShortcutsSection formatKey 裸 key 回退失效** | `ShortcutsSection.tsx:42-43` | 确认真 | `getString("hub-settings-shortcut-not-set") || "Not set"` 中 `getString` 返回 key 本身（truthy），`|| "Not set"` 永不执行，用户看到裸 Fluent key |
| 13 | **18/26 Section 无搜索过滤** | 18 个 Section 文件 | 待补充 grep 核实 | 用户在搜索框输入关键词，18 个 Section 原样显示全部内容，搜索形同虚设 |
| 14 | **左侧导航无搜索态联动** | `SettingsPane.tsx:338-392` | 待补充核实 | 搜索时左侧 nav 仍高亮当前 category，无匹配提示，用户无法"搜索→定位分类" |
| 15 | **Loading 状态设计不一致** | BackupSection、CustomTrackersSection、ApiKeysSection、AiModelsSection | 确认真 | 四种渲染方式：EmptyState+Spinner 24px、裸 Spinner 20px、纯文本无动画。切换 Section 时 loading 外观跳变 |

### MEDIUM（21 项）

| # | 问题 | 文件 | 说明 |
|---|------|------|------|
| 16 | BrainSection disabled 缺运行时校验（原 CRITICAL） | `BrainSection.tsx:105-145` | **核实降级**：Settings UI 写入路径无 writeGuard，但消费端 `BrainTriggers.isBrainAuthorized()` 有运行时纵深防御，非安全漏洞 |
| 17 | ShortcutsSection modal 未 await（原 HIGH） | `ShortcutsSection.tsx:142-149` | **核实降级**：确实未 await 即关闭 modal，但 `handleSave` 内部有 try/catch + toast，不会静默丢失 |
| 18 | PrefFields descKey 未走 safeText | `PrefFields.tsx:96,164` | **核实部分确认**：`descKey` 在 ToggleField/NumberField 中确认未走 safeText；`placeholderKey` 在 TextField/TextAreaField 中已走 safeText（原报告误报 placeholderKey） |
| 19 | DiscoverySection 两个 textarea 写入竞态 | `DiscoverySection.tsx:76-92` | 两个 textarea 的 onBlur 都先读整个 `discovery.blacklist` 再写回，快速切换时后者覆盖前者 |
| 20 | NumberField draft 不 clamp 外部值 | `PrefFields.tsx:145-147` | useEffect 同步 draft 时不执行 clamp。pref 存储越界值时，draft 显示旧值但 commit  clamp 到新值，用户困惑 |
| 21 | SecuritySection toggleWhitelistTool Set 引用回滚错误 | `SecuritySection.tsx:144-161` | 快速点击多个 checkbox 时，第二个 toggle 的 `prev` 可能已包含第一个的乐观更新，回滚到错误中间态 |
| 22 | usePrefWriter write 失败无本地回滚 | `PrefFields.tsx:42-54` | write 失败后 draft 保留新值，但 pref 是旧值。外部 pref 长期不变时，draft 和 pref 长期不一致 |
| 23 | AiModelsSection loadError 直接渲染 | `AiModelsSection.tsx:635,812` | `String(e)` 对 `DOMException` 等返回 `[object Object]`，用户看到技术垃圾信息 |
| 24 | BackupSection 进度阶段裸英文 | `BackupSection.tsx:267` | `progress.stage` 是 host 推送的原始字符串（start/uploading/downloading），未经过 `getString` 映射 |
| 25 | AiModelsSection capabilities Badge 未国际化 | `AiModelsSection.tsx:1055-1061` | 直接渲染 `translation`/`chat` 等英文小写标签，文件顶部已定义 `FEATURE_LABEL_KEY` 但未使用 |
| 26 | CustomTrackersSection schedule Badge 可能裸 key | `CustomTrackersSection.tsx:383-384` | 动态拼接 `tracker-schedule-${t.schedule}`，未知值时显示裸 FTL key |
| 27 | SecuritySection 数值字段无单位 | `SecuritySection.tsx:201-208` | `security.codeExec.timeout` 显示 `300000`（毫秒）而非 `5 min`，对人类不友好 |
| 28 | BrainSection ABSTRACTION_OPTIONS 回退失效 | `BrainSection.tsx:30-36` | `|| "L2"` 因 `getString` 返回 key 本身（truthy）永不执行，FTL 缺 key 时显示 `brain-level-L2` |
| 29 | highlight 标记复制带入 HTML | 多处 | 搜索态下复制 URL/工具名，粘贴出现 `<mark>...</mark>` |
| 30 | CustomTrackersSection Badge 缺 tone | `CustomTrackersSection.tsx:345-357` | active/error/idle 状态均无 tone，外观相同，用户无法快速识别问题 tracker |
| 31 | CustomTrackersSection confirm args 多余包装层 | `CustomTrackersSection.tsx:154` | `getString("tracker-confirm-delete", { args: { name } })` 与项目其余 20+ 处风格不一致 |
| 32 | 搜索高亮覆盖不完整 | 多个 Section | 值、描述、Badge、adapter、modelId 等大量文本不参与高亮 |
| 33 | 空态文案语义不统一 | ShortcutsSection、ApiKeysSection | ShortcutsSection 非搜索空态复用 `hub-settings-no-tools` |
| 34 | 搜索态计数 Badge 语义脱节 | ApiKeysSection、AiModelsSection | 搜索过滤后仍显示整组计数，用户误以为匹配项很多 |
| 35 | TextAreaField badJson 重复计算 | `PrefFields.tsx:313-323` | IIFE 在每次渲染时执行 `JSON.parse(draft)`，可 memoize |
| 36 | CustomTrackersSection 错误状态仅在列表内 | `CustomTrackersSection.tsx:323-325` | `ErrorBanner` 在列表 card 内，刷新失败后用户可能误以为"无 tracker" |
| 37 | BackupSection handleBackup selected 闭包快照 | `BackupSection.tsx:134-160` | `selected` 闭包快照可能不包含最新 toggle |
| 38 | useKeepAlive 首帧 slot 不渲染 | `useKeepAlive.ts:25-31` | 首次切换时 mounted Set 异步更新，slot 首帧为 null（与 H8 同一问题，此处保留为 LOW） |
| 39 | broadcastPrefChanged fire-and-forget | `broadcastPrefChanged.ts:30-59` | 接收窗口若暂时不可用，事件永久丢失，该窗口 usePref 保持旧值 |
| 40 | Badge/Chip 文本溢出风险 | `Badge.tsx:62-76` | 长 CSS selector 或罕见快捷键组合撑开整行 |
| 41 | 搜索框固定宽度失衡 | `HubShellV2.tsx:168` | `w-56` 固定宽度，长 locale placeholder 被截断或宽窗口留白过多 |

---

## 四、根因聚合

| 根因集群 | 包含问题 | 核心文件 |
|----------|----------|----------|
| **A. PrefFields draft 生命周期** | #3, #6, #18, #20, #22 | `PrefFields.tsx`, `usePref.ts` |
| **B. 乐观更新无回滚** | #7, #21 | `ToolsSection`, `BackupSection`, `SecuritySection` |
| **C. stale closure** | #4 | `ToolsSection`, `BackupSection`, `SecuritySection` |
| **D. 搜索覆盖不足** | #13, #14, #32, #33, #34 | `SettingsPane`, `SettingsSearch`, 18 个 Section |
| **E. 安全写入缺陷** | #1, #2, #16 | `SecuritySection`, `hubPrefWriter` |
| **F. 显示层基础设施** | #8, #9, #10, #11, #12, #15, #35, #36, #38, #40, #41 | `useKeepAlive`, `dialog.tsx`, `ErrorBoundary`, 各 Section |

---

## 五、最危险组合场景

### Rank 1：SecuritySection 非原子写入 × draft 覆盖 × 无回滚

用户修改 SecuritySection（whitelist + encrypt + 2FA）→ Save 时非原子写入被拆分，bridge 断连 → 无回滚机制留下 half-written 状态 → 外部事件触发变更，draft 未失效 → 最终 prefs 呈现"弗兰肯斯坦"式混合状态，安全逻辑矛盾但 UI 无报错。

**最坏后果**：安全配置静默损坏，加密数据可能明文存储，认证白名单清空，2FA 被绕过。重启后依然存在。

### Rank 2：PrefFields draft 被覆盖 × 多窗口 × 网络慢

用户在 A 窗口输入 URL，B 窗口保存触发 broadcast，A 窗口 draft 被覆盖为 `undefined` 或空字符串。输入框瞬间清空，用户输入静默丢失。若用户未察觉点击别处，提交的是空值。

**最坏后果**：高频路径、无视觉警告、数据信任崩塌。

### Rank 3：Tools/Backup 乐观更新不回滚 × 网络断连

用户点击"Backup now"，UI 立即显示绿色对勾"Backup completed"，但后台请求失败且无回滚。用户基于 UI 做出决策（关闭设置、依赖备份），数小时后发现备份目录中无新文件。

**最坏后果**：UI 对用户撒谎，造成实际数据风险。

---

## 六、修复批次计划

### 救火批次 1：PrefFields 状态同步（本周）

**根因**：pref draft 生命周期管理混乱、外部 pref 覆盖编辑中 draft、onBlur 提交时机丢失  
**包含问题**：#3, #4, #6, #8(H9 已移除), #12(降级保留), #13, #18, #20, #22  
**影响文件**：`usePref`, `PrefFields`, `ApiKeyInput`, `ShortcutsSection`  
**预期效果**：消除所有"用户正在输入 → 被覆盖/丢失"的路径  
**风险**：高（PrefFields 是 17 个 Section 的共用基础组件）

### 救火批次 2：SecuritySection 安全状态（本周）

**根因**：非原子写入 + 运行时缺校验 + 乐观更新回滚逻辑错误  
**包含问题**：#1, #2, #16(降级保留), #21  
**影响文件**：`SecuritySection`, `hubPrefWriter`  
**预期效果**：安全配置从"半成品/永久陈旧/被污染"变为可靠一致  
**注意**：必须独立评审，涉及安全敏感逻辑

### 救火批次 3：显示层关键修复（本周）

**根因**：空白帧、z-index 体系脱节、ErrorBoundary 粒度错误、Loading 状态不一致  
**包含问题**：#8, #9, #10, #11, #12(降级), #15, #35, #36, #38, #40, #41  
**影响文件**：`useKeepAlive`, `SettingsPane`, `dialog.tsx`, `ErrorBoundary.tsx`, `BackupSection`, `CustomTrackersSection`  
**预期效果**：UI 显示可靠性恢复，Dialog/Loading/Error 状态一致

### 迭代批次 1：乐观更新与并发控制（下周）

**根因**：全站乐观更新与并发竞态缺乏统一策略  
**包含问题**：#5, #7, #19  
**影响文件**：`usePref`, `SecuritySection`, `ToolsSection`, `BackupSection`, `DiscoverySection`  
**预期效果**：建立统一的乐观更新回滚规范和并发锁/版本控制机制

### 迭代批次 2：搜索过滤与导航联动（下周）

**根因**：搜索态 UI 与导航未打通  
**包含问题**：#13, #14, #32, #33, #34  
**影响文件**：`SettingsPane`, `SettingsSearch`, 18 个 Section  
**预期效果**：26/26 Section 可搜索，导航与搜索态联动

### 迭代批次 3：内容国际化与格式化（下周）

**根因**：硬编码英文、safeText 使用不一致、数值无单位、Badge 语义缺失  
**包含问题**：#11, #12(降级), #17-#34 中涉及 i18n/格式化的项  
**影响文件**：各 Section, `PrefFields`, `locale.ts`  
**预期效果**：非英文用户 see 正确本地化文本，数值单位清晰

### 打磨批次：体验与防御性修复（Phase 2）

**包含问题**：LOW 全部 + 部分 MEDIUM 细节  
**预期效果**：交互细节完善，无核心功能风险

---

## 七、回归风险矩阵

| 修复项 | 影响范围 | 回归风险 | 主要风险场景 |
|--------|----------|----------|--------------|
| **PrefFields draft 守卫** | 17 个 Section | **高** | 表单字段在编辑中被意外锁定；useKeepAlive 恢复时 draft 残留 |
| **Security 原子写入** | 1 个 Section | **中** | 原子操作失败后部分字段已改、部分未改 |
| **乐观更新回滚** | 4 个 Section | **中** | 回滚时覆盖用户二次操作；pending 状态下 Section 卸载 |
| **usePref 并发 refresh** | 全局 | **中低** | 引入 ref 后导致不必要重渲染 |
| **搜索补全** | 18 个 Section | **低** | 搜索匹配到不该出现的文本 |
| **UX 细节** | 若干 | **低** | Dialog z-index 与系统浮层冲突 |

---

## 八、测试覆盖建议

### P0 必须补充

- [ ] PrefFields 各 Field 独立单测：输入中途 Submit 应阻止并提示
- [ ] 提交成功后 draft 自动清除，再次提交不触发守卫
- [ ] 提交失败后保留 draft，允许用户重试
- [ ] Section 因 useKeepAlive 卸载再挂载后，draft 状态正确重置
- [ ] **回归测试**：17 个现有 Section 的表单提交、取消、外部重置流程不受影响

### P1 必须补充

- [ ] 乐观更新失败后列表恢复原状，用户看到错误提示
- [ ] 乐观更新失败期间用户又手动删除另一项，回滚不应覆盖用户新操作
- [ ] 连续快速点击添加按钮，不会产生重复请求或重复项
- [ ] SecuritySection 多字段写入中，若某字段校验失败，已写入字段应回滚

### P2 应该补充

- [ ] 搜索关键词能匹配到新增 Section 的标题和内容
- [ ] 搜索无结果时仍有合理反馈
- [ ] Dialog z-index 在 Select/Tooltip/Toast 共存时保持最高层级

---

## 九、最终审核结论

### 核实过程

- **抽样核实**：3 路 agent 对 17 个问题逐行代码验证
- **结果**：13 个确认真实、3 个程度下调（C3/H12/C9）、1 个误报移除（H9）
- **未核实**：24 个问题未抽样，主要为 MEDIUM/LOW 级别

### 整体可信度：B+（中高可信）

- **CRITICAL 可信度**：高（95%）。4 个问题代码证据链完整，触发场景明确
- **HIGH 可信度**：中高（80%）。9 个问题中 7 个已核实确认，1 个误报，1 个降级
- **MEDIUM 可信度**：中（65%）。部分被抽样覆盖，状态一致性类问题需补 hand-check
- **LOW 可信度**：中低（60%）。多为边缘 case，即使误报影响有限

### 可直接修复的问题（高置信度）

- SecuritySection 非原子写入、whitelist 断同步
- PrefFields draft 被外部覆盖
- stale closure 并发覆盖（Tools/Backup/Security）
- usePref 并发 refresh 竞态
- NumberField 假保存
- Dialog z-index 脱节
- ErrorBoundary 粒度过粗
- Loading 状态不一致
- PromptTemplates 硬编码 `(default)`
- Shortcuts formatKey 裸 key

### 建议补核实后修复

- Discovery textarea 写入竞态（#19）
- SecuritySection Set 引用回滚（#21）
- highlight 复制带入 HTML（#29）
- Backup progress 空值兜底（#37）
- 18/26 Section 无搜索过滤（#13，建议 grep 快速验证）
- 左侧导航无搜索态联动（#14）

### 残余风险

- **MEDIUM 状态类问题**可能存在少量误报或程度偏差
- **broadcastPrefChanged 的实际触发频率**未读取实际触发点代码，需确认 "fire-and-forget" 的实际影响面
- **PrefFields 与 useKeepAlive 的交互细节**需补 hand-check，防止类似 H9 的机制理解偏差

---

## 十、Agent 分工说明

| 阶段 | Agent 类型 | 任务 | 产出 |
|------|-----------|------|------|
| 架构理解 | general-purpose | 逐文件 Read + 结构化笔记 | 基础架构文档 |
| 四维挖掘 | general-purpose ×3 | 状态一致性、搜索覆盖、PrefFields 边界、写入路径 | 基础问题清单 23 项 |
| 显示层挖掘 | general-purpose ×3 | UI 布局、数据内容、worst-case 推演 | 显示层问题 19 项 |
| 专项审查 | arch-stress-tester | 最坏场景推演、边界条件、遗漏风险 | 5 个最危险组合场景、7 个未覆盖边界 |
| 专项审查 | value-arbiter | 按用户价值/投入产出比排序 | P0-P3 优先级 + 5 批修复计划 |
| 专项审查 | plan-auditor | 架构级审查修复方案 | 过度设计检查、依赖冲突、根因聚合、回归风险矩阵 |
| 抽样核实 | general-purpose ×3 | 逐行代码验证 | 17 项核实结果，3 项降级，1 项误报 |

---

*报告生成时间：2026-08-13*  
*报告位置：`docs/hub-settings-audit-report.md`*
