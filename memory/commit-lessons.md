# 从 Commit 历史提炼的经验教训

> 分析范围：1190 + 249 条 commit，涵盖 2025-03 至 2026-06-23 全部开发历程
> 提炼时间：2026-06-23

---

## 一、反复踩坑模式（Top 20 教训）

### 1. i18n 三层同步 —— 全程反复出现（30+ 次 fix）
每次新增 UI 组件都漏一层：FTL 文件、i10n.d.ts 类型声明、Bridge LOCALE_KEYS 预取数组。
**根因**：三层分散在不同目录，没有构建时校验。
**解决**：新建组件时强制 checklist，理想状态应加 lint 规则自动检测。

### 2. Bridge setTimeout(0) 包裹 —— 反复被误删（5+ 次）
async handler 在 bridge 中必须用 `setTimeout(() => {...}, 0)` 包裹，防止 Gecko 事件处理器静默吞掉 Promise 拒绝。
**根因**：看起来像无用代码，清理时被删。
**解决**：在 bridge handler 代码中加注释说明必要性。

### 3. Provider 路由 fallback 降级 —— 悄悄绕过用户意图（9+ 处）
feature-specific 查找失败后 fallback 到 `getActive()`，用户禁用的功能仍能工作。
**根因**：防御性编程过当，"找不到就用默认"的直觉在 provider 路由场景中错误。
**解决**：无配置即报错，禁止 fallback。

### 4. 单例缓存引用不失效 —— 配置修改不生效（4+ 处）
ImageAnalyzer、EmbeddingsManager 等单例首次解析 provider 后永久缓存。
**根因**：单例模式天然倾向缓存，但配置是可变的。
**解决**：每次动态解析，不缓存 provider 引用。

### 5. SQLite 事务缺失 —— 并发数据损坏（10+ 次 fix）
INSERT+SELECT 非原子、schema 迁移未包裹事务、count 用 before/after 竞态。
**根因**：SQLite 默认 autocommit，开发者习惯性认为单条 SQL 安全。
**解决**：所有多步写操作必须 `executeTransaction` 包裹。

### 6. 硬编码颜色/值替代 design tokens —— 逐步收敛（50+ 次 style fix）
从全硬编码 → 引入 CSS 变量 → 反复替换遗漏值，花了几十次 commit。
**根因**：CSS 变量系统是后引入的，旧代码积累大量硬编码值。
**解决**：一次性引入 design token 后，在新代码中强制使用，旧代码批量替换。

### 7. 死代码积累 —— 大规模清理周期（20+ 次清理 commit）
项目每发展到一定阶段就会积累一批废弃模块、未使用导出、陈旧依赖。
**根因**：功能迭代后旧路径未及时清理，怕"万一有用"。
**解决**：确认零引用后立即删除，不等"清理日"。

### 8. Listener 泄漏 —— `Uncaught (in promise) undefined` 递增
destroy 时不清理 listener 和定时器，导致已销毁对象被回调。
**根因**：JavaScript 没有析构函数，清理逻辑靠手动。
**解决**：统一用 `destroyCallbacks[]` 收集注册，destroy() 时批量移除。

### 9. 模块拆分时机 —— 过晚拆分导致维护困难
ChatWindow.ts 3667 行 → 1899 行，preferenceScript.ts 2634 行 → 9 模块。
**根因**：功能膨胀时未及时拆分，直到文件大到无法维护。
**解决**：超过 500 行就考虑拆分，超过 1000 行必须拆。

### 10. `||` vs `??` 的零值陷阱
数值偏好用 `||` 回退时，合法的 0 值被误判为 falsy。
**根因**：JavaScript 的 falsy 语义与业务意图冲突。
**解决**：数值类型统一用 `??`，非空对象用 `??`。

