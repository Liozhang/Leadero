# Methods 页面重新设计（信息架构重做）

> 日期: 2026-07-07
> 状态: 设计待审
> 范围: Pipeline 管理器（对外品牌 "Methods"）的 UI 信息架构层
> 关联代码: `src/react/components/Pipeline/`、`src/ui/pipeline/`、`addon/locale/*/addon.ftl`

---

## 1. 背景与动机

### 1.1 现状

"Methods 页面" = Pipeline 管理器（菜单项 `tools-open-pipeline-manager`,窗口标题 `Leadero Methods`）。当前是**三栏 + 三分页**结构:

- **左 Sidebar**: `Protocol` / `Pipeline` / `Template` 三个分页 tab,每页一个平铺列表按 category 分组
- **中 Editor**: Protocol 用结构化表单（`ProtocolEditor.tsx`,458 行）;Pipeline 用 Markdown 双栏（`PipelineEditor.tsx`,265 行）
- **右 DetailPanel**: 元数据（时间戳、执行次数）+ 参数 JSON + 版本历史

### 1.2 痛点（均有代码证据,非推测）

| # | 痛点 | 证据 |
|---|------|------|
| 1 | **Template 分页是空壳** | `Sidebar.tsx:105-109` 仅 EmptyState 占位;`PipelineDashboard.tsx:128-130` 注释 `template section: Phase 3` 从未实现 |
| 2 | **方法↔流程关系被分页割裂** | Pipeline 由 Protocol 组成（`types.ts:52` `PipelineStep.protocolId`）,但二者切到两个分页;`DetailPanel.tsx` 只显示时间戳+版本,**看不到引用关系** |
| 3 | **命名是英文,中文用户看不懂** | `zh-CN/addon.ftl:402-404` 直接用 `Pipeline`/`Protocol`/`Template` 英文 |
| 4 | **预览里引用只显示 ID 不显示名** | `PipelineEditor.tsx:222` `→ {s.protocolId}` 显示 UUID |
| 5 | **分类平铺、无主题聚合** | 7 个 category 在两个分页各自分组,无跨类型聚合 |

### 1.3 用户决策（本次 brainstorming 已确认）

- **驱动力**: 信息架构混乱
- **目标态**: 关系优先 + 组织优先
- **方案**: 方案 1 —— 树状关系视图 + 标签聚合
- **中文命名**: Protocol → **方法**、Pipeline → **流程**
- **英文命名**: Protocol → **Method**、Pipeline → **Workflow**
- **Sidebar 树组织**: 流程为父节点 + 「独立方法」组
- **新建按钮**: 单个按钮 + 弹出菜单选类型

---

## 2. 目标与非目标

### 目标
1. Sidebar 从"三分页平铺"改为"关系树 + 搜索 + 标签筛选",体现流程→方法的组合关系
2. DetailPanel 增加「引用关系」区,选中方法看被哪些流程引用、选中流程看包含哪些方法
3. 删除空 Template 分页（死代码清理）
4. 中英文命名落地（方法/流程 · Method/Workflow）
5. 修预览显示方法名而非 protocolId

### 非目标（明确不做,控制范围）
- ❌ Pipeline 编辑器脱离 Markdown（痛点未选,避免扩大范围）
- ❌ 新增 Project/Collection 数据模型（方案 2 已否决,过度工程）
- ❌ DetailPanel 参数 JSON 结构化展示（可选优化,本次不做）
- ❌ 修改 Store / Bridge / 数据模型 / 数据库 schema
- ❌ 修复 `PipelineStore.list()` 的 N+1 查询（`PipelineStore.ts:118-119` 循环内 queryAsync,已有性能问题但非本次范围）

---

## 3. 架构概览

**保持三栏,重定义每栏职责**（改动最小化,复用现有 `leadero-pipeline.css` token 体系）:

```
┌───────────────────┬────────────────────────┬──────────────────┐
│ Sidebar（重做）    │ Editor（基本不动）       │ DetailPanel（增强）│
│                   │                        │                  │
│ 🔍 搜索...         │ Protocol: 结构化表单    │ 元数据（保留）     │
│ 🏷 [分子生物][湿实验]│ Workflow: Markdown双栏 │ ── 关系区（新增）──│
│                   │                        │ ── 版本历史（保留）│
│ 流程               │                        │                  │
│ ▸ 实验流程A   v3   │                        │                  │
│ ▾ 数据分析B   v1   │  点击树节点 → 加载到这  │                  │
│    · 统计检验      │                        │                  │
│    · 可视化        │                        │                  │
│ ─ 独立方法 (5) ─   │                        │                  │
│ · PCR 扩增         │                        │                  │
└───────────────────┴────────────────────────┴──────────────────┘
```

