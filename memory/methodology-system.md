# 方法论注入系统（Methodology Injection）

Leadero 的"方法论注入层"：把领域写作/推理规则（.md fragment）按 agent 绑定，注入 system prompt 的 stable 块。承载 nature-skills 式的方法论密度。

## 架构（2026-07-13 实现，Phase 1）

- **MethodologyManager**（`src/core/methodology/`）：启动时 chrome GET 加载 `addon/content/methodology/**/*.md`；`resolveConfigs(ids)` 纯函数合并（shared 先 → priority 升序 → 声明序 tiebreak）+ token 裁剪（SOFT 2000 / HARD 3500，复用 `tokenBudgetEstimator`）；`resolveForAgent(agent)` 加协调元指令 preamble
- **绑定**：`AgentConfig.methodologyIds?: string[]`（optional），路由复用 `AgentRouter`（不新建路由器）
- **注入**：`ContextBuilder.buildPromptBlocks()` 的 `stableParts`，soulPrompt 之后（`## Methodology` 段）
- **下发**：`AgentRouter.patchPresetMethodologyIds()` 最小补丁 —— 不 bump `AgentStore.SCHEMA_VERSION`（避免全表 DELETE 炸用户 custom agent），只给老 preset agent 补 methodologyIds 字段，幂等

## 关键设计决策（经 7 轮批判定型）

1. 方法论是 agent 的 optional 属性（像 soul/tools/permissions），不是独立路由系统
2. 默认 prompt fragment（被动遵循），不代码化为 atom tool —— 除非"高频+确定+无上下文判断"
3. **去重契约**：方法论 body 不写动词校准/幻觉防护 —— 归 ContextBuilder 硬编码 `CLAIM_STRENGTH_CALIBRATION` / `FAITHFUL_REPORTING`（`ContextBuilder.ts:34-53`）
4. **协调元指令**：Methodology 段头部声明"per-task instructions 优先于 methodology"（LLM 不保证"后出现=优先"）
5. forward-compat：`axes` / `whenToUse` 字段预留 —— 轴预过滤路由、渐进加载推迟（验证可平滑加）

## 添加一个方法论

1. 写 `addon/content/methodology/{name}.md`（frontmatter: `id/name/appliesTo/shared/priority` + body 5 章骨架：When to Apply / Principles / Workflow / Anti-patterns / Quick Checks；英文；只用 `##`/`###`，不用 `---`/`===`）
2. `MethodologyManager.ts` 的 `PRESET_FRAGMENTS` 加路径
3. `AgentRouter.ts` 的 `PRESET_METHODOLOGY_MAP[agentId]` 加 id 数组

## 范围（已实现 6 fragment × 3 agent）

- **writing-coach**: writing-drafting + polishing-core + overclaim-checklist + terminology-ledger
- **peer-reviewer**: review-core
- **rebuttal-strategist**: response-rebuttal

待扩展：FAIR / 基金提案 / 专利起草 / 双语 reader 编排层 / 严格他引审计 / 参考文献字段验证（审计象限 A 剩余项）。

**Token 注意**：writing-coach 绑 4 fragment，`resolveConfigs` 的 SOFT cap（2000 token）可能触发裁剪 —— priority 控制（writing-drafting 40 / polishing-core 50 / shared 20），超 cap 时 polishing-core 先被跳过。端到端验证时确认 system prompt 实际大小，必要时精简 fragment 或调 cap。

## 测试

- `tests/core/methodology/`（parser + resolve，Vitest 纯函数，17/17 过）—— 项目首批 Vitest 单测（之前无 tests/ 基础设施，默认配置即可跑）
- 集成测试（Mocha，注入/降级/补丁）待写 —— 需在 servicesInit 加 `_globalThis.addon.methodology` 挂载点（Phase 1 未加）

## 审计背景

源自 nature-skills vs leadero 深度对照（`docs/audit/deep-comparison-report.md`）：leadero 写作方法论密度低 10-21×，根因是基础设施在（SoulManager/PromptTemplateManager/ContextBuilder）但未承载等量方法论。本系统补这一层。审计误判修正：ContextBuilder 硬编码常量（动词校准/反幻觉）是全局共享基线，审计只看 soul/prompt 漏了这层。