### 11. React Hooks 顺序与 TDZ 陷阱（2026-06-22）
两个子模式：
- **条件分支内 hooks**：`<Comp data={useMemo(...)} />` 在 `stats ? <Comp>` 内，loading→loaded 时 hook 数量变化触发 React #310。
- **TDZ 违规**：`useMemo(() => x.map(...), [x])` 中 `x` 是后面才 `const [x] = useState()` 声明的。依赖数组立即求值触发 TDZ 错误，压缩后变量名 `d` 无意义，定位困难。
**根因**：`const`/`let` 有暂时性死区(TDZ)，声明前访问即抛 ReferenceError。hooks 调用顺序 = 变量声明顺序，useMemo 依赖数组不是惰性求值。
**解决**：所有 state 声明(`useState`)放在派生计算(`useMemo`)之前。

### 12. iframe Fluent 复数选择器不可用（2026-06-22）
Fluent `{ $count -> [one] ... *[other] ... }` 在 iframe 的 locale 缓存中只取 `*[other]` 分支。
**根因**：`formatMessagesSync(ids)` 批量解析时未传 args，选择器走默认分支，缓存结果丢失分支信息。
**解决**：拆为两个独立 key（`xxx-one`/`xxx-other`），调用方手动判断 count 选择 key。

### 13. i18n key 变更漏改非主 Bridge（2026-06-22）
改 `reading-sessions` 时只改了 UsageWindowBridge，漏了 ChatWindowBridge。
**根因**：多个 Bridge 文件共享同一组 LOCALE_KEYS，但分散在不同目录（chat/usage/brain/...）。
**解决**：i18n key 变更必须 `Grep` 所有 `LOCALE_KEYS` 常量。

### 14. XUL/HTML 命名空间混用与 XML 解析错误（2026-06-17）
用 `document.createElement('div')` 在 XUL 文档中创建的是 XUL 元素（名不副实）；XUL 文档走 XML 解析，`&` 未转义直接报错；XUL `<menulist>` 子项需显式 `label` 属性。
**典型 commit**: `fix(xul): use HTML namespace for <link> elements`、`fix(xml): escape ampersands in XHTML comments`、`refactor(semantic): migrate createElement to createXULElement`
**根因**：preferenceScript 运行在 XUL 文档上下文，HTML/XUL 命名空间不同，XML 解析比 HTML 严格得多。
**解决**：XUL 上下文用 `document.createElementNS(HTML_NS, tag)` 或 `createXULElement`；XML 内容 `&` → `&amp;`；XUL menulist 子项必须 `label` 属性。

### 15. Pref 类型声明遗漏（PluginPrefsMap 不同步）
新增 pref 只在 defaults/XUL/PluginPrefsMap 中的一两处声明，遗漏第三处。TypeScript 编译不报错但运行时 pref 未持久化或类型不匹配。
**典型 commit**: `fix(prefs): add missing pref keys to PluginPrefsMap type`、`resolve 13 TypeScript errors — missing pref types`
**根因**：Prefs 有三处声明层（defaults 注册 + XUL preference 标签 + PluginPrefsMap 类型），没有单一声明源。
**解决**：新增 pref 必须同步三处；理想状态应建立单一声明源自动生成其他层。

### 16. Pipeline/异步状态机竞态条件（2026-06-18）
Pipeline Engine 多阶段异步状态机在以下场景竞态：快速点击导致 double-start；phase 间共享状态（evidence store）读写不同步；工具执行返回 undefined 未防御；状态转换不完整导致 UI broken state。
**典型 commit**: `fix(pipeline): guard against double-start`、`fix(pipeline): guard against undefined tool results`、`fix(semantic): broken states, race conditions`
**根因**：异步状态机缺少互斥保护和非法转换检测。
**解决**：启动加锁防 double-start；共享状态用事务/互斥保护；异步结果做 undefined 防御；状态机枚举穷举合法转换，非法转换报错。

### 17. CSS 作用域泄漏与 token 系统不完整（2026-06-17~20）
已有模式 6 的升级版。三个子问题叠加：(1) 多窗口共享全局 CSS 缺 `.leadero-root` 前缀导致互相污染；(2) token 变量未定义但被引用，或存在 `var(--xxx, fallback)` 违规；(3) 新窗口接入时忘记加 token 前缀。
**典型 commit**: `fix(css): layout breaks, missing CSS classes, semantic.css token migration`、`fix(workbench): add .leadero-root prefix`、`fix(tokens): add missing --color-danger, --fill-warning, --accent-teal`（10+ 次）
**根因**：token 系统从不完整 → 逐个补丁修复，过程漫长。
**解决**：所有 CSS 选择器必须 `.leadero-root` 前缀；禁止 `var(--xxx, fallback)`；新增窗口必须复用共享 token 文件。