**核心架构原则**: 数据模型零改动。`protocol.list` / `pipeline.list` 后端**已返回完整对象**（含 `tags`、`steps[].protocolId`）—— 前端 `ListItem` 接口（`PipelineDashboard.tsx:29-34`）过度裁剪了字段。重做后前端直接持有全量数据,树构建/搜索/标签聚合/关系反查全部走内存。

---

## 4. 组件设计

### 4.1 `PipelineDashboard.tsx`（数据中枢）

**职责变化**: 从"按 section 拉单列表"改为"并行拉全量 + 派生关系数据"。

- `refresh()`: **并行**调 `protocol.list` + `pipeline.list`（`Promise.all`）,持有 `Protocol[]` + `Pipeline[]` 全量
- 移除 `section` state（不再有分页）
- `selection` 简化为 `{ kind: 'protocol' | 'pipeline', id }`（移除 `'template'`）
- 把全量数据传给 Sidebar（构建树）和 DetailPanel（反查关系）
- `handleNew(kind)`: 接收菜单选的类型,创建对应项

**错误处理**: 并行加载任一失败 → toast + 不阻塞另一个成功的;两个都失败 → EmptyState 带重试按钮。

### 4.2 `Sidebar.tsx`（重做）

**结构**（从上到下）:
1. **搜索框**: 匹配 `name + purpose`,300ms 防抖（复用 `PipelineEditor.tsx:84` 的 debounce 模式）
2. **标签筛选行**: 标签从所有方法+流程的 `tags` 聚合去重;多选 **OR**;搜索+标签组合为 AND;点击标签 chip 切换选中
3. **新建按钮**: 单按钮,点击弹出菜单（「新方法」/「新流程」）
4. **树内容**:
   - 「流程」组: 每个 Pipeline 为可展开节点（默认折叠）。展开后列出其 `steps[].protocolId` 对应的方法名
   - 「独立方法」组: 未被任何 Pipeline 引用的方法
   - 流程按 `updatedAt` 倒序;方法按 `name` 排序

**交互**:
- 点流程行 → 选中流程（中间加载 WorkflowEditor）
- 点 ▸ 箭头 → 展开/折叠（不影响选中）
- 点方法子节点 → 选中方法（中间加载 ProtocolEditor）
- 搜索/标签过滤时,流程树和独立方法组同步过滤

**脏数据兜底**: `protocolId` 找不到对应方法（方法被删但流程 steps 未更新）→ 灰显「已删除的方法」,不可点击。

**删除**: `SidebarSection` 类型移除 `'template'`;`SECTION_LABEL_KEYS` 移除 template 项;移除 template 的 EmptyState 分支。

### 4.3 `DetailPanel.tsx`（关系增强）

保留现有元数据 + 版本历史,**新增关系区**:

- **选中方法（Protocol）时**: 「被引用于」—— 列出引用它的流程（流程名 + 步骤序号,如「数据分析B · 步骤Ⅱ」）。空态:「尚未被任何流程引用」
- **选中流程（Pipeline）时**: 「包含方法」—— 列出其 steps 的方法名。空态:「在编辑器里用 @方法名 添加」

关系数据由 Dashboard 从全量 pipelines 反查后传入（DetailPanel 不自己发请求）。

### 4.4 编辑器（基本不动）

- `ProtocolEditor.tsx`: **不动**
- `PipelineEditor.tsx`: **只改一处** —— `:222` 的 `→ {s.protocolId}` 改为显示方法名（从 Dashboard 传入的 protocols 映射查 name）。其余不动

### 4.5 删除项（死代码清理）

- `Sidebar.tsx`: `SidebarSection` 的 `'template'`、`SECTION_LABEL_KEYS.template`、template 的 EmptyState 分支
- `PipelineDashboard.tsx`: `handleNew` 的 template 分支（`:128-130`）
- `SelectionType`: 移除 `'template'` 变体
- i18n: 移除 `pipeline-sidebar-section-template`、`pipeline-sidebar-templates-title`、`pipeline-sidebar-templates-desc`（确认零其他引用后删）

