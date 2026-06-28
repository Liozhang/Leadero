# Phase 1 UI 审核 + 后续修复/Phase 2/3/4 交接文档

> **创建日期**：2026-06-28
> **状态**：Phase 1 已 merge 到 master，UI 审核完成（评分 D），待修复 + Phase 2/3/4
> **新 session 起点**：读本文档 + `docs/superpowers/specs/2026-06-28-protocol-pipeline-manager-design.md`

---

## 当前状态

- **Phase 1 已 merge 到 master**（25 commits，fast-forward）
- **74/74 集成测试通过**（含 21 个 Protocol/Pipeline 测试）
- **UI 审核评分 D（不可发布）**：7 Critical + 8 Important + 7 Minor

---

## UI 审核结果（按严重性）

### Critical（必须修复，阻断发布）

| # | 问题 | 文件:行号 | 修复建议 |
|---|---|---|---|
| C1 | 整个窗口无 Toast provider | `src/react/index.tsx:290-293` | Pipeline 分支包 `<ToastContainer />`（参考 ChatSidebar.tsx:192） |
| C2 | ProtocolEditor 保存失败静默吞错 | `ProtocolEditor.tsx:50-54` | catch 里调用 addToastAtom 或 setError |
| C3 | PipelineEditor 解析失败死锁"解析中..." | `PipelineEditor.tsx:37-39, 131` | catch 里 setParsed(null) + setParseError，UI 显示错误 |
| C4 | 无 null bridge 处理，显示"未找到" | ProtocolEditor:16-19 / PipelineEditor:20-24 / DetailPanel:16-17 | 区分"bridge 未就绪"（loading+重试）与"真返回 null" |
| C5 | `var(--red-500)` token 不存在 | `PipelineDashboard.tsx:94` | 改为 `var(--accent-red)` |
| C6 | ProtocolEditor steps/tags 无法编辑 | `ProtocolEditor.tsx`（UI 只有 name/purpose/parameters） | 补全 steps 编辑 UI，或不发送未编辑字段 |
| C7 | "+添加参数"按钮无 onClick | `ProtocolEditor.tsx:108` / `PipelineDashboard.tsx:82` | 实现添加逻辑，或 disabled + tooltip |

### Important（应该修复）

| # | 问题 | 修复建议 |
|---|---|---|
| I1 | i18n 严重缺失（30+ 硬编码字符串） | 批量提取到 addon.ftl（3 locale），同步 locale-keys.generated.ts，组件用 getString() |
| I2 | Template section 数据错配（显示 pipeline 数据） | `Sidebar.tsx:51` 改为 `section === 'protocol' ? protocols : section === 'pipeline' ? pipelines : []` |
| I3 | 全用 `any` 类型 | 用 `src/core/protocol/types.ts` 的 Protocol/Pipeline 类型 |
| I4 | 参数值编辑类型悄悄改变（number→string） | 编辑时维护"编辑中文本"，blur 时按原类型反序列化 |
| I5 | DetailPanel 无 loading 状态 | 加 loading state，selection 变化时立即 setItem(null) |
| I6 | debounce async 竞态（卸载后仍 setState） | 加 `let cancelled = false` flag 或 AbortController |
| I7 | parseMarkdown + validate 可并行 | 改为 `Promise.all([parseResult, validateResult])` |
| I8 | onSave 全量 refresh 导致 UX 抖动 | 保存后只刷新 DetailPanel（局部），而非全量 |

### Minor（polish）

| # | 问题 |
|---|---|
| M1 | Sidebar 卡片项无 a11y 属性（应改 `<button>` 或加 role/tabIndex） |
| M2 | 重复 inline style 可提取 SidebarButton 组件 |
| M3 | `protocol.source?.type` 在 source null 时显示空 |
| M4 | `item.executionCount` 应用 `??` |
| M5 | iframe 内用 `100vh` 改为 `100%` |
| M6 | handleSave 直接读 protocol（可能 saving 期间变化） |
| M7 | markdown placeholder 加示例说明 |

---

## 修复优先级

### 第一批（阻断发布）：C1 → C2/C3 → C5 → I2 → C6 → C7
- C1 是根源（Toast provider），必须最先修
- C2/C3 依赖 C1（修复后才有反馈通道）
- C5/I2 是快速修复
- C6/C7 是功能完整性

### 第二批（质量达标）：I1 i18n 批量 → I3-I8
- I1 是最大工作量（30+ key × 3 locale）
- I3-I8 是代码质量

### 第三批（polish）：M1-M7

---

## Phase 2/3/4 指引

每个 Phase 需要 **brainstorming → spec → plan → execute** 完整流程。

### Phase 2: AI 辅助
参考 `docs/superpowers/specs/2026-06-28-protocol-pipeline-manager-design.md` §7（聊天集成 + AI 辅助）：
- 5 种来源提取（paper/github/web/document/text）
- Soul 路由矩阵（design-advisor/synthesis-agent/organization-master/lab-senior）
- Slash 命令（/protocol from-paper/from-github/from-web/from-document）
- AI 工具注册到 definitions/

### Phase 3: 版本追溯 UI + 执行追踪 + 模板库
参考 spec §5.3（关键交互）+ §8（实施分阶段 Phase 3）：
- 版本追溯 UI（时间轴/对比/恢复）
- 执行追踪 checklist（pending→in_progress→completed/failed/skipped）
- Template Library（PCR/WB/训练/DMSP/Lab Compact 等预设）

### Phase 4: 统计仪表盘 + AI 调优建议
参考 spec §8 Phase 4：
- 跨 Protocol 统计仪表盘（参数分布、使用频率）
- AI 调优建议（lab-senior 协助）

---

## 新 session 工作流程建议

1. **读本文档** + design spec（§5/§7/§8）
2. **修复第一批 Critical**（C1-C7 + I2）
3. **修复第二批 Important**（I1 i18n + I3-I8）
4. **重新审核 UI**（用 code-reviewer agent）
5. **Phase 2 brainstorming**（新 spec → plan → execute）
6. Phase 3、Phase 4 依次

---

## 关键文件路径

| 文件 | 用途 |
|---|---|
| `docs/superpowers/specs/2026-06-28-protocol-pipeline-manager-design.md` | 完整设计 spec |
| `docs/superpowers/plans/2026-06-28-protocol-pipeline-manager-phase1.md` | Phase 1 plan（参考） |
| `src/react/components/Pipeline/*.tsx` | 待修复的 5 个 UI 组件 |
| `src/react/components/Toast/ToastContainer.tsx` | Toast 组件（C1 修复需要） |
| `src/react/atoms/chat.ts:40-61` | addToastAtom API |
| `src/react/index.tsx:290-293` | Pipeline 挂载点（C1 修复处） |
| `src/ui/pipeline/PipelineWindowBridge.ts` | Bridge 方法名参照 |
| `docs/empirical-foundation.md` | 实证基础 |
| `docs/competitive-landscape.md` | 竞品格局 |