### 18. 大规模重命名级联断裂（skill → tool 迁移，2026-06-19）
Skill→Tool/Workflow 概念重命名涉及 10+ 层级（目录、类型、i18n、测试、Bridge），31 个测试文件路径引用遗漏。
**典型 commit**: 整个迁移链 10+ 条 refactor commit + `fix(tests): update remaining 31 test files`
**根因**：概念迁移广度远超预期，测试文件最容易遗漏。
**解决**：先 grep 全项目受影响文件；从底层（类型/目录）→ 上层（UI/Bridge/i18n）→ 测试逐层迁移；每层 `npx tsc --noEmit` 验证；临时类型别名过渡并设删除 deadline。

### 19. 共享组件跨窗口遗漏（2026-06-16~20）
提取 EmptyState、ErrorBanner、Heatmap 等共享组件后，被多窗口引用但 i18n key 或 CSS token 未同步到所有窗口 Bridge。
**典型 commit**: `refactor(ui): unify 7 windows — ErrorBoundary, Bridge dedup`、`fix(usage): lift useMemo out of JSX props`、`refactor(usage): extract shared Heatmap component`
**根因**：共享组件被 N 个窗口使用，但开发时只在一个窗口测试。
**解决**：共享组件的 i18n key 必须 grep 所有 Bridge；CSS token 变更影响所有引用窗口。

### 20. 长期分支合并的死代码清理盲区 —— merge 文件删除 vs 跨文件引用（2026-07-10）
合并 feature/lit-search-metrics 时，master 的 `5f8191a0`（"移除未启用的 ORCID 功能"）删除了 `ORCIDClient.ts`，但并行 lens 分支引入的 `EntityTracker.ts` 正是该模块的 runtime consumer（`case 'orcid'` + `ORCIDClient.fetchWorks`，且 servicesInit/DiscoveryWindowBridge/EntityCard 多处调用）。git 3-way merge 自动采用 master 的删除（master 删、lens 未改该文件本身 → 删除是唯一状态改变，未改方不阻止，**无冲突提示**），导致 lens 的 EntityTracker/index.ts 跨文件引用悬空，2 个 tsc 错误阻断 build。
**典型 commit**: `5f8191a0`（基于"无 runtime import"误判而删）、`3d525dee`（合并时从 lens `175a11f6` 取回 ORCIDClient.ts + spec，加回 prefApiKeys orcid pref + discovery.ts orcid 字段）
**根因**（两层叠加）：
1. **git 3-way merge 盲区**：只能识别"双方改了同一文件"的冲突，**无法识别"一方删文件 + 另一方代码跨文件引用该文件"的语义冲突**。删除是唯一的状态改变，未改的一方不阻止 → 自动采用删除，git 不会警告。
2. **分支隔离视线下的死代码误判**：`5f8191a0` 判定 entityTracking"从未启用"在 master 视角下正确（那时 EntityTracker 还在 lens 分支没合并），但并行 lens 分支正写启用代码。判定"零引用/未启用"时**未考虑未合并的并行分支**。
**解决**：
1. 合并长期分叉分支后**必须跑完整 build 验证**——auto-merge 无冲突 ≠ 语义正确，跨文件引用断裂只有类型检查/构建能发现（本次正是 tsc 暴露了 git merge 漏掉的语义冲突）。**关键：主 `npx tsc --noEmit` 不检查 `src/react/`，react 文件由 `tsc -p tsconfig.react.json` 单独检查且是 build 链阻断点；合并验证至少跑这两步，或直接 `npm run build`**（2026-07-10 lit-search 合并后只跑主 tsc 漏了 react tsc，`ManualEntityForm.tsx` 的 `Record<EntityType,...>` 缺 7 个新维度 key 未被发现，直到 `npm run rebuild` 才暴露）。
2. 清理"死代码"前若存在长期未合并的功能分支，先 grep 该分支的引用（或先合并分支再清理），避免清理动作被并行开发打脸。
3. 合并暴露此类语义冲突时，**从对应分支 commit 取回被误删文件**（`git checkout <commit> -- <file>`），而非猜测重写——忠实恢复保证与原设计一致。
4. 反向教训：`git log --all -- <path>` 能查到文件被删/被加的历史（`5f8191a0` 删、`ebac308a` 加），是定位"文件为何消失"的关键命令。