---

## 5. 数据流

### 5.1 加载

```
PipelineDashboard.refresh()
  → Promise.all([protocol.list, pipeline.list])
  → setProtocols(Protocol[]) + setPipelines(Pipeline[])
  → 内存持有全量
```

### 5.2 派生数据（纯函数,可单测）

Dashboard 用 `useMemo` 从全量数据派生:

- `tree = buildRelationTree(pipelines, protocols, { search, tags })` —— 构建树 + 应用搜索/标签过滤 + 判定独立方法
- `protocolIndex = new Map(protocols.map(p => [p.id, p]))` —— 给 DetailPanel 和 PipelineEditor 反查方法名
- `reverseRefs = buildReverseRefs(pipelines)` —— Map<protocolId, Array<{pipelineId, stepOrder}>> —— 给 DetailPanel 反查被引用关系

### 5.3 选中后

- 选中项 → 中间编辑器自己调 `protocol.get`/`pipeline.get` 加载完整对象（现有逻辑不变）
- DetailPanel 用 `reverseRefs` + `protocolIndex` 直接渲染关系区（无额外请求）

---

## 6. 用户实现点（Learning Mode）

**建议由用户实现**: `buildRelationTree` 纯函数（放在 `src/react/components/Pipeline/relationTree.ts`）。

**为什么这个点交给你**: 树构建逻辑有多个有效实现方式,且你的学术方法组织习惯能改进它。这是一个有意义的决策点,不是 boilerplate。

**函数签名**（实现时提供）:

```ts
interface RelationTreeNode {
  // 流程节点
  kind: 'pipeline';
  pipeline: Pipeline;
  referencedProtocols: Array<{ protocol: Protocol | null; stepOrder: number; stepId: string }>;
  // 或方法节点（独立方法组里的叶子）
}

interface IndependentMethod {
  kind: 'protocol';
  protocol: Protocol;
}

interface RelationTree {
  pipelines: RelationTreeNode[];      // 流程组,按 updatedAt 倒序
  independentProtocols: IndependentMethod[]; // 独立方法组,按 name 排序
}

function buildRelationTree(
  pipelines: Pipeline[],
  protocols: Protocol[],
  filter: { search: string; tags: string[] },
): RelationTree;
```

**实现时要决定的取舍**:
- 多对多处理: 一个方法被多个流程引用,它在每个流程节点下都出现（不在独立方法组）
- 搜索匹配: 流程名/用途匹配 → 流程节点显示;方法名/用途匹配 → 方法所在流程节点 + 独立方法都显示
- 标签 OR: 方法/流程的 tags 任一命中选中标签即显示

实现细节在 writing-plans 阶段由用户填写,本 spec 只定接口与语义。

---

## 7. 错误处理与边界

| 场景 | 处理 |
|------|------|
| 并行加载部分失败 | 成功的数据正常显示;失败的 toast 提示;两者都失败显示 EmptyState + 重试 |
| `protocolId` 找不到方法（脏数据） | 树节点灰显「已删除的方法」,不可点击 |
| 流程无 steps / steps 无 protocolId | 「包含方法」空态;流程仍正常显示 |
| 方法被 0 个流程引用 | 归入「独立方法」组（这是正常态,非错误） |
| 标签筛选无结果 | 树区域显示「无匹配项,试试清除筛选」 |
| 搜索为空 + 无标签 | 显示完整树 |

**遵循 CLAUDE.md**: setState 在 await 之前;失败 Promise 不缓存;子组件错误 re-throw 不污染父级。

---

## 8. i18n 同步（机制已核实）

### 8.0 机制（事实 —— 基于 `scripts/gen-locale-keys.cjs:3-13` + `locale-keys.generated.ts:1-3`）

i18n key 的真理源链:

```
FTL 文件（人手写 —— 唯一需要人改）
  → zotero-plugin build → typings/i10n.d.ts（自动生成,FluentMessageId 类型）
    → scripts/gen-locale-keys.cjs → src/locale-keys.generated.ts（自动生成,ALL_LOCALE_KEYS）
      → src/bridge/localeBatch.ts 使用 ALL_LOCALE_KEYS
```

**人只改 FTL**。`i10n.d.ts` 和 `locale-keys.generated.ts` 均标注 `@ts-nocheck` / `AUTO-GENERATED — DO NOT EDIT`,**严禁手改**,改完 FTL 跑 build 自动同步。CLAUDE.md 的"同步三层"在此项目里是"三层都一致",但后两层是自动生成的。

### 8.1 FTL（zh-CN / en-US / zh-TW 三个文件 —— 人改）

**命名落地（修改现有 key 的值）** —— 以下 key 在 zh-CN 当前含英文 Protocol/Pipeline（`zh-CN/addon.ftl:380-423`）,必须改名。en-US 同步改 Method/Workflow,zh-TW 用方法/流程:

| key | zh-CN 现状 | zh-CN 改为 |
|-----|-----------|-----------|
| `pipeline-sidebar-section-protocol` | Protocol | 方法 |
| `pipeline-sidebar-section-pipeline` | Pipeline | 流程 |
| `pipeline-default-protocol-name` | 未命名 Protocol | 未命名方法 |
| `pipeline-default-pipeline-name` | 未命名 Pipeline | 未命名流程 |
| `pipeline-dashboard-empty-title` | 选择左侧的 Protocol 或 Pipeline | 选择左侧的方法或流程（语义随树化调整） |
| `pipeline-protocol-not-found` | 未找到 Protocol | 未找到方法 |
| `pipeline-pipeline-not-found` | 未找到 Pipeline | 未找到流程 |
| `pipeline-protocol-saved` | Protocol 已保存 | 方法已保存 |
| `pipeline-pipeline-saved` | Pipeline 已保存 | 流程已保存 |
| `pipeline-markdown-placeholder` | 含 `# Pipeline 名称 ... @protocol` | 含 `# 流程名称 ... @方法` |

**新增 key**（树化 / 搜索 / 标签 / 关系区需要,三语都加）:
- `pipeline-sidebar-search-placeholder` —— 搜索框占位（「搜索方法或流程...」）
- `pipeline-sidebar-tags-title` / `pipeline-sidebar-tags-empty` —— 「标签」/ 无标签提示
- `pipeline-sidebar-new` / `pipeline-sidebar-new-method` / `pipeline-sidebar-new-workflow` —— 「+ 新建」/「新方法」/「新流程」
- `pipeline-tree-group-workflows` —— 「流程」组标题
- `pipeline-tree-group-independent` —— 「独立方法」组标题（带计数）
- `pipeline-tree-deleted-method` —— 「已删除的方法」
- `pipeline-tree-no-match` —— 无匹配提示
- `pipeline-detail-referenced-by` —— 「被引用于」
- `pipeline-detail-includes-methods` —— 「包含方法」
- `pipeline-detail-not-referenced` —— 「尚未被任何流程引用」
- `pipeline-detail-no-methods` —— 「在编辑器里用 @方法名 添加」

**删除 key**（零引用已确认）:
- `pipeline-sidebar-section-template`
- `pipeline-sidebar-templates-title`
- `pipeline-sidebar-templates-desc`

当前仅 `Sidebar.tsx`（本次会删的 template 分页代码）和 `locale-keys.generated.ts`（自动生成）引用,删除安全。

### 8.2 重新生成（自动,严禁手改）

改完 FTL 后:`zotero-plugin build`（重新生成 `typings/i10n.d.ts`）+ `node scripts/gen-locale-keys.cjs`（重新生成 `src/locale-keys.generated.ts`）。两个 generated 文件随之同步。

### 8.3 验证

- `npx tsc --noEmit` 无新错（新 key 的 `FluentMessageId` 自动可用）
- `ALL_LOCALE_KEYS` 自动含新 key（`localeBatch` 不会漏）
- 三语 FTL key 集合一致（en-US / zh-CN / zh-TW）

---

## 9. 测试策略

| 测试对象 | 类型 | 覆盖点 |
|---------|------|--------|
| `buildRelationTree` | 单测（纯函数） | 流程→方法映射、独立方法判定、多对多、搜索过滤、标签 OR、脏数据兜底 |
| `buildReverseRefs` | 单测（纯函数） | 反向引用正确性、空 steps、多流程引用同一方法 |
| Sidebar 树渲染 | 组件测试（可选） | 展开/折叠、选中态、空态、脏数据灰显 |
| i18n 完整性 | 静态检查 | 三个 FTL key 集合一致;i10n.d.ts 覆盖所有新 key |