---

## 二、架构决策经验

### iframe 迁移 —— 最大的单次架构变更
从 XUL 直接渲染 React → iframe 隔离渲染，影响整个 UI 层。
**关键教训**：
- 第三方库闭包捕获 document 时，运行时 swap 无效（mermaid 教训）
- PostMessage 结构化克隆将 undefined → null，需要 sentinel 标记
- 高频事件必须节流/批量，否则 iframe OOM
- `dangerouslySetInnerHTML` 在 XUL 中失败

### Research Pipeline —— 各自独立架构
Deep Research (`research-task.ts`, 5-phase) 和 Domain Discovery (`research-project.ts`, 4+3-phase) 各自独立运行，通过 `shared-hooks.ts` 共享 Phase 1-2 hooks。
**教训**：功能有本质差异时独立优于合并，共享层提取通用逻辑即可。

### Soul → Agent 统一 —— 概念模型简化
12 个预设 soul + Agent 配置 → 嵌入 AgentConfig 统一路由。
**教训**：概念过多增加认知负荷，减少概念数量优于添加文档。

### 大文件拆分策略
- `preferenceScript.ts` 2634→9 模块（按功能域）
- `ChatWindow.ts` 3667→7 子模块（按职责）
- `registry.ts` 2426→15 分类文件（按类别）
- `leadero.css` 4217→13 组件文件（按组件）
- `paper-scorer` 1→7 文件（SRP 原则）
**教训**：拆分后的 barrel re-export 保持 import 路径兼容。

---

## 三、安全模式演进

### 沙箱加固
- `CodeExecutor`: eval → vm sandbox → `Cu.Sandbox` + 超时保护
- `DOMPurify`: 标准 → SpiderMonkey 沙箱 patch（无 window 环境）
- `HTML sanitizer`: 添加轻量级 `setHtmlContent` 防 XSS

### 权限控制
- 工具写操作：无权限系统 → `confirm()` → 规则分类自动审批
- API 密钥：pref 明文存储 → 基本可接受（Zotero 标准做法）

### 输入消毒
- SQL 注入：参数化查询（SQLite bindByIndex）
- XSS：SVG/KaTeX/Matrix token 需逐个 patch
- XML 注入：系统提示中 `&` 必须转义

---

## 四、性能优化模式

### 从"先做出来"到"做快"
1. **批量处理**: IN 子句分批(≤999)、embedBatch 批量
2. **缓存策略**: LRU 替代 FIFO、负缓存 TTL、registry 缓存失效
3. **React 渲染**: 减少长对话 re-render、shimmer 单次 pass
4. **并发**: PDF 下载并行、DB 查询并行、startup parallelize
5. **索引**: getAll 瓶颈消除、queryPlain 替代子查询

### 过度优化教训
- Token 成本估算系统大部分移除，但 `TokenBudgetEstimator.ts` 仍存在且被 4 个文件引用（ContextBudgetManager、ContextTruncator、AgentEngine、ContextInfo），待评估是否完全移除
- Research 中 per-phase maxIterations 增加复杂度无实质收益，被移除
- per-iteration mermaid graph emission 性能浪费，被移除

---

## 五、测试策略演进

### 从零到 2200+
1. 先有功能后有测试（不可避免的现实）
2. 三阶段策略：纯函数(Phase 1) → 最小 mock(Phase 2) → 重 mock(Phase 3)
3. Handler Mock 工厂统一 stub 模式
4. SQLite 真实 DB 测试逐步替换 Map mock
5. E2E/Journey 测试覆盖完整用户流程