测试文件位置: `tests/components/Pipeline/relationTree.test.ts`（新建）。

---

## 10. Design tokens

**复用现有,无新增 token**。`leadero-pipeline.css` 已完全 token 化。新增的 UI 元素（搜索框、标签 chip、树节点、关系区）全部用现有 token:

- 搜索框: 复用 `.pipeline-action-btn` 的输入样式或新建 `.pipeline-search-input`（用 `--fill-*`、`--space-*`）
- 标签 chip: `--accent-*` / `--fill-*`
- 树节点缩进: `--space-2`
- 关系区: 复用 `.pipeline-detail-section-label`

**禁止硬编码颜色/间距**（CLAUDE.md）。禁止 `var(--xxx, fallback)` 写法。

---

## 11. 已知限制 / 未来优化（本次不做）

1. **`PipelineStore.list()` N+1 查询**（`PipelineStore.ts:118-119`）—— pipeline 多时慢。未来可改 JOIN 批量查 steps。本次不动（避免扩大范围）。
2. **Pipeline Markdown 编辑器形态** —— 双栏 Markdown 对非技术用户不友好。未来可考虑可视化步骤编辑器。本次不做。
3. **标签 LIKE 匹配** —— 后端 `tags LIKE '%"tag"%'`（`ProtocolStore.ts:150-151`）粗糙,可能误匹配子串。前端聚合标签时直接用内存数据,不走这个 filter,所以本次不受影响。
4. **展开状态持久化** —— 流程展开/折叠状态仅存组件 state,刷新丢失。未来可存 preference。本次不做（YAGNI）。

---

## 12. 验证方法（改完怎么看）

1. **构建验证**: `npx zotero-plugin build` 后,确认产物含改动（`grep` 新增 class/key）
2. **i18n 验证**: 切换 zh-CN / en-US,确认命名落地、无裸 id
3. **功能验证**（在 Zotero 里打开 Methods 窗口）:
   - Sidebar 显示树,流程可展开看到引用的方法
   - 搜索框输入关键词,树实时过滤
   - 标签 chip 多选,树按 OR 过滤
   - 点流程/方法节点,中间编辑器正确切换
   - DetailPanel 关系区:选中方法看到「被引用于」,选中流程看到「包含方法」
   - 新建按钮点开菜单,选「新方法」/「新流程」分别创建
   - Template 分页已消失
4. **脏数据验证**: 手动让某 pipeline 的 step 指向已删 protocol,树节点灰显「已删除的方法」
5. **类型检查**: `npx tsc --noEmit` 无新错
6. **测试**: 新增纯函数单测全绿

---

## 13. 改动文件清单（预估）

| 文件 | 改动 |
|------|------|
| `src/react/components/Pipeline/PipelineDashboard.tsx` | 并行加载、移除 section、传全量数据 |
| `src/react/components/Pipeline/Sidebar.tsx` | 重做为树+搜索+标签+新建菜单 |
| `src/react/components/Pipeline/DetailPanel.tsx` | 加关系区 |
| `src/react/components/Pipeline/PipelineEditor.tsx` | `:222` protocolId → 方法名 |
| `src/react/components/Pipeline/relationTree.ts` | **新建**（纯函数,用户实现） |
| `src/react/components/Pipeline/categories.ts` | 不变（category 仍用于显示） |
| `addon/locale/{zh-CN,en-US,zh-TW}/addon.ftl` | 命名改 + 新增 key + 删 template key（人改） |
| `addon/content/chat/react/leadero-pipeline.css` | 新 UI 元素样式（tree/search/chip/relation）,复用 token |
| `tests/components/Pipeline/relationTree.test.ts` | **新建**（纯函数单测） |

**自动生成（build 时重新生成,严禁手改）**: `typings/i10n.d.ts`、`src/locale-keys.generated.ts` —— 改 FTL 后跑 `zotero-plugin build` + `node scripts/gen-locale-keys.cjs` 自动同步。

**不动**: Store、Bridge、数据模型、数据库 schema、ProtocolEditor、窗口管理。