### 测试质量教训
- **消除 fake tests**: 通过不断言/空断言的"测试"
- **Map mock → SQLite 一步到位失败**: 需逐模块适配
- **ESM 单例隔离**: 必须 afterEach 清理
- **数据流断言**: 先读源码确认数据流，不要基于假设

---

## 六、第三方集成踩坑

### Zotero API 兼容
- MenuManager API 完全不可用 → 直接 XUL DOM
- `Zotero.Items.getByLibrary()` 不存在 → Search API
- ItemTreeColumn/ItemPaneInfoRow API 在 Z8→Z9 变更
- `getProfileDirectory()` deprecated → `Zotero.Profile.dir`

### AI SDK 集成
- `generateText()` 的 system 参数必须 string
- `streamText` → Zotero.HTTP.request 无 ReadableStream
- `finish_reason=length` = maxTokens 不够
- `Z.ai Coding 400 error` → structuredOutputs 适配

### Firefox/SpiderMonkey 运行时
- 无 console → 构建时替换为 Zotero.debug
- 无 structuredClone → polyfill
- `textContent` getter O(subtree) → 限制扫描
- 大字符串 regex → 先截断

---

## 七、代码质量改进模式

### 重复代码收敛
- `escapeHtml` 在 4 个文件中重复 → 统一到 shared util
- PDF 检测逻辑分散 → `isPDFAttachment()` 统一
- PDF 文本获取分散 → `PdfTextProvider` 统一
- Bridge handler 重复 → 提取 shared handler layer
- UsageHeatmap/ReadingHeatmap 90%+ 重复 → 共享 Heatmap.tsx（标准化数据 + formatValue + HeatmapLabels props）

### 共享组件提取经验（2026-06-22）
- **标准化数据格式**优于泛型：调用方 `.map()` 预处理为 `{date, value, count}`，比 `getValue: (d: T) => number` 泛型更简单
- **差异通过 props 参数化**：`formatValue` 函数 prop + `HeatmapLabels` i18n key 配置
- **提取时注意 hooks 位置**：数据映射的 useMemo 必须在调用方组件顶层，不能写在 JSX 属性内
- **审核要覆盖所有 Bridge**：共享组件可能被多个窗口使用，LOCALE_KEYS 变更要 grep 全项目

### 类型安全提升
- `strictNullChecks` → 修复 80+ null safety 问题
- `AgentAction.arguments` 从 `any` 收紧为 `string`
- `remove all any casts`
- `SkillContext any` → `unknown`
- **`as any[]` → `as unknown[]`**：保留数组操作能力（.map/.filter），但阻止误传给期望特定类型的函数。是"安全中间态"——不改变运行时行为，但暴露隐藏的类型问题（随后的 TS 编译会指出需要补 `(as any)` 的具体位置）
- **`(rows as unknown[])?.[0]?.prop` 链式访问**：可选链在 `unknown[]` 上不工作（`?.[0]` 返回 `unknown` 而非元素类型）。改为 `((rows as unknown[])[0] as any)?.prop`——精准最小化 `as any` 范围到单个属性访问
- **`as unknown[]` 暴露的隐藏 TS 错误**：map 回调参数类型变为 `unknown`，`.forEach((c) => c.lastName)` 编译失败。需补 `(c: any)` 或改用结构化类型

### 重构节奏
项目呈现清晰的"功能→fix→refactor"循环：
1. 快速实现功能（feat commit）
2. 发现 bug 并修复（fix commit）
3. 稳定后重构（refactor/chore commit）
4. 死代码清理（chore: remove）

### ESLint 批量修复策略（2026-07-02）
ESLint 从 203 → 0 error 的批量修复经验：
1. **先量化再分类**：`npx eslint src/ 2>&1 | awk 'BEGIN{file=""} /^[A-Z]:/{file=$0} /  error  /{print file " | " $0}'` — 精确映射每个 error 到文件+行号
2. **按 error 类型分组处理**：no-useless-assignment × 16 → 批量移除初始化值；no-require-imports × 15 → 转 dynamic import 或文件级注释
3. **可转换的 require() → dynamic import**：`const { X } = require('...')` → `const { default: X } = await import('...')`（需改为 async）。Zotero 循环依赖场景保留 require()，加文件级 `/* eslint-disable */` 注释
4. **no-useless-assignment 模式**：`let x = []` 然后 try 内立即 `x = ...` → `let x: T[]`（去初始化值，保留类型声明）
5. **no-empty catch 块**：加 `// best-effort` 注释，非 truly empty
6. **preserve-caught-error**：re-throw 时必须 `throw new Error(msg, { cause: e })`，否则丢失错误链
7. **Edit 工具失败时用 Node.js 脚本**：regex 含反斜杠时 Edit 匹配失败，用 `node -e "fs.readFileSync/writeFileSync"` 做字节级替换
8. **eslint-disable 注释必须独占一行**：不能内联在代码行上，否则 ESLint 报告 "Unused eslint-disable directive"
9. **ts vs tsx 配置必须对称**：`no-unused-vars` 的 `caughtErrorsIgnorePattern: "^_"` 必须在两个 config 中都设置，否则 `_e` catch 变量在 tsx 中报错
10. **修复一轮后立即 tsc 验证**：`as any[]` → `as unknown[]` 会暴露隐藏的类型错误（map 回调、属性访问），需逐个修复才能 tsc 通过

### catch 变量命名规范
- 未使用的 catch 变量加 `_` 前缀：`catch (_e)` — 需 ESLint `caughtErrorsIgnorePattern: "^_"`
- `.ts` 和 `.tsx` 文件必须**分别配置**（因为规则级别可能不同）
- `_args: {}` 空对象类型在严格模式下报 `no-empty-object-type` → 改为 `_args: unknown`

---

## 八、项目治理经验

### Commit 习惯
- 分步提交，避免大爆炸 commit（良好实践持续保持）
- Conventional commits 分类清晰（feat/fix/refactor/style/chore/test）
- emoji 前缀增加可读性

### 文档同步
- 多次 `docs: sync *.md with actual codebase` commit
- 说明文档经常滞后于代码
- CLAUDE.md 作为 AI 辅助指令效果显著

### 品牌迁移
Claw → Leadero 全量重命名（涉及 50+ 文件），一次性完成优于渐进迁移。

---

## 九、最有价值的经验总结

| 类别 | 一句话教训 |
|------|-----------|
| 架构 | 概念越少越好，合并优于共存；大规模重命名逐层迁移，先 grep 全影响面 |
| 性能 | 先确保正确，再考虑优化；过度优化不如删除 |
| 安全 | 沙箱内运行不可信代码，永远不要 eval；破坏性操作 confirm + alert |
| i18n | 三层同步 checklist，缺一层用户看到裸 key；Fluent 复数选择器在 iframe 不可用 |
| 数据库 | 写操作必须事务，IN 子句必须分批 |
| React | hooks 顺序 = state 声明顺序；事件必须清理，高频必须节流 |
| CSS | 所有选择器加 `.leadero-root` 前缀；token 必须定义禁止 fallback 写法 |
| XUL | HTML 元素用 `createElementNS`；XML 内容转义 `&`；menulist 子项需 `label` |
| XPCOM | 接口常量直接用 `Ci.nsIPrompt.XXX`，禁止硬编码数字（`BUTTON_TITLE_IS_STRING = 2` 错误地等于 `BUTTON_TITLE_CANCEL`，导致 XUL dialog 3 个按钮都显示 cancel） |
| Pref | 三处声明必须同步（defaults + XUL + PluginPrefsMap） |
| Pipeline | 异步状态机加锁防 double-start；共享状态用事务保护；undefined 防御 |
| UI 反馈 | 用户操作必须有成功/失败反馈，不允许静默失败 |
| 共享组件 | 跨窗口使用必须 grep 所有 Bridge 和 CSS token |
| 测试 | 先测纯函数，mock 最小化，断言基于源码理解 |
| 第三方 | 永远先读源码确认 API，不要信任文档示例 |
| 代码质量 | 超 500 行考虑拆，零引用立即删 |
| Debug | 从事件源头追踪，AI 分析必须人工交叉验证 |
